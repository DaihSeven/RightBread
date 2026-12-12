import { describe, expect, test } from 'vitest';
import { compararSenha, gerarHash, hashFalso, SENHA_MAX, SENHA_MIN } from '../backend/auth/senha';

describe('módulo de senha (scrypt, node:crypto)', () => {
  test('C14: gera um sal diferente a cada chamada, e as duas senhas continuam conferindo', async () => {
    const h1 = await gerarHash('minha-senha-123');
    const h2 = await gerarHash('minha-senha-123');
    expect(h1).not.toBe(h2);
    expect(await compararSenha('minha-senha-123', h1)).toBe(true);
    expect(await compararSenha('minha-senha-123', h2)).toBe(true);
  });

  test('C15: senha errada não confere', async () => {
    const hash = await gerarHash('senha-correta-123');
    expect(await compararSenha('senha-errada-123', hash)).toBe(false);
  });

  test('C15: hash em formato inesperado nunca lança e nunca confere (migration 003)', async () => {
    await expect(compararSenha('qualquer', 'senha-invalida-migration-003')).resolves.toBe(false);
    await expect(compararSenha('qualquer', 'scrypt:0:0:0:x:y')).resolves.toBe(false);
    await expect(compararSenha('qualquer', '')).resolves.toBe(false);
  });

  test('hashFalso() é estável no processo e nunca confere com nada (RN13: e-mail inexistente)', async () => {
    const f1 = await hashFalso();
    const f2 = await hashFalso();
    expect(f1).toBe(f2);
    expect(await compararSenha('qualquer-coisa-123', f1)).toBe(false);
  });

  test('SENHA_MIN e SENHA_MAX batem com RN13 (8 a 128)', () => {
    expect(SENHA_MIN).toBe(8);
    expect(SENHA_MAX).toBe(128);
  });
});
