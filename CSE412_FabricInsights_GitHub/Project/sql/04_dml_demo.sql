-- =====================================================================
-- CSE 412 Midterm - Part 3: INSERT / UPDATE / DELETE demo
-- Each step shows the affected rows before and after the change.
-- These statements modify the data; run setup.sql to reset afterwards.
-- =====================================================================

\echo '== INSERT: install a second lithography tool on the pilot line =='
SELECT machine_id, machine_name, machine_type, status, line_id
FROM machine WHERE line_id = 4 ORDER BY machine_id;

INSERT INTO machine (machine_name, machine_type, status, line_id)
VALUES ('LITH-D2', 'Lithography', 'idle', 4);

-- Its first event: the new tool comes online idle.
INSERT INTO machine_event (machine_id, event_type, start_time, end_time)
SELECT machine_id, 'idle', TIMESTAMP '2026-10-24 00:00', NULL
FROM machine WHERE machine_name = 'LITH-D2';

SELECT m.machine_id, m.machine_name, m.status, e.event_type, e.start_time, e.end_time
FROM machine m JOIN machine_event e ON e.machine_id = m.machine_id
WHERE m.machine_name = 'LITH-D2';

\echo '== UPDATE: take Machine 12 down for maintenance =='
SELECT machine_id, machine_name, status FROM machine WHERE machine_id = 12;
SELECT event_id, event_type, start_time, end_time
FROM machine_event WHERE machine_id = 12 AND end_time IS NULL;

-- Close the machine's open event and record the new state.
UPDATE machine_event
SET end_time = TIMESTAMP '2026-10-24 00:00'
WHERE machine_id = 12 AND end_time IS NULL;

INSERT INTO machine_event (machine_id, event_type, start_time, end_time)
VALUES (12, 'maintenance', TIMESTAMP '2026-10-24 00:00', NULL);

UPDATE machine
SET status = 'maintenance'
WHERE machine_id = 12;

SELECT machine_id, machine_name, status FROM machine WHERE machine_id = 12;
SELECT event_id, event_type, start_time, end_time
FROM machine_event WHERE machine_id = 12 ORDER BY start_time DESC LIMIT 2;

\echo '== DELETE: purge cancelled jobs (their job_machine rows cascade) =='
SELECT j.job_id, j.product_name, j.status, COUNT(jm.machine_id) AS steps_recorded
FROM production_job j LEFT JOIN job_machine jm ON jm.job_id = j.job_id
WHERE j.status = 'cancelled'
GROUP BY j.job_id ORDER BY j.job_id;

DELETE FROM production_job
WHERE status = 'cancelled';

SELECT COUNT(*) AS cancelled_jobs_left FROM production_job WHERE status = 'cancelled';
SELECT COUNT(*) AS orphaned_job_machine_rows
FROM job_machine jm
WHERE NOT EXISTS (SELECT 1 FROM production_job j WHERE j.job_id = jm.job_id);

\echo '== CHECK constraint: an out-of-range utilization rate is rejected =='
-- Expected to fail with a check-constraint violation.
INSERT INTO utilization_record (machine_id, record_time, utilization_rate, workload)
VALUES (1, TIMESTAMP '2026-10-24 00:00', 120.00, 10);
