import { expect, test } from '@playwright/test';
import { criarProduto, limparTabelas, limparUsuarios, poolDeTeste } from '../tests/helpers/banco';
import { entrarComoPadeiroNovo } from './helpers/auth';

const pool = poolDeTeste();
let usuarioId: number;

test.beforeEach(async ({ page }) => {
  await limparTabelas(pool);
  await limparUsuarios(pool);
  ({ usuarioId } = await entrarComoPadeiroNovo(page));
});

test.afterAll(async () => {
  await pool.end();
});

test('C1: cadastra o produto e o exibe na lista com seus valores', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Você ainda não tem produtos')).toBeVisible();

  await page.getByLabel('Nome').fill('Bolo de cenoura');
  await page.getByLabel('Custo unitário (R$)').fill('5,5');
  await page.getByLabel('Preço de venda (R$)').fill('1234,56');
  await page.getByRole('button', { name: 'Cadastrar' }).click();

  const item = page.getByRole('listitem').filter({ hasText: 'Bolo de cenoura' });
  await expect(item).toBeVisible();
  await expect(item.getByText(/^Custo:\sR\$\s5,50$/)).toBeVisible();
  await expect(item.getByText(/^Preço:\sR\$\s1\.234,56$/)).toBeVisible();
  await expect(page.getByText('Você ainda não tem produtos')).toBeHidden();
  await expect(page.getByLabel('Nome')).toHaveValue('');
});

test('C1: o produto cadastrado continua na lista depois de recarregar a página', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Nome').fill('Pão de queijo');
  await page.getByLabel('Custo unitário (R$)').fill('1,2');
  await page.getByLabel('Preço de venda (R$)').fill('3,5');
  await page.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Pão de queijo' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('listitem').filter({ hasText: 'Pão de queijo' })).toBeVisible();
});

test('C8: erros de validação aparecem junto de cada campo e nada é gravado', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Cadastrar' }).click();

  await expect(page.getByText('Informe o nome do produto.')).toBeVisible();
  await expect(page.getByText('Informe um valor válido, como 3,50.')).toBeVisible();
  await expect(page.getByText('Informe um valor válido, como 7,00.')).toBeVisible();
  await expect(page.getByLabel('Nome')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('listitem')).toHaveCount(0);
});

test('C8: nome repetido (outra caixa) mostra o erro do servidor junto do campo Nome', async ({ page }) => {
  await criarProduto(pool, usuarioId, { nome: 'Pão francês' });
  await page.goto('/');
  await expect(page.getByRole('listitem').filter({ hasText: 'Pão francês' })).toBeVisible();

  await page.getByLabel('Nome').fill('PÃO FRANCÊS');
  await page.getByLabel('Custo unitário (R$)').fill('0,5');
  await page.getByLabel('Preço de venda (R$)').fill('1');
  await page.getByRole('button', { name: 'Cadastrar' }).click();

  await expect(page.locator('#erro-nome')).toHaveText('Já existe um produto com esse nome.');
  await expect(page.getByRole('listitem')).toHaveCount(1); // só o produto existente (a lista não tem cabeçalho)
});

test('C1: a dica do rodapé só aparece enquanto a lista de produtos está vazia', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Dica: cadastre seu primeiro produto')).toBeVisible();

  await page.getByLabel('Nome').fill('Sonho');
  await page.getByLabel('Custo unitário (R$)').fill('1,8');
  await page.getByLabel('Preço de venda (R$)').fill('5,5');
  await page.getByRole('button', { name: 'Cadastrar' }).click();

  await expect(page.getByRole('listitem').filter({ hasText: 'Sonho' })).toBeVisible();
  await expect(page.getByText('Dica: cadastre seu primeiro produto')).toBeHidden();
});

test('C8: o ✓ aparece só nos campos cujo texto já passa nas regras do envio', async ({ page }) => {
  await page.goto('/');
  const marcas = page.locator('.campo-ok');
  await expect(marcas).toHaveCount(0);

  await page.getByLabel('Nome').fill('Sonho');
  await expect(marcas).toHaveCount(1);
  await page.getByLabel('Custo unitário (R$)').fill('abc');
  await expect(marcas).toHaveCount(1);
  await page.getByLabel('Custo unitário (R$)').fill('1,8');
  await page.getByLabel('Preço de venda (R$)').fill('10000');
  await expect(marcas).toHaveCount(2);
  await page.getByLabel('Preço de venda (R$)').fill('5,5');
  await expect(marcas).toHaveCount(3);
});
