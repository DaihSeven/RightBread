import request from 'supertest';
import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { criarApp } from '../backend/app';
import { chamadaTool, criarLlmFake } from '../backend/agent/llm/fake';
import { AGORA, appComLlm, criarHistorico, itensDePrevisao } from './helpers/agente';
import { criarPadeiroLogado, type PadeiroLogado } from './helpers/auth';
import { contarLinhas, contarPrevisoes, criarProduto, criarVenda, limparTabelas, listarVendas, poolDeTeste } from './helpers/banco';

// C16 (rotas de negócio exigem sessão) e C17 (isolamento por padeiro, RN15): o padeiro B nunca lê, altera, vende
// nem aprova nada do padeiro A, e um id de outro padeiro responde exatamente como um id inexistente.

let pool: pg.Pool;
let app: ReturnType<typeof criarApp>;
let a: PadeiroLogado;
let b: PadeiroLogado;

beforeEach(async () => {
  pool ??= poolDeTeste();
  await limparTabelas(pool);
  app = criarApp(pool, { agora: () => AGORA, limiteAuthPor15Min: 1000, limitePrevisaoPorHora: 1000 });
  a = await criarPadeiroLogado(app);
  b = await criarPadeiroLogado(app);
});

afterAll(async () => {
  await pool?.end();
});

async function criarPrevisaoDe(usuarioId: number): Promise<number> {
  const { rows } = await pool.query<{ id: number }>(
    "insert into previsoes (usuario_id, semana_alvo, evento_efeito, confianca_geral) values ($1, '2026-W50', 'nenhum', 'media') returning id",
    [usuarioId],
  );
  return rows[0]!.id;
}

describe('C16: toda rota de negócio exige sessão', () => {
  const rotas: [string, string, string, object?][] = [
    ['GET', '/produtos', 'GET /produtos'],
    ['POST', '/produtos', 'POST /produtos', { nome: 'Pão', custo_unitario: 1, preco_venda: 2 }],
    ['POST', '/vendas', 'POST /vendas', { itens: [{ produto_id: 1, quantidade: 1 }] }],
    ['GET', '/previsao/base', 'GET /previsao/base'],
    ['POST', '/previsao', 'POST /previsao', { evento: { efeito: 'nenhum' } }],
    ['PATCH', '/previsoes/1/aprovar', 'PATCH /previsoes/:id/aprovar'],
  ];

  test.each(rotas)('C16: %s %s sem cookie responde 401 nao_autenticado, sem dado e sem gravar', async (metodo, url, _nome, corpo) => {
    await criarProduto(pool, a.usuarioId, { nome: 'Pão do A' });
    const antes = await contarLinhas(pool);

    const chamada = request(app)[metodo.toLowerCase() as 'get' | 'post' | 'patch'](url);
    const resposta = corpo ? await chamada.send(corpo) : await chamada;

    expect(resposta.status).toBe(401);
    expect(resposta.body).toEqual({ erro: { codigo: 'nao_autenticado', mensagem: 'Sem sessão válida.' } });
    expect(await contarLinhas(pool)).toEqual(antes);
    expect(await contarPrevisoes(pool)).toEqual({ previsoes: 0, itens: 0 });
  });

  test.each(rotas)('C16: %s %s com cookie adulterado responde 401 nao_autenticado', async (metodo, url, _nome, corpo) => {
    const chamada = request(app)[metodo.toLowerCase() as 'get' | 'post' | 'patch'](url).set('Cookie', 'sessao=valor.adulterado.aqui');
    const resposta = corpo ? await chamada.send(corpo) : await chamada;
    expect(resposta.status).toBe(401);
    expect(resposta.body.erro.codigo).toBe('nao_autenticado');
  });

  test('C16: /health e /auth/* continuam públicos', async () => {
    expect((await request(app).get('/health')).status).toBe(200);
    expect((await request(app).post('/auth/logout')).status).toBe(204);
    expect((await request(app).get('/auth/eu')).status).toBe(401); // público no sentido de não ser negócio: responde por si
  });
});

describe('C17: produtos', () => {
  test('C17: uma conta nova lista produtos vazio, mesmo com outro padeiro já tendo catálogo', async () => {
    await criarProduto(pool, a.usuarioId, { nome: 'Pão do A' });
    const novo = await criarPadeiroLogado(app);
    const resposta = await novo.agent.get('/produtos');
    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual([]);
  });

  test('C17: cada padeiro lista só os seus produtos', async () => {
    await criarProduto(pool, a.usuarioId, { nome: 'Pão do A' });
    await criarProduto(pool, b.usuarioId, { nome: 'Broa do B' });
    expect((await a.agent.get('/produtos')).body.map((p: { nome: string }) => p.nome)).toEqual(['Pão do A']);
    expect((await b.agent.get('/produtos')).body.map((p: { nome: string }) => p.nome)).toEqual(['Broa do B']);
  });

  test('C17: o produto cadastrado pelo B nasce do B e o A não o vê', async () => {
    const criado = await b.agent.post('/produtos').send({ nome: 'Sonho', custo_unitario: 1, preco_venda: 3 });
    expect(criado.status).toBe(201);
    const { rows } = await pool.query<{ usuario_id: number }>('select usuario_id from produtos where id = $1', [criado.body.id]);
    expect(rows).toEqual([{ usuario_id: b.usuarioId }]);
    expect((await a.agent.get('/produtos')).body).toEqual([]);
  });

  test('C17: o usuarioId vem só da sessão: usuario_id no corpo ou na query é ignorado', async () => {
    const criado = await a.agent
      .post('/produtos?usuario_id=' + b.usuarioId)
      .send({ nome: 'Tentativa', custo_unitario: 1, preco_venda: 2, usuario_id: b.usuarioId });
    expect([201, 422]).toContain(criado.status);
    const { rows } = await pool.query<{ usuario_id: number }>('select usuario_id from produtos');
    for (const linha of rows) expect(linha.usuario_id).toBe(a.usuarioId);

    await criarProduto(pool, b.usuarioId, { nome: 'Do B' });
    const lista = await a.agent.get(`/produtos?usuario_id=${b.usuarioId}`);
    expect(lista.body.map((p: { nome: string }) => p.nome)).not.toContain('Do B');
  });

  test('C17 (RN1): o mesmo nome em dois padeiros é permitido, cada um com o seu produto', async () => {
    const doA = await a.agent.post('/produtos').send({ nome: 'Pão francês', custo_unitario: 0.5, preco_venda: 1 });
    const doB = await b.agent.post('/produtos').send({ nome: 'Pão francês', custo_unitario: 0.7, preco_venda: 1.2 });
    expect([doA.status, doB.status]).toEqual([201, 201]);
    expect(doA.body.id).not.toBe(doB.body.id);
    expect((await a.agent.get('/produtos')).body).toEqual([doA.body]);
    expect((await b.agent.get('/produtos')).body).toEqual([doB.body]);
  });

  test('C17 (RN1, C8): o mesmo nome duas vezes no mesmo padeiro, mesmo com outra caixa, responde 422 validacao no campo nome', async () => {
    await a.agent.post('/produtos').send({ nome: 'Bolo', custo_unitario: 1, preco_venda: 2 });
    for (const nome of ['Bolo', 'BOLO', '  bolo ']) {
      const resposta = await a.agent.post('/produtos').send({ nome, custo_unitario: 1, preco_venda: 2 });
      expect(resposta.status).toBe(422);
      expect(resposta.body.erro).toEqual({
        codigo: 'validacao',
        mensagem: 'Já existe um produto com esse nome.',
        campos: { nome: 'Já existe um produto com esse nome.' },
      });
    }
    expect(await contarLinhas(pool)).toEqual({ produtos: 1, vendas: 0 });
  });
});

describe('C17: vendas', () => {
  test('C17: o B não registra venda em produto do A: 404 nao_encontrado e nada é gravado', async () => {
    const doA = await criarProduto(pool, a.usuarioId, { nome: 'Pão do A' });

    const resposta = await b.agent.post('/vendas').send({ data: '2026-12-03', itens: [{ produto_id: doA, quantidade: 10 }] });

    expect(resposta.status).toBe(404);
    expect(resposta.body).toEqual({ erro: { codigo: 'nao_encontrado', mensagem: `Produto não encontrado: ${doA}.` } });
    expect(await listarVendas(pool)).toEqual([]);
  });

  test('C17: a resposta para produto de outro padeiro é idêntica à de um id inexistente', async () => {
    const doA = await criarProduto(pool, a.usuarioId, { nome: 'Pão do A' });
    const inexistente = doA + 100000;
    const venda = (id: number) => ({ data: '2026-12-03', itens: [{ produto_id: id, quantidade: 1 }] });

    const alheio = await b.agent.post('/vendas').send(venda(doA));
    const faltante = await b.agent.post('/vendas').send(venda(inexistente));

    expect(alheio.status).toBe(faltante.status);
    expect(alheio.body.erro.mensagem.replace(String(doA), 'ID')).toBe(faltante.body.erro.mensagem.replace(String(inexistente), 'ID'));
  });

  test('C17 (RN15): lote com um produto próprio e um do A não grava nenhum dos dois', async () => {
    const doA = await criarProduto(pool, a.usuarioId, { nome: 'Pão do A' });
    const doB = await criarProduto(pool, b.usuarioId, { nome: 'Broa do B' });

    const resposta = await b.agent
      .post('/vendas')
      .send({ data: '2026-12-03', itens: [{ produto_id: doB, quantidade: 5 }, { produto_id: doA, quantidade: 9 }] });

    expect(resposta.status).toBe(404);
    expect(resposta.body.erro.mensagem).toBe(`Produto não encontrado: ${doA}.`);
    expect(await listarVendas(pool)).toEqual([]);
  });

  test('C17: vender no mesmo dia dos dois padeiros não substitui nem toca a venda do outro', async () => {
    const doA = await criarProduto(pool, a.usuarioId, { nome: 'Pão' });
    const doB = await criarProduto(pool, b.usuarioId, { nome: 'Pão' });
    await criarVenda(pool, a.usuarioId, { produto_id: doA, data: '2026-12-03', quantidade: 100 });

    const resposta = await b.agent.post('/vendas').send({ data: '2026-12-03', itens: [{ produto_id: doB, quantidade: 7 }] });

    expect(resposta.status).toBe(200);
    expect(await listarVendas(pool)).toEqual(
      [
        { produto_id: doA, data: '2026-12-03', quantidade: 100 },
        { produto_id: doB, data: '2026-12-03', quantidade: 7 },
      ].sort((x, y) => x.produto_id - y.produto_id),
    );
    const { rows } = await pool.query<{ produto_id: number; usuario_id: number }>('select produto_id, usuario_id from vendas');
    for (const venda of rows) expect(venda.usuario_id).toBe(venda.produto_id === doA ? a.usuarioId : b.usuarioId);
  });
});

describe('C17: previsões e aprovação', () => {
  test('C17 (RN11, RN15): o B não aprova a previsão do A: 404 igual a id inexistente, e a do A continua pendente', async () => {
    const doA = await criarPrevisaoDe(a.usuarioId);

    const alheia = await b.agent.patch(`/previsoes/${doA}/aprovar`);
    const inexistente = await b.agent.patch(`/previsoes/${doA + 100000}/aprovar`);

    expect(alheia.status).toBe(404);
    expect(alheia.body).toEqual({ erro: { codigo: 'nao_encontrado', mensagem: 'Previsão não encontrada.' } });
    expect(alheia.body).toEqual(inexistente.body);
    const { rows } = await pool.query<{ status: string }>('select status from previsoes where id = $1', [doA]);
    expect(rows).toEqual([{ status: 'pendente' }]);
  });

  test('C17 (RN11, RN15): o B não "reaprova" nem descobre a previsão já aprovada do A (404, não 200)', async () => {
    const { rows } = await pool.query<{ id: number }>(
      "insert into previsoes (usuario_id, semana_alvo, evento_efeito, status) values ($1, '2026-W50', 'nenhum', 'aprovado') returning id",
      [a.usuarioId],
    );
    const resposta = await b.agent.patch(`/previsoes/${rows[0]!.id}/aprovar`);
    expect(resposta.status).toBe(404);
  });

  test('C17: o dono continua aprovando a própria previsão', async () => {
    const id = await criarPrevisaoDe(a.usuarioId);
    const resposta = await a.agent.patch(`/previsoes/${id}/aprovar`);
    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({ previsao_id: id, status: 'aprovado' });
  });

  test('C17: GET /previsao/base mostra só o histórico do próprio padeiro', async () => {
    await criarHistorico(pool, a.usuarioId, { dias: 14, nomes: ['Pão do A'] });

    const doB = await b.agent.get('/previsao/base');
    const doA = await a.agent.get('/previsao/base');

    expect(doB.status).toBe(200);
    expect(doB.body).toMatchObject({ dias_com_registro: 0, historico_suficiente: false, itens: [], totais: { base: 0 } });
    expect(doA.body.itens.map((i: { produto: string }) => i.produto)).toEqual(['Pão do A']);
  });

  test('C17 (C7): o histórico do A não vale para o B: POST /previsao do B responde 422 historico_insuficiente sem chamar o LLM', async () => {
    await criarHistorico(pool, a.usuarioId, { dias: 14 });
    let criouLlm = false;
    const servidor = appComLlm(pool, () => {
      criouLlm = true;
      return criarLlmFake([]);
    });

    const resposta = await b.em(servidor).post('/previsao').send({});

    expect(resposta.status).toBe(422);
    expect(resposta.body.erro.codigo).toBe('historico_insuficiente');
    expect(criouLlm).toBe(false);
  });

  test('C17: a previsão gerada para o B nasce do B, só com produtos do B, e o A não ganha nada', async () => {
    const { produtos: doA } = await criarHistorico(pool, a.usuarioId, { dias: 14, nomes: ['Pão do A'] });
    const { produtos: doB } = await criarHistorico(pool, b.usuarioId, { dias: 14, nomes: ['Broa do B'] });
    const servidor = appComLlm(pool, () =>
      criarLlmFake([
        chamadaTool('consultar_historico', {}),
        chamadaTool('salvar_previsao', { itens: itensDePrevisao(doB, 70), confianca_geral: 'media' }),
      ]),
    );

    const resposta = await b.em(servidor).post('/previsao').send({});

    expect(resposta.status).toBe(200);
    expect(resposta.body.itens.map((i: { produto: string }) => i.produto)).toEqual(['Broa do B']);
    const { rows } = await pool.query<{ usuario_id: number }>('select usuario_id from previsoes');
    expect(rows).toEqual([{ usuario_id: b.usuarioId }]);
    expect(doA).toHaveLength(1);
    // O A não pode aprovar nem ver a previsão do B.
    expect((await a.em(servidor).patch(`/previsoes/${resposta.body.previsao_id}/aprovar`)).status).toBe(404);
  });

  test('C17: usuario_id no corpo do POST /previsao é ignorado: a previsão é do padeiro da sessão', async () => {
    const { produtos } = await criarHistorico(pool, a.usuarioId, { dias: 14 });
    const servidor = appComLlm(pool, () =>
      criarLlmFake([
        chamadaTool('consultar_historico', {}),
        chamadaTool('salvar_previsao', { itens: itensDePrevisao(produtos, 70), confianca_geral: 'media' }),
      ]),
    );

    const resposta = await a.em(servidor).post('/previsao').send({ usuario_id: b.usuarioId, evento: { efeito: 'nenhum' } });

    expect(resposta.status).toBe(200);
    const { rows } = await pool.query<{ usuario_id: number }>('select usuario_id from previsoes');
    expect(rows).toEqual([{ usuario_id: a.usuarioId }]);
  });
});
