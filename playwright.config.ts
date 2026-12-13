import { randomBytes } from 'node:crypto';
import { defineConfig } from '@playwright/test';
import { lerUrlDeTeste } from './tests/helpers/banco';

// E2E (e2e/), sempre com LLM_PROVIDER=fake e contra o banco de teste.
// Falha cedo se TEST_DATABASE_URL faltar ou for igual a DATABASE_URL.
const urlDeTeste = lerUrlDeTeste();

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1, // os testes compartilham um banco
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:5173' },
  webServer: [
    {
      // O backend sobe com o banco de teste no lugar de DATABASE_URL e migra antes de atender.
      command: 'npm run db:migrate && npm start',
      url: 'http://localhost:3000/health', // /produtos exige sessão (401), e o Playwright só aceita status < 400
      // Limites altos: a suíte inteira roda de um só IP e não pode esbarrar no rate limit do POST /previsao nem no
      // de acesso (cada teste cria um padeiro pelo POST /auth/cadastro); o C19 da tela é simulado com page.route.
      // SESSION_SECRET: a do ambiente (o CI injeta uma fixa de teste) ou, sem ela, um valor aleatório gerado a cada
      // execução. Nenhum segredo fica versionado.
      env: {
        DATABASE_URL: urlDeTeste,
        LLM_PROVIDER: 'fake',
        PORT: '3000',
        RATE_LIMIT_PREVISAO_POR_HORA: '1000',
        RATE_LIMIT_AUTH_POR_15MIN: '1000',
        SESSION_SECRET: process.env.SESSION_SECRET ?? randomBytes(32).toString('hex'),
      },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: 'npm run dev -w frontend',
      url: 'http://localhost:5173',
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
