#!/bin/sh
# Prepares an empty PostgreSQL for the Vercel mode tests, with the roles Supabase has and this project's tables.
# Usage: scripts/test-database.sh postgres://postgres:postgres@127.0.0.1:5432/postgres
set -e
psql "$1" -v ON_ERROR_STOP=1 -q <<'SQL'
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
SQL
psql "$1" -v ON_ERROR_STOP=1 -q -f "$(dirname "$0")/../supabase/esquema.sql"
