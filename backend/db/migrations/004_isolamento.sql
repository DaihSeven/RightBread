-- Isolamento por padeiro, passo final (RN15, ADR 0005, docs/regras-do-produto.md seção 3).
-- A 003 deixou usuario_id anulável em produtos, vendas e previsoes e o índice de nome global; aqui o código já
-- preenche o dono, então: atribui o que está sem dono à conta de demonstração, aplica NOT NULL e troca o índice.
-- previsao_itens não tem usuario_id (seção 3): herda o padeiro pela previsão, que passa a ter dono.

do $$
declare
  demo_id int;
begin
  select id into demo_id from usuarios where lower(email) = 'demo@paocerto.app.br';
  if demo_id is null then
    -- A 003 sempre reserva a conta; isto só protege um banco em que ela foi apagada à mão.
    insert into usuarios (email, senha_hash)
    values ('demo@paocerto.app.br', 'senha-invalida-migration-004')
    returning id into demo_id;
  end if;

  update produtos set usuario_id = demo_id where usuario_id is null;
  update vendas set usuario_id = demo_id where usuario_id is null;
  update previsoes set usuario_id = demo_id where usuario_id is null;
end $$;

alter table produtos alter column usuario_id set not null;
alter table vendas alter column usuario_id set not null;
alter table previsoes alter column usuario_id set not null;

-- Mesma comparação da 001 (lower(nome)), agora dentro da conta do padeiro (RN1). O nome do índice se mantém:
-- POST /produtos reconhece a violação por ele.
drop index produtos_nome_uq;
create unique index produtos_nome_uq on produtos (usuario_id, lower(nome));
