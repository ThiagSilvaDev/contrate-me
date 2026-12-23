-- The user Alloy reads Postgres statistics with. It cannot read any table of the app.
-- Run once as the database owner, as docs/OBSERVABILITY.md says.
CREATE ROLE monitor LOGIN PASSWORD :password CONNECTION LIMIT 5;
GRANT pg_monitor TO monitor;
