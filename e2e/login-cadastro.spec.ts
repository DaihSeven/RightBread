import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { limparTabelas, limparUsuarios, poolDeTeste } from '../tests/helpers/banco';
import { cadastrarPadeiro, emailUnico, entrarComoPadeiroNovo, SENHA_DE_TESTE } from './helpers/auth';

// Tela de acesso, estado de sessão e "Sair" (seção 5.0), contra o backend real de /auth/*.
// O 429 (C19) e o 503 são simulados com page.route: a suíte nunca esbarra no limite real.
const pool = poolDeTeste();

test.beforeEach(async () => {
  await limparTabelas(pool);
  await limparUsuarios(pool);
});

test.afterAll(async () => {
  await pool.end();
});

const AVISO_EXPIRADA = 'Sua sessão expirou. Entre de novo.';

const campoEmail = (page: Page) => page.getByLabel('E-mail');
const campoSenha = (page: Page) => page.getByLabel('Senha', { exact: true });
const abasDoApp = (page: Page) => page.getByRole('tablist', { name: 'Seções' });

async function preencher(page: Page, email: string, senha: string) {
  await campoEmail(page).fill(email);
  await campoSenha(page).fill(senha);
}

async function esperarAreaLogada(page: Page, email: string) {
  await expect(page.getByRole('tab', { name: 'Catálogo' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Registrar Vendas' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Prever Próxima Semana' })).toBeVisible();
  await expect(page.getByRole('banner').getByText(email, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible();
}

function respostaDeErro(status: number, codigo: string, mensagem: string) {
  return { status, contentType: 'application/json', body: JSON.stringify({ erro: { codigo, mensagem } }) };
}

test('C16: sem sessão só a tela de acesso aparece, sem nenhuma aba do app e sem aviso', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Boas-vindas ao PãoCerto!' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Entrar' })).toHaveAttribute('aria-selected', 'true');
  await expect(abasDoApp(page)).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Catálogo' })).toHaveCount(0);
  await expect(page.getByText(AVISO_EXPIRADA)).toHaveCount(0);
  await expect(page.getByText('Esqueceu sua senha?')).toHaveCount(0);
  // Entrar: senha atual, sem a dica de tamanho (que é só do Criar conta).
  await expect(campoEmail(page)).toHaveAttribute('autocomplete', 'email');
  await expect(campoSenha(page)).toHaveAttribute('autocomplete', 'current-password');
  await expect(page.getByText('8 a 128 caracteres')).toHaveCount(0);
});

test('C14: criar conta inicia a sessão, mostra as abas e o e-mail no cabeçalho', async ({ page }) => {
  const email = emailUnico();
  await page.goto('/');
  await page.getByRole('tab', { name: 'Criar conta' }).click();

  await expect(page.getByRole('heading', { name: 'Crie sua conta' })).toBeVisible();
  await expect(page.getByText('8 a 128 caracteres')).toBeVisible();
  await expect(campoSenha(page)).toHaveAttribute('autocomplete', 'new-password');
  await expect(page.getByRole('button', { name: 'Já tenho conta' })).toBeVisible();

  // O frontend tira os espaços das pontas; o backend guarda em minúsculas e devolve o e-mail guardado.
  await preencher(page, `  ${email.toUpperCase()}  `, SENHA_DE_TESTE);
  await page.getByRole('button', { name: 'Criar conta' }).click();

  await esperarAreaLogada(page, email);
  // Primeiro acesso: conta nova abre no Catálogo vazio, com a orientação de cadastrar o primeiro produto.
  await expect(page.getByText('Você ainda não tem produtos')).toBeVisible();
});

test('C14: e-mail já cadastrado mostra a mensagem junto do campo, mantém o e-mail e limpa a senha', async ({
  page,
  request,
}) => {
  const { email } = await cadastrarPadeiro(request); // contexto próprio: a página continua sem sessão
  await page.goto('/');
  await page.getByRole('tab', { name: 'Criar conta' }).click();
  await preencher(page, email.toUpperCase(), 'outra-senha-valida');
  await page.getByRole('button', { name: 'Criar conta' }).click();

  await expect(page.locator('#erro-email')).toHaveText('Este e-mail já está cadastrado.');
  await expect(campoEmail(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(campoEmail(page)).toHaveValue(email.toUpperCase());
  await expect(campoSenha(page)).toHaveValue('');
  await expect(abasDoApp(page)).toHaveCount(0);
});

test('C14: ao criar conta, e-mail e senha fora do formato são apontados no cliente, sem chamar o servidor', async ({
  page,
}) => {
  let chamadas = 0;
  await page.route('**/auth/cadastro', (rota) => {
    chamadas += 1;
    return rota.continue();
  });
  await page.goto('/');
  await page.getByRole('tab', { name: 'Criar conta' }).click();

  await preencher(page, 'sem-arroba', 'curta');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.locator('#erro-email')).toHaveText('Informe um e-mail válido.');
  await expect(page.locator('#erro-senha')).toHaveText('A senha deve ter de 8 a 128 caracteres.');

  await preencher(page, emailUnico(), 'x'.repeat(129));
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.locator('#erro-email')).toHaveCount(0);
  await expect(page.locator('#erro-senha')).toHaveText('A senha deve ter de 8 a 128 caracteres.');
  expect(chamadas).toBe(0);

  // 8 e 128 caracteres são aceitos: quem decide é o servidor.
  await preencher(page, emailUnico(), 'x'.repeat(128));
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(abasDoApp(page)).toBeVisible();
  expect(chamadas).toBe(1);
});

test('C14: o erro 422 do servidor aparece junto do campo, e trocar de aba limpa senha e erros', async ({ page }) => {
  await page.route('**/auth/cadastro', (rota) =>
    rota.fulfill({
      status: 422,
      contentType: 'application/json',
      body: JSON.stringify({
        erro: { codigo: 'validacao', mensagem: 'Dados inválidos.', campos: { senha: 'Senha recusada pelo servidor.' } },
      }),
    }),
  );
  await page.goto('/');
  await page.getByRole('tab', { name: 'Criar conta' }).click();
  await preencher(page, emailUnico(), 'senha-valida-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();

  await expect(page.locator('#erro-senha')).toHaveText('Senha recusada pelo servidor.');
  await expect(campoSenha(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('alert')).toHaveCount(1);

  await campoSenha(page).fill('qualquer-coisa');
  await page.getByRole('button', { name: 'Já tenho conta' }).click();
  await expect(page.getByRole('tab', { name: 'Entrar' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#erro-senha')).toHaveCount(0);
  await expect(campoSenha(page)).toHaveValue('');
});

test('C14: campos vazios são apontados no cliente, sem chamar o servidor', async ({ page }) => {
  let chamadas = 0;
  await page.route('**/auth/login', (rota) => {
    chamadas += 1;
    return rota.continue();
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Entrar' }).click();

  await expect(page.locator('#erro-email')).toHaveText('Informe o e-mail.');
  await expect(page.locator('#erro-senha')).toHaveText('Informe a senha.');
  expect(chamadas).toBe(0);
});

test('C15: entrar com e-mail e senha corretos mostra as três abas; o botão fica desabilitado enquanto envia', async ({
  page,
  request,
}) => {
  const { email, senha } = await cadastrarPadeiro(request);
  let liberar: () => void = () => undefined;
  const segurando = new Promise<void>((resolver) => (liberar = resolver));
  await page.route('**/auth/login', async (rota) => {
    await segurando;
    await rota.continue();
  });

  await page.goto('/');
  await preencher(page, email, senha);
  await page.getByRole('button', { name: 'Entrar' }).click();

  const enviando = page.getByRole('button', { name: 'Entrando...' });
  await expect(enviando).toBeDisabled();
  liberar();

  await esperarAreaLogada(page, email);
});

test('C15: senha errada e e-mail inexistente mostram só "E-mail ou senha incorretos.", sem aviso de sessão', async ({
  page,
  request,
}) => {
  const { email } = await cadastrarPadeiro(request);
  await page.goto('/');

  await preencher(page, email, 'senha-errada-123');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha incorretos.');
  await expect(page.getByText(AVISO_EXPIRADA)).toHaveCount(0);
  await expect(campoEmail(page)).toHaveValue(email);
  await expect(campoSenha(page)).toHaveValue('');

  await preencher(page, `ninguem-${randomUUID()}@teste.com`, SENHA_DE_TESTE);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha incorretos.');
  await expect(page.getByText(AVISO_EXPIRADA)).toHaveCount(0);
  await expect(abasDoApp(page)).toHaveCount(0);
});

test('C15: serviço indisponível (503) oferece "Tentar de novo", que reenvia o acesso', async ({ page, request }) => {
  const { email, senha } = await cadastrarPadeiro(request);
  await page.route(
    '**/auth/login',
    (rota) => rota.fulfill(respostaDeErro(503, 'servico_indisponivel', 'Serviço indisponível no momento. Tente novamente.')),
    { times: 1 },
  );
  await page.goto('/');
  await preencher(page, email, senha);
  await page.getByRole('button', { name: 'Entrar' }).click();

  await expect(page.getByRole('alert')).toContainText('Serviço indisponível no momento.');
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await esperarAreaLogada(page, email);
});

test('C19: muitas tentativas (429) mostram a mensagem de limite', async ({ page }) => {
  await page.route('**/auth/login', (rota) =>
    rota.fulfill(respostaDeErro(429, 'limite_de_uso', 'Muitas tentativas. Tente de novo em alguns minutos.')),
  );
  await page.goto('/');
  await preencher(page, emailUnico(), SENHA_DE_TESTE);
  await page.getByRole('button', { name: 'Entrar' }).click();

  await expect(page.getByRole('alert')).toHaveText('Muitas tentativas. Tente de novo em alguns minutos.');
  await expect(page.getByRole('button', { name: 'Tentar de novo' })).toHaveCount(0);
});

test('C16: a senha pode ser mostrada e ocultada', async ({ page }) => {
  await page.goto('/');
  await campoSenha(page).fill('segredo-qualquer');
  await expect(campoSenha(page)).toHaveAttribute('type', 'password');

  await page.getByRole('button', { name: 'Mostrar senha' }).click();
  await expect(campoSenha(page)).toHaveAttribute('type', 'text');
  const ocultar = page.getByRole('button', { name: 'Ocultar senha' });
  await expect(ocultar).toHaveAttribute('aria-pressed', 'true');

  await ocultar.click();
  await expect(campoSenha(page)).toHaveAttribute('type', 'password');
  await expect(page.getByRole('button', { name: 'Mostrar senha' })).toHaveAttribute('aria-pressed', 'false');
});

test('C16: com sessão o app abre direto nas abas, também depois de recarregar', async ({ page }) => {
  const { email } = await entrarComoPadeiroNovo(page);
  await page.goto('/');
  await esperarAreaLogada(page, email);

  await page.reload();
  await esperarAreaLogada(page, email);
});

test('C16: 401 nao_autenticado numa chamada protegida volta ao acesso com o aviso de sessão expirada', async ({ page }) => {
  await entrarComoPadeiroNovo(page);
  await page.route('**/produtos', (rota) => rota.fulfill(respostaDeErro(401, 'nao_autenticado', 'Sem sessão válida.')));
  await page.goto('/');

  await expect(page.getByText(AVISO_EXPIRADA)).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Entrar' })).toBeVisible();
  await expect(abasDoApp(page)).toHaveCount(0);
});

test('C16: falha ao conferir a sessão (503) oferece "Tentar de novo"', async ({ page }) => {
  // Sem { times: 1 }: em desenvolvimento o StrictMode dispara o GET /auth/eu duas vezes e descarta a primeira.
  await page.route('**/auth/eu', (rota) =>
    rota.fulfill(respostaDeErro(503, 'servico_indisponivel', 'Serviço indisponível no momento. Tente novamente.')),
  );
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Serviço indisponível no momento.');
  await expect(abasDoApp(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Boas-vindas ao PãoCerto!' })).toHaveCount(0);

  await page.unroute('**/auth/eu');
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByRole('heading', { name: 'Boas-vindas ao PãoCerto!' })).toBeVisible();
});

test('C16: "Sair" apaga a sessão, volta ao acesso e não deixa dado do padeiro anterior na tela', async ({ page }) => {
  const { email } = await entrarComoPadeiroNovo(page);
  await page.goto('/');
  await esperarAreaLogada(page, email);

  await page.getByLabel('Nome').fill('Broa da casa');
  await page.getByLabel('Custo unitário (R$)').fill('1,5');
  await page.getByLabel('Preço de venda (R$)').fill('4');
  await page.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Broa da casa' })).toBeVisible();

  await page.getByRole('button', { name: 'Sair' }).click();

  await expect(page.getByRole('heading', { name: 'Boas-vindas ao PãoCerto!' })).toBeVisible();
  await expect(page.getByText(AVISO_EXPIRADA)).toHaveCount(0);
  await expect(page.getByText('Broa da casa')).toHaveCount(0);
  await expect(page.getByText(email)).toHaveCount(0);
  await expect(abasDoApp(page)).toHaveCount(0);

  // O cookie foi apagado: a próxima requisição sem ele recebe 401, e recarregar continua no acesso.
  const eu = await page.request.get('/auth/eu');
  expect(eu.status()).toBe(401);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Boas-vindas ao PãoCerto!' })).toBeVisible();
});

test('C16: se o logout falhar, o padeiro continua logado, vê a mensagem e a segunda tentativa funciona', async ({
  page,
}) => {
  const { email } = await entrarComoPadeiroNovo(page);
  await page.route('**/auth/logout', (rota) => rota.abort('failed'), { times: 1 });
  await page.goto('/');
  await esperarAreaLogada(page, email);

  await page.getByRole('button', { name: 'Sair' }).click();

  await expect(page.getByRole('alert')).toHaveText('Não foi possível sair. Tente de novo.');
  await esperarAreaLogada(page, email); // continua na área logada, com o botão "Sair" habilitado de novo
  await expect(page.getByRole('button', { name: 'Sair' })).toBeEnabled();
  await expect(page.getByRole('heading', { name: 'Boas-vindas ao PãoCerto!' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('heading', { name: 'Boas-vindas ao PãoCerto!' })).toBeVisible();
  await expect(page.getByText(AVISO_EXPIRADA)).toHaveCount(0);
  await expect(abasDoApp(page)).toHaveCount(0);
});

test('C16: enquanto o logout está em andamento o botão mostra "Saindo…" e a tela de acesso não abre', async ({
  page,
}) => {
  const { email } = await entrarComoPadeiroNovo(page);
  let liberar: () => void = () => undefined;
  const segurando = new Promise<void>((resolver) => (liberar = resolver));
  await page.route('**/auth/logout', async (rota) => {
    await segurando;
    await rota.continue();
  });
  await page.goto('/');
  await esperarAreaLogada(page, email);

  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('button', { name: 'Saindo…' })).toBeDisabled();
  await expect(abasDoApp(page)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Boas-vindas ao PãoCerto!' })).toHaveCount(0);

  liberar();
  await expect(page.getByRole('heading', { name: 'Boas-vindas ao PãoCerto!' })).toBeVisible();
});

test('C16: um 401 atrasado de uma sessão antiga não derruba a sessão nova', async ({ page, request }) => {
  const { email: emailAntigo } = await entrarComoPadeiroNovo(page);
  await page.goto('/');
  await esperarAreaLogada(page, emailAntigo);

  // A primeira chamada de /produtos daqui em diante (a da aba Registrar Vendas) fica presa e responde 401 depois.
  let liberar: () => void = () => undefined;
  const segurando = new Promise<void>((resolver) => (liberar = resolver));
  let presas = 0;
  await page.route('**/produtos', async (rota) => {
    if (presas === 0) {
      presas += 1;
      await segurando;
      await rota.fulfill(respostaDeErro(401, 'nao_autenticado', 'Sem sessão válida.'));
    } else {
      await rota.continue();
    }
  });
  await page.getByRole('tab', { name: 'Registrar Vendas' }).click();
  await expect.poll(() => presas).toBe(1);

  // A sessão antiga termina e outro padeiro entra.
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('heading', { name: 'Boas-vindas ao PãoCerto!' })).toBeVisible();
  const { email: emailNovo, senha } = await cadastrarPadeiro(request); // contexto próprio: não loga a página
  await preencher(page, emailNovo, senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await esperarAreaLogada(page, emailNovo);

  // O 401 da sessão antiga chega agora: espera a resposta e dois quadros de renderização, e a sessão nova continua.
  const resposta401 = page.waitForResponse((r) => r.url().includes('/produtos') && r.status() === 401);
  liberar();
  await resposta401;
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await esperarAreaLogada(page, emailNovo);
  await expect(page.getByText(AVISO_EXPIRADA)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Boas-vindas ao PãoCerto!' })).toHaveCount(0);
});

test('C16: um 401 durante o logout pendente, com o logout falhando, leva ao acesso com o aviso de sessão expirada', async ({
  page,
}) => {
  const { email } = await entrarComoPadeiroNovo(page);
  let liberar: () => void = () => undefined;
  const segurando = new Promise<void>((resolver) => (liberar = resolver));
  await page.route('**/auth/logout', async (rota) => {
    await segurando;
    await rota.abort('failed');
  });
  await page.goto('/');
  await esperarAreaLogada(page, email);
  await page.route('**/produtos', (rota) => rota.fulfill(respostaDeErro(401, 'nao_autenticado', 'Sem sessão válida.')));

  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('button', { name: 'Saindo…' })).toBeDisabled();

  // Com o logout pendente, uma chamada protegida recebe 401: o acesso ainda não abre.
  const resposta401 = page.waitForResponse((r) => r.url().includes('/produtos') && r.status() === 401);
  await page.getByRole('tab', { name: 'Registrar Vendas' }).click();
  await resposta401;
  // A mensagem do 401 na aba prova que o frontend já tratou a resposta; só então o logout é liberado.
  await expect(page.getByText('Sem sessão válida.')).toBeVisible();
  await expect(abasDoApp(page)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Boas-vindas ao PãoCerto!' })).toHaveCount(0);

  // O logout falha: a expiração prevalece.
  liberar();
  await expect(page.getByText(AVISO_EXPIRADA)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Boas-vindas ao PãoCerto!' })).toBeVisible();
  await expect(page.getByText('Não foi possível sair. Tente de novo.')).toHaveCount(0);
  await expect(abasDoApp(page)).toHaveCount(0);
});
