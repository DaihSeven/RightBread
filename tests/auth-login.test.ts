import request from 'supertest';
import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { criarApp } from '../backend/app';
import { limparTabelas, limparUsuarios, poolDeTeste } from './helpers/banco';

let pool: pg.Pool;
let app: ReturnType<typeof criarApp>;

beforeEach(async () => {
  pool ??= poolDeTeste();
  app = criarApp(pool);
  await limparTabelas(pool);
  await limparUsuarios(pool);
  await request(app).post('/auth/cadastro').send({ email: 'ana@exemplo.com', senha: 'senha-correta-123' });
});

afterAll(async () => {
  await pool?.end();
});

describe('POST /auth/login', () => {
  test('C15: e-mail e senha corretos iniciam a sessão', async () => {
    const resposta = await request(app).post('/auth/login').send({ email: 'ANA@exemplo.com', senha: 'senha-correta-123' });
    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({ usuario: { id: expect.any(Number), email: 'ana@exemplo.com' } });
    expect((resposta.headers['set-cookie'] as unknown as string[])[0]).toMatch(/^sessao=/);
  });

  test('C15: senha errada responde 401 credenciais_invalidas com a mensagem genérica', async () => {
    const resposta = await request(app).post('/auth/login').send({ email: 'ana@exemplo.com', senha: 'senha-errada-123' });
    expect(resposta.status).toBe(401);
    expect(resposta.body.erro.codigo).toBe('credenciais_invalidas');
    expect(resposta.body.erro.mensagem).toBe('E-mail ou senha incorretos.');
  });

  test('C15: e-mail inexistente responde exatamente a mesma coisa que senha errada (RN13)', async () => {
    const inexistente = await request(app)
      .post('/auth/login')
      .send({ email: 'nao-existe@exemplo.com', senha: 'qualquer-coisa-123' });
    const senhaErrada = await request(app).post('/auth/login').send({ email: 'ana@exemplo.com', senha: 'senha-errada-123' });

    expect(inexistente.status).toBe(senhaErrada.status);
    expect(inexistente.body).toEqual(senhaErrada.body);
  });

  test('C15 (C8): corpo sem e-mail ou sem senha responde 422', async () => {
    const semSenha = await request(app).post('/auth/login').send({ email: 'ana@exemplo.com' });
    expect(semSenha.status).toBe(422);
    const semEmail = await request(app).post('/auth/login').send({ senha: 'senha-correta-123' });
    expect(semEmail.status).toBe(422);
  });
});
