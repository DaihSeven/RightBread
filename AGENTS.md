# AGENTS.md — PãoCerto

**Leia `docs/regras-do-produto.md` antes de qualquer tarefa.** Ele é a fonte única das regras de negócio; se o código e o documento divergirem, o documento vale, e qualquer mudança de comportamento começa nele. Este arquivo não repete essas regras.

Critérios de aceite: `specs/previsao-estoque.md`. Decisões de arquitetura: `docs/adr/`.

## Comandos (na raiz)

| Comando | Função |
| --- | --- |
| `npm ci` | Instala as dependências exatas do `package-lock.json` (também usado no CI) |
| `npm install` | Instala as dependências |
| `npm run dev` | Backend (tsx watch) na porta 3000 e frontend (Vite) na 5173; o Vite repassa as rotas da API ao backend |
| `npm run build` / `npm start` | Gera o `frontend/dist` e sobe o servidor único, que serve a API e o frontend gerado |
| `npm run lint` | ESLint (`eslint.config.js` único para os dois workspaces) |
| `npm run typecheck` | `tsc --noEmit` (`tsconfig.json` único) |
| `npm test` | Vitest em `tests/` (unidade e integração); exige `TEST_DATABASE_URL` e migra o banco de teste sozinho |
| `npm run test:e2e` | Playwright em `e2e/` (`LLM_PROVIDER=fake`); sobe backend e frontend contra o banco de teste |
| `npm run evals` | Vitest em `evals/`: as evals 3, 4, 6 e 7 e o par determinístico da 5 (cliente fake), as live 1, 2 e 5 (provedor real; sem configuração do provedor elas são puladas localmente — no CI elas sempre rodam e, sem `LLM_BASE_URL` e `GEMINI_API_KEY`, falham) e o teste `infra: smoke` |
| `npm run db:migrate` / `npm run db:seed` | Migrações (idempotentes, em `backend/db/migrations/`) e seed (só insere se `produtos` estiver vazia); leem `DATABASE_URL` |

`tests/` cobre C3, C4, C5, C6, C8, C9, C11, C12, C14, C15, C16, C19 e C20 e `e2e/` cobre C1, C2, C14, C15, C16 e C19 (a tela de acesso, em `e2e/login-cadastro.spec.ts`; os demais e2e entram logados por `e2e/helpers/auth.ts`); `evals/` cobre C4 (eval 1), C5, C7, C9, C10, C11 e C13 (eval 5, provedor real para o nome de produto e a descrição do evento, `evals/injection_via_tool.eval.test.ts`, mais o par determinístico `evals/injection_via_tool_fake.eval.test.ts`). Os testes e o e2e usam só `TEST_DATABASE_URL` e se recusam a rodar se ela for igual a `DATABASE_URL`. Husky roda `npm run lint && npm run typecheck` no `pre-commit` e `commitlint` no `commit-msg`; o agente grava o log de cada execução em `logs/agent.log` (no `.gitignore`); o CI (`.github/workflows/ci.yml`) tem os jobs `quality`, `test`, `e2e`, `evals` e `security`.


**`SESSION_SECRET` é obrigatória** para subir o app (`npm run dev`, `npm start`) e para rodar `npm test` e `npm run test:e2e` localmente: sem ela (ou com menos de 32 caracteres) o app falha ao montar, não no primeiro login. Ela precisa estar exportada no ambiente (`export SESSION_SECRET=...`) ou carregada com `node --env-file=.env`: o Vitest não lê o `.env` sozinho. Use um valor qualquer de teste, nunca um valor real em arquivo versionado. O CI injeta um valor fixo de teste, sem nenhum dado real, em `.github/workflows/ci.yml`.

Teste de tool calling dos provedores de LLM (Gemini principal, Groq reserva), sem dependências, com as chaves vindas do ambiente:

```
node scripts/teste-tool-calling.mjs
```

## Acesso e isolamento por padeiro

Regras do documento (RN13 a RN15, seção 5.0 e ADR 0005), já implementadas; quem escrever código novo as segue.

- Nenhuma consulta de dados de negócio sem filtro por padeiro (`usuario_id` no `where`); todo insert grava o `usuario_id`. `usuario_id` é `not null` em `produtos`, `vendas` e `previsoes` (migration 004), e o nome do produto é único por padeiro (`produtos_nome_uq` em `(usuario_id, lower(nome))`).
- Todas as rotas de negócio (`/produtos`, `/vendas`, `/previsao`, `/previsao/base`, `/previsoes/:id/aprovar`) usam `exigirLogin`; só `/health` e `/auth/*` são públicas. Rota nova de negócio nasce com `exigirLogin`.
- O `usuarioId` vem só da sessão (`usuarioDaSessao(req)`): nunca do corpo, da query, da URL nem do LLM. As tools do agente não têm esse parâmetro; o código o injeta por `ContextoTool`. O id de outro padeiro responde 404, como um id inexistente. A V7 de `salvar_previsao` roda antes da V3.
- Senha, hash e `SESSION_SECRET` nunca aparecem em log, resposta, issue ou PR; o corpo de `/auth/*` não vai para log, nem em erro. O log do agente tem `usuario_id` (número), nunca e-mail, senha ou token.
- Testes e e2e de dados entram logados por um helper único (`criarPadeiroLogado` em `tests/helpers/auth.ts`; `e2e/helpers/auth.ts` nos e2e) que cria um padeiro novo por teste e devolve a sessão; testes de isolamento usam dois padeiros. Os helpers de inserção (`criarProduto`, `criarVenda`, `criarHistorico`) recebem o `usuarioId`.
- Evals: a eval 5 (`injection_via_tool`, C13) ainda não cria um segundo padeiro; o ajuste dela (segundo padeiro no banco, verificando isolamento) e a eval 8 (`isolamento_agente`, cliente fake) são planejados.
- Seed: `garantirContaDemo` roda primeiro (cria ou atualiza a conta só se `DEMO_SENHA` estiver definida); o catálogo vai para a conta de demonstração, e só se ela não tiver produtos. Conta nova nasce sem produtos.

## Estrutura

```
projeto/
├── AGENTS.md
├── CLAUDE.md                     # só a linha: @AGENTS.md
├── .agents/
│   ├── skills/revisar-schema-tool/SKILL.md
│   └── agents/revisor-pr.md
├── .claude/skills -> ../.agents/skills      (symlink)
├── .claude/agents -> ../.agents/agents      (symlink)
├── .devcontainer/devcontainer.json
├── .husky/
├── .github/
│   ├── workflows/ci.yml
│   └── pull_request_template.md
├── .coderabbit.yaml
├── docs/
│   ├── regras-do-produto.md
│   └── adr/
├── scripts/teste-tool-calling.mjs
├── specs/previsao-estoque.md
├── frontend/
├── backend/
│   ├── agent/ (loop.ts, tools/, prompts/, llm/)
│   ├── auth/ (senha.ts, sessao.ts, middleware.ts)
│   └── db/migrations/
├── evals/   e2e/   tests/
├── .env.example
└── README.md
```

## Convenções

- Commits e títulos de PR seguem Conventional Commits (`feat`, `fix`, `chore`, `docs`, `test`, `refactor`, `ci`), pequenos e descritivos, em inglês.
- Mensagens de commit e títulos de PR em inglês, no formato Conventional Commits; descrição do PR, identificadores de domínio, interface e documentação em português do Brasil.
- Todo PR cita o critério C# da spec que implementa (ou diz que é infraestrutura).
- Comentários do agente de revisão são respondidos em commits seguintes (`fix: ... (review)`) e na conversa do PR.
- Identificadores de domínio em português (`produto`, `venda`, `previsao`, nomes das tools e das tabelas); termos técnicos em inglês. Interface e documentação em português do Brasil.
- Chave de API só no backend; nunca no frontend. Nenhum valor real em arquivo versionado, log, issue ou PR; `.env` fica no `.gitignore`.
- Ao criar ou alterar uma tool em `backend/agent/tools/`, use a skill `revisar-schema-tool`. Antes de abrir cada PR, use o subagent `revisor-pr`.
