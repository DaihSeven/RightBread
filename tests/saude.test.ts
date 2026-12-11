import express from 'express';
import net from 'node:net';
import request from 'supertest';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { criarApp } from '../backend/app';
import { criarPool, TEMPO_LIMITE_CONEXAO_MS } from '../backend/db/pool';
import { rotaSaude } from '../backend/rotas/saude';
import { lerUrlDeTeste, poolComFalha, poolDeTeste } from './helpers/banco';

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

  test('infra: consulta presa além do prazo dá 503 e a conexão é descartada, sem segurar vaga do pool', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const release = vi.fn();
    const pendurado = {
      connect: async () => ({ query: () => new Promise(() => undefined), release }),
    } as unknown as pg.Pool;
    const app = express().use(rotaSaude(pendurado, 50));

    const resposta = await request(app).get('/health');

    expect(resposta.status).toBe(503);
    expect(resposta.body).toEqual({ status: 'banco_indisponivel' });
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith(true);
  });

  test('infra: conexão que só chega depois do prazo é descartada sem rodar a consulta', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const release = vi.fn();
    const query = vi.fn();
    let entregar: (cliente: unknown) => void = () => undefined;
    const fila = { connect: () => new Promise((resolver) => (entregar = resolver)) } as unknown as pg.Pool;
    const app = express().use(rotaSaude(fila, 50));

    expect((await request(app).get('/health')).status).toBe(503);
    entregar({ query, release });
    await new Promise((resolver) => setTimeout(resolver, 10));

    expect(query).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledWith(true);
  });

  test('infra: com o banco respondendo, a conexão volta ao pool normalmente', async () => {
    const release = vi.fn();
    const saudavel = { connect: async () => ({ query: async () => ({ rows: [] }), release }) } as unknown as pg.Pool;

    expect((await request(express().use(rotaSaude(saudavel, 1000))).get('/health')).status).toBe(200);
    expect(release).toHaveBeenCalledWith(false);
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
  test('infra: um banco que aceita o TCP e não responde faz a conexão falhar no prazo, e o /health dá 503', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // Servidor que aceita a conexão e nunca responde ao handshake do PostgreSQL.
    const sockets: net.Socket[] = [];
    const mudo = net.createServer((socket) => void sockets.push(socket));
    await new Promise<void>((resolver) => mudo.listen(0, '127.0.0.1', resolver));
    const url = new URL(lerUrlDeTeste());
    url.hostname = '127.0.0.1';
    url.port = String((mudo.address() as net.AddressInfo).port);
    const travado = criarPool(url.toString());

    try {
      const inicio = Date.now();
      await expect(travado.connect()).rejects.toThrow();
      const duracao = Date.now() - inicio;
      expect(duracao).toBeGreaterThanOrEqual(TEMPO_LIMITE_CONEXAO_MS - 100);
      expect(duracao).toBeLessThan(TEMPO_LIMITE_CONEXAO_MS + 3_000);

      const resposta = await request(express().use(rotaSaude(travado, TEMPO_LIMITE_CONEXAO_MS + 3_000))).get('/health');
      expect(resposta.status).toBe(503);
      expect(travado.totalCount).toBe(0); // nenhuma vaga do pool ficou presa
    } finally {
      for (const socket of sockets) socket.destroy();
      await travado.end();
      await new Promise((resolver) => mudo.close(resolver));
    }
  });

  test('infra: um erro de conexão ociosa vai para o log sem derrubar o processo nem expor a senha', async () => {
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const outro = poolDeTeste();

    // Sem listener, um 'error' emitido pelo pool seria lançado e derrubaria o processo.
    expect(() => outro.emit('error', new Error('Connection terminated unexpectedly'))).not.toThrow();
    expect(erro).toHaveBeenCalledWith('conexão ociosa do banco caiu:', 'Connection terminated unexpectedly');
    const senha = decodeURIComponent(new URL(lerUrlDeTeste()).password);
    if (senha) expect(JSON.stringify(erro.mock.calls)).not.toContain(senha);
    await outro.end();
  });
});
