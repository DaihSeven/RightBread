import express from 'express';
import type pg from 'pg';
import { criarFabricaLlm } from './agent/llm/configuracao';
import type { LlmClient } from './agent/llm/tipos';
import { criarRegistroAgente, type RegistroAgente } from './agent/log';
import { validarConfiguracaoSessao } from './auth/sessao';
import { rotaNaoEncontrada, tratarErros } from './erros';
import { lerLimiteAuth, lerLimitePrevisao, lerTrustProxy, limiteAuth, limitePrevisao } from './limite-uso';
import { rotasAuth } from './rotas/auth';
import { rotasPrevisao } from './rotas/previsao';
import { rotasPrevisoes } from './rotas/previsoes';
import { rotasProdutos } from './rotas/produtos';
import { rotaSaude } from './rotas/saude';
import { rotasVendas } from './rotas/vendas';

export type OpcoesApp = {
  // Relógio injetável para testar datas (RN12); o padrão é o relógio real.
  agora?: () => Date;
  // Pasta do frontend gerado; se informada, é servida na mesma origem (deploy único, sem CORS).
  pastaFrontend?: string;
  // Fábrica do cliente de LLM, chamada uma vez por execução do agente (o reserva vale só até o fim dela).
  criarLlm?: () => LlmClient;
  // Destino do log do agente (seção 6.8).
  registro?: RegistroAgente;
  // Limite do POST /previsao por IP e por hora (seção 7.4); o padrão vem de RATE_LIMIT_PREVISAO_POR_HORA.
  limitePrevisaoPorHora?: number;
  // Limite de POST /auth/login e POST /auth/cadastro por IP a cada 15 min (C19); o padrão vem de
  // RATE_LIMIT_AUTH_POR_15MIN.
  limiteAuthPor15Min?: number;
  // `trust proxy` do Express (seção 7.4); o padrão vem de TRUST_PROXY e, sem ela, fica desligado.
  trustProxy?: boolean | number | string;
};

export function criarApp(pool: pg.Pool, opcoes: OpcoesApp = {}): express.Express {
  // SESSION_SECRET é obrigatória (seção 7.6): falha ao montar o app se ausente ou curta, nunca ao primeiro login.
  validarConfiguracaoSessao(process.env);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', opcoes.trustProxy ?? lerTrustProxy(process.env));
  app.use(rotaSaude(pool));
  // C20: o limite do POST /previsao fica antes do parser de JSON, para toda chamada contar (seção 7.4),
  // inclusive as de corpo malformado ou acima de 100 KB, e para o 429 sair antes de qualquer outra coisa.
  app.post('/previsao', limitePrevisao(opcoes.limitePrevisaoPorHora ?? lerLimitePrevisao(process.env)));
  // C19: a mesma instância do limitador conta POST /auth/login e POST /auth/cadastro juntos, por IP.
  const limiteAcesso = limiteAuth(opcoes.limiteAuthPor15Min ?? lerLimiteAuth(process.env));
  app.post('/auth/login', limiteAcesso);
  app.post('/auth/cadastro', limiteAcesso);
  app.use(express.json({ limit: '100kb' })); // seção 7.4
  app.use(rotasAuth(pool));
  app.use(rotasProdutos(pool));
  const agora = opcoes.agora ?? (() => new Date());
  app.use(rotasVendas(pool, agora));
  app.use(
    rotasPrevisao(pool, {
      agora,
      criarLlm: opcoes.criarLlm ?? criarFabricaLlm(process.env),
      registro: opcoes.registro ?? criarRegistroAgente(),
    }),
  );
  app.use(rotasPrevisoes(pool));
  if (opcoes.pastaFrontend) app.use(express.static(opcoes.pastaFrontend));
  app.use(rotaNaoEncontrada);
  app.use(tratarErros);
  return app;
}
