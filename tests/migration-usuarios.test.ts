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

// Confere o formato das migrations 003 e 004 (docs/regras-do-produto.md seção 3, ADR 0005). A 003 deixou usuario_id
// anulável; a 004 (isolamento) faz o backfill para a conta demo, aplica NOT NULL e troca o índice de nome por padeiro.
// Não são testes de C# (é infraestrutura de banco), exceto os de isolamento (C17), que citam o critério.

let pool: pg.Pool;

beforeEach(() => {
  pool ??= poolDeTeste();
});

afterAll(async () => {
  await pool?.end();
});

describe('infra: migrations 003_usuarios e 004_isolamento (estado final do schema public)', () => {
  test('cria a tabela usuarios com e-mail único sem diferenciar maiúsculas', async () => {
    const { rows } = await pool.query<{ indexname: string }>(
      `select indexname from pg_indexes where tablename = 'usuarios' and indexname = 'usuarios_email_uq'`,
    );
    expect(rows).toHaveLength(1);
  });

  test('usuario_id existe em produtos, vendas e previsoes (não em previsao_itens); o NOT NULL é da 004', async () => {
    for (const tabela of ['produtos', 'vendas', 'previsoes']) {
      const { rows } = await pool.query<{ total: string }>(
        `select count(*) as total from information_schema.columns where table_name = $1 and column_name = 'usuario_id'`,
        [tabela],
      );
      expect(Number(rows[0]!.total)).toBe(1);
    }
    const { rows } = await pool.query<{ total: string }>(
      `select count(*) as total from information_schema.columns where table_name = 'previsao_itens' and column_name = 'usuario_id'`,
    );
    expect(Number(rows[0]!.total)).toBe(0);
  });

  test('o índice de nome de produto é único por padeiro: (usuario_id, lower(nome))', async () => {
    const { rows } = await pool.query<{ indexdef: string }>(`select indexdef from pg_indexes where indexname = 'produtos_nome_uq'`);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.indexdef).toMatch(/UNIQUE INDEX produtos_nome_uq ON .*produtos USING btree \(usuario_id, lower\(nome\)\)/);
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
  // O search_path vale por CONEXÃO. Com uma conexão só, se o pg a recriar (queda, release com erro), a nova voltaria a
  // "public" e as consultas passariam a ver as tabelas reais. Por isso o ajuste roda em toda conexão que o pool abrir,
  // antes de qualquer consulta (as consultas do pg são enfileiradas em ordem). O pool também serve o app do supertest.
  unico.on('connect', (conexao) => void conexao.query(`set search_path to ${schema}`).catch(() => undefined));
  await unico.query('select 1');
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

  test('infra: com dados pré-existentes (de antes da 003), o backfill atribui tudo à conta demo', async () => {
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
      // Conta só a linha do e-mail demo: não depende de outras linhas de usuarios que a conexão enxergue.
      const { rows } = await banco.pool.query<{ total: string }>(
        'select count(*) as total from usuarios where lower(email) = lower($1)',
        [DEMO_EMAIL],
      );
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

describe('infra: migration 004_isolamento', () => {
  async function bancoAte003(): Promise<BancoNovo> {
    const banco = await criarBancoNovo();
    await aplicarMigracoes(banco.pool, { ate: '003_usuarios.sql' });
    return banco;
  }
  const aplicar004 = (p: pg.Pool) => aplicarMigracoes(p, { de: '004_isolamento.sql' });

  test('infra: backfill da 004: produto, venda, previsão e item sem dono (criados depois da 003) vão para a conta demo', async () => {
    const banco = await bancoAte003();
    try {
      const demo = (await usuarioDemo(banco.pool))[0]!;
      // Depois da 003 e antes da 004 o código ainda não preenchia o dono: as linhas ficam com usuario_id nulo.
      const { rows: produto } = await banco.pool.query<{ id: number }>(
        `insert into produtos (nome, custo_unitario, preco_venda) values ('Pão francês', 0.5, 1) returning id`,
      );
      await banco.pool.query(`insert into vendas (produto_id, data, quantidade) values ($1, current_date, 3)`, [produto[0]!.id]);
      const { rows: previsao } = await banco.pool.query<{ id: number }>(
        `insert into previsoes (semana_alvo, evento_efeito) values ('2026-W50', 'nenhum') returning id`,
      );
      await banco.pool.query(
        `insert into previsao_itens (previsao_id, produto_id, base_semana, quantidade_sugerida, custo_unitario, preco_venda)
         values ($1, $2, 10, 12, 0.5, 1)`,
        [previsao[0]!.id, produto[0]!.id],
      );
      const semDono = `(select count(*) from produtos where usuario_id is null) + (select count(*) from vendas where usuario_id is null)
                       + (select count(*) from previsoes where usuario_id is null)`;
      const { rows: antes } = await banco.pool.query<{ sem_dono: string }>(`select ${semDono} as sem_dono`);
      expect(antes[0]!.sem_dono).toBe('3');

      await aplicar004(banco.pool);

      const { rows } = await banco.pool.query<Record<string, string>>(
        `select (select count(*) from produtos where usuario_id = $1) as produtos,
                (select count(*) from vendas where usuario_id = $1) as vendas,
                (select count(*) from previsoes where usuario_id = $1) as previsoes,
                (select count(*) from previsao_itens) as itens,
                ${semDono} as sem_dono`,
        [demo.id],
      );
      expect(rows[0]).toEqual({ produtos: '1', vendas: '1', previsoes: '1', itens: '1', sem_dono: '0' });
      // O item continua ligado a um produto e a uma previsão da mesma conta.
      const { rows: coerentes } = await banco.pool.query<{ total: string }>(
        `select count(*) as total from previsao_itens i
           join previsoes pr on pr.id = i.previsao_id
           join produtos p on p.id = i.produto_id and p.usuario_id = pr.usuario_id`,
      );
      expect(coerentes[0]!.total).toBe('1');
    } finally {
      await banco.encerrar();
    }
  });

  test('infra: a 004 não mexe em linhas que já têm dono', async () => {
    const banco = await bancoAte003();
    try {
      const { rows: outro } = await banco.pool.query<{ id: number }>(
        `insert into usuarios (email, senha_hash) values ('outro@exemplo.com', 'x') returning id`,
      );
      await banco.pool.query(`insert into produtos (usuario_id, nome, custo_unitario, preco_venda) values ($1, 'Do outro', 1, 2)`, [outro[0]!.id]);
      await aplicar004(banco.pool);
      const { rows } = await banco.pool.query<{ usuario_id: number }>('select usuario_id from produtos');
      expect(rows).toEqual([{ usuario_id: outro[0]!.id }]);
    } finally {
      await banco.encerrar();
    }
  });

  test('infra: se a conta demo foi apagada à mão, a 004 a reserva de novo e atribui as linhas a ela', async () => {
    const banco = await bancoAte003();
    try {
      await banco.pool.query(`insert into produtos (nome, custo_unitario, preco_venda) values ('Órfão', 1, 2)`);
      await banco.pool.query('delete from usuarios');
      await aplicar004(banco.pool);
      const demo = await usuarioDemo(banco.pool);
      expect(demo).toHaveLength(1);
      expect(await compararSenha('qualquer-senha-123', demo[0]!.senha_hash)).toBe(false);
      const { rows } = await banco.pool.query<{ usuario_id: number }>('select usuario_id from produtos');
      expect(rows).toEqual([{ usuario_id: demo[0]!.id }]);
    } finally {
      await banco.encerrar();
    }
  });

  test('infra: depois da 004, usuario_id é NOT NULL em produtos, vendas e previsoes', async () => {
    const banco = await criarBancoNovo();
    try {
      await aplicarMigracoes(banco.pool);
      const { rows } = await banco.pool.query<{ table_name: string; is_nullable: string }>(
        `select table_name, is_nullable from information_schema.columns
          where table_schema = current_schema() and column_name = 'usuario_id' order by table_name`,
      );
      expect(rows).toEqual([
        { table_name: 'previsoes', is_nullable: 'NO' },
        { table_name: 'produtos', is_nullable: 'NO' },
        { table_name: 'vendas', is_nullable: 'NO' },
      ]);
      await expect(
        banco.pool.query(`insert into produtos (nome, custo_unitario, preco_venda) values ('Sem dono', 1, 2)`),
      ).rejects.toMatchObject({ code: '23502' });
    } finally {
      await banco.encerrar();
    }
  });

  test('C17: depois da 004, o nome é único por padeiro (sem diferenciar maiúsculas) e repetido entre padeiros é permitido', async () => {
    const banco = await criarBancoNovo();
    try {
      await aplicarMigracoes(banco.pool);
      const { rows } = await banco.pool.query<{ id: number }>(
        `insert into usuarios (email, senha_hash) values ('a@exemplo.com', 'x'), ('b@exemplo.com', 'x') returning id`,
      );
      const [a, b] = [rows[0]!.id, rows[1]!.id];
      const inserir = (dono: number, nome: string) =>
        banco.pool.query(`insert into produtos (usuario_id, nome, custo_unitario, preco_venda) values ($1, $2, 1, 2)`, [dono, nome]);

      // ASCII de propósito: lower() de letras acentuadas depende da collation do banco; a regra do índice é a mesma.
      await inserir(a, 'Pao Frances');
      await inserir(b, 'Pao Frances'); // outro padeiro: permitido
      await expect(inserir(a, 'Pao Frances')).rejects.toMatchObject({ code: '23505', constraint: 'produtos_nome_uq' });
      await expect(inserir(a, 'PAO FRANCES')).rejects.toMatchObject({ code: '23505', constraint: 'produtos_nome_uq' });
    } finally {
      await banco.encerrar();
    }
  });

  test('C17: a FK composta continua barrando venda de um padeiro em produto de outro', async () => {
    const banco = await criarBancoNovo();
    try {
      await aplicarMigracoes(banco.pool);
      const { rows } = await banco.pool.query<{ id: number }>(
        `insert into usuarios (email, senha_hash) values ('a@exemplo.com', 'x'), ('b@exemplo.com', 'x') returning id`,
      );
      const { rows: produto } = await banco.pool.query<{ id: number }>(
        `insert into produtos (usuario_id, nome, custo_unitario, preco_venda) values ($1, 'Pão', 1, 2) returning id`,
        [rows[0]!.id],
      );
      await expect(
        banco.pool.query(`insert into vendas (usuario_id, produto_id, data, quantidade) values ($1, $2, current_date, 1)`, [rows[1]!.id, produto[0]!.id]),
      ).rejects.toMatchObject({ code: '23503' });
    } finally {
      await banco.encerrar();
    }
  });
});
