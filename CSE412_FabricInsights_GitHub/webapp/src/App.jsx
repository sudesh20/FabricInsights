import { useEffect, useMemo, useState } from 'react';
import {
  Activity, AlertTriangle, ArrowDownToLine, ArrowRight, BarChart3, Boxes, Check,
  ChevronRight, CircleHelp, Clock3, Factory, Gauge, HardDrive, LayoutDashboard,
  LoaderCircle, Search, Settings2, ShieldCheck, Wrench, X
} from 'lucide-react';
import { getDatabase } from './data/db.js';
import { analyses, routeQuestion } from './data/queries.js';

const fmt = (value, digits = 1) => Number(value ?? 0).toLocaleString(undefined, { maximumFractionDigits: digits });
const columnNames = {
  machine_id: 'Machine ID', machine_name: 'Machine', machine_type: 'Equipment type', line_id: 'Line ID',
  line_name: 'Production line', location: 'Location', event_id: 'Event ID', event_type: 'Event type',
  start_time: 'Started', end_time: 'Ended', record_id: 'Record ID', record_time: 'Recorded at',
  utilization_rate: 'Utilization', utilization_rate_pct: 'Utilization', utilization_pct: 'Utilization',
  avg_utilization_pct: 'Average utilization', avg_utilization: 'Average utilization',
  avg_processing_per_lot: 'Avg. processing time', wafers_processed: 'Wafers processed',
  total_downtime_hours: 'Total downtime', stopped_hours: 'Stopped time', maintenance_hours: 'Maintenance time',
  idle_hours: 'Idle time', avg_workload: 'Average workload', min_window_pct: 'Lowest window',
  max_window_pct: 'Highest window', utilization_rank: 'Utilization rank', lots_processed: 'Lots processed',
  duration: 'Duration', total_duration: 'Elapsed time', processing_time: 'Processing time', queue_time: 'Queue time',
  job_id: 'Job ID', product_name: 'Product', quantity: 'Quantity', status: 'Status', machines: 'Machines', rows: 'Rows'
};
const columnLabel = (key) => columnNames[key] || key.split('_').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
const tableInfo = [
  ['Production lines', 'Production areas and locations', '4'],
  ['Machines', 'Equipment, type, operating status, and assigned line', '24'],
  ['Machine events', 'Running, idle, stopped, and maintenance history', '5,826'],
  ['Utilization records', 'Utilization and wafer workload by four-hour window', '4,320'],
  ['Production jobs', 'Wafer lots, product, quantity, and completion state', '160'],
  ['Job machine steps', 'Equipment sequence and processing time for each job', '812'],
];
const schemaInfo = [
  ['Production lines', 'Line ID, name, location', 'Line ID', '—'],
  ['Machines', 'Machine ID, name, type, status, line ID', 'Machine ID', 'Line ID → Production lines'],
  ['Machine events', 'Event ID, machine ID, type, start, end', 'Event ID', 'Machine ID → Machines'],
  ['Utilization records', 'Record ID, machine ID, time, utilization, workload', 'Record ID', 'Machine ID → Machines'],
  ['Production jobs', 'Job ID, product, quantity, status, start, end', 'Job ID', '—'],
  ['Job machine steps', 'Job ID, machine ID, sequence, processing time', 'Job ID + Machine ID', 'Job ID → Jobs; Machine ID → Machines'],
];

function App() {
  const [db, setDb] = useState(null);
  const [boot, setBoot] = useState('loading');
  const [bootError, setBootError] = useState('');
  const [page, setPage] = useState('Overview');
  const [overview, setOverview] = useState(null);
  const [question, setQuestion] = useState('');
  const [selected, setSelected] = useState('auto');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [llmAvailable, setLlmAvailable] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    let alive = true;
    getDatabase((state) => { if (alive && state === 'seeding') setBoot(state); })
      .then(async (database) => {
        if (!alive) return;
        setDb(database);
        const [{ rows: totals }, { rows: lines }, { rows: statuses }, { rows: counts }] = await Promise.all([
          database.query(`SELECT (SELECT COUNT(*) FROM production_line) AS lines,
            (SELECT COUNT(*) FROM machine) AS machines,
            (SELECT COUNT(*) FROM production_job) AS jobs,
            (SELECT ROUND(AVG(utilization_rate)::numeric,1) FROM utilization_record) AS utilization,
            (SELECT COUNT(*) FROM machine_event WHERE event_type IN ('stopped','maintenance')) AS downtime_events`),
          database.query(`SELECT pl.line_id,pl.line_name,pl.location,
            ROUND(AVG(u.utilization_rate)::numeric,1) AS avg_utilization,
            SUM(u.workload) AS wafers_processed
            FROM production_line pl JOIN machine m USING(line_id)
            JOIN utilization_record u USING(machine_id)
            GROUP BY pl.line_id,pl.line_name,pl.location ORDER BY avg_utilization DESC`),
          database.query('SELECT status,COUNT(*)::int AS count FROM machine GROUP BY status ORDER BY status'),
          database.query(`SELECT 'production_line' AS table_name,COUNT(*)::int AS rows FROM production_line
            UNION ALL SELECT 'machine',COUNT(*)::int FROM machine
            UNION ALL SELECT 'machine_event',COUNT(*)::int FROM machine_event
            UNION ALL SELECT 'utilization_record',COUNT(*)::int FROM utilization_record
            UNION ALL SELECT 'production_job',COUNT(*)::int FROM production_job
            UNION ALL SELECT 'job_machine',COUNT(*)::int FROM job_machine`),
        ]);
        if (alive) setOverview({ ...totals[0], lines, statuses, counts });
        try {
          const response = await fetch('/api/status');
          const data = await response.json();
          if (alive) setLlmAvailable(Boolean(data.llmEnabled));
        } catch { if (alive) setLlmAvailable(false); }
        if (alive) setBoot('ready');
      })
      .catch((error) => {
        if (alive) { setBoot('error'); setBootError(error?.message || 'Could not initialize the sample database.'); }
      });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 2800);
    return () => clearTimeout(timer);
  }, [toast]);

  const runAnalysis = async (analysisId = selected, prompt = question) => {
    if (!db) return;
    setBusy(true);
    try {
      let id = analysisId;
      if (id === 'auto') {
        if (llmAvailable && prompt.trim()) {
          const response = await fetch('/api/route', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ question: prompt.trim() }),
          });
          if (!response.ok) throw new Error('Question routing could not complete. Select an analysis from the list.');
          const data = await response.json();
          id = data.analysis;
        } else id = routeQuestion(prompt);
      }
      const analysis = analyses.find((item) => item.id === id);
      if (!analysis) {
        setToast('Choose an analysis or ask a question about utilization, idle time, downtime, bottlenecks, lines, jobs, or Machine 12.');
        return;
      }
      const { rows } = await db.query(analysis.sql);
      setResult({ analysis, rows, prompt: prompt || analysis.prompt, routedBy: llmAvailable && analysisId === 'auto' ? 'AI assisted' : 'Database query' });
      setPage('Analysis workspace');
    } catch (error) {
      setToast(error?.message || 'The analysis failed. Please try again.');
    } finally { setBusy(false); }
  };

  if (boot === 'loading' || boot === 'seeding') {
    return <div className="loading-screen"><div className="loading-mark"><Factory size={24} /></div>
      <div className="loading-title">Preparing your workspace</div>
      <div className="loading-copy">{boot === 'seeding' ? 'Loading the Phase 2 PostgreSQL schema and synthetic records…' : 'Starting the local PostgreSQL engine…'}</div>
      <div className="loading-track"><span /></div><small>First launch takes a little longer. Your local database will be saved in this browser.</small>
    </div>;
  }

  if (boot === 'error') return <div className="error-screen"><div className="error-card">
    <div className="loading-mark"><AlertTriangle size={22} /></div><h1>We couldn’t prepare the database</h1>
    <p>{bootError}</p><p>Confirm that the project files in <code>public/data</code> are available, then refresh the page.</p>
    <button className="primary-button" onClick={() => window.location.reload()}>Reload application</button>
  </div></div>;

  if (!overview) return <div className="loading-screen"><div className="loading-mark"><Factory size={24} /></div>
    <div className="loading-title">Preparing your workspace</div>
    <div className="loading-copy">Loading manufacturing metrics…</div>
    <div className="loading-track"><span /></div><small>Connecting the dashboard to the local PostgreSQL database.</small>
  </div>;

  const sectionNames = ['Overview', 'Analysis workspace', 'Data catalog'];
  const navItems = [
    { name: 'Overview', icon: LayoutDashboard },
    { name: 'Analysis workspace', icon: Search },
    { name: 'Data catalog', icon: Boxes },
  ];
  const statusTotal = overview.statuses.reduce((sum, item) => sum + Number(item.count), 0) || 1;
  const runningPct = Math.round((Number(overview.statuses.find((item) => item.status === 'running')?.count || 0) / statusTotal) * 100);

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Factory size={21} strokeWidth={2.2} /></div><div><b>FAB OPERATIONS</b><span>MANUFACTURING ANALYTICS</span></div></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav className="navigation" aria-label="Main navigation">
        {navItems.map(({ name, icon: Icon }) => <button key={name} className={`nav-link ${page === name ? 'active' : ''}`} onClick={() => setPage(name)}>
          <Icon size={18} /><span>{name}</span>{page === name && <ChevronRight className="nav-chevron" size={15} />}
        </button>)}
      </nav>
      <div className="sidebar-bottom">
        <div className="side-db-card"><div className="side-db-icon"><HardDrive size={17} /></div>
          <div className="side-db-copy"><strong>PostgreSQL connected</strong><span><i className="pulse-dot" /> Phase 2 dataset · 11,146 rows</span></div>
          <Check size={15} className="side-check" />
        </div>
        <div className="side-data-window"><Clock3 size={14} /><span>30 days · through Oct 24, 2026</span></div>
        <div className="profile-row"><div className="profile-avatar">C</div><div><strong>CSE 412 Project</strong><span>Equipment intelligence</span></div><Settings2 size={17} className="profile-settings" /></div>
      </div>
    </aside>

    <main className="main-area">
      <header className="topbar"><div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14} /><strong>{page}</strong></div>
        <div className="topbar-actions"><span className="database-badge"><i className="pulse-dot" /> Database connected</span><div className="topbar-divider" /><span className="course-pill">CSE 412</span></div>
      </header>

      <div className="page-content">
        {page === 'Overview' && <Overview overview={overview} runningPct={runningPct} onNavigate={setPage} onAnalyze={runAnalysis} />}
        {page === 'Analysis workspace' && <AnalysisWorkspace
          question={question} setQuestion={setQuestion} selected={selected} setSelected={setSelected}
          result={result} busy={busy} llmAvailable={llmAvailable} onRun={runAnalysis}
        />}
        {page === 'Data catalog' && <DataCatalog counts={overview.counts} />}
      </div>
      <footer className="footer"><span>FABRIC INSIGHTS</span><span>Project data is synthetic and intended for course demonstration.</span><span>PostgreSQL · Local browser database</span></footer>
    </main>
    {toast && <div className="toast" role="status"><CircleHelp size={17} />{toast}<button onClick={() => setToast('')} aria-label="Dismiss"><X size={15} /></button></div>}
  </div>;
}

function Overview({ overview, runningPct, onNavigate, onAnalyze }) {
  const metrics = [
    { label: 'Production lines', value: fmt(overview.lines.length), icon: Factory, tone: 'blue', note: 'Across four production areas' },
    { label: 'Machines tracked', value: fmt(overview.machines), icon: Gauge, tone: 'violet', note: `${runningPct}% currently running` },
    { label: 'Production jobs', value: fmt(overview.jobs), icon: Boxes, tone: 'teal', note: 'Wafer-lot records' },
    { label: 'Average utilization', value: `${overview.utilization}%`, icon: Activity, tone: 'amber', note: 'Across all machine windows' },
  ];
  const statusColors = { running: '#18a572', idle: '#e9a23b', stopped: '#e35d6a', maintenance: '#8b73e8' };
  const total = overview.statuses.reduce((sum, item) => sum + Number(item.count), 0) || 1;
  let cursor = 0;
  const segments = overview.statuses.map((item) => {
    const size = (Number(item.count) / total) * 100;
    const current = `${statusColors[item.status]} ${cursor}% ${cursor + size}%`;
    cursor += size;
    return current;
  });
  const donutStyle = { background: `conic-gradient(${segments.join(', ')})` };
  const maxUtil = Math.max(...overview.lines.map((line) => Number(line.avg_utilization)), 1);

  return <>
    <section className="hero-banner"><div className="hero-copy"><div className="hero-kicker"><span className="hero-dot" /> FAB FLOOR · OPERATIONS OVERVIEW</div>
      <h1>Production at a glance.</h1><p>Equipment health, utilization, and workflow performance across your manufacturing lines.</p>
      <button className="hero-button" onClick={() => onNavigate('Analysis workspace')}>Open analysis workspace <ArrowRight size={15} /></button>
    </div><div className="hero-visual" aria-hidden="true"><div className="wafer-ring ring-one"/><div className="wafer-ring ring-two"/><div className="wafer-core"><span>FAB</span><i/></div><div className="hero-coordinate">LINE A · LINE B · LINE C · LINE D</div></div>
    <div className="hero-side"><span>DATA WINDOW</span><strong>30 days</strong><small>Through October 24, 2026</small><div className="hero-side-rule"/><span>DATABASE</span><strong className="hero-db"><i className="pulse-dot"/> Live and ready</strong></div></section>
    <div className="metric-grid">{metrics.map(({ label, value, icon: Icon, tone, note }) => <div className="metric-card" key={label}>
      <div className="metric-top"><span>{label}</span><span className={`metric-icon ${tone}`}><Icon size={18} /></span></div>
      <div className="metric-value">{value}</div><div className="metric-note"><span className="note-dot" />{note}</div>
    </div>)}</div>
    <div className="section-heading"><div><h2>Factory pulse</h2><p>Current operating state and line-level utilization</p></div>
      <div className="period-tag"><Clock3 size={14} />30-day sample</div></div>
    <div className="overview-grid">
      <section className="panel utilization-panel"><div className="panel-heading"><div><h3>Utilization by production line</h3><p>Average machine utilization across recorded windows</p></div><span className="panel-icon"><BarChart3 size={17} /></span></div>
        <div className="line-chart">{overview.lines.map((line) => <div className="line-row" key={line.line_id}>
          <div className="line-name"><strong>{line.line_name.replace(' - ', ' · ')}</strong><span>{Number(line.machines || 6)} machines</span></div>
          <div className="bar-track"><div className="bar-fill" style={{ width: `${Math.max((Number(line.avg_utilization) / maxUtil) * 100, 3)}%` }} /></div>
          <div className="bar-value">{line.avg_utilization}%</div>
        </div>)}</div>
        <div className="chart-footnote"><span>Lower activity</span><span>Higher activity</span></div>
      </section>
      <section className="panel status-panel"><div className="panel-heading"><div><h3>Equipment status</h3><p>Latest state recorded for each machine</p></div><span className="panel-icon"><Activity size={17} /></span></div>
        <div className="status-visual"><div className="donut" style={donutStyle}><div className="donut-center"><strong>{overview.machines}</strong><span>machines</span></div></div>
          <div className="status-legend">{overview.statuses.map((item) => <div key={item.status}><span className="legend-dot" style={{ background: statusColors[item.status] }} /><span className="legend-name">{item.status}</span><strong>{item.count}</strong></div>)}</div>
        </div>
        <div className="status-alert"><span className="alert-icon"><Wrench size={15} /></span><span><strong>{overview.downtime_events}</strong> stopped or maintenance events in sample</span></div>
      </section>
    </div>
    <div className="section-heading quick-heading"><div><h2>Explore the data</h2><p>Jump straight into a focused analysis</p></div><button className="text-button" onClick={() => onNavigate('Analysis workspace')}>All analyses <ArrowRight size={15} /></button></div>
    <div className="analysis-cards">{analyses.slice(0, 4).map((analysis, index) => {
      const icons = [Gauge, Clock3, Wrench, AlertTriangle]; const Icon = icons[index];
      return <button className="analysis-card" key={analysis.id} onClick={() => onAnalyze(analysis.id, analysis.prompt)}>
        <span className={`analysis-icon tone-${index}`}><Icon size={18} /></span><span className="analysis-category">{analysis.category}</span>
        <strong>{analysis.title}</strong><span className="analysis-desc">{analysis.description}</span><span className="analysis-open">Open analysis <ArrowRight size={14} /></span>
      </button>;
    })}</div>
    <div className="data-note"><ShieldCheck size={17} /><span><strong>Safe by design</strong> — analyses run fixed read-only SQL against the Phase 2 schema. No arbitrary database commands are accepted.</span></div>
  </>;
}

function AnalysisWorkspace({ question, setQuestion, selected, setSelected, result, busy, llmAvailable, onRun }) {
  const examples = ['Highest machine utilization', 'Idle time last week', 'Downtime by machine', 'Find bottlenecks'];
  const activeAnalysis = analyses.find((item) => item.id === selected);
  const chooseAnalysis = (id) => { setSelected(id); onRun(id, analyses.find((item) => item.id === id)?.prompt || ''); };
  const submit = (event) => { event.preventDefault(); onRun(selected, question); };
  return <>
    <div className="page-heading"><div><div className="eyebrow">QUESTION & ANSWER</div><h1>Analysis workspace</h1>
      <p>Ask a manufacturing question or select one of the seven project analyses.</p></div>
      <span className="readonly-badge"><ShieldCheck size={15} />Read-only access</span></div>
    <div className="query-box"><div className="query-box-top"><span className="query-glyph"><Search size={17} /></span><div><strong>What would you like to know?</strong><span>{llmAvailable ? 'Gemini-assisted question routing is enabled.' : 'Select an approved analysis; database queries remain fixed.'}</span></div>
      <span className={`routing-badge ${llmAvailable ? 'ai' : ''}`}><i />{llmAvailable ? 'Gemini routing' : 'Question routing'}</span></div>
      <form onSubmit={submit} className="question-form"><input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask about utilization, idle time, downtime, bottlenecks…" aria-label="Manufacturing question" />
        <button className="primary-button" type="submit" disabled={busy}>{busy ? <LoaderCircle size={16} className="spin" /> : <Search size={16} />}{busy ? 'Analyzing' : 'Analyze'}</button></form>
      <div className="prompt-row"><span>Try:</span>{examples.map((example) => <button key={example} onClick={() => setQuestion(example)}>{example}</button>)}</div>
    </div>
    <div className="section-heading"><div><h2>Analysis library</h2><p>Each view answers a question from the project proposal.</p></div><span className="count-pill">7 analyses</span></div>
    <div className="library-grid">{analyses.map((item) => <button key={item.id} className={`library-card ${selected === item.id ? 'selected' : ''}`} onClick={() => chooseAnalysis(item.id)}>
      <span className="library-card-top"><span className="library-category">{item.category}</span><ArrowRight size={16} /></span>
      <strong>{item.title}</strong><span>{item.description}</span>
    </button>)}</div>
    {activeAnalysis && !result && <div className="selected-hint"><span className="hint-spark"><Search size={16} /></span><span><strong>{activeAnalysis.title}</strong><br />Select the card again or enter a question to run this analysis.</span></div>}
    {result && <Results result={result} busy={busy} />}
  </>;
}

function Results({ result }) {
  const { analysis, rows, prompt } = result;
  const [view, setView] = useState('visual');
  const insight = summarizeAnalysis(analysis, rows);
  const quality = verifyQueryResult(rows);
  const chartRows = useMemo(() => {
    if (!analysis.metric || !analysis.label || !rows.length) return [];
    const top = rows.slice(0, 12);
    const max = Math.max(...top.map((row) => Number(row[analysis.metric] || 0)), 1);
    return top.map((row) => ({ label: row[analysis.label], value: Number(row[analysis.metric] || 0), width: Math.max((Number(row[analysis.metric] || 0) / max) * 100, 2) }));
  }, [analysis, rows]);
  const download = () => {
    const columns = rows.length ? Object.keys(rows[0]) : [];
    const quote = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
    const csv = [columns.map(quote).join(','), ...rows.map((row) => columns.map((column) => quote(row[column])).join(','))].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = `${analysis.id}-analysis.csv`; link.click(); URL.revokeObjectURL(url);
  };
  const display = (value) => {
    if (value === null || value === undefined) return '—';
    if (value instanceof Date) return value.toLocaleString();
    if (typeof value === 'object') return String(value);
    if (typeof value === 'number') return Number.isInteger(value) ? value.toLocaleString() : fmt(value, 2);
    return String(value);
  };
  return <section className="results-panel"><div className="results-header"><div><div className="eyebrow">QUERY RESULT</div><h2>{analysis.title}</h2><p>“{prompt || analysis.prompt}”</p></div><button className="download-button" onClick={download}><ArrowDownToLine size={16} />Export CSV</button></div>
    <div className="result-meta"><span><span className="meta-live" />{rows.length.toLocaleString()} records</span><span>·</span><span>PostgreSQL query</span><span>·</span><span>Oct 2026 sample</span></div>
    <div className="result-insight"><div className="insight-icon"><Activity size={17} /></div><div><strong>Analysis summary</strong><p>{insight}</p></div></div>
    {rows.length > 0 && <div className={`result-quality ${quality.ok ? 'ok' : 'warning'}`}><ShieldCheck size={15} /><span>{quality.message}</span></div>}
    {rows.length === 0 ? <div className="empty-result"><Search size={20} /><strong>No matching records</strong><span>Try another analysis or question.</span></div> : <>
      {chartRows.length > 0 && <div className="result-chart"><div className="result-chart-head"><div><h3>{columnLabel(analysis.metric)}</h3><span>Top results</span></div><div className="chart-unit">{analysis.unit}</div></div>
        <div className="result-bars">{chartRows.map((row, index) => <div className="result-bar-row" key={`${row.label}-${index}`}><span title={row.label}>{row.label}</span><div className="result-bar-track"><div className="result-bar-fill" style={{ width: `${row.width}%` }} /></div><strong>{fmt(row.value, 2)}{analysis.unit}</strong></div>)}</div>
      </div>}
      <div className="table-head"><div><h3>Detailed records</h3><span>Results from the Phase 2 dataset</span></div><div className="view-toggle"><button className={view === 'visual' ? 'active' : ''} onClick={() => setView('visual')}>Table</button><button className={view === 'about' ? 'active' : ''} onClick={() => setView('about')}>About</button></div></div>
      {view === 'visual' ? <div className="data-table-wrap"><table className="data-table"><thead><tr>{Object.keys(rows[0]).map((key) => <th key={key}>{columnLabel(key)}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index}>{Object.keys(rows[0]).map((key) => <td key={key}>{display(row[key])}</td>)}</tr>)}</tbody></table></div>
        : <div className="result-about"><ShieldCheck size={18} /><div><strong>Fixed and read-only</strong><p>This analysis uses a predefined PostgreSQL query over the Phase 2 tables. The question is used only to select a supported analysis; it cannot write data or generate SQL.</p></div></div>}
    </>}</section>;
}

function overviewCount(counts, index) {
  const keys = ['production_line','machine','machine_event','utilization_record','production_job','job_machine'];
  const byName = Object.fromEntries(counts.map((row) => [row.table_name, Number(row.rows)]));
  return byName[keys[index]];
}

function summarizeAnalysis(analysis, rows) {
  if (!rows.length) return 'No records matched this analysis in the selected sample window.';
  const lead = rows[0];
  const label = analysis.label ? lead[analysis.label] : null;
  const value = analysis.metric ? Number(lead[analysis.metric]) : null;
  if (analysis.id === 'lines' && rows.length > 1) {
    return `${lead.line_name} has the highest average utilization at ${fmt(value, 2)}%; ${rows[rows.length - 1].line_name} is lowest at ${fmt(rows[rows.length - 1].avg_utilization_pct, 2)}%.`;
  }
  if (analysis.id === 'bottlenecks') {
    return `${rows.length} machines meet the high-utilization screening threshold. ${label} ranks first at ${fmt(value, 2)}%.`;
  }
  if (analysis.id === 'jobs') {
    return `The longest completed job in this result is ${lead.job_id}, producing ${lead.product_name}; compare elapsed, processing, and queue time in the table.`;
  }
  if (analysis.id === 'machine12') {
    return `${rows.length} event records are shown for Machine 12 in the selected 24-hour window.`;
  }
  if (label && Number.isFinite(value)) return `${label} has the highest ${columnLabel(analysis.metric).toLowerCase()} in this result at ${fmt(value, 2)}${analysis.unit || ''}.`;
  return `The query returned ${rows.length} records. Review the table for the complete result set.`;
}

function verifyQueryResult(rows) {
  if (!rows.length) return { ok: true, message: 'No returned records to validate.' };
  let checked = 0;
  for (const row of rows) {
    for (const [key, raw] of Object.entries(row)) {
      if (raw == null || typeof raw === 'object') continue;
      const value = Number(raw);
      if (!Number.isFinite(value)) continue;
      if (/utilization|_pct/i.test(key)) {
        checked += 1;
        if (value < 0 || value > 100) return { ok: false, message: `Validation flagged ${columnLabel(key)} outside the 0–100% range.` };
      }
      if (/_hours$/i.test(key)) {
        checked += 1;
        if (value < 0) return { ok: false, message: `Validation flagged a negative duration in ${columnLabel(key)}.` };
      }
    }
  }
  return { ok: true, message: checked ? `${checked.toLocaleString()} utilization and duration values passed range checks.` : 'Query completed successfully; no numeric range check applies to this result.' };
}

function DataCatalog({ counts }) {
  const countByTable = Object.fromEntries(counts.map((row) => [row.table_name, Number(row.rows)]));
  const totalRows = Object.values(countByTable).reduce((a, b) => a + b, 0);
  return <>
    <div className="page-heading"><div><div className="eyebrow">DATA FOUNDATION</div><h1>Database catalog</h1><p>Explore the six related tables behind the manufacturing analyses.</p></div><span className="readonly-badge"><HardDrive size={15} />PostgreSQL · local browser storage</span></div>
    <div className="catalog-summary"><div className="catalog-stat"><span>DATABASE</span><strong>cse412_mfg</strong><small>Phase 2 manufacturing dataset</small></div><div className="catalog-stat"><span>RELATIONAL TABLES</span><strong>6</strong><small>Keys and constraints included</small></div><div className="catalog-stat"><span>TOTAL RECORDS</span><strong>{totalRows.toLocaleString()}</strong><small>Deterministic synthetic sample</small></div><div className="catalog-stat"><span>DATA WINDOW</span><strong>30 days</strong><small>Ends October 24, 2026</small></div></div>
    <section className="panel catalog-panel"><div className="panel-heading"><div><h3>Project data tables</h3><p>The application is using the Phase 2 schema and imported sample records.</p></div><span className="panel-icon"><Boxes size={17} /></span></div>
      <div className="catalog-table-wrap"><table className="data-table catalog-table"><thead><tr><th>Table</th><th>Description</th><th>Rows</th><th>Relationship</th></tr></thead><tbody>{tableInfo.map(([name, description, count], index) => <tr key={name}><td><strong>{name}</strong></td><td>{description}</td><td><strong>{(overviewCount(counts, index) ?? Number(count)).toLocaleString()}</strong></td><td>{['Production area','Assigned equipment','Machine history','Machine history','Production lots','Jobs and machines'][index]}</td></tr>)}</tbody></table></div>
    </section>
    <details className="schema-details"><summary>Schema columns and keys</summary><div className="catalog-table-wrap"><table className="data-table catalog-table"><thead><tr><th>Table</th><th>Columns</th><th>Primary key</th><th>Foreign key</th></tr></thead><tbody>{schemaInfo.map(([name, columns, pk, fk]) => <tr key={name}><td><strong>{name}</strong></td><td>{columns}</td><td>{pk}</td><td>{fk}</td></tr>)}</tbody></table></div></details>
    <div className="data-note"><ShieldCheck size={17} /><span><strong>Local and private</strong> — the sample database is stored in this browser’s IndexedDB. The app does not send manufacturing data to a server.</span></div>
  </>;
}

export default App;
