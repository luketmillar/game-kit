-- The token itself lives only in server environment variables; this migration stores its SHA-256 hash.
create table public.twixt_rooms (
  code text primary key check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and data ->> 'kind' = 'twixt' and data ->> 'code' = code),
  version integer not null check (version >= 0 and (data ->> 'version')::integer = version),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index twixt_rooms_expiry_idx on public.twixt_rooms (expires_at);
alter table public.twixt_rooms enable row level security;
revoke all on public.twixt_rooms from public, anon, authenticated;
grant select, insert, update, delete on public.twixt_rooms to anon;
create policy twixt_server_read on public.twixt_rooms for select to anon using ((select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(coalesce(coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb ->> 'x-twixt-token', ''), 'UTF8')), 'hex')) = '2e2f74e519cbe6594d3437a56768f7d34b73892886e3c898d0cd2e9e457e1b66');
create policy twixt_server_create on public.twixt_rooms for insert to anon with check ((select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(coalesce(coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb ->> 'x-twixt-token', ''), 'UTF8')), 'hex')) = '2e2f74e519cbe6594d3437a56768f7d34b73892886e3c898d0cd2e9e457e1b66');
create policy twixt_server_update on public.twixt_rooms for update to anon using ((select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(coalesce(coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb ->> 'x-twixt-token', ''), 'UTF8')), 'hex')) = '2e2f74e519cbe6594d3437a56768f7d34b73892886e3c898d0cd2e9e457e1b66') with check ((select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(coalesce(coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb ->> 'x-twixt-token', ''), 'UTF8')), 'hex')) = '2e2f74e519cbe6594d3437a56768f7d34b73892886e3c898d0cd2e9e457e1b66');
create policy twixt_server_expire on public.twixt_rooms for delete to anon using (expires_at <= now() and (select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(coalesce(coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb ->> 'x-twixt-token', ''), 'UTF8')), 'hex')) = '2e2f74e519cbe6594d3437a56768f7d34b73892886e3c898d0cd2e9e457e1b66');
