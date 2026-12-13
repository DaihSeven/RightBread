import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { migrar } from '../backend/db/migrate';
import { DEMO_EMAIL, semear } from '../backend/db/seed';
import { dataValida, hojeSaoPaulo, somarDias } from '../backend/datas';
import { criarPadeiroLogado } from './helpers/auth';
import { criarApp } from '../backend/app';
import { contarLinhas, criarProduto, limparTabelas, lerUrlDeTeste, poolDeTeste } from './helpers/banco';

let pool: pg.Pool;

beforeEach(async () => {
  pool ??= poolDeTeste();
  await limparTabelas(pool);
});

afterAll(async () => {
  await pool?.end();
});

describe('banco de teste', () => {
  test('infra: recusa rodar se TEST_DATABASE_URL for igual a DATABASE_URL', () => {
    expect(() => lerUrlDeTeste({ TEST_DATABASE_URL: 'mesmo-valor', DATABASE_URL: 'mesmo-valor' })).toThrow(/igual/);
  });

  test('infra: recusa rodar sem TEST_DATABASE_URL', () => {
    expect(() => lerUrlDeTeste({ DATABASE_URL: 'qualquer' })).toThrow(/TEST_DATABASE_URL/);
  });

  test('infra: aceita URLs diferentes', () => {
    expect(lerUrlDeTeste({ TEST_DATABASE_URL: 'a', DATABASE_URL: 'b' })).toBe('a');
  });
});

describe('migração e seed', () => {
  test('infra: db:migrate é idempotente e registra em schema_migrations', async () => {
    expect(await migrar(pool)).toEqual([]);
    const { rows } = await pool.query<{ nome: string }>('select nome from schema_migrations order by nome');
    expect(rows.map((r) => r.nome)).toEqual(['001_catalogo-e-vendas.sql', '002_previsoes.sql', '003_usuarios.sql', '004_isolamento.sql']);
  });

  // A migration 003 sempre reserva a conta demo, mas os testes de autenticação truncam usuarios: o teste garante a conta.
  async function garantirDemo(): Promise<number> {
    const { rows } = await pool.query<{ id: number }>(
      `insert into usuarios (email, senha_hash) values ($1, 'senha-invalida-de-teste')
       on conflict (lower(email)) do update set email = usuarios.email returning id`,
      [DEMO_EMAIL],
    );
    return rows[0]!.id;
  }

  test('C17: db:seed grava 6 produtos e 45 dias de vendas com o dono na conta demo', async () => {
    const demoId = await garantirDemo();
    expect(await semear(pool, '2026-12-05')).toBe(true);
    const { rows } = await pool.query<{ dias: string; de: string; ate: string }>(
      'select count(distinct data) as dias, min(data)::text as de, max(data)::text as ate from vendas',
    );
    expect(await contarLinhas(pool)).toEqual({ produtos: 6, vendas: 6 * 45 });
    expect(rows[0]).toEqual({ dias: '45', de: '2026-10-22', ate: '2026-12-05' });
    const { rows: donos } = await pool.query<{ produtos: string; vendas: string }>(
      'select (select count(*) from produtos where usuario_id = $1) as produtos, (select count(*) from vendas where usuario_id = $1) as vendas',
      [demoId],
    );
    expect(donos[0]).toEqual({ produtos: '6', vendas: String(6 * 45) });
  });

  test('C17: db:seed não insere nada se a conta demo já tem produtos', async () => {
    const demoId = await garantirDemo();
    await criarProduto(pool, demoId, { nome: 'Já existia' });
    expect(await semear(pool, '2026-12-05')).toBe(false);
    expect(await contarLinhas(pool)).toEqual({ produtos: 1, vendas: 0 });
  });

  test('C17: a checagem do seed é por conta demo: produtos de outro padeiro não a impedem', async () => {
    const demoId = await garantirDemo();
    const app = criarApp(pool, { limiteAuthPor15Min: 1000 });
    const outro = await criarPadeiroLogado(app);
    await criarProduto(pool, outro.usuarioId, { nome: 'Do outro padeiro' });

    expect(await semear(pool, '2026-12-05')).toBe(true);

    const { rows } = await pool.query<{ usuario_id: number; total: string }>(
      'select usuario_id, count(*) as total from produtos group by usuario_id order by usuario_id',
    );
    expect(rows.map((r) => [r.usuario_id, Number(r.total)])).toEqual(
      [[demoId, 6], [outro.usuarioId, 1]].sort((a, b) => a[0]! - b[0]!),
    );
  });

  test('C17: uma conta nova nasce sem produtos, mesmo com o catálogo da demo semeado (RN15)', async () => {
    await garantirDemo();
    await semear(pool, '2026-12-05');
    const app = criarApp(pool, { limiteAuthPor15Min: 1000 });
    const novo = await criarPadeiroLogado(app);
    const lista = await novo.agent.get('/produtos');
    expect(lista.status).toBe(200);
    expect(lista.body).toEqual([]);
  });

  test('C17: sem a conta demo o seed não semeia nada (nunca grava produto sem dono)', async () => {
    await pool.query('delete from usuarios where lower(email) = lower($1)', [DEMO_EMAIL]);
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    // Com DEMO_SENHA no ambiente o seed recriaria a conta; o caso não pode depender do ambiente.
    const tinhaSenha = 'DEMO_SENHA' in process.env;
    const senhaOriginal = process.env.DEMO_SENHA;
    delete process.env.DEMO_SENHA;
    try {
      expect(await semear(pool, '2026-12-05')).toBe(false);
      expect(await contarLinhas(pool)).toEqual({ produtos: 0, vendas: 0 });
    } finally {
      if (tinhaSenha) process.env.DEMO_SENHA = senhaOriginal;
      aviso.mockRestore();
    }
  });
});

describe('datas (RN12, America/Sao_Paulo)', () => {
  test('C8: "hoje" segue São Paulo, não UTC', () => {
    // 01:00 UTC do dia 6 ainda é 22:00 do dia 5 em São Paulo (UTC-3).
    expect(hojeSaoPaulo(new Date('2026-12-06T01:00:00Z'))).toBe('2026-12-05');
    expect(hojeSaoPaulo(new Date('2026-12-06T03:00:00Z'))).toBe('2026-12-06');
  });

  test('C8: dataValida rejeita datas inexistentes e formatos errados', () => {
    expect(dataValida('2026-12-05')).toBe(true);
    expect(dataValida('2024-02-29')).toBe(true);
    for (const ruim of ['2026-02-30', '2026-13-01', '05/12/2026', '2026-1-5', '', 'ontem']) {
      expect(dataValida(ruim)).toBe(false);
    }
  });

  test('infra: somarDias atravessa mês e ano', () => {
    expect(somarDias('2026-01-02', -3)).toBe('2025-12-30');
    expect(somarDias('2026-02-27', 2)).toBe('2026-03-01');
  });
});
