import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';

// Sessão (RN14, ADR 0005): token JWT HS256 assinado à mão com node:crypto (sem dependência nova),
// cookie httpOnly/SameSite=Lax/Secure em produção. Cookie lido manualmente, sem cookie-parser:
// é o único cookie do app, e res.cookie()/res.clearCookie() do próprio Express já escrevem o Set-Cookie.

export const NOME_COOKIE = 'sessao';
const SESSION_DIAS_PADRAO = 7;
const TAMANHO_MINIMO_SEGREDO = 32;

type Payload = { usuarioId: number; iat: number; exp: number };

// SESSION_SECRET é obrigatória (seção 7.6): falha ao montar o app se ausente ou curta (validarConfiguracaoSessao).
// A mensagem cita só o nome da variável, nunca o valor.
export function lerSegredo(env: NodeJS.ProcessEnv = process.env): string {
  const valor = env.SESSION_SECRET;
  if (!valor || valor.length < TAMANHO_MINIMO_SEGREDO) {
    throw new Error(`SESSION_SECRET precisa ter pelo menos ${TAMANHO_MINIMO_SEGREDO} caracteres.`);
  }
  return valor;
}

export function validarConfiguracaoSessao(env: NodeJS.ProcessEnv = process.env): void {
  lerSegredo(env);
}

function lerDias(env: NodeJS.ProcessEnv): number {
  const valor = env.SESSION_DIAS?.trim();
  if (!valor) return SESSION_DIAS_PADRAO;
  const numero = Number(valor);
  return Number.isInteger(numero) && numero > 0 ? numero : SESSION_DIAS_PADRAO;
}

function base64url(buffer: Buffer): string {
  return buffer.toString('base64url');
}

function assinar(dados: string, segredo: string): string {
  return base64url(createHmac('sha256', segredo).update(dados).digest());
}

export function criarToken(usuarioId: number, env: NodeJS.ProcessEnv = process.env): string {
  const segredo = lerSegredo(env);
  const agora = Math.floor(Date.now() / 1000);
  const payload: Payload = { usuarioId, iat: agora, exp: agora + lerDias(env) * 86400 };
  const cabecalho = base64url(Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const corpo = base64url(Buffer.from(JSON.stringify(payload)));
  const semAssinatura = `${cabecalho}.${corpo}`;
  return `${semAssinatura}.${assinar(semAssinatura, segredo)}`;
}

// Nunca lança: token malformado, assinatura errada ou expirado só fazem a sessão não valer.
export function verificarToken(token: string, env: NodeJS.ProcessEnv = process.env): { usuarioId: number } | null {
  const partes = token.split('.');
  if (partes.length !== 3) return null;
  const [cabecalho, corpo, assinatura] = partes as [string, string, string];

  let segredo: string;
  try {
    segredo = lerSegredo(env);
  } catch {
    return null;
  }

  const esperada = Buffer.from(assinar(`${cabecalho}.${corpo}`, segredo));
  const recebida = Buffer.from(assinatura);
  if (esperada.length !== recebida.length || !timingSafeEqual(esperada, recebida)) return null;

  let payload: Payload;
  try {
    payload = JSON.parse(Buffer.from(corpo, 'base64url').toString('utf-8')) as Payload;
  } catch {
    return null;
  }
  if (typeof payload.usuarioId !== 'number' || typeof payload.exp !== 'number') return null;
  // Expira no próprio segundo exp (agora >= exp), não um segundo depois.
  if (Math.floor(Date.now() / 1000) >= payload.exp) return null;
  return { usuarioId: payload.usuarioId };
}

// Lê um cookie pelo nome, sem depender de req.cookies (que exigiria cookie-parser): só este app tem um cookie.
export function lerCookie(req: Request, nome: string): string | undefined {
  const cabecalho = req.headers.cookie;
  if (!cabecalho) return undefined;
  for (const parte of cabecalho.split(';')) {
    const indice = parte.indexOf('=');
    if (indice === -1) continue;
    const chave = parte.slice(0, indice).trim();
    if (chave !== nome) continue;
    try {
      return decodeURIComponent(parte.slice(indice + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function opcoesCookie(env: NodeJS.ProcessEnv) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: env.NODE_ENV === 'production',
    path: '/',
  };
}

export function iniciarSessao(res: Response, usuarioId: number, env: NodeJS.ProcessEnv = process.env): void {
  res.cookie(NOME_COOKIE, criarToken(usuarioId, env), { ...opcoesCookie(env), maxAge: lerDias(env) * 86400 * 1000 });
}

export function encerrarSessao(res: Response, env: NodeJS.ProcessEnv = process.env): void {
  res.clearCookie(NOME_COOKIE, opcoesCookie(env));
}
