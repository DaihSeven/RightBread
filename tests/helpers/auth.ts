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
};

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
  return { usuarioId: resposta.body.usuario.id as number, email, senha, cookie, agent };
}
