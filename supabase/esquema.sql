-- BYD Pulse na Supabase. Cola tudo no SQL Editor e carrega em Run. Pode correr mais do que uma vez.
-- O conteúdo chega aqui já cifrado: estas tabelas só mostram códigos, horas e tamanhos.

create sequence if not exists public.pulse_version;

-- Um registo por ficheiro pequeno (definições, sessão, última leitura…). body vazio = apagado.
create table if not exists public.pulse_docs (
  key text primary key,
  owner text not null,
  version bigint not null,
  body text,
  updated_at timestamptz not null default now()
);

-- Uma linha por leitura (h) ou evento (e).
create table if not exists public.pulse_lines (
  id bigint generated always as identity primary key,
  key text not null,
  owner text not null,
  kind text not null,
  k text not null,
  body text not null,
  unique (key, k)
);
create index if not exists pulse_lines_key_id on public.pulse_lines (key, id);

-- Só uma leitura do carro de cada vez.
create table if not exists public.pulse_locks (
  name text primary key,
  holder text not null,
  until timestamptz not null
);

-- Tentativas de login recentes.
create table if not exists public.pulse_attempts (
  id bigint generated always as identity primary key,
  bucket text not null,
  at timestamptz not null default now()
);
create index if not exists pulse_attempts_bucket on public.pulse_attempts (bucket, at);

create or replace function public.pulse_save(p_docs jsonb, p_lines jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  saved_docs jsonb;
  saved_lines jsonb;
begin
  with up as (
    insert into public.pulse_docs as d (key, owner, version, body, updated_at)
    select x.key, x.owner, nextval('public.pulse_version'), x.body, now()
    from jsonb_to_recordset(p_docs) as x(key text, owner text, body text)
    on conflict (key) do update set owner = excluded.owner, version = excluded.version, body = excluded.body, updated_at = now()
    returning d.key, d.version
  ) select coalesce(jsonb_agg(jsonb_build_object('key', key, 'version', version)), '[]') into saved_docs from up;
  with ins as (
    insert into public.pulse_lines as l (key, owner, kind, k, body)
    select x.v->>'key', x.v->>'owner', x.v->>'kind', x.v->>'k', x.v->>'body'
    from jsonb_array_elements(p_lines) with ordinality as x(v, n)
    order by x.n
    on conflict (key, k) do nothing
    returning l.id, l.key, l.k
  ) select coalesce(jsonb_agg(jsonb_build_object('id', id, 'key', key, 'k', k)), '[]') into saved_lines from ins;
  return jsonb_build_object('docs', saved_docs, 'lines', saved_lines);
end $$;

create or replace function public.pulse_lock(p_name text, p_holder text, p_seconds int) returns boolean
language plpgsql set search_path = '' as $$
begin
  insert into public.pulse_locks as l (name, holder, until)
  values (p_name, p_holder, now() + make_interval(secs => p_seconds))
  on conflict (name) do update set holder = excluded.holder, until = excluded.until
  where l.until < now() or l.holder = excluded.holder;
  return found;
end $$;

create or replace function public.pulse_unlock(p_name text, p_holder text) returns void
language sql set search_path = '' as $$
  delete from public.pulse_locks where name = p_name and holder = p_holder;
$$;

-- Conta a tentativa e diz se ainda está dentro do limite. Uma de cada vez, para pedidos em paralelo não passarem.
create or replace function public.pulse_attempt(p_bucket text, p_seconds int, p_max int) returns boolean
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_bucket, 0));
  delete from public.pulse_attempts where at < now() - interval '1 day';
  if (select count(*) from public.pulse_attempts where bucket = p_bucket and at > now() - make_interval(secs => p_seconds)) >= p_max then
    return false;
  end if;
  insert into public.pulse_attempts (bucket) values (p_bucket);
  return true;
end $$;

create or replace function public.pulse_attempts_clear(p_bucket text) returns void
language sql set search_path = '' as $$
  delete from public.pulse_attempts where bucket = p_bucket;
$$;

create or replace function public.pulse_usage(p_owner text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(u), '[]') from (
    select kind, count(distinct key) as files, sum(octet_length(body)) as bytes
    from public.pulse_lines where owner = p_owner group by kind
  ) u;
$$;

-- Tamanho de toda a base de dados, como a Supabase o conta para o limite de 500 MB do plano gratuito.
-- security definer: só o dono da base de dados pode medir todas.
create or replace function public.pulse_db_size() returns bigint
language sql stable security definer set search_path = '' as $$
  select sum(pg_catalog.pg_database_size(datname))::bigint from pg_catalog.pg_database;
$$;

create or replace function public.pulse_count(p_key text) returns bigint
language sql stable set search_path = '' as $$
  select count(*) from public.pulse_lines where key = p_key;
$$;

create or replace function public.pulse_prune(p_key text, p_keep int) returns void
language sql set search_path = '' as $$
  delete from public.pulse_lines where key = p_key and id <= (
    select id from public.pulse_lines where key = p_key order by id desc offset p_keep limit 1
  );
$$;

create or replace function public.pulse_drop_owner(p_owner text) returns void
language plpgsql set search_path = '' as $$
begin
  delete from public.pulse_lines where owner = p_owner;
  update public.pulse_docs set body = null, version = nextval('public.pulse_version'), updated_at = now()
  where owner = p_owner and body is not null;
end $$;

-- Só a chave secreta (service_role) chega aqui. As chaves públicas não leem nem escrevem nada.
alter table public.pulse_docs enable row level security;
alter table public.pulse_lines enable row level security;
alter table public.pulse_locks enable row level security;
alter table public.pulse_attempts enable row level security;

revoke all on public.pulse_docs, public.pulse_lines, public.pulse_locks, public.pulse_attempts from public, anon, authenticated;
revoke all on sequence public.pulse_version from public, anon, authenticated;
grant select, insert, update, delete on public.pulse_docs, public.pulse_lines, public.pulse_locks, public.pulse_attempts to service_role;
grant usage, select on sequence public.pulse_version to service_role;

do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'pulse\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
