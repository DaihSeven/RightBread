import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type express from 'express';

export type PadeiroLogado = {
  usuarioId: number;
  email: string;
  senha: string;
  cookie: string;
  // Agente do supertest: guarda o cookie de sessão e o reenvia nas chamadas seguintes.
  agent: ReturnType<typeof request.agent>;
  // Requisições do mesmo padeiro contra OUTRA instância do app (a sessão é um JWT sem estado no servidor, então o
  // cookie vale em qualquer app com o mesmo SESSION_SECRET): serve aos testes que montam o app com um LLM próprio.
  em(outroApp: express.Express): ReturnType<typeof sessaoEm>;
};

function sessaoEm(app: express.Express, cookie: string) {
  const par = cookie.split(';')[0]!;
  return {
    get: (url: string) => request(app).get(url).set('Cookie', par),
    post: (url: string) => request(app).post(url).set('Cookie', par),
    patch: (url: string) => request(app).patch(url).set('Cookie', par),
  };
}

// Helper único (seção 9.1): cria um padeiro novo por teste via POST /auth/cadastro e devolve a sessão.
// Reaproveitado pelo e2e (que usa o estado de sessão do Playwright em vez do agent do supertest).
export async function criarPadeiroLogado(app: express.Express, senha = 'senha-de-teste-123'): Promise<PadeiroLogado> {
  const email = `padeiro-${randomUUID()}@teste.com`;
  const agent = request.agent(app);
  const resposta = await agent.post('/auth/cadastro').send({ email, senha });
  if (resposta.status !== 201) {
    throw new Error(`Falha ao criar o padeiro de teste: ${resposta.status} ${JSON.stringify(resposta.body)}`);
  }
  const cookie = (resposta.headers['set-cookie'] as unknown as string[] | undefined)?.[0] ?? '';
  return { usuarioId: resposta.body.usuario.id as number, email, senha, cookie, agent, em: (outroApp) => sessaoEm(outroApp, cookie) };
}
