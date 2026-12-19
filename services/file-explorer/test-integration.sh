#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
image=${EXPLORER_TEST_PG_IMAGE:-postgres:16}
id=$(docker run --detach --rm --pull=never --memory 256m --tmpfs /var/lib/postgresql/data:rw,size=128m \
  -e POSTGRES_PASSWORD=temporary -p 127.0.0.1::5432 "$image")
trap 'docker rm -f "$id" >/dev/null 2>&1 || true' EXIT
for i in $(seq 1 90); do
  if docker exec "$id" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
port=$(docker port "$id" 5432/tcp | sed 's/.*://')
docker exec -i "$id" psql -v ON_ERROR_STOP=1 -U postgres >/dev/null <<'SQL'
CREATE ROLE hambaft_file_explorer_runtime LOGIN PASSWORD 'temporary';
CREATE TABLE public.af_user(uid bigint PRIMARY KEY,uuid uuid UNIQUE,deleted_at timestamptz);
CREATE TABLE public.af_workspace(workspace_id uuid PRIMARY KEY);
INSERT INTO af_user VALUES (1,'10000000-0000-4000-8000-000000000001',NULL),(2,'10000000-0000-4000-8000-000000000002',NULL);
INSERT INTO af_workspace VALUES ('30000000-0000-4000-8000-000000000001');
CREATE SCHEMA hambaft_agents;
CREATE FUNCTION hambaft_agents.valid_session(uuid,uuid) RETURNS TABLE(email text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT 'test@example.com'::text WHERE $1='20000000-0000-4000-8000-000000000001'
 AND $2 IN ('10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002')
$$;
REVOKE ALL ON FUNCTION hambaft_agents.valid_session(uuid,uuid) FROM PUBLIC;
SQL
docker exec -i "$id" psql -v ON_ERROR_STOP=1 -U postgres < "$here/../cloud-legacy/migrations/20261218010000_hambaft_file_explorer.sql" >/dev/null
docker exec -i "$id" psql -v ON_ERROR_STOP=1 -U postgres < "$here/schema.sql" >/dev/null
cd "$here"
EXPLORER_TEST_DATABASE_URL="postgres://hambaft_file_explorer_runtime:temporary@127.0.0.1:$port/postgres" node --test server.test.js
