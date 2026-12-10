# ADR 0005 — Login por e-mail e senha, com hash scrypt e sessão em cookie

## Contexto

O produto atendia um dono único, sem autenticação. Passa a atender vários padeiros, cada um com os próprios produtos, vendas e previsões, e isso exige conta, sessão e isolamento de dados (RN13 a RN15). O frontend e a API ficam na mesma origem (ADR 0003), o plano de hospedagem é gratuito e o modelo de LLM tem cota limitada (ADR 0004), que o cadastro aberto passa a dividir entre todos.

## Decisão

- **Identificador e cadastro:** e-mail (minúsculas, sem espaços nas pontas, único sem diferenciar maiúsculas de minúsculas), com cadastro aberto e sem confirmação de e-mail.
- **Senha:** de 8 a 128 caracteres, sem exigir símbolo ou maiúscula. Guardada só como hash `scrypt` do `node:crypto`, sem dependência nova, com os parâmetros padrão do Node (N=16384, r=8, p=1), sal de 16 bytes e chave de 64 bytes, tudo guardado na própria string do hash. A comparação é em tempo constante.
- **Sessão:** cookie `httpOnly`, `SameSite=Lax` e, em produção, `Secure`, com um token JWT HS256 assinado por `SESSION_SECRET` (mínimo de 32 caracteres), válido por `SESSION_DIAS` dias (padrão 7). Rotas de escrita que recebem corpo só aceitam `application/json`. Nenhum token em `localStorage`.
- **Login:** a mensagem é sempre "E-mail ou senha incorretos." (401 `credenciais_invalidas`), e para e-mail inexistente o servidor também gasta a conferência de um hash, para a resposta não diferenciar os dois casos.
- **Cadastro com e-mail repetido:** 409 `email_ja_cadastrado`.
- **Isolamento:** `usuario_id` em `produtos`, `vendas` e `previsoes`; toda consulta filtra por ele; o `usuarioId` vem só da sessão e nunca do corpo, da query ou do LLM; id de outro padeiro responde 404; a V7 barra produto de outro padeiro em `salvar_previsao` (roda antes da V3, que depois barra produto do próprio padeiro fora da consulta); o banco reforça com `unique (id, usuario_id)` em `produtos` e chave estrangeira composta em `vendas`.
- **Rate limit:** rotas `/auth` por IP; `POST /previsao` por padeiro e por IP. O servidor confia no proxy para ver o IP real.
- **Deploy:** a inicialização roda `npm run db:migrate && npm run db:seed && npm start`. O seed é idempotente e só mexe na conta de demonstração quando `DEMO_SENHA` está definida; sem ele no deploy, a conta que recebeu os dados existentes ficaria com a senha inválida da migration.
- **Dados existentes:** a migration 003 atribui as linhas existentes a um padeiro de demonstração com `senha_hash` inválido; o seed grava o hash verdadeiro, a partir de `DEMO_SENHA`, e nunca há senha padrão no código. Premissa: todos os dados existentes hoje são fictícios, do seed. Regra para o futuro: antes de aplicar a migration num banco com dados reais, criar uma conta privada para o dono desses dados e reatribuí-los a ela, para que não fiquem na conta pública de demonstração.

## Alternativas descartadas

- **`bcrypt` ou `argon2`:** pedem pacote nativo, o que arrisca o build na plataforma de deploy.
- **Sessão guardada no Postgres:** permitiria revogar, mas custa mais uma tabela e uma consulta por requisição.
- **Senha de 8 a 32 caracteres:** o limite de 128 já protege a CPU do hash e não obriga o padeiro a encurtar a senha.
- **Confirmação de e-mail, recuperação de senha, login social, perfis e papéis, compartilhamento entre padeiros e autenticação em dois fatores:** fora do escopo desta versão.
- **Token em `localStorage` ou cabeçalho `Authorization`:** ficaria ao alcance de JavaScript.

## Consequências

- **Sem revogação:** o logout só apaga o cookie; um token roubado vale até expirar. Trocar `SESSION_SECRET` em produção desconecta todos os padeiros, o que é aceitável.
- **Enumeração de e-mails:** o cadastro revela se um e-mail existe (409). Aceito nesta escala.
- **Sem recuperação de senha nem confirmação de e-mail:** quem esquecer a senha cria outra conta, e o e-mail não é verificado. É limitação a declarar no README (planejado, no PR do README, que hoje só tem o título), não bug.
- **Cota do modelo dividida:** o cadastro aberto divide o limite gratuito entre todos os padeiros; o rate limit por padeiro e por IP reduz o risco, mas não o elimina.
- **Dado pessoal:** o e-mail é dado pessoal (LGPD); o README deve avisar que é um projeto acadêmico e pedir para não usar dados reais (planejado, no PR do README).
- **Testes:** quase todos precisam de um padeiro logado, resolvido por um helper único; entram a eval 8 e o ajuste da eval 5.
- **Migration em produção:** a 003 altera três tabelas no `main` do Neon e deve ser testada antes num branch copiado.
