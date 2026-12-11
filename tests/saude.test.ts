import express from 'express';
import request from 'supertest';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { criarApp } from '../backend/app';
import { criarPool } from '../backend/db/pool';
import { rotaSaude } from '../backend/rotas/saude';
import { poolComFalha, poolDeTeste } from './helpers/banco';

// GET /health (seções 7.2 e 7.5) e o listener de erro do pool. Infraestrutura, sem critério C# próprio.

let pool: pg.Pool;

beforeAll(() => {
  pool = poolDeTeste();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await pool?.end();
});

describe('GET /health', () => {
  test('infra: responde 200 { status: "ok" } quando o banco responde', async () => {
    const resposta = await request(criarApp(pool)).get('/health');

    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({ status: 'ok' });
    expect(resposta.headers['cache-control']).toBe('no-store');
  });

  test('infra: responde 503 { status: "banco_indisponivel" } quando o banco falha, sem expor detalhes', async () => {
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const semBanco = poolComFalha(pool, (sql) => sql === 'select 1');

    const resposta = await request(criarApp(semBanco)).get('/health');

    expect(resposta.status).toBe(503);
    expect(resposta.body).toEqual({ status: 'banco_indisponivel' });
    expect(erro).toHaveBeenCalledWith('health: banco indisponível:', 'falha simulada do banco');
  });

  test('infra: responde 503 quando o banco não responde dentro do tempo limite', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const pendurado = { query: () => new Promise(() => undefined) } as unknown as pg.Pool;
    const app = express().use(rotaSaude(pendurado, 50));

    const resposta = await request(app).get('/health');

    expect(resposta.status).toBe(503);
    expect(resposta.body).toEqual({ status: 'banco_indisponivel' });
  });

  test('infra: o banco volta e o /health volta a responder 200', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let fora = true;
    const app = criarApp(poolComFalha(pool, (sql) => fora && sql === 'select 1'));

    expect((await request(app).get('/health')).status).toBe(503);
    fora = false;
    expect((await request(app).get('/health')).status).toBe(200);
  });
});

describe('Pool do banco', () => {
  test('infra: um erro de conexão ociosa vai para o log sem derrubar o processo nem expor a senha', async () => {
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const outro = criarPool('postgres://usuario:senha-secreta@127.0.0.1:1/banco');

    // Sem listener, um 'error' emitido pelo pool seria lançado e derrubaria o processo.
    expect(() => outro.emit('error', new Error('Connection terminated unexpectedly'))).not.toThrow();
    expect(erro).toHaveBeenCalledWith('conexão ociosa do banco caiu:', 'Connection terminated unexpectedly');
    expect(JSON.stringify(erro.mock.calls)).not.toContain('senha-secreta');
    await outro.end();
  });
});
