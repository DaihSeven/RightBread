-- Usuários e isolamento por padeiro (RN13-RN15, ADR 0005, docs/regras-do-produto.md seção 3).
--
-- Decisão do Passo 0 (PR de backend de login): usuario_id fica ANULÁVEL nesta migration. O código existente
-- (POST /produtos, POST /vendas, salvar_previsao) ainda não o preenche — isso é o PR de isolamento, que liga
-- as rotas e só então faz "alter column ... set not null" nas três colunas. Aplicar o not null aqui quebraria
-- todo insert do código atual. docs/regras-do-produto.md descreve o estado final (com not null); esta migration
-- é um passo intermediário documentado aqui, não no documento (que não muda nesta PR).

create table usuarios (
  id          serial primary key,
  email       text not null,
  senha_hash  text not null,
  criado_em   timestamptz not null default now()
);
create unique index usuarios_email_uq on usuarios (lower(email));

alter table produtos add column usuario_id int references usuarios (id) on delete cascade;
alter table vendas add column usuario_id int references usuarios (id) on delete cascade;
alter table previsoes add column usuario_id int references usuarios (id) on delete cascade;

-- produtos_nome_uq CONTINUA em (lower(nome)) global nesta migration, de propósito: com usuario_id anulável e o
-- código ainda não preenchendo essa coluna, um índice (usuario_id, lower(nome)) pararia de barrar nome repetido
-- (NULL nunca é igual a NULL para unicidade). A troca para "único por padeiro" é do PR de isolamento, junto do
-- NOT NULL (mesma decisão do Passo 0 para as outras colunas).

-- Integridade composta: nem um erro de código grava a venda de um padeiro em produto de outro (seção 3).
alter table produtos add constraint produtos_id_usuario_uq unique (id, usuario_id);
alter table vendas add constraint vendas_produto_usuario_fk foreign key (produto_id, usuario_id) references produtos (id, usuario_id);

create index vendas_usuario_data_idx on vendas (usuario_id, data);
create index previsoes_usuario_idx on previsoes (usuario_id, criado_em desc);

-- Conta de demonstração: reservada SEMPRE (banco novo ou com dados), com um senha_hash que nunca confere
-- (compararSenha rejeita o formato antes de chegar ao scrypt). Assim ninguém consegue cadastrar o e-mail demo
-- antes do seed e ficar com a conta que recebe os dados de demonstração. O e-mail precisa bater com DEMO_EMAIL
-- de backend/db/seed.ts: o seed, com DEMO_SENHA definida, faz upsert nesse mesmo e-mail e troca este hash
-- inválido pelo hash real; sem DEMO_SENHA, não altera nada.
-- Backfill: se já houver linhas em produtos, vendas ou previsoes, atribui todas a essa conta.
do $$
declare
  demo_id int;
  ha_dados boolean;
begin
  insert into usuarios (email, senha_hash)
  values ('demo@paocerto.app.br', 'senha-invalida-migration-003')
  returning id into demo_id;

  select exists (select 1 from produtos) or exists (select 1 from vendas) or exists (select 1 from previsoes)
    into ha_dados;

  if ha_dados then
    update produtos set usuario_id = demo_id where usuario_id is null;
    update vendas set usuario_id = demo_id where usuario_id is null;
    update previsoes set usuario_id = demo_id where usuario_id is null;
  end if;
end $$;
