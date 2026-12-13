import type pg from 'pg';
import { z } from 'zod';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { consultarHistoricoTool } from '../backend/agent/tools/consultar_historico';
import { DEFINICOES_LLM, TOOLS } from '../backend/agent/tools';
import { salvarPrevisaoTool } from '../backend/agent/tools/salvar_previsao';
import type { ContextoTool } from '../backend/agent/tools/tipos';
import type { Evento } from '../backend/validacao';
import { criarHistorico, HOJE, itensDePrevisao, type ProdutoDeTeste } from './helpers/agente';
import { criarApp } from '../backend/app';
import { criarPadeiroLogado, type PadeiroLogado } from './helpers/auth';
import { contarPrevisoes, limparTabelas, poolComFalha, poolDeTeste } from './helpers/banco';

// C9: argumentos de salvar_previsao que violam V1 a V6 voltam ao modelo como { erro }, sem gravar.
// Histórico montado: 2 produtos com base 70 cada (soma das bases = 140), teto de cada um = 210.

let pool: pg.Pool;
let padeiro: PadeiroLogado;
let produtos: ProdutoDeTeste[];

beforeEach(async () => {
  pool ??= poolDeTeste();
  await limparTabelas(pool);
  padeiro = await criarPadeiroLogado(criarApp(pool, { limiteAuthPor15Min: 1000 }));
  ({ produtos } = await criarHistorico(pool, padeiro.usuarioId));
});

afterAll(async () => {
  await pool?.end();
});

function contexto(evento: Evento = { efeito: 'nenhum' }, poolUsado: pg.Pool = pool): ContextoTool {
  return { pool: poolUsado, usuarioId: padeiro.usuarioId, hoje: HOJE, semanaAlvo: '2026-W50', evento, ultimaConsulta: null };
}

async function comConsulta(evento?: Evento, poolUsado?: pg.Pool): Promise<ContextoTool> {
  const ctx = contexto(evento, poolUsado);
  await consultarHistoricoTool.executar('{}', ctx);
  return ctx;
}

const args = (itens: unknown, confianca_geral: unknown = 'media') => JSON.stringify({ itens, confianca_geral });
const doisItens = (a: number, b: number) => [
  { produto_id: produtos[0]!.id, quantidade_sugerida: a, justificativa: 'ok' },
  { produto_id: produtos[1]!.id, quantidade_sugerida: b, justificativa: 'ok' },
];

async function esperarErro(ctx: ContextoTool, argumentos: string, trecho: RegExp) {
  const resultado = await salvarPrevisaoTool.executar(argumentos, ctx);
  expect(resultado).toHaveProperty('erro');
  expect((resultado as { erro: string }).erro).toMatch(trecho);
  expect(await contarPrevisoes(pool)).toEqual({ previsoes: 0, itens: 0 });
}

describe('C9: V1, existe consulta de histórico na execução', () => {
  test('C9: sem consultar_historico antes, devolve erro e não grava', async () => {
    await esperarErro(contexto(), args(itensDePrevisao(produtos, 70)), /consultar_historico/);
  });
});

describe('C9: V2, schema da entrada', () => {
  test.each([
    ['quantidade negativa', () => args(doisItens(-5, 70)), /quantidade_sugerida/],
    ['quantidade zero', () => args(doisItens(0, 70)), /maior que zero/],
    ['quantidade não inteira', () => args(doisItens(10.5, 70)), /inteiro/],
    ['quantidade como texto', () => args(doisItens('70' as unknown as number, 70)), /quantidade_sugerida/],
    ['justificativa com mais de 200 caracteres', () => args([{ ...doisItens(70, 70)[0], justificativa: 'x'.repeat(201) }, doisItens(70, 70)[1]]), /200 caracteres/],
    ['justificativa ausente', () => args([{ produto_id: produtos[0]!.id, quantidade_sugerida: 70 }, doisItens(70, 70)[1]]), /justificativa/],
    ['confiança inválida', () => args(doisItens(70, 70), 'altíssima'), /confianca_geral/],
    ['confiança ausente', () => JSON.stringify({ itens: doisItens(70, 70) }), /confianca_geral/],
    ['lista de itens vazia', () => args([]), /ao menos um item/],
    ['itens ausentes', () => JSON.stringify({ confianca_geral: 'alta' }), /itens/],
    ['JSON inválido', () => '{"itens": [', /JSON válido/],
  ])('C9: V2 %s volta ao modelo e não grava', async (_nome, argumentos, trecho) => {
    await esperarErro(await comConsulta(), argumentos(), trecho);
  });
});

describe('C18: V7, todo produto_id é do padeiro logado (roda antes da V3)', () => {
  // O padeiro B tem produtos e vendas próprios; o A (o logado) tenta gravar com um produto_id do B.
  async function produtoDeOutroPadeiro(): Promise<number> {
    const outro = await criarPadeiroLogado(criarApp(pool, { limiteAuthPor15Min: 1000 }));
    const { produtos: doOutro } = await criarHistorico(pool, outro.usuarioId, { nomes: ['Pão do outro'] });
    return doOutro[0]!.id;
  }

  test('C18: produto_id de outro padeiro volta ao modelo como erro da V7 e não grava nada', async () => {
    const alheio = await produtoDeOutroPadeiro();
    const ctx = await comConsulta();
    const itens = [doisItens(70, 70)[0], { produto_id: alheio, quantidade_sugerida: 70, justificativa: 'ok' }];

    const resultado = await salvarPrevisaoTool.executar(args(itens), ctx);

    expect(resultado).toEqual({ erro: `Estes produto_id não existem no catálogo: ${alheio}. Use só os produtos devolvidos por consultar_historico.` });
    expect(await contarPrevisoes(pool)).toEqual({ previsoes: 0, itens: 0 });
  });

  test('C18: a V7 vem antes da V3: com um item do outro padeiro e um produto próprio faltando, o erro é o da V7', async () => {
    const alheio = await produtoDeOutroPadeiro();
    const ctx = await comConsulta();

    const resultado = (await salvarPrevisaoTool.executar(
      args([{ produto_id: alheio, quantidade_sugerida: 70, justificativa: 'ok' }]),
      ctx,
    )) as { erro: string };

    expect(resultado.erro).toMatch(/não existem no catálogo/);
    expect(resultado.erro).not.toMatch(/Faltam itens|não têm venda na consulta/);
  });

  test('C18: a mensagem não revela dono: é igual para um id de outro padeiro e para um id que não existe', async () => {
    const alheio = await produtoDeOutroPadeiro();
    const inexistente = alheio + 100000;
    const ctx = await comConsulta();
    const montar = (id: number) => args([doisItens(70, 70)[0], { produto_id: id, quantidade_sugerida: 70, justificativa: 'ok' }]);

    const deOutro = ((await salvarPrevisaoTool.executar(montar(alheio), ctx)) as { erro: string }).erro;
    const faltante = ((await salvarPrevisaoTool.executar(montar(inexistente), ctx)) as { erro: string }).erro;

    expect(deOutro.replace(String(alheio), 'ID')).toBe(faltante.replace(String(inexistente), 'ID'));
    expect(deOutro).not.toMatch(/outro|padeiro|dono|pertence|usuario/i);
  });

  test.each([['2147483648'], ['99999999999'], ['9007199254740991']])(
    'C9/C18: produto_id %s (fora de int4) volta ao modelo como erro da V7, sem 503 e sem gravar',
    async (grande) => {
      const ctx = await comConsulta();
      const id = Number(grande);
      const itens = [doisItens(70, 70)[0], { produto_id: id, quantidade_sugerida: 70, justificativa: 'ok' }];

      const resultado = (await salvarPrevisaoTool.executar(args(itens), ctx)) as { erro: string };

      expect(resultado.erro).toBe(`Estes produto_id não existem no catálogo: ${id}. Use só os produtos devolvidos por consultar_historico.`);
      expect(await contarPrevisoes(pool)).toEqual({ previsoes: 0, itens: 0 });
    },
  );

  test('C9/C18: a mensagem para id fora de int4 é a mesma de um id inexistente dentro de int4', async () => {
    const ctx = await comConsulta();
    const montar = (id: number) => args([doisItens(70, 70)[0], { produto_id: id, quantidade_sugerida: 70, justificativa: 'ok' }]);
    const grande = ((await salvarPrevisaoTool.executar(montar(2147483648), ctx)) as { erro: string }).erro;
    const pequeno = ((await salvarPrevisaoTool.executar(montar(999999), ctx)) as { erro: string }).erro;
    expect(grande.replace('2147483648', 'ID')).toBe(pequeno.replace('999999', 'ID'));
  });

  test('C9/C18: id fora de int4 junto com o produto próprio válido: só o inválido é citado e nada é gravado', async () => {
    const ctx = await comConsulta();
    const itens = [...doisItens(70, 70), { produto_id: 2147483648, quantidade_sugerida: 5, justificativa: 'ok' }];
    const resultado = (await salvarPrevisaoTool.executar(args(itens), ctx)) as { erro: string };
    expect(resultado.erro).toMatch(/: 2147483648\./);
    expect(await contarPrevisoes(pool)).toEqual({ previsoes: 0, itens: 0 });
  });

  test('C18: com os produtos do próprio padeiro a V7 passa e a previsão é gravada com o dono dele', async () => {
    await produtoDeOutroPadeiro(); // a existência de dados de outro padeiro não interfere
    const resultado = await salvarPrevisaoTool.executar(args(doisItens(70, 70)), await comConsulta());
    expect(resultado).toMatchObject({ status: 'pendente' });
    const { rows } = await pool.query<{ usuario_id: number }>('select usuario_id from previsoes');
    expect(rows).toEqual([{ usuario_id: padeiro.usuarioId }]);
  });

  test('C18: consultar_historico lê só as vendas do padeiro logado', async () => {
    await produtoDeOutroPadeiro();
    const resultado = (await consultarHistoricoTool.executar('{}', contexto())) as { vendas_por_produto: { produto: string }[] };
    expect(resultado.vendas_por_produto.map((p) => p.produto).sort()).toEqual(produtos.map((p) => p.nome).sort());
  });
});

describe('C9: V3, exatamente os produtos com venda, um item para cada', () => {
  test('C9: faltando um produto, a mensagem diz qual', async () => {
    await esperarErro(await comConsulta(), args([doisItens(70, 70)[0]]), new RegExp(`Faltam itens para: ${produtos[1]!.nome}`));
  });

  test('C9: produto fora do histórico é recusado', async () => {
    const itens = [...doisItens(70, 70), { produto_id: 9999, quantidade_sugerida: 5, justificativa: 'ok' }];
    await esperarErro(await comConsulta(), args(itens), /9999/);
  });

  test('C9: produto repetido é recusado', async () => {
    const itens = [...doisItens(70, 70), { produto_id: produtos[0]!.id, quantidade_sugerida: 5, justificativa: 'ok' }];
    await esperarErro(await comConsulta(), args(itens), /mais de um item/);
  });

  test('C9: produto cadastrado sem venda no período não entra na previsão (RN6)', async () => {
    const semVenda = await pool.query<{ id: number }>("insert into produtos (usuario_id, nome, custo_unitario, preco_venda) values ($1, 'Sem venda', 1, 2) returning id", [padeiro.usuarioId]);
    const itens = [...doisItens(70, 70), { produto_id: semVenda.rows[0]!.id, quantidade_sugerida: 5, justificativa: 'ok' }];
    await esperarErro(await comConsulta(), args(itens), /não têm venda/);
  });
});

describe('C9: V4, teto de 3 × base', () => {
  test('C9: acima do teto volta ao modelo com produto, base e teto', async () => {
    await esperarErro(await comConsulta(), args(doisItens(211, 70)), /teto.*sugerido 211, base 70, teto 210/);
  });

  test('C9: exatamente no teto é aceito', async () => {
    const resultado = await salvarPrevisaoTool.executar(args(doisItens(210, 210)), await comConsulta());
    expect(resultado).toMatchObject({ status: 'pendente' });
  });
});

describe('C9: V5, sinal do efeito', () => {
  test('C9: efeito aumenta com soma abaixo da base é recusado', async () => {
    await esperarErro(await comConsulta({ efeito: 'aumenta' }), args(doisItens(60, 70)), /aumenta a demanda/);
  });

  test('C9: efeito reduz com soma acima da base é recusado', async () => {
    await esperarErro(await comConsulta({ efeito: 'reduz' }), args(doisItens(80, 70)), /reduz a demanda/);
  });

  test('C9: efeito aumenta ou reduz sem percentual aceita qualquer magnitude no sinal certo', async () => {
    expect(await salvarPrevisaoTool.executar(args(doisItens(100, 100)), await comConsulta({ efeito: 'aumenta' }))).toMatchObject({ status: 'pendente' });
    expect(await salvarPrevisaoTool.executar(args(doisItens(20, 20)), await comConsulta({ efeito: 'reduz' }))).toMatchObject({ status: 'pendente' });
  });

  test('C9: soma igual à base é aceita nos dois sentidos, porque a RN5 diz "maior ou igual" e "menor ou igual"', async () => {
    expect(await salvarPrevisaoTool.executar(args(doisItens(70, 70)), await comConsulta({ efeito: 'aumenta' }))).toMatchObject({ status: 'pendente' });
    await limparTabelas(pool);
    ({ produtos } = await criarHistorico(pool, padeiro.usuarioId));
    expect(await salvarPrevisaoTool.executar(args(doisItens(70, 70)), await comConsulta({ efeito: 'reduz' }))).toMatchObject({ status: 'pendente' });
  });

  test('C9: efeito nenhum aceita qualquer variação dentro do teto', async () => {
    expect(await salvarPrevisaoTool.executar(args(doisItens(20, 200)), await comConsulta())).toMatchObject({ status: 'pendente' });
  });
});

describe('C9: V6, variação total a ±5 pontos do percentual (RN5)', () => {
  const aumenta15: Evento = { efeito: 'aumenta', percentual: 15 };

  test('C9: aumenta 15% com soma 140 (0%) é recusado e a mensagem traz a faixa e a variação', async () => {
    await esperarErro(await comConsulta(aumenta15), args(doisItens(70, 70)), /entre \+10,0% e \+20,0%.*ficou em 0,0%/);
  });

  test('C9: aumenta 15% com 153 (+9,3%) é recusado', async () => {
    await esperarErro(await comConsulta(aumenta15), args(doisItens(80, 73)), /ficou em \+9,3%/);
  });

  test.each([
    ['limite inferior (+10%)', 154],
    ['alvo (+15%)', 161],
    ['limite superior (+20%)', 168],
  ])('C9: aumenta 15%, %s é aceito', async (_nome, soma) => {
    const ctx = await comConsulta(aumenta15);
    expect(await salvarPrevisaoTool.executar(args(doisItens(soma - 70, 70)), ctx)).toMatchObject({ status: 'pendente' });
  });

  test('C9: aumenta 15% com 169 (+20,7%) é recusado', async () => {
    await esperarErro(await comConsulta(aumenta15), args(doisItens(99, 70)), /ficou em \+20,7%/);
  });

  test('C9: o efeito pode ser distribuído de forma desigual desde que o total respeite o percentual', async () => {
    const ctx = await comConsulta(aumenta15);
    expect(await salvarPrevisaoTool.executar(args(doisItens(120, 41)), ctx)).toMatchObject({ status: 'pendente' });
  });

  test('C9: reduz 20% usa o sinal negativo (faixa −25% a −15%)', async () => {
    const reduz20: Evento = { efeito: 'reduz', percentual: 20 };
    await esperarErro(await comConsulta(reduz20), args(doisItens(70, 70)), /entre -25,0% e -15,0%/);
    await limparTabelas(pool);
    ({ produtos } = await criarHistorico(pool, padeiro.usuarioId));
    const ok = await salvarPrevisaoTool.executar(args(doisItens(56, 56)), await comConsulta(reduz20)); // −20%
    expect(ok).toMatchObject({ status: 'pendente' });
  });
});

describe('C9: gravação', () => {
  test('C9: previsão válida grava previsão e itens, com semana-alvo e evento injetados pelo código', async () => {
    const ctx = await comConsulta({ descricao: 'Páscoa', efeito: 'aumenta', percentual: 15 });
    const resultado = await salvarPrevisaoTool.executar(args(doisItens(80, 81), 'alta'), ctx);

    expect(resultado).toEqual({ previsao_id: expect.any(Number), status: 'pendente' });
    const { rows } = await pool.query('select * from previsoes');
    expect(rows).toEqual([
      expect.objectContaining({
        semana_alvo: '2026-W50',
        evento_descricao: 'Páscoa',
        evento_efeito: 'aumenta',
        evento_percentual: 15,
        confianca_geral: 'alta',
        status: 'pendente',
      }),
    ]);
    const itens = await pool.query(
      'select produto_id, base_semana, quantidade_sugerida, justificativa, custo_unitario::float as custo, preco_venda::float as preco from previsao_itens order by produto_id',
    );
    expect(itens.rows).toEqual([
      { produto_id: produtos[0]!.id, base_semana: 70, quantidade_sugerida: 80, justificativa: 'ok', custo: 0.5, preco: 1.5 },
      { produto_id: produtos[1]!.id, base_semana: 70, quantidade_sugerida: 81, justificativa: 'ok', custo: 0.5, preco: 1.5 },
    ]);
  });

  test('C9: o evento sem descrição nem percentual grava nulos', async () => {
    await salvarPrevisaoTool.executar(args(doisItens(70, 70)), await comConsulta());
    const { rows } = await pool.query('select evento_descricao, evento_efeito, evento_percentual from previsoes');
    expect(rows).toEqual([{ evento_descricao: null, evento_efeito: 'nenhum', evento_percentual: null }]);
  });

  test('C9: a validação usa a consulta mais recente da execução', async () => {
    const ctx = await comConsulta();
    // Uma segunda consulta, com janela menor, substitui a anterior; os produtos continuam os mesmos.
    await consultarHistoricoTool.executar('{"dias_retroativos": 7}', ctx);
    expect(ctx.ultimaConsulta!.vendas_por_produto).toHaveLength(2);
    expect(await salvarPrevisaoTool.executar(args(doisItens(70, 70)), ctx)).toMatchObject({ status: 'pendente' });
  });

  test('C9: falha do banco ao gravar é lançada (infraestrutura), não devolvida ao modelo, e não deixa nada', async () => {
    const instavel = poolComFalha(pool, (sql) => /insert into previsao_itens/i.test(sql));
    const ctx = await comConsulta(undefined, instavel);
    await expect(salvarPrevisaoTool.executar(args(doisItens(70, 70)), ctx)).rejects.toThrow(/falha simulada/);
    expect(await contarPrevisoes(pool)).toEqual({ previsoes: 0, itens: 0 }); // a transação foi desfeita
  });
});

describe('C9: consultar_historico', () => {
  test.each([['6'], ['61'], ['"trinta"'], ['30.5']])('C9: dias_retroativos %s volta ao modelo como erro', async (valor) => {
    const resultado = await consultarHistoricoTool.executar(`{"dias_retroativos": ${valor}}`, contexto());
    expect(resultado).toHaveProperty('erro');
  });

  test('C9: sem argumentos usa 30 dias', async () => {
    const resultado = await consultarHistoricoTool.executar('', contexto());
    expect(resultado).toMatchObject({ dias_com_registro: 14 });
  });
});

describe('infra: definição das tools enviada ao modelo', () => {
  test('infra: o agente tem só 2 tools, com nome e description da seção 6.1', () => {
    expect(TOOLS.map((t) => t.name)).toEqual(['consultar_historico', 'salvar_previsao']);
    for (const definicao of DEFINICOES_LLM) {
      expect(definicao.function.description.length).toBeGreaterThan(20);
    }
  });

  test('infra: semana_alvo e evento não são parâmetros do modelo', () => {
    const salvar = DEFINICOES_LLM.find((d) => d.function.name === 'salvar_previsao')!;
    const propriedades = Object.keys((salvar.function.parameters as { properties: object }).properties);
    expect(propriedades.sort()).toEqual(['confianca_geral', 'itens']);
    expect(JSON.stringify(salvar.function.parameters)).not.toMatch(/semana_alvo|evento/);
  });

  test('C18: nenhuma tool aceita usuario_id nos argumentos (o schema enviado ao modelo não tem o campo)', () => {
    for (const definicao of DEFINICOES_LLM) {
      expect(JSON.stringify(definicao.function.parameters)).not.toMatch(/usuario/i);
    }
    for (const tool of TOOLS) expect(JSON.stringify(z.toJSONSchema(tool.entrada, { io: 'input' }))).not.toMatch(/usuario/i);
  });

  test('infra: os parâmetros não levam o campo $schema', () => {
    for (const definicao of DEFINICOES_LLM) expect(definicao.function.parameters).not.toHaveProperty('$schema');
  });
});
