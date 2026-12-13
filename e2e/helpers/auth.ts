import { randomUUID } from 'node:crypto';
import type { APIRequestContext, Page } from '@playwright/test';

// Senha fixa de teste (não é segredo): os padeiros do e2e existem só no banco de teste.
export const SENHA_DE_TESTE = 'senha-de-teste-123';

export function emailUnico(): string {
  return `padeiro-${randomUUID()}@teste.com`;
}

// Cria uma conta por POST /auth/cadastro num contexto de requisição (o da página, para que o cookie de sessão
// fique no navegador, ou o fixture `request`, que tem cookies próprios e não loga a página).
export async function cadastrarPadeiro(
  requisicao: APIRequestContext,
  email = emailUnico(),
  senha = SENHA_DE_TESTE,
): Promise<{ email: string; senha: string; usuarioId: number }> {
  const resposta = await requisicao.post('/auth/cadastro', { data: { email, senha } });
  if (resposta.status() !== 201) {
    throw new Error(`Falha ao criar o padeiro de teste: ${resposta.status()}`);
  }
  // O id serve aos specs que gravam dados direto no banco (todo dado de negócio tem dono, RN15).
  const { usuario } = (await resposta.json()) as { usuario: { id: number } };
  return { email, senha, usuarioId: usuario.id };
}

// Helper "padeiro logado" (seção 9.1): cria um padeiro novo e deixa o cookie de sessão no contexto do navegador.
// Chame antes do page.goto.
export async function entrarComoPadeiroNovo(page: Page): Promise<{ email: string; senha: string; usuarioId: number }> {
  return cadastrarPadeiro(page.request);
}
