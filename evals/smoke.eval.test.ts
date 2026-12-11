import { afterEach, describe, expect, test, vi } from 'vitest';

// Teste de infraestrutura: confirma que o runner de evals está configurado. Não é uma das 7 evals.
test('infra: smoke', () => {
  expect(1 + 1).toBe(2);
});

// pularLive (evals/helpers/live.ts) com a configuração do provedor inválida: o CI é a única variável.
describe('infra: pularLive só pula fora do CI', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  async function importarLive(ci: string | undefined) {
    // Variáveis vazias valem como ausentes (backend/agent/llm/defaults.ts): criarFabricaLlm lança, sem rede e sem chave real.
    for (const nome of [
      'LLM_PROVIDER',
      'LLM_BASE_URL',
      'LLM_MODEL',
      'LLM_API_KEY',
      'LLM_FALLBACK_BASE_URL',
      'LLM_FALLBACK_MODEL',
      'LLM_FALLBACK_API_KEY',
      'GEMINI_API_KEY',
      'GROQ_API_KEY',
    ]) {
      vi.stubEnv(nome, '');
    }
    vi.stubEnv('CI', ci);
    vi.resetModules();
    return import('./helpers/live');
  }

  test('CI=true: não pula (a eval live reprova por falta de chave)', async () => {
    const live = await importarLive('true');
    expect(live.configuracaoLive.ok).toBe(false);
    expect(live.pularLive).toBe(false);
  });

  test('CI ausente: pula (máquina local)', async () => {
    const live = await importarLive(undefined);
    expect(live.configuracaoLive.ok).toBe(false);
    expect(live.pularLive).toBe(true);
  });

  test.each(['false', 'TRUE', '1', ''])('CI=%j: pula (a comparação é estrita)', async (valor) => {
    const live = await importarLive(valor);
    expect(live.configuracaoLive.ok).toBe(false);
    expect(live.pularLive).toBe(true);
  });
});
