import type pg from 'pg';
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { criarApp } from '../backend/app';
import { chamadaTool, criarLlmFake } from '../backend/agent/llm/fake';
import type { LlmClient } from '../backend/agent/llm/tipos';
import { LIMITE_PREVISAO_PADRAO, lerLimitePrevisao, lerTrustProxy, MENSAGEM_LIMITE_PREVISAO } from '../backend/limite-uso';
import { AGORA, criarHistorico, criarRegistroEmMemoria, itensDePrevisao, type ProdutoDeTeste } from './helpers/agente';
import { criarPadeiroLogado, type PadeiroLogado } from './helpers/auth';
import { limparTabelas, poolComFalha, poolDeTeste } from './helpers/banco';

// C20 (seção 7.4): rate limit do POST /previsao por IP. O 429 sai antes da consulta de histórico e do LLM.

let pool: pg.Pool;
let padeiro: PadeiroLogado;

beforeEach(async () => {
  pool ??= poolDeTeste();
  await limparTabelas(pool);
  padeiro = await criarPadeiroLogado(criarApp(pool, { limiteAuthPor15Min: 1000 }));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await pool?.end();
});

// Fábrica de LLM que conta quantas vezes o modelo foi chamado; cada execução segue o roteiro de uma previsão válida.
function llmContado(produtos: ProdutoDeTeste[]) {
  const contagem = { chamadas: 0 };
  const criarLlm = (): LlmClient => {
    const fake = criarLlmFake([
      chamadaTool('consultar_historico', { dias_retroativos: 30 }),
      chamadaTool('salvar_previsao', { itens: itensDePrevisao(produtos, 70), confianca_geral: 'media' }),
    ]);
    return {
      completar: (mensagens) => {
        contagem.chamadas += 1;
        return fake.completar(mensagens);
      },
    };
  };
  return { contagem, criarLlm };
}

function app(alvo: pg.Pool, criarLlm: () => LlmClient, opcoes: { limite?: number; trustProxy?: boolean | number | string } = {}) {
  return criarApp(alvo, {
    agora: () => AGORA,
    criarLlm,
    registro: criarRegistroEmMemoria(),
    limitePrevisaoPorHora: opcoes.limite,
    trustProxy: opcoes.trustProxy ?? 1,
  });
}

describe('POST /previsao: limite de uso por IP (C20)', () => {
  test('C20: a chamada seguinte ao limite recebe 429 limite_de_uso com Retry-After', async () => {
    const { produtos } = await criarHistorico(pool, padeiro.usuarioId);
    const servidor = app(pool, llmContado(produtos).criarLlm, { limite: 2 });

    for (let i = 0; i < 2; i += 1) expect((await padeiro.em(servidor).post('/previsao').send({})).status).toBe(200);
    const resposta = await padeiro.em(servidor).post('/previsao').send({});

    expect(resposta.status).toBe(429);
    expect(resposta.body).toEqual({ erro: { codigo: 'limite_de_uso', mensagem: MENSAGEM_LIMITE_PREVISAO } });
    expect(resposta.headers['retry-after']).toMatch(/^\d+$/);
    const segundos = Number(resposta.headers['retry-after']);
    expect(segundos).toBeGreaterThan(0);
    expect(segundos).toBeLessThanOrEqual(3600);
  });

  test('C20: no 429 o LLM não é chamado e o histórico não é consultado', async () => {
    const { produtos } = await criarHistorico(pool, padeiro.usuarioId);
    const consultas: string[] = [];
    // Não faz falhar nada: só registra cada SQL que passa pelo pool (inclusive nas conexões do agente).
    const poolEspiao = poolComFalha(pool, (sql) => {
      consultas.push(sql);
      return false;
    });
    const { contagem, criarLlm } = llmContado(produtos);
    const servidor = app(poolEspiao, criarLlm, { limite: 1 });

    expect((await padeiro.em(servidor).post('/previsao').send({})).status).toBe(200);
    expect(contagem.chamadas).toBeGreaterThan(0);
    expect(consultas.length).toBeGreaterThan(0);

    const chamadasAntes = contagem.chamadas;
    consultas.length = 0;
    const resposta = await padeiro.em(servidor).post('/previsao').send({});

    expect(resposta.status).toBe(429);
    expect(contagem.chamadas - chamadasAntes).toBe(0);
    expect(consultas).toEqual([]);
  });

  test('C20: chamadas recusadas por validação também contam para o limite', async () => {
    const servidor = app(pool, llmContado([]).criarLlm, { limite: 1 });

    expect((await padeiro.em(servidor).post('/previsao').send({ evento: { efeito: 'talvez' } })).status).toBe(422);
    expect((await padeiro.em(servidor).post('/previsao').send({})).status).toBe(429);
  });

  test('C20: corpo com JSON malformado também conta, e a chamada seguinte recebe 429 com Retry-After', async () => {
    const servidor = app(pool, llmContado([]).criarLlm, { limite: 1 });
    const malformado = () => padeiro.em(servidor).post('/previsao').set('Content-Type', 'application/json').send('{');

    const primeira = await malformado();
    expect(primeira.status).toBe(422);
    expect(primeira.body.erro.codigo).toBe('validacao');

    const segunda = await malformado();
    expect(segunda.status).toBe(429);
    expect(segunda.body.erro.codigo).toBe('limite_de_uso');
    expect(segunda.headers['retry-after']).toMatch(/^\d+$/);
  });

  test('C20: IPs diferentes têm contagens separadas', async () => {
    const servidor = app(pool, llmContado([]).criarLlm, { limite: 1 });
    const de = (ip: string) => padeiro.em(servidor).post('/previsao').set('X-Forwarded-For', ip).send({});

    // Sem histórico a resposta é 422 historico_insuficiente: basta para contar, sem chamar o LLM.
    expect((await de('203.0.113.10')).status).toBe(422);
    expect((await de('203.0.113.10')).status).toBe(429);
    expect((await de('203.0.113.20')).status).toBe(422);
    expect((await de('203.0.113.20')).status).toBe(429);
  });

  test('C20: com trust proxy desligado, o X-Forwarded-For é ignorado e todos dividem o limite do IP da conexão', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined); // aviso da biblioteca sobre o cabeçalho sem trust proxy
    const servidor = app(pool, llmContado([]).criarLlm, { limite: 1, trustProxy: false });

    expect((await padeiro.em(servidor).post('/previsao').set('X-Forwarded-For', '203.0.113.10').send({})).status).toBe(422);
    expect((await padeiro.em(servidor).post('/previsao').set('X-Forwarded-For', '203.0.113.20').send({})).status).toBe(429);
  });

  test('C20: o limite vem de RATE_LIMIT_PREVISAO_POR_HORA', async () => {
    vi.stubEnv('RATE_LIMIT_PREVISAO_POR_HORA', '1');
    const servidor = app(pool, llmContado([]).criarLlm); // sem limite explícito: lê a variável

    expect((await padeiro.em(servidor).post('/previsao').send({})).status).toBe(422);
    expect((await padeiro.em(servidor).post('/previsao').send({})).status).toBe(429);
  });

  test('C20: as outras rotas não entram no limite', async () => {
    const servidor = app(pool, llmContado([]).criarLlm, { limite: 1 });

    await padeiro.em(servidor).post('/previsao').send({});
    expect((await padeiro.em(servidor).post('/previsao').send({})).status).toBe(429);
    expect((await padeiro.em(servidor).get('/previsao/base')).status).toBe(200);
    expect((await padeiro.em(servidor).get('/produtos')).status).toBe(200);
  });
});

describe('Leitura das variáveis do limite (C20)', () => {
  test('C20: RATE_LIMIT_PREVISAO_POR_HORA vazia ou inválida vale o padrão 10', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(LIMITE_PREVISAO_PADRAO).toBe(10);
    expect(lerLimitePrevisao({})).toBe(10);
    expect(lerLimitePrevisao({ RATE_LIMIT_PREVISAO_POR_HORA: '' })).toBe(10);
    expect(lerLimitePrevisao({ RATE_LIMIT_PREVISAO_POR_HORA: ' 25 ' })).toBe(25);
    expect(lerLimitePrevisao({ RATE_LIMIT_PREVISAO_POR_HORA: '1000000' })).toBe(1000000);
    for (const invalido of ['0', '-3', '2.5', 'dez', '1e3', '99999999999999999999']) {
      expect(lerLimitePrevisao({ RATE_LIMIT_PREVISAO_POR_HORA: invalido })).toBe(10);
    }
  });

  test('C20: TRUST_PROXY fica desligado por padrão e aceita número de proxies', () => {
    expect(lerTrustProxy({})).toBe(false);
    expect(lerTrustProxy({ TRUST_PROXY: '' })).toBe(false);
    expect(lerTrustProxy({ TRUST_PROXY: 'false' })).toBe(false);
    expect(lerTrustProxy({ TRUST_PROXY: '1' })).toBe(1);
    expect(lerTrustProxy({ TRUST_PROXY: 'true' })).toBe(true);
    expect(lerTrustProxy({ TRUST_PROXY: 'loopback' })).toBe('loopback');
  });
});
