export const analyses = [
  {
    id: 'utilization',
    title: 'Machine utilization',
    category: 'Performance',
    description: 'Rank equipment by average utilization during October 2026.',
    prompt: 'Which machines had the highest average utilization this month?',
    metric: 'avg_utilization_pct', label: 'machine_name', unit: '%',
    sql: `WITH params AS (SELECT TIMESTAMP '2026-10-24 00:00' AS now_ts)
      SELECT m.machine_id,m.machine_name,m.machine_type,
        ROUND(AVG(u.utilization_rate)::numeric,2) AS avg_utilization_pct,
        SUM(u.workload) AS wafers_processed
      FROM utilization_record u JOIN machine m USING(machine_id) CROSS JOIN params p
      WHERE u.record_time >= DATE_TRUNC('month',p.now_ts) AND u.record_time < p.now_ts
      GROUP BY m.machine_id,m.machine_name,m.machine_type
      ORDER BY avg_utilization_pct DESC LIMIT 10`
  },
  {
    id: 'idle',
    title: 'Idle time',
    category: 'Operations',
    description: 'Find machines with the most idle hours over the last seven days.',
    prompt: 'Which machines had the most idle time during the last seven days?',
    metric: 'idle_hours', label: 'machine_name', unit: ' hrs',
    sql: `WITH params AS (SELECT TIMESTAMP '2026-10-24 00:00' AS now_ts)
      SELECT m.machine_id,m.machine_name,pl.line_name,
        ROUND(SUM(EXTRACT(EPOCH FROM LEAST(COALESCE(e.end_time,p.now_ts),p.now_ts)
        - GREATEST(e.start_time,p.now_ts-INTERVAL '7 days'))/3600)::numeric,2) AS idle_hours
      FROM machine_event e JOIN machine m USING(machine_id) JOIN production_line pl USING(line_id)
      CROSS JOIN params p
      WHERE e.event_type='idle' AND e.start_time<p.now_ts
        AND COALESCE(e.end_time,p.now_ts)>p.now_ts-INTERVAL '7 days'
      GROUP BY m.machine_id,m.machine_name,pl.line_name
      ORDER BY idle_hours DESC LIMIT 10`
  },
  {
    id: 'downtime',
    title: 'Downtime analysis',
    category: 'Reliability',
    description: 'Separate stopped time from planned maintenance by machine.',
    prompt: 'Show total downtime for each machine during the last week.',
    metric: 'total_downtime_hours', label: 'machine_name', unit: ' hrs',
    sql: `WITH params AS (SELECT TIMESTAMP '2026-10-24 00:00' AS now_ts),
      clipped AS (
        SELECT e.machine_id,e.event_type,
          EXTRACT(EPOCH FROM LEAST(COALESCE(e.end_time,p.now_ts),p.now_ts)
          - GREATEST(e.start_time,p.now_ts-INTERVAL '7 days'))/3600 AS hours
        FROM machine_event e CROSS JOIN params p
        WHERE e.event_type IN ('stopped','maintenance') AND e.start_time<p.now_ts
          AND COALESCE(e.end_time,p.now_ts)>p.now_ts-INTERVAL '7 days'
      )
      SELECT m.machine_id,m.machine_name,
        ROUND(COALESCE(SUM(c.hours) FILTER(WHERE c.event_type='stopped'),0)::numeric,2) AS stopped_hours,
        ROUND(COALESCE(SUM(c.hours) FILTER(WHERE c.event_type='maintenance'),0)::numeric,2) AS maintenance_hours,
        ROUND(COALESCE(SUM(c.hours),0)::numeric,2) AS total_downtime_hours
      FROM machine m LEFT JOIN clipped c USING(machine_id)
      GROUP BY m.machine_id,m.machine_name ORDER BY total_downtime_hours DESC`
  },
  {
    id: 'bottlenecks',
    title: 'Potential bottlenecks',
    category: 'Performance',
    description: 'Identify high-utilization equipment and compare processing load.',
    prompt: 'Which machines appear to be bottlenecks in the production process?',
    metric: 'avg_utilization_pct', label: 'machine_name', unit: '%',
    sql: `WITH util AS (
        SELECT machine_id,AVG(utilization_rate) AS avg_util,SUM(workload) AS wafers
        FROM utilization_record GROUP BY machine_id
      ), jobs AS (
        SELECT machine_id,COUNT(*) AS lots_processed,AVG(processing_time) AS avg_processing_time
        FROM job_machine GROUP BY machine_id
      )
      SELECT m.machine_id,m.machine_name,m.machine_type,ROUND(u.avg_util::numeric,2) AS avg_utilization_pct,
        u.wafers AS wafers_processed,j.lots_processed,
        DATE_TRUNC('minute',j.avg_processing_time) AS avg_processing_per_lot,
        RANK() OVER(ORDER BY u.avg_util DESC) AS utilization_rank
      FROM machine m JOIN util u USING(machine_id) JOIN jobs j USING(machine_id)
      WHERE u.avg_util>=80 ORDER BY u.avg_util DESC`
  },
  {
    id: 'lines',
    title: 'Production-line comparison',
    category: 'Production',
    description: 'Compare average utilization and wafer throughput across lines.',
    prompt: 'Compare utilization of machines across production lines.',
    metric: 'avg_utilization_pct', label: 'line_name', unit: '%',
    sql: `SELECT pl.line_id,pl.line_name,pl.location,COUNT(DISTINCT m.machine_id) AS machines,
        ROUND(AVG(u.utilization_rate)::numeric,2) AS avg_utilization_pct,
        ROUND(MIN(u.utilization_rate)::numeric,2) AS min_window_pct,
        ROUND(MAX(u.utilization_rate)::numeric,2) AS max_window_pct,
        SUM(u.workload) AS wafers_processed
      FROM production_line pl JOIN machine m USING(line_id)
      JOIN utilization_record u USING(machine_id)
      GROUP BY pl.line_id,pl.line_name,pl.location ORDER BY avg_utilization_pct DESC`
  },
  {
    id: 'jobs',
    title: 'Longest completed jobs',
    category: 'Production',
    description: 'Compare elapsed, machine-processing, and queue time for completed lots.',
    prompt: 'Which production jobs took the longest time to complete?',
    sql: `SELECT j.job_id,j.product_name,j.quantity,j.start_time,j.end_time,
        JUSTIFY_INTERVAL(j.end_time-j.start_time) AS total_duration,
        JUSTIFY_INTERVAL(SUM(jm.processing_time)) AS processing_time,
        JUSTIFY_INTERVAL((j.end_time-j.start_time)-SUM(jm.processing_time)) AS queue_time
      FROM production_job j JOIN job_machine jm USING(job_id)
      WHERE j.status='completed' GROUP BY j.job_id
      ORDER BY total_duration DESC LIMIT 10`
  },
  {
    id: 'machine12',
    title: 'Machine 12 event history',
    category: 'Reliability',
    description: 'Review event activity for Machine 12 in the most recent 24 hours.',
    prompt: 'Show all machine events associated with Machine 12 during the last 24 hours.',
    sql: `WITH params AS (SELECT TIMESTAMP '2026-10-24 00:00' AS now_ts)
      SELECT e.event_id,m.machine_name,e.event_type,e.start_time,e.end_time,
        COALESCE(e.end_time,p.now_ts)-e.start_time AS duration
      FROM machine_event e JOIN machine m USING(machine_id) CROSS JOIN params p
      WHERE e.machine_id=12 AND COALESCE(e.end_time,p.now_ts)>p.now_ts-INTERVAL '24 hours'
      ORDER BY e.start_time`
  }
];

export function routeQuestion(text) {
  const q = text.toLowerCase();
  if (/machine\s*12|machine12|metro-b1/.test(q)) return 'machine12';
  if (/idle/.test(q)) return 'idle';
  if (/downtime|maintenance|stopped/.test(q)) return 'downtime';
  if (/bottleneck|capacity|constraint/.test(q)) return 'bottlenecks';
  if (/utilization|utilisation|busy/.test(q)) return 'utilization';
  if (/production line|production-line|compare lines|line performance/.test(q)) return 'lines';
  if (/longest|job duration|queue time|production job/.test(q)) return 'jobs';
  return null;
}
