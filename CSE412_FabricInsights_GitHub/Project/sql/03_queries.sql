-- =====================================================================
-- CSE 412 Midterm - Part 3: SELECT queries
-- One query per representative user request in the Phase 1 proposal.
--
-- The synthetic data covers the 30 days ending 2026-10-24 00:00, so each
-- query takes "now" from the params CTE. On live data, replace the
-- literal with NOW().
-- =====================================================================

\echo '== Q1. Which machines had the most idle time during the last seven days? =='
WITH params AS (SELECT TIMESTAMP '2026-10-24 00:00' AS now_ts)
SELECT m.machine_id,
       m.machine_name,
       l.line_name,
       ROUND(SUM(EXTRACT(EPOCH FROM
                 LEAST(COALESCE(e.end_time, p.now_ts), p.now_ts)
               - GREATEST(e.start_time, p.now_ts - INTERVAL '7 days'))) / 3600, 2) AS idle_hours
FROM machine_event e
JOIN machine m         ON m.machine_id = e.machine_id
JOIN production_line l ON l.line_id = m.line_id
CROSS JOIN params p
WHERE e.event_type = 'idle'
  AND e.start_time < p.now_ts
  AND COALESCE(e.end_time, p.now_ts) > p.now_ts - INTERVAL '7 days'
GROUP BY m.machine_id, m.machine_name, l.line_name
ORDER BY idle_hours DESC
LIMIT 10;

\echo '== Q2. Which machines had the highest average utilization rate this month? =='
WITH params AS (SELECT TIMESTAMP '2026-10-24 00:00' AS now_ts)
SELECT m.machine_id,
       m.machine_name,
       m.machine_type,
       ROUND(AVG(u.utilization_rate), 2) AS avg_utilization_pct,
       SUM(u.workload)                   AS wafers_processed
FROM utilization_record u
JOIN machine m ON m.machine_id = u.machine_id
CROSS JOIN params p
WHERE u.record_time >= DATE_TRUNC('month', p.now_ts)
  AND u.record_time <  p.now_ts
GROUP BY m.machine_id, m.machine_name, m.machine_type
ORDER BY avg_utilization_pct DESC
LIMIT 10;

\echo '== Q3. Show the total downtime for each machine during the last week. =='
-- Downtime = time spent 'stopped' (unplanned) or in 'maintenance' (planned).
WITH params AS (SELECT TIMESTAMP '2026-10-24 00:00' AS now_ts),
clipped AS (
    SELECT e.machine_id,
           e.event_type,
           EXTRACT(EPOCH FROM
                 LEAST(COALESCE(e.end_time, p.now_ts), p.now_ts)
               - GREATEST(e.start_time, p.now_ts - INTERVAL '7 days')) / 3600 AS hours
    FROM machine_event e
    CROSS JOIN params p
    WHERE e.event_type IN ('stopped', 'maintenance')
      AND e.start_time < p.now_ts
      AND COALESCE(e.end_time, p.now_ts) > p.now_ts - INTERVAL '7 days'
)
SELECT m.machine_id,
       m.machine_name,
       ROUND(COALESCE(SUM(c.hours) FILTER (WHERE c.event_type = 'stopped'), 0), 2)     AS stopped_hours,
       ROUND(COALESCE(SUM(c.hours) FILTER (WHERE c.event_type = 'maintenance'), 0), 2) AS maintenance_hours,
       ROUND(COALESCE(SUM(c.hours), 0), 2)                                              AS total_downtime_hours
FROM machine m
LEFT JOIN clipped c ON c.machine_id = m.machine_id
GROUP BY m.machine_id, m.machine_name
ORDER BY total_downtime_hours DESC;

\echo '== Q4. Which machines appear to be bottlenecks in the production process? =='
-- A bottleneck runs near capacity yet moves the fewest wafers per hour
-- and has the longest per-lot processing time.
WITH util AS (
    SELECT machine_id,
           AVG(utilization_rate) AS avg_util,
           SUM(workload)         AS wafers
    FROM utilization_record
    GROUP BY machine_id
),
jobs AS (
    SELECT machine_id,
           COUNT(*)             AS lots_processed,
           AVG(processing_time) AS avg_processing_time
    FROM job_machine
    GROUP BY machine_id
)
SELECT m.machine_id,
       m.machine_name,
       m.machine_type,
       ROUND(u.avg_util, 2)                                  AS avg_utilization_pct,
       u.wafers                                              AS wafers_processed,
       j.lots_processed,
       DATE_TRUNC('minute', j.avg_processing_time)           AS avg_processing_per_lot,
       RANK() OVER (ORDER BY u.avg_util DESC)                AS utilization_rank
FROM machine m
JOIN util u ON u.machine_id = m.machine_id
JOIN jobs j ON j.machine_id = m.machine_id
WHERE u.avg_util >= 80
ORDER BY u.avg_util DESC;

\echo '== Q5. Compare the utilization of machines on different production lines. =='
SELECT l.line_id,
       l.line_name,
       l.location,
       COUNT(DISTINCT m.machine_id)       AS machines,
       ROUND(AVG(u.utilization_rate), 2)  AS avg_utilization_pct,
       ROUND(MIN(u.utilization_rate), 2)  AS min_window_pct,
       ROUND(MAX(u.utilization_rate), 2)  AS max_window_pct,
       SUM(u.workload)                    AS wafers_processed
FROM production_line l
JOIN machine m            ON m.line_id = l.line_id
JOIN utilization_record u ON u.machine_id = m.machine_id
GROUP BY l.line_id, l.line_name, l.location
ORDER BY avg_utilization_pct DESC;

\echo '== Q6. Which production jobs took the longest time to complete? =='
-- Queue time = total elapsed time minus time actually spent on machines.
SELECT j.job_id,
       j.product_name,
       j.quantity,
       j.start_time,
       j.end_time,
       JUSTIFY_INTERVAL(j.end_time - j.start_time)                           AS total_duration,
       JUSTIFY_INTERVAL(SUM(jm.processing_time))                             AS processing_time,
       JUSTIFY_INTERVAL((j.end_time - j.start_time) - SUM(jm.processing_time)) AS queue_time
FROM production_job j
JOIN job_machine jm ON jm.job_id = j.job_id
WHERE j.status = 'completed'
GROUP BY j.job_id
ORDER BY total_duration DESC
LIMIT 10;

\echo '== Q7. Show all machine events associated with Machine 12 during the last 24 hours. =='
WITH params AS (SELECT TIMESTAMP '2026-10-24 00:00' AS now_ts)
SELECT e.event_id,
       m.machine_name,
       e.event_type,
       e.start_time,
       e.end_time,
       COALESCE(e.end_time, p.now_ts) - e.start_time AS duration
FROM machine_event e
JOIN machine m ON m.machine_id = e.machine_id
CROSS JOIN params p
WHERE e.machine_id = 12
  AND COALESCE(e.end_time, p.now_ts) > p.now_ts - INTERVAL '24 hours'
ORDER BY e.start_time;
