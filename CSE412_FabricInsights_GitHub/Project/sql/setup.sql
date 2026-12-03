-- Build (or reset) the whole database: schema, then data.
-- Usage:  psql -d cse412_mfg -f Project/sql/setup.sql
\set ON_ERROR_STOP on
SET client_min_messages = warning;
\ir 01_schema.sql
\ir 02_data.sql
\echo 'Row counts:'
SELECT 'production_line' AS table_name, COUNT(*) AS row_count FROM production_line
UNION ALL SELECT 'machine',            COUNT(*) FROM machine
UNION ALL SELECT 'machine_event',      COUNT(*) FROM machine_event
UNION ALL SELECT 'utilization_record', COUNT(*) FROM utilization_record
UNION ALL SELECT 'production_job',     COUNT(*) FROM production_job
UNION ALL SELECT 'job_machine',        COUNT(*) FROM job_machine;
