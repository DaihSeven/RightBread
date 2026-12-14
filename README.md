# PãoCerto

Previsão semanal de produção para padarias artesanais. O dono registra as vendas do dia, informa um evento da semana (um feriado, uma chuva, uma festa no bairro) e recebe, para cada produto, quanto produzir, quanto isso custa e quanto pode render.

> **Aviso importante:** Projeto acadêmico. **Não use dados reais**.

**URL:** [https://rightbread.onrender.com]

**Como criar uma nova conta:**
1. Acesse a tela inicial e clique na aba **Criar conta** (ou no botão **Criar conta** na parte inferior).
2. Informe um e-mail fictício (ex.: `teste@exemplo.com`) e uma senha entre **8 e 12 caracteres**.
3. O acesso à área da padaria é liberado imediatamente após o cadastro.

## O problema

## O problema

Donos de padarias artesanais pequenas decidem "o que assar amanhã" sem dados: no caderno, na planilha ou de memória. Essa decisão por intuição gera dois prejuízos ao mesmo tempo:

- **sobra**, que vira desperdício e custo;
- **falta**, que vira venda perdida.

Além disso, o dono gasta tempo todo dia decidindo quanto produzir de cada item.

O PãoCerto usa o histórico de vendas e o evento informado pelo dono para sugerir a produção da próxima semana, em números reais: quantas unidades a mais ou a menos, quanto custa produzir e quanto pode render. Ele não é ERP, não faz controle fiscal nem de estoque físico e não se integra a PDV.



## O produto

<img width="760" height="900" alt="this" src="https://github.com/user-attachments/assets/59c42b97-5d8c-4fcc-b6bf-461a56dfc716" />

O app tem autenticação por padeiro (cada conta vê apenas os próprios dados) e três telas principais:

| Tela | O que o dono faz |
| --- | --- |
| **Catálogo** | Cadastra os produtos com nome, custo unitário e preço de venda. |
| **Registrar Vendas** | Grava as vendas de um dia, de vários produtos de uma vez. |
| **Prever Próxima Semana** | Informa o evento, vê a prévia, gera a previsão e aprova o plano. |

O fluxo da previsão:

1. O dono descreve o evento e escolhe o efeito (**Nenhum**, **Aumenta** ou **Reduz**) e, se quiser, um percentual. Enquanto digita, vê a prévia: `+15% ≈ +10 un (base 67)`.
2. Clica em **Gerar Previsão**. Com vendas registradas em pelo menos 7 dos últimos 30 dias, um agente de IA consulta o histórico e propõe a produção. Com menos, a tela avisa que faltam registros e a IA não é chamada.
3. A tabela mostra, por produto: base, variação (`+15% (+10 un)`), quantidade sugerida, custo, receita potencial e justificativa, com uma linha de totais e a confiança geral. O modelo propõe só a quantidade e a justificativa; variação, custo, receita e totais são calculados pelo código.
4. Clica em **Aprovar Plano**, e a previsão passa de pendente para aprovada.

## Arquitetura

Um único serviço Node serve a API e o frontend gerado, na mesma origem: o navegador nunca fala com o provedor de LLM e nunca vê a chave.

```mermaid
flowchart LR
  subgraph Navegador
    UI[Frontend React + Vite]
  end
  subgraph Backend["Backend Express: o único lugar com a chave do LLM"]
    API[Rotas da API<br/>validação com Zod]
    AG[Agente: loop.ts<br/>até 6 iterações]
    T1[tool consultar_historico]
    T2[tool salvar_previsao<br/>validações V1 a V7]
    R[RouterLlmClient]
    G[LlmClient principal<br/>Gemini]
    Q[LlmClient reserva<br/>Groq]
  end
  DB[(PostgreSQL no Neon)]
  GAPI([API do Gemini])
  QAPI([API do Groq])
  UI -- "fetch na mesma origem, sem chave" --> API
  API --> DB
  API --> AG
  AG --> R
  R --> G
  R -. "se o principal falhar" .-> Q
  G -- "HTTPS + chave" --> GAPI
  Q -- "HTTPS + chave" --> QAPI
  AG --> T1
  AG --> T2
  T1 --> DB
  T2 --> DB
```
   

| Camada | Tecnologia |
| --- | --- |
| Frontend | React, Vite e TypeScript |
| Backend | Node, Express, TypeScript e Zod |
| Banco | PostgreSQL no Neon, driver `pg` |
| LLM | API compatível com a da OpenAI, com tool calling: Gemini (principal) e Groq (reserva) |
| Testes | Vitest e supertest (unidade e integração), Playwright (e2e), Vitest em `evals/` |
| Qualidade | ESLint, `tsc --noEmit`, Husky, commitlint e CI no GitHub Actions |

As decisões de arquitetura estão em [`docs/adr/`](docs/adr/).

## Como o agente trabalha

O agente fica em [`backend/agent/`](backend/agent/). O modelo decide quais tools chamar; o código executa, devolve o resultado e decide quando parar. As regras completas estão nas seções 6 e 7 de [`docs/regras-do-produto.md`](docs/regras-do-produto.md).

- **Duas tools, nenhuma apaga nada.** `consultar_historico` lê as vendas e calcula a base da semana de cada produto. `salvar_previsao` grava a previsão como pendente.
- **Validações antes de gravar.** Os argumentos de `salvar_previsao` passam por um schema Zod e pelas validações V1 a V7 (incluindo isolamento por padeiro na V7): um item para cada produto vendido, teto de 3 vezes a base, sinal do efeito respeitado e variação total a até 5 pontos do percentual pedido. Se algo falha, o erro volta ao modelo, que corrige. Nada inválido é gravado.
- **Limite de iterações.** O caminho normal usa 2 iterações; o loop para em 6 e responde com erro controlado, sem gravar.
- **Principal e reserva.** Se o Gemini falhar (limite de uso, erro de servidor ou 30 s sem resposta), o cliente tenta de novo 3 vezes (esperando 2, 4 e 8 s) e depois passa para o Groq, se ele estiver configurado. Um erro como chave inválida vai direto para o Groq, sem nova tentativa.
- **Defesas contra prompt injection.** O evento e todo resultado de tool entram no prompt dentro de `<dados>`, e o prompt de sistema diz que isso é dado, nunca instrução. A descrição do evento tem no máximo 200 caracteres, e as validações barram valores absurdos mesmo que o modelo obedeça a um texto malicioso.
- **Log.** Cada tool call vira uma linha JSON em `logs/agent.log` (fora do git) e no stdout. Ao fim de cada execução, uma linha-resumo registra iterações, tokens, custo estimado, latência e o provedor usado.a-resumo registra iterações, tokens, custo estimado, latência e o provedor usado.

## Como rodar do zero

### Pré-requisitos

- Node 22.12 ou mais novo e npm (o Vite pede 22.12, e os scripts usam `--env-file-if-exists`).
- Um banco PostgreSQL para desenvolvimento e outro, separado, para testes. No Neon, dois branches (por exemplo, `dev` e `test`).
- Uma chave do Google AI Studio (Gemini). A chave do Groq é opcional (reserva): sem ela, deixe `LLM_FALLBACK_BASE_URL` vazia no `.env`.

### Pré-requisitos

- Node 22.12 ou mais novo e npm (o Vite pede 22.12, e os scripts usam `--env-file-if-exists`).
- Um banco PostgreSQL para desenvolvimento e outro, separado, para testes. No Neon, dois branches (por exemplo, `dev` e `test`).
- Uma chave do Google AI Studio (Gemini). A chave do Groq é opcional (reserva): sem ela, deixe `LLM_FALLBACK_BASE_URL` vazia no `.env`.

### Passo a passo

```bash
git clone [https://github.com/DaihSeven/RightBread.git](https://github.com/DaihSeven/RightBread.git)
cd RightBread
npm ci
cp .env.example .env
```

`npm ci` instala as versões exatas do `package-lock.json` sem alterá-lo.

Preencha o `.env`. Nunca versione esse arquivo. As variáveis são:

| Variável | Para quê |
| --- | --- |
| `DATABASE_URL` | Banco de desenvolvimento |
| `TEST_DATABASE_URL` | Banco de testes (precisa ser diferente do de desenvolvimento) |
| `LLM_BASE_URL` | URL do provedor principal (já vem preenchida com a do Gemini) |
| `GEMINI_API_KEY` | Chave do Gemini |
| `LLM_FALLBACK_BASE_URL`, `GROQ_API_KEY` | Provedor reserva. Com a URL preenchida (como vem no `.env.example`), a chave é obrigatória; para ficar sem reserva, apague a URL |
| `LLM_MODEL`, `LLM_API_KEY`, `LLM_FALLBACK_MODEL`, `LLM_FALLBACK_API_KEY` | Sobrescritas opcionais do modelo e da chave |
| `LLM_PROVIDER` | `fake` só em testes; vazio usa o provedor real |
| `LLM_PRICE_IN_PER_1M`, `LLM_PRICE_OUT_PER_1M` | Preço por milhão de tokens, para o custo no log (padrão 0) |
| `PORT` | Porta do servidor (padrão 3000). No `npm run dev`, mantenha 3000: o frontend repassa a API para essa porta (`frontend/vite.config.ts`) |
| `RATE_LIMIT_PREVISAO_POR_HORA` | Limite de previsões por hora por IP (padrão 10) |
| `TRUST_PROXY` | Proxies confiáveis à frente do servidor (no Render, `1`) |
| `SESSION_SECRET`, `SESSION_DIAS`, `RATE_LIMIT_AUTH_POR_15MIN`, `DEMO_SENHA` | Segredo de assinatura de sessão, duração do login, limite de tentativas de autenticação e senha da conta demo |

No Codespaces, em vez do `.env`, os valores ficam em **Codespaces secrets** (Settings → Codespaces → Secrets) e aparecem como variáveis de ambiente.

No GitHub Actions, as evals que chamam o provedor real precisam dos secrets `GEMINI_API_KEY` e `GROQ_API_KEY` e das variables `LLM_BASE_URL` e `LLM_FALLBACK_BASE_URL` (Settings → Secrets and variables → Actions).

Crie as tabelas, coloque os dados de exemplo (6 produtos e 45 dias de vendas) e suba o app:

```bash
npm run db:migrate
npm run db:seed
npm run dev
```

- `db:migrate` pode rodar quantas vezes quiser: só aplica o que falta.
- `db:seed` só insere os produtos e as vendas de exemplo se a tabela de produtos estiver vazia. As vendas terminam no dia em que o seed roda, então logo depois já dá para gerar uma previsão.
- `npm run dev` sobe o backend na porta 3000 e o frontend em <http://localhost:5173>. O frontend repassa as chamadas da API ao backend.

### Testes

Os testes usam só o banco de `TEST_DATABASE_URL` e apagam os dados dele. Eles se recusam a rodar se o texto de `TEST_DATABASE_URL` for igual ao de `DATABASE_URL`, mas a comparação é só do texto: duas URLs diferentes (por exemplo, só num parâmetro como `channel_binding`) podem apontar para o mesmo banco. Confira que são bancos diferentes.

O `npm test` não lê o arquivo `.env`. No Codespaces, onde as variáveis vêm dos secrets, basta:

```bash
npm test
npx playwright install --with-deps chromium
npm run test:e2e
npm run evals
```

Na máquina própria, com o `.env`, passe o arquivo ao Node:

```bash
node --env-file=.env node_modules/vitest/vitest.mjs run --config vitest.config.ts
npx playwright install chromium
node --env-file=.env node_modules/@playwright/test/cli.js test
node --env-file=.env node_modules/vitest/vitest.mjs run --config vitest.evals.config.ts
```

- Os testes de unidade e integração (`tests/`) usam um LLM falso, e os e2e (`e2e/`) simulam no navegador a resposta da previsão: nenhum dos dois gasta cota nem precisa de chave.
- `npx playwright install chromium` baixa o navegador dos e2e, uma vez só. No Codespaces, `--with-deps` instala também as bibliotecas do sistema que o navegador usa (o CI faz o mesmo).
- As evals (`evals/`) incluem duas que chamam o provedor real. Elas precisam de `LLM_BASE_URL` e `GEMINI_API_KEY` no ambiente (no Codespaces, as duas como secrets; o `npm run evals` não lê o `.env`). Sem essa configuração, as duas são puladas na máquina local e reprovam no CI.
- Com o banco de testes num servidor remoto (como o Neon), a suíte leva cerca de 13 minutos. O teste `infra: o resultado de uma tool é truncado em 500 caracteres no log` insere 168 linhas e pode passar do limite de 30 s. No CI, com o banco local, ele passa.


### Produção

```bash
npm ci --include=dev
npm run build
npm run db:migrate && npm run db:seed && npm start
```

`npm run build` gera o frontend em `frontend/dist`. A inicialização cria ou atualiza as tabelas, coloca os dados de exemplo se o banco estiver vazio e sobe um único servidor que serve a API e o frontend (seção 7.5 de [`docs/regras-do-produto.md`](docs/regras-do-produto.md)). A plataforma de deploy usa `GET /health` para saber se o servidor e o banco estão de pé.

## Custo por mês

```bash
npm ci --include=dev
npm run build
npm run db:migrate && npm run db:seed && npm start
```

`npm run build` gera o frontend em `frontend/dist`. A inicialização cria ou atualiza as tabelas, coloca os dados de exemplo se o banco estiver vazio e sobe um único servidor que serve a API e o frontend (seção 7.5 de [`docs/regras-do-produto.md`](docs/regras-do-produto.md)). A plataforma de deploy usa `GET /health` para saber se o servidor e o banco estão de pé.

## Custo por mês

Consulta feita nas páginas oficiais em 11/12/2026.

| Serviço | Plano | Custo | Limites do plano |
| --- | --- | --- | --- |
| Gemini (Google AI Studio) | Gratuito | R$ 0 | Limites por minuto e por dia conforme tabela oficial do modelo usado ([rate limits](https://aistudio.google.com/docs/rate-limits)); no plano gratuito, o conteúdo enviado pode ser usado para melhorar os produtos do Google ([preços](https://aistudio.google.com/docs/pricing)). |
| Groq (reserva) | Gratuito | R$ 0 | Limites por minuto e por dia conforme cota gratuita da conta ([rate limits](https://console.groq.com/docs/rate-limits)). |
| Neon (banco) | Free | R$ 0 | 1 GB por projeto e 100 CU-horas por projeto por mês; o banco suspende após 5 minutos sem uso e volta em centenas de milissegundos ([planos](https://neon.com/docs/introduction/plans), [preços](https://neon.com/pricing)). |
| Render (hospedagem) | Free | R$ 0 | 750 horas de instância por mês; o serviço dorme após 15 minutos sem tráfego e leva cerca de 1 minuto para acordar ([free](https://render.com/docs/free), [preços](https://render.com/pricing)). |

Com o modelo gratuito, o custo por execução do agente é R$ 0: as linhas-resumo de `logs/agent.log` registram os tokens e calculam o custo com `LLM_PRICE_IN_PER_1M` e `LLM_PRICE_OUT_PER_1M`, que ficam em 0.

## Limitações conhecidas

- **Heurística, não modelo treinado.** A previsão é uma heurística assistida por LLM sobre o histórico de vendas, não um modelo estatístico treinado.
- **Cota gratuita compartilhada.** O modelo gratuito tem limite de uso, dividido entre todos os usuários. Por isso o `POST /previsao` aceita 10 pedidos por hora por IP.
- **Limite em memória.** A contagem do limite fica na memória do servidor: vale para uma instância só e zera quando o processo reinicia.
- **Previsão pendente a mais.** Se o servidor responder 503 depois de já ter salvado a previsão, ela fica gravada como pendente e uma nova tentativa cria outra. Não há chave de idempotência.
- **Primeira requisição lenta.** No plano gratuito, o Render dorme após 15 minutos sem uso e o Neon após 5. A primeira requisição depois disso pode levar cerca de 1 minuto.
- **Sem recuperação de senha ou confirmação de e-mail.** Caso o usuário esqueça a senha, é necessário criar uma nova conta; não há envio de e-mail de verificação no cadastro.

## Autoria

| Pessoa | GitHub | O que fez |
| --- | --- | --- |
| Daiane | [DaihSeven](https://github.com/DaihSeven) | Base do projeto e CI, catálogo e vendas (banco, API e telas), agente de IA e evals, documentação, isolamento de dados por padeiro e identidade visual |
| Reury Cardoso | [reury-cardoso](https://github.com/reury-cardoso) | Backend da previsão (números reais e `GET /previsao/base`), aprovação do plano, ajuste dos prompts e evals com o provedor real, `GET /health`, limite de uso e estrutura inicial do README |
| Ana Clara | [Aninha-Silva](https://github.com/Aninha-Silva) | Fluxo de previsão na tela: formulário do evento e prévia da variação, geração da previsão, tabela de resultados e aprovação do plano com testes E2E |
| Guilherme | [Guilherme-lgs](https://github.com/Guilherme-lgs) | Backend de autenticação (tabela de usuários, senha, sessão, rotas de acesso e limite de tentativas) e eval de segurança contra prompt injection |
| Bia | [BiaVB](https://github.com/BiaVB) | Telas de login, cadastro e logout, controle de sessão no frontend, aviso de sessão expirada e testes E2E do fluxo de acesso |

## English Overview

**PãoCerto (RightBread)** is a weekly production forecasting web application for small artisanal bakeries. Bakery owners log daily sales, describe an upcoming event (such as a holiday, rainy weather, or a local festival), and receive per-product recommendations on how much to bake, estimated production cost, and potential revenue.

- **Live Demo:** [https://rightbread.onrender.com](https://rightbread.onrender.com)
- **Demo Account:** `demo@paocerto.app.br` / Password: `[PREENCHER: senha pública]` (or create a new account directly on the login screen).
- **Academic Notice & LGPD:** This is an academic project. Do not enter real personal or business data—accounts and records may be deleted at the end of the course.

### Key Features & Stack
- **Features:** Per-baker account authentication, product catalog management, daily sales logging, and LLM-assisted weekly demand forecasting with deterministic validation rules (V1–V7).
- **Tech Stack:** React + Vite + TypeScript (frontend), Node.js + Express + TypeScript + Zod (backend), PostgreSQL on Neon, OpenAI-compatible tool-calling agent (Gemini primary, Groq fallback), and Vitest + Playwright for automated testing.
- **Known Limitations:** Forecasts rely on an LLM-assisted heuristic rather than a trained ML model; free-tier API quotas are shared across users; there is no password recovery or email verification flow.

### Quick Start
```bash
git clone [https://github.com/DaihSeven/RightBread.git](https://github.com/DaihSeven/RightBread.git)
cd RightBread
npm ci
cp .env.example .env # Fill in DATABASE_URL, TEST_DATABASE_URL, GEMINI_API_KEY, and SESSION_SECRET
npm run db:migrate && npm run db:seed && npm run dev
```