import type { Request } from 'express';
import { describe, expect, test, vi } from 'vitest';
import { criarToken, lerCookie, lerSegredo, validarConfiguracaoSessao, verificarToken } from '../backend/auth/sessao';

const SEGREDO = 'a'.repeat(32);
const env = (sobrepor: Partial<NodeJS.ProcessEnv> = {}): NodeJS.ProcessEnv =>
  ({ SESSION_SECRET: SEGREDO, ...sobrepor }) as NodeJS.ProcessEnv;

describe('módulo de sessão (JWT HS256, node:crypto)', () => {
  test('C16: token válido verifica e devolve o usuarioId', () => {
    const token = criarToken(7, env());
    expect(verificarToken(token, env())).toEqual({ usuarioId: 7 });
  });

  test('C16: token adulterado (assinatura trocada) não verifica', () => {
    const token = criarToken(7, env());
    const [cabecalho, corpo, assinatura] = token.split('.');
    const adulterado = `${cabecalho}.${corpo}.${assinatura!.slice(0, -1)}${assinatura!.at(-1) === 'A' ? 'B' : 'A'}`;
    expect(verificarToken(adulterado, env())).toBeNull();
  });

  test('C16: token expirado não verifica', () => {
    vi.useFakeTimers();
    try {
      const token = criarToken(7, env({ SESSION_DIAS: '1' }));
      vi.advanceTimersByTime(2 * 24 * 60 * 60 * 1000);
      expect(verificarToken(token, env({ SESSION_DIAS: '1' }))).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  test('C16: expira no segundo exato do exp (agora >= exp) e ainda vale um segundo antes', () => {
    vi.useFakeTimers();
    try {
      const inicio = Date.UTC(2026, 0, 1, 12, 0, 0);
      vi.setSystemTime(inicio);
      const token = criarToken(7, env({ SESSION_DIAS: '1' }));
      const exp = inicio + 24 * 60 * 60 * 1000;

      vi.setSystemTime(exp - 1000);
      expect(verificarToken(token, env({ SESSION_DIAS: '1' }))).toEqual({ usuarioId: 7 });
      vi.setSystemTime(exp);
      expect(verificarToken(token, env({ SESSION_DIAS: '1' }))).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  test('C16: token malformado (sem 3 partes, texto solto ou vazio) não verifica e não lança', () => {
    expect(verificarToken('qualquer.coisa', env())).toBeNull();
    expect(verificarToken('qualquer', env())).toBeNull();
    expect(verificarToken('', env())).toBeNull();
  });

  test('C16: trocar o segredo invalida tokens emitidos com o segredo anterior', () => {
    const token = criarToken(7, env());
    expect(verificarToken(token, env({ SESSION_SECRET: 'b'.repeat(32) }))).toBeNull();
  });

  test('infra: SESSION_SECRET ausente ou curta falha ao montar a configuração (nunca só no primeiro login)', () => {
    expect(() => validarConfiguracaoSessao({} as NodeJS.ProcessEnv)).toThrow();
    expect(() => validarConfiguracaoSessao({ SESSION_SECRET: 'curta' } as NodeJS.ProcessEnv)).toThrow();
    expect(() => validarConfiguracaoSessao(env())).not.toThrow();
  });

  test('infra: a mensagem de erro do segredo cita só o nome da variável, nunca o valor', () => {
    const valorSecreto = 'curta-mas-secreta'; // < 32 caracteres, então lerSegredo lança
    expect(valorSecreto.length).toBeLessThan(32);
    try {
      lerSegredo({ SESSION_SECRET: valorSecreto } as NodeJS.ProcessEnv);
      expect.unreachable();
    } catch (erro) {
      expect((erro as Error).message).toContain('SESSION_SECRET');
      expect((erro as Error).message).not.toContain(valorSecreto);
    }
  });

  test('infra: lerCookie lê o cookie certo entre vários e decodifica o valor', () => {
    const req = { headers: { cookie: 'outro=x; sessao=abc%20def; mais=y' } } as unknown as Request;
    expect(lerCookie(req, 'sessao')).toBe('abc def');
  });

  test('infra: lerCookie devolve undefined sem cabeçalho de cookie ou sem o nome pedido', () => {
    expect(lerCookie({ headers: {} } as unknown as Request, 'sessao')).toBeUndefined();
    expect(lerCookie({ headers: { cookie: 'outro=x' } } as unknown as Request, 'sessao')).toBeUndefined();
  });
});
