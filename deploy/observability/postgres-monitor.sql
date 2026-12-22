-- The user Alloy reads Postgres statistics with. It cannot read any table of the app.
-- Run once as the database owner, with a password of your own:
--   psql "$DATABASE_URL" -v password="'a-long-password'" -f deploy/observability/postgres-monitor.sql
CREATE ROLE monitor LOGIN PASSWORD :password CONNECTION LIMIT 5;
GRANT pg_monitor TO monitor;
