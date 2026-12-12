import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

// Senha (RN13, ADR 0005): scrypt do node:crypto, sem dependência nova. Sal aleatório por senha,
// parâmetros e sal guardados na própria string do hash, comparação em tempo constante.

const scrypt = promisify(scryptCallback) as (
  senha: string,
  sal: Buffer,
  tamanho: number,
  opcoes: { N: number; r: number; p: number },
) => Promise<Buffer>;

const N = 16384;
const R = 8;
const P = 1;
const TAMANHO_SAL = 16;
const TAMANHO_CHAVE = 64;
const PREFIXO = 'scrypt';

export const SENHA_MIN = 8;
export const SENHA_MAX = 128;

export async function gerarHash(senha: string): Promise<string> {
  const sal = randomBytes(TAMANHO_SAL);
  const chave = await scrypt(senha, sal, TAMANHO_CHAVE, { N, r: R, p: P });
  return [PREFIXO, N, R, P, sal.toString('base64'), chave.toString('base64')].join(':');
}

// Nunca lança: hash em formato inesperado (ex.: o valor inválido da migration 003) só faz a senha não conferir.
export async function compararSenha(senha: string, hash: string): Promise<boolean> {
  const partes = hash.split(':');
  if (partes.length !== 6 || partes[0] !== PREFIXO) return false;
  const [, nTexto, rTexto, pTexto, salBase64, chaveBase64] = partes;
  const n = Number(nTexto);
  const r = Number(rTexto);
  const p = Number(pTexto);
  if (!Number.isInteger(n) || !Number.isInteger(r) || !Number.isInteger(p) || n < 2 || r < 1 || p < 1) return false;

  try {
    const sal = Buffer.from(salBase64!, 'base64');
    const chaveEsperada = Buffer.from(chaveBase64!, 'base64');
    const chaveCalculada = await scrypt(senha, sal, chaveEsperada.length, { N: n, r, p });
    return chaveCalculada.length === chaveEsperada.length && timingSafeEqual(chaveCalculada, chaveEsperada);
  } catch {
    return false;
  }
}

// Hash de um valor fixo interno (nunca uma senha real), usado no login quando o e-mail não existe,
// para o servidor gastar o mesmo tempo de conferência de um hash e a resposta não revelar qual caso é (RN13).
let promessaHashFalso: Promise<string> | undefined;
export function hashFalso(): Promise<string> {
  promessaHashFalso ??= gerarHash('conferencia-de-tempo-constante-nao-e-uma-senha-real');
  return promessaHashFalso;
}
