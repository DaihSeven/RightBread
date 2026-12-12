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

  test('C15: senha de 7 caracteres e e-mail malformado respondem 401 com a mesma mensagem da senha errada', async () => {
    const referencia = await request(app).post('/auth/login').send({ email: 'ana@exemplo.com', senha: 'senha-errada-123' });
    const curta = await request(app).post('/auth/login').send({ email: 'ana@exemplo.com', senha: '1234567' });
    const malformado = await request(app).post('/auth/login').send({ email: 'isto-nao-e-email', senha: 'senha-correta-123' });
    const longa = await request(app).post('/auth/login').send({ email: 'ana@exemplo.com', senha: 'x'.repeat(129) });

    for (const resposta of [curta, malformado, longa]) {
      expect(resposta.status).toBe(401);
      expect(resposta.body).toEqual(referencia.body);
    }
    expect(referencia.body.erro.mensagem).toBe('E-mail ou senha incorretos.');
  });

  test('C15: byte nulo no e-mail responde 401 com a mesma mensagem, nunca 503 nem 500', async () => {
    const referencia = await request(app).post('/auth/login').send({ email: 'ana@exemplo.com', senha: 'senha-errada-123' });
    const comNul = await request(app)
      .post('/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'a\u0000@x.com', senha: 'senha-correta-123' }));
    const senhaComNul = await request(app)
      .post('/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'ana@exemplo.com', senha: 'senha\u0000correta' }));

    for (const resposta of [comNul, senhaComNul]) {
      expect(resposta.status).toBe(401);
      expect(resposta.body).toEqual(referencia.body);
    }
  });

  test('C15: campo ausente ou não textual responde 422 validacao', async () => {
    const corpos = [
      { email: 'ana@exemplo.com' },
      { senha: 'senha-correta-123' },
      { email: 123, senha: 'senha-correta-123' },
      { email: 'ana@exemplo.com', senha: 12345678 },
      { email: null, senha: null },
    ];
    for (const corpo of corpos) {
      const resposta = await request(app).post('/auth/login').send(corpo);
      expect(resposta.status).toBe(422);
      expect(resposta.body.erro.codigo).toBe('validacao');
    }
  });

  test('C15 (C8): corpo sem e-mail ou sem senha responde 422', async () => {
    const semSenha = await request(app).post('/auth/login').send({ email: 'ana@exemplo.com' });
    expect(semSenha.status).toBe(422);
    const semEmail = await request(app).post('/auth/login').send({ senha: 'senha-correta-123' });
    expect(semEmail.status).toBe(422);
  });
});
