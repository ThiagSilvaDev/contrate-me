-- The user Alloy reads Postgres statistics with. It cannot read any table of the app.
-- Each deploy runs this as the database owner, with a new password:
--   psql --set=password=<password> < postgres-monitor.sql
SELECT 'CREATE ROLE monitor' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'monitor') \gexec
ALTER ROLE monitor LOGIN PASSWORD :'password' CONNECTION LIMIT 5;
GRANT pg_monitor TO monitor;
