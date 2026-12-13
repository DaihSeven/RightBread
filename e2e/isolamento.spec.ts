import { expect, test } from '@playwright/test';
import { criarProduto, limparTabelas, limparUsuarios, poolDeTeste } from '../tests/helpers/banco';
import { entrarComoPadeiroNovo } from './helpers/auth';

const pool = poolDeTeste();

test.beforeEach(async () => {
  await limparTabelas(pool);
  await limparUsuarios(pool);
});

test.afterAll(async () => {
  await pool.end();
});

test('C17: o catálogo é de cada padeiro: a conta nova começa vazia e não vê o produto do outro', async ({ page, browser }) => {
  const { usuarioId } = await entrarComoPadeiroNovo(page);
  await criarProduto(pool, usuarioId, { nome: 'Pão do primeiro padeiro' });
  await page.goto('/');
  await expect(page.getByRole('listitem').filter({ hasText: 'Pão do primeiro padeiro' })).toBeVisible();

  // Segundo padeiro, em outro contexto do navegador (cookies próprios).
  const contexto = await browser.newContext({ baseURL: 'http://localhost:5173' });
  try {
    const segunda = await contexto.newPage();
    await entrarComoPadeiroNovo(segunda);
    await segunda.goto('/');
    await expect(segunda.getByText('Você ainda não tem produtos')).toBeVisible();
    await expect(segunda.getByText('Pão do primeiro padeiro')).toHaveCount(0);
    expect(await (await segunda.request.get('/produtos')).json()).toEqual([]);
  } finally {
    await contexto.close();
  }
});

test('C17: um id de previsão de outro padeiro responde 404, igual a um id inexistente', async ({ page, browser }) => {
  const { usuarioId } = await entrarComoPadeiroNovo(page);
  const { rows } = await pool.query<{ id: number }>(
    "insert into previsoes (usuario_id, semana_alvo, evento_efeito, confianca_geral) values ($1, '2026-W50', 'nenhum', 'media') returning id",
    [usuarioId],
  );
  const idDoPrimeiro = rows[0]!.id;

  const contexto = await browser.newContext({ baseURL: 'http://localhost:5173' });
  try {
    const segunda = await contexto.newPage();
    await entrarComoPadeiroNovo(segunda);
    const alheia = await segunda.request.patch(`/previsoes/${idDoPrimeiro}/aprovar`);
    const inexistente = await segunda.request.patch(`/previsoes/${idDoPrimeiro + 100000}/aprovar`);
    expect(alheia.status()).toBe(404);
    expect(await alheia.json()).toEqual(await inexistente.json());
  } finally {
    await contexto.close();
  }
  const { rows: depois } = await pool.query<{ status: string }>('select status from previsoes where id = $1', [idDoPrimeiro]);
  expect(depois).toEqual([{ status: 'pendente' }]);
});
