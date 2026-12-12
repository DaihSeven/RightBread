import request from 'supertest';
import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { criarApp } from '../backend/app';
import { limparTabelas, limparUsuarios, poolDeTeste } from './helpers/banco';

let pool: pg.Pool;
let app: ReturnType<typeof criarApp>;

beforeEach(async () => {
  pool ??= poolDeTeste();
  // Limite folgado e explícito: o resultado não pode depender de RATE_LIMIT_AUTH_POR_15MIN do ambiente (C19 tem o seu).
  app = criarApp(pool, { limiteAuthPor15Min: 1000 });
  await limparTabelas(pool);
  await limparUsuarios(pool);
});

afterAll(async () => {
  await pool?.end();
});

describe('POST /auth/cadastro', () => {
  test('C14: cria a conta, normaliza o e-mail, inicia a sessão e nunca devolve o hash', async () => {
    const resposta = await request(app).post('/auth/cadastro').send({ email: 'Ana@Exemplo.com', senha: 'senha-valida-123' });

    expect(resposta.status).toBe(201);
    expect(resposta.body).toEqual({ usuario: { id: expect.any(Number), email: 'ana@exemplo.com' } });
    expect(JSON.stringify(resposta.body)).not.toMatch(/hash|scrypt/i);

    const cookie = (resposta.headers['set-cookie'] as unknown as string[])[0]!;
    expect(cookie).toMatch(/^sessao=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  test('C14: e-mail já cadastrado, sem diferenciar maiúsculas, responde 409 e não grava de novo', async () => {
    await request(app).post('/auth/cadastro').send({ email: 'ana@exemplo.com', senha: 'senha-valida-123' });
    const repetido = await request(app).post('/auth/cadastro').send({ email: 'ANA@EXEMPLO.COM', senha: 'outra-senha-123' });

    expect(repetido.status).toBe(409);
    expect(repetido.body.erro.codigo).toBe('email_ja_cadastrado');
    const { rows } = await pool.query<{ total: string }>('select count(*) as total from usuarios');
    expect(Number(rows[0]!.total)).toBe(1);
  });

  test('C14: e-mail com byte nulo responde 422 e nada é gravado', async () => {
    const resposta = await request(app)
      .post('/auth/cadastro')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'a\u0000@x.com', senha: 'senha-valida-123' }));
    expect(resposta.status).toBe(422);
    const { rows } = await pool.query<{ total: string }>('select count(*) as total from usuarios');
    expect(Number(rows[0]!.total)).toBe(0);
  });

  test('C14 (C8): 422 para e-mail inválido e senha fora de 8 a 128 caracteres, e nada é gravado', async () => {
    const semEmail = await request(app).post('/auth/cadastro').send({ email: 'nao-e-email', senha: 'senha-valida-123' });
    expect(semEmail.status).toBe(422);
    expect(semEmail.body.erro.campos.email).toBeDefined();

    const curta = await request(app).post('/auth/cadastro').send({ email: 'b@exemplo.com', senha: '1234567' });
    expect(curta.status).toBe(422);

    const longa = await request(app).post('/auth/cadastro').send({ email: 'c@exemplo.com', senha: 'x'.repeat(129) });
    expect(longa.status).toBe(422);

    const { rows } = await pool.query<{ total: string }>('select count(*) as total from usuarios');
    expect(Number(rows[0]!.total)).toBe(0);
  });
});
