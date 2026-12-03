-- Least-privilege runtime role and server-side limits for PostgreSQL. Run it as a migration with the role that owns
-- the schema; replace public.notes with your tables. The comments name the rules each statement serves.

-- The application logs in as app_runtime, never as the owner or a superuser (PG-005). Its password is set out of
-- band (\password app_runtime, or the provider's console) and never written into a migration (DB-009).
create role app_runtime login nosuperuser nocreatedb nocreaterole nobypassrls;

-- Limits that hold whatever the client does (PG-002, PG-003).
alter role app_runtime set statement_timeout = '5s';
alter role app_runtime set idle_in_transaction_session_timeout = '10s';

-- PostgreSQL 15 and later already do this; older servers let every role create objects in public.
revoke create on schema public from public;

grant usage on schema public to app_runtime;
grant select, insert, update, delete on all tables in schema public to app_runtime;
alter default privileges in schema public grant select, insert, update, delete on tables to app_runtime;

-- A SECURITY DEFINER function runs with its owner's rights. An empty search_path stops a caller from shadowing the
-- objects it uses, so everything inside is schema-qualified (PG-004).
create or replace function public.note_count(p_owner uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) from public.notes where owner = p_owner;
$$;

revoke execute on function public.note_count(uuid) from public;
grant execute on function public.note_count(uuid) to app_runtime;
