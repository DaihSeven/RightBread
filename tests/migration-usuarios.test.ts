import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { criarApp } from '../backend/app';
import { compararSenha } from '../backend/auth/senha';
import { criarPool } from '../backend/db/pool';
import { DEMO_EMAIL, garantirContaDemo } from '../backend/db/seed';
import { lerUrlDeTeste, poolDeTeste } from './helpers/banco';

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

// Banco "novo" de verdade: um schema descartável dentro do banco de teste, com as migrações aplicadas do zero.
// Nada do schema public é tocado (limparUsuarios, dos testes de auth, apaga a conta demo de public.usuarios,
// por isso a reserva não pode ser conferida lá).
//
// O banco de teste é um pooler do Neon: ele recusa "options=-c search_path" na conexão e MANTÉM o search_path
// da sessão na conexão do servidor depois que o cliente sai. Por isso o pool tem UMA conexão que nunca expira,
// o search_path é definido nela e SEMPRE devolvido a "public" antes de encerrar; senão o schema apagado ficaria
// no caminho de busca de qualquer teste seguinte e quebraria o banco de teste inteiro.
const PASTA_MIGRACOES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'backend', 'db', 'migrations');

// Aplica as migrações com nome em [de, ate] (ambos opcionais), em ordem.
async function aplicarMigracoes(pool: pg.Pool, faixa: { de?: string; ate?: string } = {}): Promise<void> {
  const arquivos = (await readdir(PASTA_MIGRACOES)).filter((f) => f.endsWith('.sql')).sort();
  for (const arquivo of arquivos) {
    if (faixa.de && arquivo < faixa.de) continue;
    if (faixa.ate && arquivo > faixa.ate) break;
    await pool.query(await readFile(path.join(PASTA_MIGRACOES, arquivo), 'utf-8'));
  }
}

type BancoNovo = { pool: pg.Pool; encerrar: () => Promise<void> };

async function criarBancoNovo(): Promise<BancoNovo> {
  const schema = `migration_teste_${randomUUID().replaceAll('-', '')}`;
  await pool.query(`create schema ${schema}`);
  const unico = criarPool(lerUrlDeTeste(), { max: 1, idleTimeoutMillis: 0 });
  unico.on('error', () => undefined);
  await unico.query(`set search_path to ${schema}`);
  return {
    pool: unico,
    encerrar: async () => {
      try {
        await unico.query('set search_path to public');
      } finally {
        await unico.end();
        await pool.query(`drop schema ${schema} cascade`);
      }
    },
  };
}

async function usuarioDemo(p: pg.Pool): Promise<{ id: number; senha_hash: string }[]> {
  const { rows } = await p.query<{ id: number; senha_hash: string }>(
    'select id, senha_hash from usuarios where lower(email) = lower($1)',
    [DEMO_EMAIL],
  );
  return rows;
}

describe('infra: migration 003_usuarios reserva a conta demo', () => {
  test('infra: num banco novo a migration cria a linha demo, com hash que nunca confere', async () => {
    const banco = await criarBancoNovo();
    try {
      await aplicarMigracoes(banco.pool);
      const demo = await usuarioDemo(banco.pool);
      expect(demo).toHaveLength(1);
      expect(await compararSenha('qualquer-senha-123', demo[0]!.senha_hash)).toBe(false);
      expect(await compararSenha(demo[0]!.senha_hash, demo[0]!.senha_hash)).toBe(false);
    } finally {
      await banco.encerrar();
    }
  });

  test('infra: com dados pré-existentes, o backfill atribui tudo à conta demo', async () => {
    const banco = await criarBancoNovo();
    try {
      await aplicarMigracoes(banco.pool, { ate: '002_previsoes.sql' });
      await banco.pool.query(`insert into produtos (nome, custo_unitario, preco_venda) values ('Pão francês', 0.5, 1)`);
      await banco.pool.query(`insert into vendas (produto_id, data, quantidade) select id, current_date, 3 from produtos`);
      await aplicarMigracoes(banco.pool, { de: '003_usuarios.sql' });

      const demo = await usuarioDemo(banco.pool);
      expect(demo).toHaveLength(1);
      const { rows } = await banco.pool.query<{ produtos: string; vendas: string; sem_dono: string }>(
        `select (select count(*) from produtos where usuario_id = $1) as produtos,
                (select count(*) from vendas where usuario_id = $1) as vendas,
                (select count(*) from produtos where usuario_id is null) as sem_dono`,
        [demo[0]!.id],
      );
      expect(rows[0]).toEqual({ produtos: '1', vendas: '1', sem_dono: '0' });
    } finally {
      await banco.encerrar();
    }
  });

  test('C14: POST /auth/cadastro com o e-mail demo (e com variação de maiúsculas) responde 409 email_ja_cadastrado', async () => {
    const banco = await criarBancoNovo();
    try {
      await aplicarMigracoes(banco.pool);
      const app = criarApp(banco.pool, { limiteAuthPor15Min: 1000 });
      for (const email of [DEMO_EMAIL, DEMO_EMAIL.toUpperCase(), 'Demo@PaoCerto.app.br']) {
        const resposta = await request(app).post('/auth/cadastro').send({ email, senha: 'senha-valida-123' });
        expect(resposta.status).toBe(409);
        expect(resposta.body.erro.codigo).toBe('email_ja_cadastrado');
      }
      const { rows } = await banco.pool.query<{ total: string }>('select count(*) as total from usuarios');
      expect(Number(rows[0]!.total)).toBe(1);
    } finally {
      await banco.encerrar();
    }
  });

  test('infra: o seed com DEMO_SENHA válida troca o hash da conta demo, mantendo o id', async () => {
    const banco = await criarBancoNovo();
    try {
      await aplicarMigracoes(banco.pool);
      const antes = (await usuarioDemo(banco.pool))[0]!;

      await garantirContaDemo(banco.pool, { DEMO_SENHA: 'senha-de-demonstracao-123' });

      const depois = await usuarioDemo(banco.pool);
      expect(depois).toHaveLength(1);
      expect(depois[0]!.id).toBe(antes.id);
      expect(depois[0]!.senha_hash).not.toBe(antes.senha_hash);
      expect(await compararSenha('senha-de-demonstracao-123', depois[0]!.senha_hash)).toBe(true);
    } finally {
      await banco.encerrar();
    }
  });

  test('infra: o seed grava a senha com espaços nas pontas como veio, e ela permite login', async () => {
    const banco = await criarBancoNovo();
    try {
      await aplicarMigracoes(banco.pool);
      const senha = '  senha com espacos 123  ';
      await garantirContaDemo(banco.pool, { DEMO_SENHA: senha });

      const demo = (await usuarioDemo(banco.pool))[0]!;
      expect(await compararSenha(senha, demo.senha_hash)).toBe(true);
      expect(await compararSenha(senha.trim(), demo.senha_hash)).toBe(false);

      const login = await request(criarApp(banco.pool, { limiteAuthPor15Min: 1000 })).post('/auth/login').send({ email: DEMO_EMAIL, senha });
      expect(login.status).toBe(200);
    } finally {
      await banco.encerrar();
    }
  });

  test('infra: o seed com DEMO_SENHA fora de 8 a 128 caracteres não lança, não altera o hash e avisa sem citar o valor', async () => {
    const banco = await criarBancoNovo();
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      await aplicarMigracoes(banco.pool);
      const antes = await usuarioDemo(banco.pool);

      for (const senha of ['1234567', 'x'.repeat(129)]) {
        await expect(garantirContaDemo(banco.pool, { DEMO_SENHA: senha })).resolves.toBeUndefined();
      }

      expect(await usuarioDemo(banco.pool)).toEqual(antes);
      expect(aviso).toHaveBeenCalledTimes(2);
      for (const [mensagem] of aviso.mock.calls) {
        expect(String(mensagem)).toMatch(/DEMO_SENHA/);
        expect(String(mensagem)).not.toContain('1234567');
        expect(String(mensagem)).not.toContain('xxxxxxxx');
      }
    } finally {
      aviso.mockRestore();
      await banco.encerrar();
    }
  });

  test('infra: o seed com DEMO_SENHA ausente, vazia ou só de espaços não altera nada', async () => {
    const banco = await criarBancoNovo();
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      await aplicarMigracoes(banco.pool);
      const antes = await usuarioDemo(banco.pool);

      await garantirContaDemo(banco.pool, {});
      await garantirContaDemo(banco.pool, { DEMO_SENHA: '' });
      await garantirContaDemo(banco.pool, { DEMO_SENHA: '   ' });

      expect(await usuarioDemo(banco.pool)).toEqual(antes);
      expect(aviso).not.toHaveBeenCalled();
    } finally {
      aviso.mockRestore();
      await banco.encerrar();
    }
  });
});
