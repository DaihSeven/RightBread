import request from 'supertest';
import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { criarApp } from '../backend/app';
import { limparTabelas, limparUsuarios, poolDeTeste } from './helpers/banco';

let pool: pg.Pool;

beforeEach(async () => {
  pool ??= poolDeTeste();
  await limparTabelas(pool);
  await limparUsuarios(pool);
});

afterAll(async () => {
  await pool?.end();
});

describe('C19: rate limit de acesso (POST /auth/login e POST /auth/cadastro)', () => {
  test('acima do limite por IP, responde 429 limite_de_uso em português', async () => {
    const app = criarApp(pool, { limiteAuthPor15Min: 3 });
    for (let i = 0; i < 3; i += 1) {
      const resposta = await request(app).post('/auth/login').send({ email: 'x@exemplo.com', senha: 'senha-qualquer-123' });
      expect(resposta.status).toBe(401); // credenciais inválidas, mas ainda dentro do limite
    }
    const bloqueado = await request(app).post('/auth/login').send({ email: 'x@exemplo.com', senha: 'senha-qualquer-123' });
    expect(bloqueado.status).toBe(429);
    expect(bloqueado.body.erro.codigo).toBe('limite_de_uso');
    expect(bloqueado.body.erro.mensagem).toBe('Muitas tentativas. Tente de novo em alguns minutos.');
  });

  test('a contagem soma POST /auth/login e POST /auth/cadastro (mesmo IP)', async () => {
    const app = criarApp(pool, { limiteAuthPor15Min: 2 });
    const login = await request(app).post('/auth/login').send({ email: 'x@exemplo.com', senha: 'senha-qualquer-123' });
    expect(login.status).toBe(401);
    const cadastro = await request(app).post('/auth/cadastro').send({ email: 'y@exemplo.com', senha: 'senha-qualquer-123' });
    expect(cadastro.status).toBe(201);

    const terceira = await request(app).post('/auth/login').send({ email: 'x@exemplo.com', senha: 'senha-qualquer-123' });
    expect(terceira.status).toBe(429);
  });
});
