import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { poolDeTeste } from './helpers/banco';

// Confere o formato da migration 003 (docs/regras-do-produto.md seção 3, ADR 0005). Decisão do Passo 0 desta
// PR: usuario_id fica ANULÁVEL aqui; o PR de isolamento aplica "not null" depois de ligar o código.
// Não é um teste de C# (é infraestrutura de banco), mas o comportamento de backfill também foi conferido à mão,
// de propósito, com dados pré-existentes no branch TEST_DATABASE_URL antes desta migration chegar (Passo 0).

let pool: pg.Pool;

beforeEach(() => {
  pool ??= poolDeTeste();
});

afterAll(async () => {
  await pool?.end();
});

async function nulavel(coluna: string, tabela: string): Promise<string> {
  const { rows } = await pool.query<{ is_nullable: string }>(
    `select is_nullable from information_schema.columns where table_name = $1 and column_name = $2`,
    [tabela, coluna],
  );
  return rows[0]!.is_nullable;
}

describe('infra: migration 003_usuarios', () => {
  test('cria a tabela usuarios com e-mail único sem diferenciar maiúsculas', async () => {
    const { rows } = await pool.query<{ indexname: string }>(
      `select indexname from pg_indexes where tablename = 'usuarios' and indexname = 'usuarios_email_uq'`,
    );
    expect(rows).toHaveLength(1);
  });

  test('usuario_id existe e fica anulável em produtos, vendas e previsoes (não em previsao_itens)', async () => {
    expect(await nulavel('usuario_id', 'produtos')).toBe('YES');
    expect(await nulavel('usuario_id', 'vendas')).toBe('YES');
    expect(await nulavel('usuario_id', 'previsoes')).toBe('YES');
    const { rows } = await pool.query<{ total: string }>(
      `select count(*) as total from information_schema.columns where table_name = 'previsao_itens' and column_name = 'usuario_id'`,
    );
    expect(Number(rows[0]!.total)).toBe(0);
  });

  test('índice de nome de produto continua global nesta PR (a troca por padeiro é do PR de isolamento)', async () => {
    const { rows } = await pool.query<{ indexdef: string }>(
      `select indexdef from pg_indexes where indexname = 'produtos_nome_uq'`,
    );
    expect(rows[0]!.indexdef).toMatch(/lower/);
    expect(rows[0]!.indexdef).not.toMatch(/usuario_id/);
  });

  test('vendas tem a FK composta (produto_id, usuario_id) -> produtos (id, usuario_id)', async () => {
    const { rows } = await pool.query<{ total: string }>(
      `select count(*) as total from pg_constraint where conname = 'vendas_produto_usuario_fk'`,
    );
    expect(Number(rows[0]!.total)).toBe(1);
  });
});
