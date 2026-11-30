-- =====================================================================
--  Lista de Mercado — banco de dados (Supabase / Postgres)
--  Cole TUDO isto no Supabase: SQL Editor → New query → Run.
--  Pode rodar de novo sem problema (o script é idempotente).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Tabelas ----------

-- Uma "casa" é uma lista compartilhada (ex.: a família). Cada usuário pode
-- criar a sua ou entrar na de alguém usando o código de convite.
create table if not exists public.casas (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null default 'Minha casa',
  codigo      text not null unique,
  criado_por  uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now()
);

create table if not exists public.membros (
  casa_id    uuid not null references public.casas(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  nome       text not null default '',
  papel      text not null default 'membro' check (papel in ('dono','membro')),
  created_at timestamptz not null default now(),
  primary key (casa_id, user_id)
);

create table if not exists public.itens (
  id          uuid primary key default gen_random_uuid(),
  casa_id     uuid not null references public.casas(id) on delete cascade,
  nome        text not null check (char_length(nome) between 1 and 80),
  cat         text not null default 'outros',
  need        boolean not null default false,   -- falta em casa
  got         boolean not null default false,   -- já peguei no mercado
  updated_at  timestamptz not null default now(),
  created_at  timestamptz not null default now()
);
create index if not exists itens_casa_idx on public.itens(casa_id);

create table if not exists public.compras (
  id          uuid primary key default gen_random_uuid(),
  casa_id     uuid not null references public.casas(id) on delete cascade,
  ts          timestamptz not null,
  loja        text not null default 'Mercado',
  unidade     text not null default '',
  total       numeric(12,2) not null default 0,
  desconto    numeric(12,2) not null default 0,
  pagamento   text not null default '',
  itens       jsonb not null default '[]'::jsonb,
  origem      text not null default 'foto',
  criado_por  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists compras_casa_ts_idx on public.compras(casa_id, ts desc);

create table if not exists public.atividade (
  id       bigint generated always as identity primary key,
  casa_id  uuid not null references public.casas(id) on delete cascade,
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  acao     text not null,
  item     text not null default '',
  ts       timestamptz not null default now()
);
create index if not exists atividade_casa_ts_idx on public.atividade(casa_id, ts desc);

-- Controle de uso da leitura de cupom (só a função "ler-cupom" acessa)
create table if not exists public.leituras (
  id       bigint generated always as identity primary key,
  user_id  uuid not null references auth.users(id) on delete cascade,
  ts       timestamptz not null default now()
);
create index if not exists leituras_user_ts_idx on public.leituras(user_id, ts desc);

-- ---------- Funções auxiliares (rodam com privilégio, sem expor dados) ----------

create or replace function public.is_membro(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from membros where casa_id = c and user_id = auth.uid());
$$;

create or replace function public.is_dono(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from membros where casa_id = c and user_id = auth.uid() and papel = 'dono');
$$;

-- Código de convite curto e fácil de ditar (sem 0/O, 1/I)
create or replace function public.novo_codigo() returns text
language plpgsql as $$
declare
  alfabeto text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  c text;
begin
  loop
    c := '';
    for i in 1..6 loop
      c := c || substr(alfabeto, 1 + floor(random() * length(alfabeto))::int, 1);
    end loop;
    exit when not exists(select 1 from casas where codigo = c);
  end loop;
  return c;
end $$;

-- Cria uma casa nova e coloca quem chamou como dono
create or replace function public.criar_casa(p_nome text, p_meu_nome text)
returns uuid language plpgsql security definer set search_path = public as $$
declare nova uuid;
begin
  if auth.uid() is null then raise exception 'Faça login primeiro'; end if;
  insert into casas(nome, codigo, criado_por)
    values (coalesce(nullif(trim(p_nome), ''), 'Minha casa'), novo_codigo(), auth.uid())
    returning id into nova;
  insert into membros(casa_id, user_id, nome, papel)
    values (nova, auth.uid(), coalesce(nullif(trim(p_meu_nome), ''), 'Eu'), 'dono');
  return nova;
end $$;

-- Entra numa casa existente pelo código de convite
create or replace function public.entrar_casa(p_codigo text, p_meu_nome text)
returns uuid language plpgsql security definer set search_path = public as $$
declare alvo uuid;
begin
  if auth.uid() is null then raise exception 'Faça login primeiro'; end if;
  select id into alvo from casas where codigo = upper(trim(p_codigo));
  if alvo is null then raise exception 'Código não encontrado'; end if;
  insert into membros(casa_id, user_id, nome, papel)
    values (alvo, auth.uid(), coalesce(nullif(trim(p_meu_nome), ''), 'Membro'), 'membro')
    on conflict (casa_id, user_id) do nothing;
  return alvo;
end $$;

-- Gera um código novo (o antigo deixa de funcionar). Só o dono.
create or replace function public.trocar_codigo(p_casa uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not is_dono(p_casa) then raise exception 'Só o dono da casa pode fazer isso'; end if;
  c := novo_codigo();
  update casas set codigo = c where id = p_casa;
  return c;
end $$;

-- Mantém updated_at dos itens
create or replace function public.toca_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
drop trigger if exists itens_updated_at on public.itens;
create trigger itens_updated_at before update on public.itens
  for each row execute function public.toca_updated_at();

-- ---------- Segurança: cada um só vê os dados das casas de que participa ----------

alter table public.casas     enable row level security;
alter table public.membros   enable row level security;
alter table public.itens     enable row level security;
alter table public.compras   enable row level security;
alter table public.atividade enable row level security;
alter table public.leituras  enable row level security;   -- sem regras = ninguém do app acessa

drop policy if exists casas_ler   on public.casas;
drop policy if exists casas_dono  on public.casas;
create policy casas_ler  on public.casas for select using (is_membro(id));
create policy casas_dono on public.casas for update using (is_dono(id)) with check (is_dono(id));

drop policy if exists membros_ler     on public.membros;
drop policy if exists membros_editar  on public.membros;
drop policy if exists membros_sair    on public.membros;
create policy membros_ler    on public.membros for select using (is_membro(casa_id));
-- cada um muda o próprio nome; o dono pode mudar qualquer um
create policy membros_editar on public.membros for update
  using (user_id = auth.uid() or is_dono(casa_id))
  with check (user_id = auth.uid() or is_dono(casa_id));
-- sair da casa (a si mesmo) ou o dono remover alguém
create policy membros_sair   on public.membros for delete
  using (user_id = auth.uid() or is_dono(casa_id));

drop policy if exists itens_tudo on public.itens;
create policy itens_tudo on public.itens for all
  using (is_membro(casa_id)) with check (is_membro(casa_id));

drop policy if exists compras_ler     on public.compras;
drop policy if exists compras_inserir on public.compras;
drop policy if exists compras_apagar  on public.compras;
create policy compras_ler     on public.compras for select using (is_membro(casa_id));
create policy compras_inserir on public.compras for insert with check (is_membro(casa_id));
create policy compras_apagar  on public.compras for delete using (is_membro(casa_id));

-- histórico: todos registram, só o dono da casa lê
drop policy if exists atividade_inserir on public.atividade;
drop policy if exists atividade_ler     on public.atividade;
create policy atividade_inserir on public.atividade for insert
  with check (is_membro(casa_id) and user_id = auth.uid());
create policy atividade_ler on public.atividade for select using (is_dono(casa_id));

-- Permissões explícitas para usuários logados (funciona mesmo com
-- "Automatically expose new tables" desligado no projeto). As regras (RLS)
-- acima continuam decidindo QUAIS linhas cada um pode ver/alterar.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.itens to authenticated;
grant select, insert, delete on public.compras to authenticated;
grant select, insert on public.atividade to authenticated;
grant select, delete on public.membros to authenticated;
grant select on public.casas to authenticated;

-- Colunas que o app pode alterar diretamente (o resto só pelas funções acima):
-- ninguém consegue se promover a dono nem trocar o código na mão.
revoke update on public.membros from anon, authenticated;
grant  update (nome) on public.membros to authenticated;
revoke update on public.casas from anon, authenticated;
grant  update (nome) on public.casas to authenticated;
revoke insert, delete on public.casas from anon, authenticated;
revoke insert on public.membros from anon, authenticated;
revoke update on public.compras, public.atividade from anon, authenticated;
revoke all on public.casas, public.membros, public.itens, public.compras, public.atividade, public.leituras from anon;
revoke all on public.leituras from authenticated;

-- Só as funções acima podem ser chamadas pelo app
revoke all on function public.criar_casa(text, text)   from public, anon;
revoke all on function public.entrar_casa(text, text)  from public, anon;
revoke all on function public.trocar_codigo(uuid)      from public, anon;
grant execute on function public.criar_casa(text, text)  to authenticated;
grant execute on function public.entrar_casa(text, text) to authenticated;
grant execute on function public.trocar_codigo(uuid)     to authenticated;
grant execute on function public.is_membro(uuid) to authenticated;
grant execute on function public.is_dono(uuid)   to authenticated;

-- ---------- Tempo real: mudanças aparecem na hora em todos os celulares ----------
do $$
begin
  begin alter publication supabase_realtime add table public.itens;   exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.compras; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.membros; exception when duplicate_object then null; end;
end $$;
alter table public.itens   replica identity full;
alter table public.compras replica identity full;

-- a função ler-cupom (service_role) precisa registrar as leituras para o limite diário funcionar
grant select, insert, delete on public.leituras to service_role;

-- apagar uma lista inteira (só o dono). Itens, compras, membros e histórico vão junto (on delete cascade).
create or replace function public.apagar_casa(p_casa uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_dono(p_casa) then raise exception 'Só o dono pode apagar a lista'; end if;
  delete from public.casas where id = p_casa;
end $$;
revoke all on function public.apagar_casa(uuid) from public, anon;
grant execute on function public.apagar_casa(uuid) to authenticated;
