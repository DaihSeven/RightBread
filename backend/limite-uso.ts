import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { ErroApi } from './erros';

// Seção 7.4 de docs/regras-do-produto.md: rate limit do POST /previsao, para proteger a cota do modelo gratuito.
// A contagem fica em memória: vale para uma instância só (o deploy tem uma) e zera quando o processo reinicia.
// Hoje o limite é por IP; o limite por padeiro chega junto com o login.

export const LIMITE_PREVISAO_PADRAO = 10;
const UMA_HORA_MS = 60 * 60 * 1000;

export const MENSAGEM_LIMITE_PREVISAO =
  'Você atingiu o limite de previsões por hora. Tente de novo mais tarde.';

export const LIMITE_AUTH_PADRAO = 10;
const QUINZE_MIN_MS = 15 * 60 * 1000;

// Mesma mensagem para POST /auth/login e POST /auth/cadastro (seção 5.0, C19).
export const MENSAGEM_LIMITE_AUTH = 'Muitas tentativas. Tente de novo em alguns minutos.';

// RATE_LIMIT_PREVISAO_POR_HORA (seção 7.6). Vazia vale o padrão; um valor que não é inteiro positivo
// também vale o padrão, com um aviso no log, para um erro de digitação não derrubar o servidor.
export function lerLimitePrevisao(env: NodeJS.ProcessEnv = process.env): number {
  const valor = env.RATE_LIMIT_PREVISAO_POR_HORA?.trim();
  if (!valor) return LIMITE_PREVISAO_PADRAO;
  if (!/^[1-9]\d*$/.test(valor) || !Number.isSafeInteger(Number(valor))) {
    console.warn(`RATE_LIMIT_PREVISAO_POR_HORA inválida; usando o padrão ${LIMITE_PREVISAO_PADRAO}.`);
    return LIMITE_PREVISAO_PADRAO;
  }
  return Number(valor);
}

// TRUST_PROXY (seção 7.6): quantos proxies à frente do servidor são confiáveis, para `req.ip` ser o IP real
// do cliente. No Render vale 1. Vazia deixa desligado (desenvolvimento local). Aceita também `true`, `false`
// ou uma lista de endereços, como o `trust proxy` do Express.
export function lerTrustProxy(env: NodeJS.ProcessEnv = process.env): boolean | number | string {
  const valor = env.TRUST_PROXY?.trim();
  if (!valor || valor === 'false') return false;
  if (valor === 'true') return true;
  if (/^\d+$/.test(valor)) return Number(valor);
  return valor;
}

// Roda antes de tudo no POST /previsao: no 429 nem a consulta de histórico nem o LLM acontecem.
// Toda chamada conta, inclusive as recusadas por validação.
export function limitePrevisao(porHora: number): RequestHandler {
  return rateLimit({
    windowMs: UMA_HORA_MS,
    limit: porHora,
    // Os cabeçalhos padrão ligam o Retry-After na resposta 429.
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new ErroApi('limite_de_uso', MENSAGEM_LIMITE_PREVISAO)),
  });
}

// RATE_LIMIT_AUTH_POR_15MIN (seção 7.6). Vazia ou inválida vale o padrão, com um aviso no log.
export function lerLimiteAuth(env: NodeJS.ProcessEnv = process.env): number {
  const valor = env.RATE_LIMIT_AUTH_POR_15MIN?.trim();
  if (!valor) return LIMITE_AUTH_PADRAO;
  if (!/^[1-9]\d*$/.test(valor) || !Number.isSafeInteger(Number(valor))) {
    console.warn(`RATE_LIMIT_AUTH_POR_15MIN inválida; usando o padrão ${LIMITE_AUTH_PADRAO}.`);
    return LIMITE_AUTH_PADRAO;
  }
  return Number(valor);
}

// Por IP, somando POST /auth/login e POST /auth/cadastro (C19): a mesma instância é montada uma vez
// e aplicada às duas rotas, para a contagem ser compartilhada entre elas.
export function limiteAuth(por15Min: number): RequestHandler {
  return rateLimit({
    windowMs: QUINZE_MIN_MS,
    limit: por15Min,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new ErroApi('limite_de_uso', MENSAGEM_LIMITE_AUTH)),
  });
}
