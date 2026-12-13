import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { criarApp } from '../backend/app';
import { criarPadeiroLogado, type PadeiroLogado } from './helpers/auth';
import { criarProduto, criarVenda, limparTabelas, listarVendas, poolDeTeste } from './helpers/banco';

// 2026-12-05 12:00 em São Paulo.
const AGORA = new Date('2026-12-05T15:00:00Z');

let pool: pg.Pool;
let app: ReturnType<typeof criarApp>;
let padeiro: PadeiroLogado;
let pao: number;
let broa: number;

beforeEach(async () => {
  pool ??= poolDeTeste();
  app = criarApp(pool, { agora: () => AGORA });
  await limparTabelas(pool);
  padeiro = await criarPadeiroLogado(app);
  pao = await criarProduto(pool, padeiro.usuarioId, { nome: 'Pão francês' });
  broa = await criarProduto(pool, padeiro.usuarioId, { nome: 'Broa de milho' });
});

afterAll(async () => {
  await pool?.end();
});

describe('POST /vendas', () => {
  test('C2: grava o lote na data escolhida e devolve o total de itens registrados', async () => {
    const resposta = await padeiro.agent
      .post('/vendas')
      .send({
        data: '2026-12-03',
        itens: [
          { produto_id: pao, quantidade: 120 },
          { produto_id: broa, quantidade: 30 },
        ],
      });
    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({ data: '2026-12-03', total_itens: 2 });
    expect(await listarVendas(pool)).toEqual([
      { produto_id: pao, data: '2026-12-03', quantidade: 120 },
      { produto_id: broa, data: '2026-12-03', quantidade: 30 },
    ]);
  });

  test('C2: sem data usa hoje em São Paulo e aceita hoje', async () => {
    const resposta = await padeiro.agent.post('/vendas').send({ itens: [{ produto_id: pao, quantidade: 5 }] });
    expect(resposta.status).toBe(200);
    expect(resposta.body.data).toBe('2026-12-05');
    expect(await listarVendas(pool)).toEqual([{ produto_id: pao, data: '2026-12-05', quantidade: 5 }]);
  });

  test('C2: salvar de novo a mesma data substitui os produtos enviados e mantém os não enviados', async () => {
    await criarVenda(pool, padeiro.usuarioId, { produto_id: pao, data: '2026-12-03', quantidade: 100 });
    await criarVenda(pool, padeiro.usuarioId, { produto_id: broa, data: '2026-12-03', quantidade: 40 });

    const resposta = await padeiro.agent
      .post('/vendas')
      .send({ data: '2026-12-03', itens: [{ produto_id: pao, quantidade: 80 }] });
    expect(resposta.status).toBe(200);
    expect(resposta.body.total_itens).toBe(1);
    expect(await listarVendas(pool)).toEqual([
      { produto_id: pao, data: '2026-12-03', quantidade: 80 },
      { produto_id: broa, data: '2026-12-03', quantidade: 40 },
    ]);
  });

  test('C2: o mesmo produto em outra data não é afetado', async () => {
    await criarVenda(pool, padeiro.usuarioId, { produto_id: pao, data: '2026-12-02', quantidade: 100 });
    await padeiro.agent.post('/vendas').send({ data: '2026-12-03', itens: [{ produto_id: pao, quantidade: 7 }] });
    expect(await listarVendas(pool)).toEqual([
      { produto_id: pao, data: '2026-12-02', quantidade: 100 },
      { produto_id: pao, data: '2026-12-03', quantidade: 7 },
    ]);
  });

  test('C2: zero digitado é um registro com zero (RN2), desde que haja outra quantidade maior que zero', async () => {
    const resposta = await padeiro.agent
      .post('/vendas')
      .send({
        data: '2026-12-03',
        itens: [
          { produto_id: pao, quantidade: 9 },
          { produto_id: broa, quantidade: 0 },
        ],
      });
    expect(resposta.status).toBe(200);
    expect(resposta.body.total_itens).toBe(2);
    expect(await listarVendas(pool)).toContainEqual({ produto_id: broa, data: '2026-12-03', quantidade: 0 });
  });

  test('C2: substituir por zero grava zero, não apaga o registro', async () => {
    await criarVenda(pool, padeiro.usuarioId, { produto_id: broa, data: '2026-12-03', quantidade: 40 });
    await padeiro.agent
      .post('/vendas')
      .send({
        data: '2026-12-03',
        itens: [
          { produto_id: pao, quantidade: 1 },
          { produto_id: broa, quantidade: 0 },
        ],
      });
    expect(await listarVendas(pool)).toContainEqual({ produto_id: broa, data: '2026-12-03', quantidade: 0 });
  });

  test('C2: produto inexistente responde 404 e não grava nada do lote', async () => {
    const resposta = await padeiro.agent
      .post('/vendas')
      .send({
        data: '2026-12-03',
        itens: [
          { produto_id: pao, quantidade: 10 },
          { produto_id: 999999, quantidade: 3 },
        ],
      });
    expect(resposta.status).toBe(404);
    expect(resposta.body.erro.codigo).toBe('nao_encontrado');
    expect(await listarVendas(pool)).toEqual([]);
  });

  test.each([['2147483648'], ['99999999999'], ['9007199254740991']])(
    'C8: produto_id %s (fora de int4) responde 422 validacao, nunca 503, e não grava nada',
    async (id) => {
      const resposta = await padeiro.agent
        .post('/vendas')
        .send({ data: '2026-12-03', itens: [{ produto_id: pao, quantidade: 5 }, { produto_id: Number(id), quantidade: 1 }] });

      expect(resposta.status).toBe(422);
      expect(resposta.body.erro.codigo).toBe('validacao');
      expect(await listarVendas(pool)).toEqual([]);
    },
  );

  test('C8: o maior produto_id de int4 (2147483647) passa na validação e, sendo inexistente, responde 404', async () => {
    const resposta = await padeiro.agent.post('/vendas').send({ data: '2026-12-03', itens: [{ produto_id: 2147483647, quantidade: 1 }] });
    expect(resposta.status).toBe(404);
    expect(resposta.body.erro.mensagem).toBe('Produto não encontrado: 2147483647.');
  });

  test('C2: um produto_id válido do padeiro continua gravando depois da validação de int4', async () => {
    const resposta = await padeiro.agent.post('/vendas').send({ data: '2026-12-03', itens: [{ produto_id: pao, quantidade: 5 }] });
    expect(resposta.status).toBe(200);
    expect(await listarVendas(pool)).toEqual([{ produto_id: pao, data: '2026-12-03', quantidade: 5 }]);
  });
});
