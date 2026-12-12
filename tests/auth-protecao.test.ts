import request from 'supertest';
import type pg from 'pg';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { criarApp } from '../backend/app';
import { criarPadeiroLogado } from './helpers/auth';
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

describe('GET /auth/eu (exigirLogin) e POST /auth/logout', () => {
  test('C16: sem cookie nenhum, responde 401 nao_autenticado sem devolver dado nenhum', async () => {
    const resposta = await request(app).get('/auth/eu');
    expect(resposta.status).toBe(401);
    expect(resposta.body.erro.codigo).toBe('nao_autenticado');
    expect(resposta.body.usuario).toBeUndefined();
  });

  test('C16: cookie adulterado responde 401 nao_autenticado', async () => {
    const resposta = await request(app).get('/auth/eu').set('Cookie', 'sessao=valor.adulterado.aqui');
    expect(resposta.status).toBe(401);
    expect(resposta.body.erro.codigo).toBe('nao_autenticado');
  });

  test('C16: com sessão válida, devolve o padeiro logado', async () => {
    const padeiro = await criarPadeiroLogado(app);
    const resposta = await padeiro.agent.get('/auth/eu');
    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({ usuario: { id: padeiro.usuarioId, email: padeiro.email } });
  });

  test('C16: logout apaga o cookie e uma chamada seguinte sem ele recebe 401', async () => {
    const padeiro = await criarPadeiroLogado(app);
    const logout = await padeiro.agent.post('/auth/logout');
    expect(logout.status).toBe(204);

    const depois = await padeiro.agent.get('/auth/eu');
    expect(depois.status).toBe(401);
  });

  test('C16: logout responde 204 mesmo sem sessão válida', async () => {
    const resposta = await request(app).post('/auth/logout');
    expect(resposta.status).toBe(204);
  });
});
