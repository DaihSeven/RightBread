import request from 'supertest';
import type pg from 'pg';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { chamadaTool, criarLlmFake } from '../backend/agent/llm/fake';
import { appComLlm, criarHistorico, itensDePrevisao } from './helpers/agente';
import { limparTabelas, poolDeTeste } from './helpers/banco';

// Integração C4+C6: gerar previsão e aprovar altera o status no banco.
// Usa LLM fake injetado (criarLlmFake), que não funciona em e2e onde o backend sobe como servidor real.

let pool: pg.Pool;

beforeEach(async () => {
  pool ??= poolDeTeste();
  await limparTabelas(pool);
});

afterAll(async () => {
  await pool?.end();
});

test('C4+C6: gerar previsão e aprovar salva status aprovado no banco', async () => {
  const { produtos } = await criarHistorico(pool, { dias: 7, nomes: ['Pão francês'], quantidadePorDia: 20 });
  const criarLlm = () =>
    criarLlmFake([
      chamadaTool('consultar_historico', { dias_retroativos: 30 }),
      chamadaTool('salvar_previsao', { itens: itensDePrevisao(produtos, 20), confianca_geral: 'alta' }),
    ]);
  const app = appComLlm(pool, criarLlm);

  const geracao = await request(app).post('/previsao').send({});
  expect(geracao.status).toBe(200);
  expect(geracao.body.status).toBe('pendente');
  expect(geracao.body.itens[0].produto).toBe('Pão francês');

  const { previsao_id } = geracao.body as { previsao_id: number };
  const aprovacao = await request(app).patch(`/previsoes/${previsao_id}/aprovar`);
  expect(aprovacao.status).toBe(200);

  const { rows } = await pool.query<{ status: string }>(
    'select status from previsoes where id = $1',
    [previsao_id],
  );
  expect(rows[0]!.status).toBe('aprovado');
});

test('C4: com histórico suficiente o LLM é chamado (chamadas > 0) e a previsão fica pendente', async () => {
  const { produtos } = await criarHistorico(pool, { dias: 7, nomes: ['Pão francês'], quantidadePorDia: 20 });
  const llm = criarLlmFake([
    chamadaTool('consultar_historico', { dias_retroativos: 30 }),
    chamadaTool('salvar_previsao', { itens: itensDePrevisao(produtos, 20), confianca_geral: 'alta' }),
  ]);
  const app = appComLlm(pool, () => llm);

  const resposta = await request(app).post('/previsao').send({});

  expect(resposta.status).toBe(200);
  expect(resposta.body.status).toBe('pendente');
  expect(llm.chamadas).toBeGreaterThan(0);
  const { rows } = await pool.query<{ status: string }>('select status from previsoes where id = $1', [resposta.body.previsao_id]);
  expect(rows[0]!.status).toBe('pendente');
});
