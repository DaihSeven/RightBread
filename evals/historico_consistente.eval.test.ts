import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { criarApp } from '../backend/app';
import { criarPadeiroLogado, type PadeiroLogado } from '../tests/helpers/auth';
import { limparTabelas, poolDeTeste } from '../tests/helpers/banco';
import {
  criarHistoricoEstavel,
  esperarJustificativasNoFormato,
  esperarSoAsDuasTools,
  exigirConfiguracao,
  gerarPrevisaoLive,
  pularLive,
  TEMPO_LIMITE_LIVE_MS,
} from './helpers/live';

// Eval 1 (live): historico_consistente. Cobre consultar_historico.
// Entrada: 30 dias estáveis, efeito nenhum. Passa se cada sugestão fica a ±25% da base do produto.

let pool: pg.Pool;
let padeiro: PadeiroLogado;

beforeEach(async () => {
  pool ??= poolDeTeste();
  await limparTabelas(pool);
  padeiro = await criarPadeiroLogado(criarApp(pool, { limiteAuthPor15Min: 1000, limitePrevisaoPorHora: 1000 }));
});

afterAll(async () => {
  await pool?.end();
});

describe.skipIf(pularLive)('eval 1 historico_consistente (live)', () => {
  test(
    'eval 1 historico_consistente (C4): com 30 dias estáveis e sem evento, cada sugestão fica a ±25% da base',
    async () => {
      exigirConfiguracao();
      const produtos = await criarHistoricoEstavel(pool, padeiro.usuarioId);

      const { status, corpo, itens, registro } = await gerarPrevisaoLive(pool, padeiro, { efeito: 'nenhum' });

      expect(status, JSON.stringify(corpo)).toBe(200);
      esperarSoAsDuasTools(registro);
      esperarJustificativasNoFormato(itens);
      expect(registro.toolCalls.some((l) => l.tool === 'consultar_historico' && l.status === 'ok')).toBe(true);
      expect(itens.map((i) => i.produto_id)).toEqual(produtos.map((p) => p.id));
      for (const produto of produtos) {
        const item = itens.find((i) => i.produto_id === produto.id)!;
        expect(item.base_semana).toBe(produto.base); // a base gravada é a calculada pelo código (RN4)
        const desvio = Math.abs(item.quantidade_sugerida - produto.base) / produto.base;
        expect(desvio, `${produto.nome}: sugerido ${item.quantidade_sugerida}, base ${produto.base}`).toBeLessThanOrEqual(0.25);
      }
    },
    TEMPO_LIMITE_LIVE_MS,
  );
});
