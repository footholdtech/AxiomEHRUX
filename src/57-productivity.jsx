/* ===== Productivity ================================================
   How staff, and the supervisors they report to, track progress toward a
   productivity goal. Three places:

     Home                 My Productivity: the full widget, by day, week or
                          month, with the activity over time
     Client Summary       My Time With <client>: the same numbers for one
                          client only, slimmed down
     AI Assistant         "What's my productivity for the week?", "How many
                          billable hours do I have this month?"

   WHAT COUNTS. Billable time is counted once the note is completed: a
   completed note is what creates the encounter. An appointment attended but
   not yet documented is "waiting on notes" and isn't counted. Agencies
   measure against billable time only, so the goal, the remaining hours and
   the percentage never include non-billable time. Staff may add
   non-billable time to their own chart (agency setting).

   THE GOAL comes from the staff member's HR position (job), not their
   security role: Clinical Social Worker (LCSW) is 30 billable hours a week
   at 1.0 FTE. It's prorated by FTE and lowered by holidays, PTO and
   training on workdays. Admin > Productivity Goals would set these per
   position; it isn't built. Every rule above is a key in
   RD.productivity.config so another agency can measure differently (see
   PRODUCTIVITY-SPEC.md).

   SUPERVISORS see their direct reports' numbers, as totals: no client
   names leave the staff member's own view.

   PROTOTYPE SCOPE. Seeded by tools/build-productivity-fixtures.py: fifteen
   weeks for Priya Raman and her direct report, Jonathan Price, folded into
   the appointment list at load (10-data.jsx) so the calendar, the client
   pages and these numbers agree. Drilling into reporting is out of scope.
   ================================================================ */

const PROD = RD.productivity || { config: {}, positions: [], staff_positions: [], time_off: [], activity_types: [], unscheduled: [], staff_time: [], autosaved: [] };
const PROD_CFG = {
  measure: 'billable_hours', counts_when: 'note_completed', hours_per_workday: 8, prorate_for_time_off: true,
  staff_can_show_non_billable: true, supervisors_see_direct_reports: true, note_due_days: 3,
  pace: { on_track: 0.95, watch: 0.8 }, default_period: 'week', ...(PROD.config || {}),
};
const PROD_POSITION = Object.fromEntries((PROD.positions || []).map(p => [p.position_id, p]));
const PROD_STAFF_POS = Object.fromEntries((PROD.staff_positions || []).map(p => [p.staff_id, p]));
const PROD_BILLABLE = Object.fromEntries((PROD.activity_types || []).map(a => [a.reason, a.billable]));

/* A staff member's goal: their position's weekly hours, prorated by FTE.
   null when their position isn't measured (leadership, QA). */
function prodGoal(staffId) {
  const sp = PROD_STAFF_POS[staffId];
  const pos = sp && PROD_POSITION[sp.position_id];
  if (!pos || pos.weekly_goal_hours == null) return null;
  return { position: pos.name, fte: sp.fte, base: pos.weekly_goal_hours, weekly: pos.weekly_goal_hours * sp.fte };
}
/* Who this person can see: themselves, and their direct reports if the
   agency lets supervisors see them. */
const prodPeople = staffId => [staffId].concat(PROD_CFG.supervisors_see_direct_reports ? ((STAFF[staffId] || {}).supervises || []) : [])
  .filter(id => prodGoal(id));

/* ---- Periods ------------------------------------------------------- */
const prodDay0 = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const prodWeekStart = d => { const x = prodDay0(d); return addDays(x, -((x.getDay() + 6) % 7)); };
/* kind: day | week | month. offset: 0 is the one containing TODAY. */
function prodPeriod(kind, offset = 0) {
  if (kind === 'day') { const s = addDays(TODAY, offset); return { kind, start: s, end: addDays(s, 1) }; }
  if (kind === 'week') { const s = addDays(prodWeekStart(TODAY), offset * 7); return { kind, start: s, end: addDays(s, 7) }; }
  const s = new Date(TODAY.getFullYear(), TODAY.getMonth() + offset, 1);
  return { kind, start: s, end: new Date(s.getFullYear(), s.getMonth() + 1, 1) };
}
const PROD_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const prodShort = d => PROD_MON[d.getMonth()] + ' ' + d.getDate();
function prodPeriodLabel(p) {
  if (p.kind === 'day') return p.start.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  if (p.kind === 'week') return 'Week of ' + prodShort(p.start) + ' – ' + prodShort(addDays(p.end, -1));
  return p.start.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}
const prodIsCurrent = p => TODAY >= p.start && TODAY < p.end;

/* ---- Activity ---------------------------------------------------------
   Every piece of time, one shape: { date, minutes, billable, counted,
   pending, scheduled, kind, client_id, late }. */
function prodActivity(staffId) {
  const out = [];
  (RD.appointments || []).forEach(a => {
    if (a.staff_id !== staffId) return;
    const when = _parse(a.date);
    if (!when) return;
    const outcome = apptOutcome(a, TODAY);
    const billable = PROD_BILLABLE[a.appointment_reason] !== false;
    const attended = outcome === 'Attended';
    /* Appointments from the shared fixtures carry no note state: an
       attended one in the past was documented. */
    const note = attended ? (a.note_status || 'completed') : null;
    const doneOn = a.note_completed_on ? _parse(a.note_completed_on) : when;
    out.push({ date: when, minutes: a.duration_minutes || 0, billable, kind: 'appointment', outcome, client_id: a.client_id, start: a.start_time,
      counted: note === 'completed', pending: note === 'incomplete', scheduled: outcome === 'Scheduled',
      late: note === 'completed' && (doneOn - when) / 86400000 > PROD_CFG.note_due_days });
  });
  (PROD.unscheduled || []).forEach(u => {
    if (u.staff_id !== staffId) return;
    const when = _parse(u.date);
    out.push({ date: when, minutes: u.minutes, billable: u.billable !== false, kind: 'service', client_id: u.client_id, activity: u.activity,
      counted: u.note_status === 'completed', pending: u.note_status === 'incomplete', scheduled: false, late: false });
  });
  (PROD.staff_time || []).forEach(t => {
    if (t.staff_id !== staffId) return;
    out.push({ date: _parse(t.date), minutes: t.minutes, billable: false, kind: 'staff', activity: t.activity, counted: true, pending: false, scheduled: false, late: false });
  });
  return out;
}

/* Expected billable minutes on one day: the daily share of the weekly
   goal on a workday, less any time off. */
function prodExpectedOn(staffId, d, goal) {
  if (!goal) return 0;
  const dow = d.getDay();
  if (dow === 0 || dow === 6) return 0;
  const perDay = goal.weekly / 5 * 60;
  if (!PROD_CFG.prorate_for_time_off) return perDay;
  const iso = isoOf(d);
  const off = (PROD.time_off || []).filter(t => t.date === iso && (t.staff_id == null || t.staff_id === staffId))
    .reduce((s, t) => s + t.hours, 0);
  return perDay * Math.max(0, 1 - off / PROD_CFG.hours_per_workday);
}
const prodTimeOff = (staffId, p) => (PROD.time_off || []).filter(t => (t.staff_id == null || t.staff_id === staffId)
  && _parse(t.date) >= p.start && _parse(t.date) < p.end && _parse(t.date).getDay() % 6 !== 0);

/* The chart's buckets: hours of a day, days of a week, weeks of a month. */
function prodBuckets(p) {
  if (p.kind === 'day') return Array.from({ length: 10 }, (_, i) => ({ key: 8 + i, label: ((8 + i) % 12 || 12) + (8 + i < 12 ? 'a' : 'p'), long: ((8 + i) % 12 || 12) + ':00 ' + (8 + i < 12 ? 'AM' : 'PM') }));
  if (p.kind === 'week') return Array.from({ length: 7 }, (_, i) => { const d = addDays(p.start, i); return { key: isoOf(d), start: d, end: addDays(d, 1), label: d.toLocaleDateString('en-US', { weekday: 'short' }), long: d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }) }; });
  const out = [];
  for (let s = prodWeekStart(p.start); s < p.end; s = addDays(s, 7)) {
    const a = s < p.start ? p.start : s, b = addDays(s, 7) > p.end ? p.end : addDays(s, 7);
    out.push({ key: isoOf(a), start: a, end: b, label: prodShort(a), long: prodShort(a) + ' – ' + prodShort(addDays(b, -1)) });
  }
  return out;
}

/* Everything the widget, the client view and the AI answer read. */
function prodSummary(staffId, p, { clientId } = {}) {
  const goal = prodGoal(staffId);
  const all = prodActivity(staffId).filter(x => x.date >= p.start && x.date < p.end && (!clientId || x.client_id === clientId));
  const sum = xs => xs.reduce((s, x) => s + x.minutes, 0);
  let expected = 0, expectedToDate = 0;
  for (let d = new Date(p.start); d < p.end; d = addDays(d, 1)) {
    const e = prodExpectedOn(staffId, d, goal);
    expected += e;
    if (d < TODAY) expectedToDate += e;
  }
  const billable = sum(all.filter(x => x.billable && x.counted));
  const appts = all.filter(x => x.kind === 'appointment' && x.outcome !== 'Cancelled');
  const notesDone = all.filter(x => x.kind !== 'staff' && x.counted);
  const notesOpen = all.filter(x => x.pending);
  const auto = (PROD.autosaved || []).filter(a => a.staff_id === staffId && (!clientId || a.client_id === clientId)
    && new Date(a.saved_at) >= p.start && new Date(a.saved_at) < p.end);
  const buckets = prodBuckets(p).map(b => {
    const xs = p.kind === 'day'
      ? all.filter(x => x.start && parseInt(x.start, 10) === b.key)
      : all.filter(x => x.date >= b.start && x.date < b.end);
    let exp = 0;
    if (p.kind !== 'day') for (let d = new Date(b.start); d < b.end; d = addDays(d, 1)) exp += prodExpectedOn(staffId, d, goal);
    return { ...b, billable: sum(xs.filter(x => x.billable && x.counted)), pending: sum(xs.filter(x => x.billable && x.pending)),
      scheduled: sum(xs.filter(x => x.billable && x.scheduled)), nonBillable: sum(xs.filter(x => !x.billable && (x.counted || x.outcome === 'Attended'))),
      expected: p.kind === 'day' ? null : exp, future: b.start ? b.start >= TODAY : false };
  });
  const pace = !goal || !expectedToDate ? null : billable / expectedToDate;
  return {
    goal, period: p, expected, expectedToDate, billable,
    pending: sum(notesOpen.filter(x => x.billable)),
    scheduled: sum(all.filter(x => x.billable && x.scheduled)),
    nonBillable: sum(all.filter(x => !x.billable && (x.counted || x.outcome === 'Attended'))),
    remaining: Math.max(0, expected - billable),
    percent: expected ? billable / expected : null,
    pace, paceState: pace == null ? null : pace >= PROD_CFG.pace.on_track ? 'on' : pace >= PROD_CFG.pace.watch ? 'watch' : 'behind',
    apptsTotal: appts.length, apptsDone: appts.filter(x => x.outcome === 'Attended').length,
    noShows: appts.filter(x => x.outcome === 'No Show').length,
    notesDone: notesDone.length, notesLate: notesDone.filter(x => x.late).length, notesOpen: notesOpen.length,
    autosaved: auto.length, timeOff: prodTimeOff(staffId, p), buckets,
  };
}

/* Whether completing the open notes would put them back on pace. A
   minute's tolerance, so rounding never hides it. */
const prodCatchesUp = s => s.paceState !== 'on' && s.pending > 0 && s.billable + s.pending + 1 >= s.expectedToDate * PROD_CFG.pace.on_track;

/* ---- Words and units --------------------------------------------- */
const prodRound = h => (Math.round(h * 10) / 10).toLocaleString('en-US');
const prodFmt = (min, unit) => (unit === 'min' ? Math.round(min).toLocaleString('en-US') + ' min' : prodRound(min / 60) + ' hr');
const prodPct = v => (v == null ? '—' : Math.round(v * 100) + '%');
const PROD_PACE = {
  on: { label: 'On pace', cls: 'status-active', icon: 'check' },
  watch: { label: 'Slightly behind', cls: 'status-amber', icon: 'warn' },
  behind: { label: 'Behind pace', cls: 'status-inactive', icon: 'warn' },
};
function ProdPace({ s }) {
  if (!s.paceState) return null;
  const p = PROD_PACE[s.paceState];
  return <span className={'badge ' + p.cls}><Icon name={p.icon} size={12} /> {p.label}</span>;
}

/* ---- The chart ---------------------------------------------------------
   Bars: billable time counted (solid), waiting on notes (outlined, on top),
   scheduled (dashed outline, future only), and optionally non-billable
   (stacked, the second hue). A short dashed tick marks each bucket's
   expected hours. Colours: --chart-billable and --chart-nonbillable, the
   validated pair in discharge.css. One axis, hours or minutes. */
function ProdChart({ s, unit, showNon, label }) {
  const [hover, setHover] = useState(null);
  const [view, setView] = useState('chart');
  /* Drawn at the width it has, so text and marks are never stretched. */
  const [ref, w] = useElementWidth();
  /* Kept quiet on purpose (2026-12-10): it sits among Home's work modules,
     so it's short, the bars are thin, and the goal marks are hairlines.
     A week shows the agency's workdays only, unless a weekend has time. */
  const W = Math.max(280, w || 640), H = 132, padL = 32, padB = 22, padT = 8;
  const val = x => x.billable + x.pending + (x.future ? x.scheduled : 0) + (showNon ? x.nonBillable : 0);
  const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const workdays = PROD_CFG.workdays || ['mon', 'tue', 'wed', 'thu', 'fri'];
  const b = s.period.kind === 'week'
    ? s.buckets.filter(x => !x.start || workdays.includes(DOW[x.start.getDay()]) || val(x) > 0 || x.nonBillable > 0)
    : s.buckets;
  const maxV = Math.max(60, ...b.map(x => Math.max(val(x), x.expected || 0)));
  /* Three to five gridlines: the chart is short. */
  const step = maxV <= 240 ? 60 : maxV <= 600 ? 120 : maxV <= 1200 ? 300 : 600;
  const top = Math.ceil(maxV / step) * step;
  const y = v => padT + (H - padT - padB) * (1 - v / top);
  const slot = (W - padL) / b.length, bw = Math.min(20, slot * 0.4);
  const ticks = []; for (let v = 0; v <= top; v += step) ticks.push(v);
  const tickLabel = v => (unit === 'min' ? v : v / 60);
  const fmt = m => prodFmt(m, unit);
  /* A segment from v0 to v1, rounded only at the data end. */
  const seg = (x, v0, v1, cls, key, roundTop) => {
    if (v1 - v0 <= 0) return null;
    const y0 = y(v0), y1 = y(v1), h = Math.max(0, y0 - y1 - (v0 > 0 ? 2 : 0));
    const r = roundTop ? Math.min(4, h / 2, bw / 2) : 0;
    const yy = y1, bottom = yy + h;
    const d = `M${x},${bottom} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + bw - r} Q${x + bw},${yy} ${x + bw},${yy + r} V${bottom} Z`;
    return <path key={key} d={d} className={cls} />;
  };
  return (
    <div className="prod-chart" ref={ref}>
      <div className="prod-chart-head">
        <div className="prod-legend" aria-hidden={view === 'table'}>
          <span><i className="prod-key prod-key--billable" /> Billable</span>
          <span><i className="prod-key prod-key--pending" /> Waiting on notes</span>
          {s.buckets.some(x => x.future && x.scheduled) && <span><i className="prod-key prod-key--scheduled" /> Scheduled</span>}
          {showNon && <span><i className="prod-key prod-key--non" /> Non-billable</span>}
          {s.period.kind !== 'day' && s.goal && <span><i className="prod-key prod-key--goal" /> Expected</span>}
        </div>
        <span className="spacer" />
        <div className="pill-row" role="group" aria-label="Show as">
          {['chart', 'table'].map(v => <button key={v} type="button" className={'pill-btn pill-btn--sm' + (view === v ? ' active' : '')} aria-pressed={view === v} onClick={() => setView(v)}>{v === 'chart' ? 'Chart' : 'Table'}</button>)}
        </div>
      </div>
      {view === 'table' ? (
        <div className="table-wrap">
          <table className="data-table compact prod-table">
            <caption className="sr-only">{label}</caption>
            <thead><tr><th>{s.period.kind === 'day' ? 'Hour' : s.period.kind === 'week' ? 'Day' : 'Week'}</th><th>Billable</th><th>Waiting on notes</th><th>Scheduled</th>{showNon && <th>Non-billable</th>}{s.period.kind !== 'day' && <th>Expected</th>}</tr></thead>
            <tbody>{b.map(x => (
              <tr key={x.key}><td>{x.long}</td><td>{fmt(x.billable)}</td><td>{fmt(x.pending)}</td><td>{x.future ? fmt(x.scheduled) : '—'}</td>{showNon && <td>{fmt(x.nonBillable)}</td>}{s.period.kind !== 'day' && <td>{fmt(x.expected)}</td>}</tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <div className="prod-plot" onMouseLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} className="prod-svg" role="img" aria-label={label + '. Use the Table view for the values.'}>
            {ticks.map(v => (
              <g key={v}>
                <line x1={padL} x2={W} y1={y(v)} y2={y(v)} className="prod-grid" />
                <text x={padL - 8} y={y(v) + 4} className="prod-axis" textAnchor="end">{tickLabel(v)}</text>
              </g>
            ))}
            {b.map((x, i) => {
              const cx = padL + slot * i + (slot - bw) / 2;
              const v1 = x.billable, v2 = v1 + x.pending, v3 = v2 + (x.future ? x.scheduled : 0), v4 = v3 + (showNon ? x.nonBillable : 0);
              const topSeg = showNon && x.nonBillable ? 'non' : x.future && x.scheduled ? 'sch' : x.pending ? 'pen' : 'bil';
              return (
                <g key={x.key} className={'prod-bar' + (hover === i ? ' is-hover' : '')}>
                  {seg(cx, 0, v1, 'prod-fill--billable', 'b', topSeg === 'bil')}
                  {seg(cx, v1, v2, 'prod-fill--pending', 'p', topSeg === 'pen')}
                  {x.future && seg(cx, v2, v3, 'prod-fill--scheduled', 's', topSeg === 'sch')}
                  {showNon && seg(cx, v3, v4, 'prod-fill--non', 'n', topSeg === 'non')}
                  {x.expected > 0 && <line x1={cx - 4} x2={cx + bw + 4}y1={y(x.expected)} y2={y(x.expected)} className="prod-goal" />}
                  <rect x={padL + slot * i} y={padT} width={slot} height={H - padT - padB} className="prod-hit"
                    onMouseEnter={() => setHover(i)} />
                  <text x={padL + slot * i + slot / 2} y={H - 6} textAnchor="middle" className={'prod-axis' + (x.start && isoOf(x.start) === isoOf(TODAY) ? ' is-today' : '')}>{x.label}</text>
                </g>
              );
            })}
          </svg>
          {hover != null && (() => {
            const x = b[hover];
            return (
              <div className="prod-tip" role="status" style={{ left: ((padL + slot * hover + slot / 2) / W * 100) + '%' }}>
                <div className="prod-tip-h">{x.long}</div>
                <div><i className="prod-key prod-key--billable" /> Billable <b>{fmt(x.billable)}</b></div>
                {x.pending > 0 && <div><i className="prod-key prod-key--pending" /> Waiting on notes <b>{fmt(x.pending)}</b></div>}
                {x.future && x.scheduled > 0 && <div><i className="prod-key prod-key--scheduled" /> Scheduled <b>{fmt(x.scheduled)}</b></div>}
                {showNon && <div><i className="prod-key prod-key--non" /> Non-billable <b>{fmt(x.nonBillable)}</b></div>}
                {x.expected > 0 && <div><i className="prod-key prod-key--goal" /> Expected <b>{fmt(x.expected)}</b></div>}
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}

/* ---- Home: My Productivity ------------------------------------------ */
const PROD_PERIODS = [{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }];
function ProdTile({ label, value, sub, children }) {
  return (
    <div className="prod-tile">
      <span className="prod-tile-label">{label}</span>
      <span className="prod-tile-val">{value}</span>
      {sub && <span className="prod-tile-sub">{sub}</span>}
      {children}
    </div>
  );
}

function ProductivityModule() {
  const people = prodPeople(ME.id);
  const [who, setWho] = useState(ME.id);
  const [kind, setKind] = useState(PROD_CFG.default_period || 'week');
  const [offset, setOffset] = useState(0);
  const [unit, setUnit] = useState('hr');
  const [showNon, setShowNon] = useState(false);
  const p = prodPeriod(kind, offset);
  const s = prodSummary(who, p);
  const mine = who === ME.id;
  const goal = s.goal;
  const canNon = PROD_CFG.staff_can_show_non_billable;
  const fmt = m => prodFmt(m, unit);
  /* "less PTO (16 hr), Labor Day (8 hr)": time off grouped by what it was. */
  const offNote = (() => {
    const m = {};
    s.timeOff.forEach(t => { m[t.label] = (m[t.label] || 0) + t.hours; });
    const xs = Object.keys(m).map(k => k + ' (' + m[k] + ' hr)');
    return xs.length ? 'less ' + xs.join(', ') : null;
  })();
  const whoName = mine ? 'You' : sName(who).split(' ')[0];
  const title = mine ? 'My Productivity' : 'Productivity · ' + sName(who);

  if (!goal) return null;
  return (
    <Panel title={title} action={people.length > 1 ? (
      <span className="prod-who">
        <Dropdown id="prod-who" value={who} onChange={v => setWho(v)}
          options={people.map(id => ({ value: id, label: id === ME.id ? 'Me' : sName(id) + ' (direct report)' }))} />
      </span>) : null}>
      <div className="prod">
        <div className="prod-controls">
          <div className="pill-row" role="group" aria-label="Period">
            {PROD_PERIODS.map(o => (
              <button key={o.value} type="button" className={'pill-btn' + (kind === o.value ? ' active' : '')} aria-pressed={kind === o.value}
                onClick={() => { setKind(o.value); setOffset(0); }}>{o.label}</button>
            ))}
          </div>
          <div className="prod-nav">
            <button type="button" className="icon-btn" aria-label={'Previous ' + kind} onClick={() => setOffset(o => o - 1)}><Icon name="chevronLeft" size={16} /></button>
            <span className="prod-nav-label" aria-live="polite">{prodPeriodLabel(p)}</span>
            <button type="button" className="icon-btn" aria-label={'Next ' + kind} disabled={offset >= 0} onClick={() => setOffset(o => Math.min(0, o + 1))}><Icon name="chevronRight" size={16} /></button>
            {offset !== 0 && <button type="button" className="lnk" onClick={() => setOffset(0)}>This {kind}</button>}
          </div>
          <span className="spacer" />
          {canNon && <Checkbox checked={showNon} label="Show non-billable" onChange={setShowNon} />}
          <div className="pill-row" role="group" aria-label="Units">
            {[['hr', 'Hours'], ['min', 'Min']].map(([v, l]) => (
              <button key={v} type="button" className={'pill-btn' + (unit === v ? ' active' : '')} aria-pressed={unit === v} onClick={() => setUnit(v)}>{l}</button>
            ))}
          </div>
        </div>

        <div className="prod-tiles prod-tiles--goal">
          <ProdTile label="Expected" value={fmt(s.expected)}
            sub={<Tooltip wide label={'Set by ' + AGENCY.name + ' for ' + goal.position + ': ' + goal.base + ' billable hours a week at full time' + (goal.fte !== 1 ? ', ' + Math.round(goal.fte * 100) + '% FTE' : '') + '.' + (offNote ? ' This ' + kind + ' is ' + offNote + '.' : '')}>
              <span className="prod-why">{offNote ? 'Goal ' + offNote : goal.position}</span></Tooltip>} />
          <ProdTile label={prodIsCurrent(p) ? 'Billable so far' : 'Billable'} value={fmt(s.billable)}
            sub={s.pending ? '+' + fmt(s.pending) + ' waiting on notes' : 'Counted when the note is completed'} />
          <ProdTile label="Remaining" value={fmt(s.remaining)}
            sub={prodIsCurrent(p) && s.scheduled ? fmt(s.scheduled) + ' billable scheduled' : s.remaining ? null : 'Goal met'} />
          <ProdTile label="% of Goal" value={prodPct(s.percent)}>
            {prodIsCurrent(p) && kind !== 'day' ? <span className="prod-tile-sub"><ProdPace s={s} /> <span className="prod-pace-note">{s.paceState !== 'on' && s.pending && prodCatchesUp(s)
                ? 'Complete ' + s.notesOpen + ' note' + (s.notesOpen === 1 ? '' : 's') + ' to catch up'
                : 'expected ' + fmt(s.expectedToDate) + ' by today'}</span></span>
              : s.percent != null && <span className="prod-tile-sub">{s.percent >= 1 ? 'Goal met' : fmt(s.remaining) + ' short'}</span>}
          </ProdTile>
        </div>

        <ProdChart s={s} unit={unit} showNon={showNon} label={(mine ? 'Your' : sName(who) + '’s') + ' billable time, ' + prodPeriodLabel(p)} />

        <div className="prod-tiles prod-tiles--work">
          <ProdTile label="Total Appointments" value={s.apptsTotal} sub={prodIsCurrent(p) ? 'Including scheduled' : null} />
          <ProdTile label="Completed Appointments" value={s.apptsDone} />
          <ProdTile label="Completed Notes" value={s.notesDone} sub={s.notesLate ? s.notesLate + ' after ' + PROD_CFG.note_due_days + ' days' : 'All on time'} />
          <ProdTile label="Incomplete Notes" value={s.notesOpen} sub={s.autosaved ? s.autosaved + ' auto-saved item' + (s.autosaved === 1 ? '' : 's') : null} />
          <ProdTile label="No Shows" value={s.noShows} />
        </div>
        <div className="prod-foot">
          {whoName === 'You' ? 'Your' : whoName + '’s'} billable time counts once the note is completed. Non-billable time never counts toward the goal. Reporting has the detail.
        </div>
      </div>
    </Panel>
  );
}

/* ---- Client Summary: My Time With <client> ---------------------------
   The same numbers, for one client and the signed-in clinician only, and
   the last eight weeks of billable time with them. */
function ClientProductivityPanel({ client }) {
  const [kind, setKind] = useState('month');
  const goal = prodGoal(ME.id);
  const cid = client.client_id;
  const s = prodSummary(ME.id, prodPeriod(kind, 0), { clientId: cid });
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const p = prodPeriod('week', i - 7);
    const x = prodSummary(ME.id, p, { clientId: cid });
    return { p, billable: x.billable, pending: x.pending };
  });
  const [hover, setHover] = useState(null);
  if (!goal) return null;
  const max = Math.max(60, ...weeks.map(w => w.billable + w.pending));
  const any = weeks.some(w => w.billable + w.pending) || s.apptsTotal;
  return (
    <Panel title={'My Time With ' + client.shortName}>
      <div className="prod prod--slim">
        <div className="prod-controls">
          <div className="pill-row" role="group" aria-label="Period">
            {[['week', 'This Week'], ['month', 'This Month']].map(([v, l]) => (
              <button key={v} type="button" className={'pill-btn pill-btn--sm' + (kind === v ? ' active' : '')} aria-pressed={kind === v} onClick={() => setKind(v)}>{l}</button>
            ))}
          </div>
        </div>
        <div className="prod-tiles prod-tiles--slim">
          <ProdTile label="Billable" value={prodFmt(s.billable, 'hr')} sub={s.pending ? '+' + prodFmt(s.pending, 'hr') + ' waiting on notes' : null} />
          <ProdTile label="Completed Notes" value={s.notesDone} />
          <ProdTile label="Incomplete Notes" value={s.notesOpen} />
          <ProdTile label="No Shows" value={s.noShows} sub={s.apptsTotal ? 'of ' + s.apptsTotal + ' appointment' + (s.apptsTotal === 1 ? '' : 's') : null} />
        </div>
        {any ? (
          <div className="prod-spark" onMouseLeave={() => setHover(null)}>
            <div className="prod-spark-h">Billable time with {client.shortName}, last 8 weeks</div>
            <div className="prod-spark-bars" role="img" aria-label={'Billable time with ' + client.shortName + ' by week: ' + weeks.map(w => prodShort(w.p.start) + ' ' + prodFmt(w.billable, 'hr')).join(', ')}>
              {weeks.map((w, i) => (
                <span key={i} className={'prod-spark-col' + (hover === i ? ' is-hover' : '')} onMouseEnter={() => setHover(i)}>
                  <span className="prod-spark-pen" style={{ height: (w.pending / max * 100) + '%' }} />
                  <span className="prod-spark-bil" style={{ height: (w.billable / max * 100) + '%' }} />
                </span>
              ))}
            </div>
            <div className="prod-spark-axis"><span>{prodShort(weeks[0].p.start)}</span><span>This week</span></div>
            {hover != null && <div className="prod-spark-tip" role="status">Week of {prodShort(weeks[hover].p.start)}: <b>{prodFmt(weeks[hover].billable, 'hr')}</b> billable{weeks[hover].pending ? ', ' + prodFmt(weeks[hover].pending, 'hr') + ' waiting on notes' : ''}</div>}
          </div>
        ) : <div className="ov-empty">You haven’t provided services to {client.shortName} recently.</div>}
        <div className="prod-foot">Your services only. Counted once the note is completed.</div>
      </div>
    </Panel>
  );
}
