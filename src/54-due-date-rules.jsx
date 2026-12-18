/* ===== Admin › Due Date Rules =====================================
   WHEN documentation is due, relative to a service date: how long after
   which start date, how often after that, how early staff are warned, and
   for which programs. A rule says nothing about WHAT is due, and does
   nothing on its own.

   SERVICES SUBSCRIBE TO RULES. A service (Admin › Service Builder) is the
   container for what staff do with a client: its codes, diagnoses,
   programs, staff, sites, payors, the documents to complete and the
   appointments to create. Each step inside a service can subscribe to due
   date rules, and a workflow service can use one as its own deadline. So one rule ("Standard Annual Consent")
   serves dozens of services at once, and changing it moves all of them.
   A rule doesn't store its services; "Applied To" is derived from the
   services that point at it (RD.services).

   ONE SCREEN, ALL CONDITIONS AND-ED (2026-12-03). A rule is due relative
   to a start date (an enrollment, a referral, an assignment, a discharge)
   or to a birthday ("60 days before the client turns 26"). It's for
   clients in all programs or specific ones, AND, optionally, within an
   age range, AND assigned to staff in certain roles. Each "And…" adds one
   condition; a kind already added isn't offered again, and conditions that
   contradict each other are errors.
   Programs are the population in Axiom, so there's no separate population
   scope. There's no stop setting either: a rule stops for a client when
   they no longer match it, or their record becomes inactive. How It Reads
   says what that means for the rule being edited.
   Nothing happens on its own at an age. An agency that calls a rule
   "Standard Insurance Age Out" builds a due date before a birthday, and
   staff start the paperwork from it (often a discharge).

   COUNTED FROM ANOTHER DOCUMENT (2026-12-10). A customer's CalWORKs
   3-Month Checklist falls between the 6-month and annual checkpoints: 3
   months after either of those is completed. So a start date can be "the
   completion of" one or more documents from Service Builder's library.
   Each completion starts the rule over for that client, and replaces a
   due date that's still open. A fixed "9 months after enrollment, then
   every 6 months" gets close, but drifts as soon as a checkpoint is late.

   WHO CAN CHANGE THE START DATE (2026-12-10). Customers don't want any
   staff member moving a due date. Allowing it now names the roles that
   may (QA / Compliance Specialist by default); nobody else can.

   The builder reads as a sentence ("First due 6 months after the IBHIS
   enrollment start date, then every 6 months …"), with a plain-language
   summary and a worked schedule beside it.

   Named "Due Date Rules", not "Compliance Rules": compliance is far broader
   (note structure, how and in what order things are done). This is only the
   cadence.

   PROTOTYPE SCOPE. Agency configuration, never client data. Seeded from
   fixtures/reference-data/due_date_rules.json and services.json; edits
   persist to localStorage so a walkthrough survives a reload. The key moved
   to v2 when the service deadline rules (DDR-010 to 012) were added, to v4
   with age-based rules (DDR-013 and 014), and to v5 when the builder became
   one screen of AND-ed conditions (DDR-015).
   ================================================================ */

const CR_DATA = RD.dueDateRules || { rules: [] };

/* The start dates a cadence can count from — the brief's list, in its order. */
const CR_ANCHORS = [
  { key: 'assignment', label: 'Client assignment to provider', short: 'provider assignment' },
  { key: 'referral', label: 'Client referral date', short: 'referral' },
  { key: 'ibhis-enroll', label: 'IBHIS enrollment start date', short: 'IBHIS enrollment start' },
  { key: 'reassignment', label: 'Client reassignment', short: 'reassignment' },
  { key: 'client-enroll', label: 'Client enrollment start date', short: 'client enrollment start' },
  { key: 'program-enroll', label: 'Program enrollment start date', short: 'program enrollment start' },
  { key: 'discharge', label: 'Client discharge date', short: 'discharge' },
  /* Counted from when another document is completed, for example 3 months
     after the 6-month or annual checklist. */
  { key: 'document', label: 'Another document is completed', filter: 'Completion of a document', short: 'document completion' },
  /* Counted from a birthday, before or after it. */
  { key: 'age', label: 'Client turns an age', filter: 'Client’s birthday', short: 'age' },
];
const CR_ANCHOR = Object.fromEntries(CR_ANCHORS.map(a => [a.key, a]));
const CR_UNITS = ['days', 'weeks', 'months', 'years'];
const CR_WARN_UNITS = ['days', 'weeks', 'months'];
/* The two ways "then every N" can be counted. A fixed schedule keeps every
   due date where the start date put it; a rolling one restarts the clock
   from whenever it was actually done, so a late completion pushes the next
   one back. Agencies — and payers — mean different things here, so it is a
   choice on the rule, not an engineering assumption. */
const CR_BASIS = [
  { value: 'schedule', label: 'the previous due date' },
  { value: 'completed', label: 'the date it was last completed' },
];

const CR_WHEN = [{ value: 'before', label: 'before' }, { value: 'after', label: 'after' }];
const crIsAge = r => r.anchor === 'age';
const crIsDoc = r => r.anchor === 'document';
/* Who may change a start date when a rule allows it, unless the admin
   picks otherwise. */
const CR_OVERRIDE_DEFAULT = ['QA / Compliance Specialist'];
/* The conditions "And…" can add, each once. */
const CR_CONDITIONS = [
  { key: 'ages', label: 'Their age', sub: 'Only clients within an age range' },
  { key: 'roles', label: 'Their assigned staff’s role', sub: 'Only clients assigned to staff in certain roles' },
];

const CR_PROGRAMS = (RD.programs || []).map(p => ({ id: p.program_id, name: p.friendly_name, type: p.internal_type }));
const CR_PROGRAMS_BY_ID = Object.fromEntries(CR_PROGRAMS.map(p => [p.id, p]));

/* ---- Rule shape -------------------------------------------------- */
const crInt = (v, min) => { const n = parseInt(v, 10); return isNaN(n) ? min : Math.max(min, n); };
/* An age, or blank for open-ended ("18 or older"). Blank stays '' in a
   draft so the input can be mid-edit; a clean copy has null. */
const crAgeVal = v => (v === '' || v == null ? null : Math.min(120, crInt(v, 0)));
function crNormalise(r) {
  const span = (o, min, units, def) => ({ n: o && o.n != null ? crInt(o.n, min) : def.n, unit: o && units.indexOf(o.unit) !== -1 ? o.unit : def.unit });
  const sc = r.scope || {};
  /* Rules saved by the v4 builder said "based on age" instead. */
  const anchor = (r.based_on || r.basedOn) === 'age' ? 'age' : CR_ANCHOR[r.anchor] ? r.anchor : 'program-enroll';
  const ages = r.ages || r.age_range;
  const roles = r.roles || r.staff_roles;
  /* Documents are named the way Service Builder names them. Read lazily:
     the library (SB_DOCS) is declared in 55. */
  const docNames = typeof SB_DOCS !== 'undefined' ? SB_DOCS.map(d => d.name) : null;
  const docs = (r.docs || r.trigger_documents || []).filter(n => !docNames || docNames.indexOf(n) !== -1);
  const overrideRoles = (r.overrideRoles || r.start_override_roles || CR_OVERRIDE_DEFAULT).filter(x => STAFF_ROLE_NAMES.indexOf(x) !== -1);
  return {
    id: r.rule_id || r.id || 'DDR-' + Date.now().toString(36).toUpperCase(),
    name: r.name || '',
    status: r.status === 'inactive' ? 'inactive' : 'active',
    first: span(r.first_due || r.first, 0, CR_UNITS, { n: 30, unit: 'days' }),
    anchor,
    /* The birthday, for a rule counted from one. */
    age: r.age == null ? 18 : Math.min(120, crInt(r.age, 1)),
    when: anchor === 'age' && r.when === 'before' ? 'before' : 'after',
    /* The documents whose completion starts it, for a rule counted from one. */
    docs,
    repeat: r.repeat ? span(r.repeat, 1, CR_UNITS, { n: 12, unit: 'months' }) : null,
    basis: r.basis === 'completed' ? 'completed' : 'schedule',
    warn: span(r.warn, 0, CR_WARN_UNITS, { n: 30, unit: 'days' }),
    /* All programs or specific ones. An old population scope widens to
       all programs. */
    scope: {
      type: sc.type === 'programs' ? 'programs' : 'all',
      programs: (sc.programs || []).filter(id => CR_PROGRAMS.some(p => p.id === id)),
    },
    /* The optional AND conditions. null means not added. */
    ages: ages ? { min: crAgeVal(ages.min), max: crAgeVal(ages.max) } : null,
    roles: roles ? roles.filter(x => STAFF_ROLE_NAMES.indexOf(x) !== -1) : null,
    allowCancel: !!(r.allow_cancel || r.allowCancel),
    allowStartOverride: !!(r.allow_start_override || r.allowStartOverride),
    /* The only roles that may change it, when it's allowed. */
    overrideRoles,
    updated: r.updated || isoOf(TODAY),
    updatedBy: r.updated_by_staff_id || r.updatedBy || ME.id,
  };
}

const CR_KEY = 'axiom-due-date-rules-v6';
const crLoad = () => {
  try { const s = JSON.parse(localStorage.getItem(CR_KEY)); if (Array.isArray(s) && s.length) return s.map(crNormalise); } catch (e) {}
  return (CR_DATA.rules || []).map(crNormalise);
};
function useDueDateRules() {
  const [rules, setRulesRaw] = useState(crLoad);
  const setRules = next => setRulesRaw(prev => {
    const v = typeof next === 'function' ? next(prev) : next;
    try { localStorage.setItem(CR_KEY, JSON.stringify(v)); } catch (e) {}
    return v;
  });
  return [rules, setRules];
}
/* The services that subscribe to a rule, each with what in it the rule
   governs: steps ("Informed Consent, Release of Information"), or the whole
   service as its deadline. Read from the Service Builder store (55), at
   render time, so a change there shows here. */
const crApplied = id => sbRuleUsers(SB_STORE.get(), id, false);
const crTemplatesUsing = id => sbRuleUsers(SB_STORE.get(), id, true);

/* ---- Words --------------------------------------------------------- */
const crSpan = o => o.n + ' ' + (o.n === 1 ? o.unit.replace(/s$/, '') : o.unit);
const crSameSpan = (a, b) => a && b && a.n === b.n && a.unit === b.unit;
const crOrd = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'));
/* "A, B or C" */
const crOr = xs => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' or ' + xs[xs.length - 1]);
/* Rough length in days — only for sanity checks (is the warning longer than
   the cycle?), never for computing a due date. */
const CR_DAYS = { days: 1, weeks: 7, months: 30.44, years: 365.25 };
const crDays = o => o.n * CR_DAYS[o.unit];

function crProgramsInScope(r) {
  if (r.scope.type === 'all') return CR_PROGRAMS;
  return CR_PROGRAMS.filter(p => r.scope.programs.indexOf(p.id) !== -1);
}
function crScopeLabel(r) {
  if (r.scope.type === 'all') return 'All programs';
  const ps = crProgramsInScope(r);
  return ps.length === 1 ? ps[0].name : ps.length + ' programs';
}
const crProgramNames = r => crProgramsInScope(r).map(p => p.name).join(', ');
/* "12 to 17", "18 or older", "20 or younger". */
function crAgesText(a) {
  if (a.min != null && a.max != null) return a.min === a.max ? a.min + '' : a.min + ' to ' + a.max;
  return a.min != null ? a.min + ' or older' : a.max + ' or younger';
}
const crArticle = w => (/^[AEIOU]/i.test(w) ? 'an ' : 'a ');
/* "a Psychiatric Provider or Nurse" */
const crRolesText = roles => crArticle(roles[0]) + crOr(roles);
/* The AND conditions, short, for a table cell. */
function crConditionsShort(r) {
  const xs = [];
  if (r.ages && (r.ages.min != null || r.ages.max != null)) xs.push('Ages ' + crAgesText(r.ages));
  if (r.roles && r.roles.length) xs.push('Assigned to ' + crRolesText(r.roles));
  return xs;
}
/* A rule has no stop setting: it stops for a client when they no longer
   match it. Said in words, for How It Reads. A rule that starts at
   discharge checks the programs they were discharged from, so leaving
   them doesn't stop it. */
function crStopsWhen(r) {
  const xs = [];
  if (r.anchor !== 'discharge') xs.push(r.scope.type === 'all' ? 'they’re discharged' : crProgramsInScope(r).length === 1 ? 'they leave this program' : 'they leave these programs');
  if (r.ages && r.ages.max != null) xs.push('they turn ' + (r.ages.max + 1));
  if (r.roles && r.roles.length) xs.push('they’re no longer assigned to ' + crRolesText(r.roles));
  xs.push('their record becomes inactive');
  return xs;
}
/* "CalWORKs 6-Month Checklist or CalWORKs Annual Checklist" */
const crDocsText = r => crOr(r.docs || []) || 'a document';
const crAnchorText = r => (crIsDoc(r) ? 'completion of ' + crDocsText(r) : CR_ANCHOR[r.anchor].label.toLowerCase().replace('ibhis', 'IBHIS'));
/* Short, for names and table cells: "CalWORKs 6-Month Checklist and 1 more". */
const crDocsShort = r => (!r.docs || !r.docs.length ? 'a document' : r.docs.length === 1 ? r.docs[0] : r.docs[0] + ' and ' + (r.docs.length - 1) + ' more');
const crAnchorShort = r => (crIsDoc(r) ? crDocsShort(r) : CR_ANCHOR[r.anchor].short);
/* When the first one is due, as a phrase: "30 days after the program
   enrollment start date", "60 days before the client turns 26", "on the
   client’s 18th birthday". */
function crFirstPhrase(r) {
  if (crIsAge(r)) return r.first.n === 0 ? 'on the client’s ' + crOrd(r.age) + ' birthday' : crSpan(r.first) + ' ' + r.when + ' the client turns ' + r.age;
  return r.first.n === 0 ? 'on the ' + crAnchorText(r) : crSpan(r.first) + ' after the ' + crAnchorText(r);
}
/* When it's due, compactly: "6 months after, then every 6 months". */
function crCadence(r) {
  const first = crIsAge(r)
    ? (r.first.n === 0 ? 'On their ' + crOrd(r.age) + ' birthday' : crSpan(r.first) + ' ' + r.when + ' turning ' + r.age)
    : (r.first.n === 0 ? 'On the start date' : crSpan(r.first) + ' after');
  return r.repeat ? first + ', then every ' + crSpan(r.repeat) : first + (crIsDoc(r) ? ', each time' : ', once');
}
const crStartsFrom = r => (crIsAge(r) ? 'Client turns ' + r.age : crIsDoc(r) ? 'Completion of ' + crDocsText(r) : CR_ANCHOR[r.anchor].label);

/* The generated name is short and approachable — cadence and start date
   only, as an admin would say it ("Annual from program enrollment",
   "Bi-weekly from program enrollment", "One-time, 7 days after
   discharge"). Warning and scope live in their own columns; putting them in
   the name made every name a paragraph. */
const CR_CADENCE_WORD = { '1 days': 'Daily', '1 weeks': 'Weekly', '2 weeks': 'Bi-weekly', '1 months': 'Monthly',
  '3 months': 'Quarterly', '6 months': 'Twice-yearly', '12 months': 'Annual', '1 years': 'Annual' };
function crGeneratedName(r) {
  if (crIsAge(r)) {
    if (!r.repeat) return 'One-time, ' + (r.first.n === 0 ? 'on ' + crOrd(r.age) + ' birthday' : crSpan(r.first) + ' ' + r.when + ' turning ' + r.age);
    return (CR_CADENCE_WORD[r.repeat.n + ' ' + r.repeat.unit] || 'Every ' + crSpan(r.repeat)) + ' from age ' + r.age;
  }
  const a = crAnchorShort(r).replace(/ start$/, '');
  if (crIsDoc(r) && !r.repeat) return (r.first.n === 0 ? 'On completing ' + a : crSpan(r.first) + ' after ' + a);
  if (!r.repeat) return 'One-time, ' + (r.first.n === 0 ? 'at ' + a : crSpan(r.first) + ' after ' + a);
  const word = CR_CADENCE_WORD[r.repeat.n + ' ' + r.repeat.unit] || 'Every ' + crSpan(r.repeat);
  return word + ' from ' + a;
}
const crName = r => (r.name || '').trim() || crGeneratedName(r);

/* What a start date override changes, for the toggle and How It Reads. */
const crOverrideVerb = r => (crIsAge(r) ? 'correct a client’s date of birth for it' : crIsDoc(r) ? 'change the completion date it counts from' : 'change a client’s start date');

/* The plain-language reading shown beside the builder. */
function CrSentence({ rule }) {
  const ages = rule.ages && (rule.ages.min != null || rule.ages.max != null) ? rule.ages : null;
  const roles = rule.roles && rule.roles.length ? rule.roles : null;
  const restarts = rule.anchor === 'assignment' || rule.anchor === 'reassignment';
  const doc = crIsDoc(rule);
  const override = rule.allowStartOverride && rule.overrideRoles.length;
  return (
    <div className="cr-sentence">
      <p>
        Due <b>{crFirstPhrase(rule)}</b>
        {rule.repeat
          ? <React.Fragment>, then <b>every {crSpan(rule.repeat)}</b>, counted from {rule.basis === 'completed' ? 'the date it was last completed' : 'the previous due date'}.</React.Fragment>
          : <React.Fragment>, <b>{doc ? 'once per completion' : 'once'}</b>.</React.Fragment>}
      </p>
      <p>{rule.warn.n
        ? <React.Fragment>Staff are warned <b>{crSpan(rule.warn)}</b> before {rule.repeat ? 'each' : 'the'} due date.</React.Fragment>
        : 'Staff aren’t warned ahead; it shows as due on the day.'}</p>
      <p>
        For clients {rule.anchor === 'discharge' ? 'discharged from' : 'in'} <b>{rule.scope.type === 'all' ? 'any program' : crProgramNames(rule) || 'no programs yet'}</b>
        {ages && <React.Fragment>, aged <b>{crAgesText(ages)}</b></React.Fragment>}
        {roles && <React.Fragment>, assigned to <b>{crRolesText(roles)}</b></React.Fragment>}.
      </p>
      <p>It stops for a client when {crOr(crStopsWhen(rule))}.{restarts && ' A new assignment starts it over.'}</p>
      {doc && rule.docs.length > 0 && (
        <p>Completing {rule.docs.length === 1 ? 'it' : rule.docs.length === 2 ? 'either' : 'any of them'} again starts it over, and replaces a due date that’s still open.</p>
      )}
      {rule.allowCancel && <p>Staff can mark it not needed for a client.</p>}
      {override && (
        <p>Only <b>{crRolesText(rule.overrideRoles)}</b> can {crOverrideVerb(rule)}.</p>
      )}
    </div>
  );
}

/* ---- Dates ----------------------------------------------------------
   Months are added to the calendar month and clamped to its last day: 6
   months after Aug 31 is Feb 28. Every due date is computed from the first
   one, not from the previous one, so a clamp never accumulates (Jan 31 →
   Feb 28 → Mar 31, not → Mar 28). */
function crAdd(date, o, times = 1) {
  const n = o.n * times;
  if (o.unit === 'days') return addDays(date, n);
  if (o.unit === 'weeks') return addDays(date, n * 7);
  const months = o.unit === 'years' ? n * 12 : n;
  const d = new Date(date);
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d.getDate(), last));
  return target;
}
const crSub = (date, o) => (o.unit === 'days' || o.unit === 'weeks'
  ? addDays(date, -(o.n * (o.unit === 'weeks' ? 7 : 1)))
  : crAdd(date, { n: -o.n, unit: o.unit }));
/* The day someone born on `dobIso` turns `age`. A Feb 29 birthday falls on
   Feb 28 in other years, by the same clamp. */
const crBirthday = (dobIso, age) => crAdd(new Date(dobIso + 'T00:00:00'), { n: age, unit: 'years' });
/* How old someone born on `dobIso` is on `date`. */
function crAgeOn(dobIso, date) {
  let n = date.getFullYear() - parseInt(dobIso.slice(0, 4), 10);
  while (n > 0 && crBirthday(dobIso, n) > date) n--;
  return n;
}
/* `startIso` is the anchor: the start date, or for a birthday rule the
   birthday. */
function crSchedule(rule, startIso, count = 4) {
  const start = new Date(startIso + 'T00:00:00');
  if (isNaN(start)) return [];
  const first = crIsAge(rule) && rule.when === 'before' ? crSub(start, rule.first) : crAdd(start, rule.first);
  const out = [];
  for (let i = 0; i < (rule.repeat ? count : 1); i++) {
    const due = i === 0 ? first : crAdd(first, rule.repeat, i);
    const warnFrom = rule.warn.n ? crSub(due, rule.warn) : due;
    const state = due < TODAY ? 'past' : warnFrom <= TODAY ? 'warning' : 'upcoming';
    out.push({ due, warnFrom, state });
  }
  return out;
}

/* ---- List ------------------------------------------------------------- */
const CR_BASE = '/due-date-rules';
const CR_STATUS_FILTERS = ['Active', 'Inactive', 'All statuses'];

function DueDateRulesPage() {
  const guard = useGuard();
  const [rules] = useDueDateRules();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('Active');
  const [anchor, setAnchor] = useState('any');

  const s = q.trim().toLowerCase();
  const rows = rules.filter(r => {
    if (status === 'Active' && r.status !== 'active') return false;
    if (status === 'Inactive' && r.status !== 'inactive') return false;
    if (anchor !== 'any' && r.anchor !== anchor) return false;
    if (!s) return true;
    return crName(r).toLowerCase().indexOf(s) !== -1 || crGeneratedName(r).toLowerCase().indexOf(s) !== -1
      || crApplied(r.id).some(a => a.name.toLowerCase().indexOf(s) !== -1);
  });
  const anchorOpts = [{ value: 'any', label: 'Any start date' }].concat(CR_ANCHORS.map(a => ({ value: a.key, label: a.filter || a.label })));
  const [servicesFor, setServicesFor] = useState(null);

  return (
    <div className="page chc cr">
      <Breadcrumbs items={[{ label: 'Admin', to: '/admin' }, { label: 'Due Date Rules' }]} />
      <div className="page-head-row">
        <div>
          <h1 className="page-title">Due Date Rules</h1>
          <div className="page-sub">
            These rules define the cadence of due dates and warnings, in regards to relative service dates, but need
            to be applied to services in <button type="button" className="lnk cr-inline-link" onClick={() => guard.go('/service-builder')}>Service Builder</button> to take effect.
          </div>
        </div>
        <span className="spacer" />
        <Button variant="primary" onClick={() => guard.go(CR_BASE + '/new')}><Icon name="plus" size={15} /> New Rule</Button>
      </div>

      <Panel title={'Rules (' + rows.length + (rows.length !== rules.length ? ' of ' + rules.length : '') + ')'}>
        <div className="cr-filters">
          <div className="form-input cr-search">
            <Icon name="search" size={16} />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search rules or services" aria-label="Search rules or services" />
            {q && <button type="button" className="icon-btn" aria-label="Clear search" onClick={() => setQ('')}><Icon name="close" size={13} /></button>}
          </div>
          <div className="cr-filter"><Dropdown id="cr-status" value={status} options={CR_STATUS_FILTERS} onChange={setStatus} /></div>
          <div className="cr-filter cr-filter--wide"><Dropdown id="cr-anchor" value={anchor} options={anchorOpts} onChange={setAnchor} /></div>
        </div>
        <div className="table-wrap">
          <table className="data-table cr-table pin-act">
            <thead><tr><th>Rule</th><th>Due</th><th>Starts From</th><th>Warning</th><th>Clients</th><th>Applied To</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {rows.map(r => {
                const ap = crApplied(r.id);
                const open = () => guard.go(CR_BASE + '/' + r.id);
                return (
                  <tr key={r.id}>
                    <td className="wrap cr-col-name">
                      <button className="lnk chc-list-name" onClick={open}>{crName(r)}</button>
                      {!r.name.trim() && <div className="chc-list-desc">Generated name</div>}
                    </td>
                    <td className="wrap">{crCadence(r)}{r.repeat && r.basis === 'completed' && <div className="chc-list-desc">From last completion</div>}</td>
                    <td className="wrap">{crStartsFrom(r)}</td>
                    <td>{r.warn.n ? crSpan(r.warn) + ' before' : 'None'}</td>
                    <td className="wrap">{crScopeLabel(r)}{crConditionsShort(r).map(c => <div key={c} className="chc-list-desc">{c}</div>)}</td>
                    <td>
                      {ap.length
                        ? <button type="button" className="lnk cr-count" onClick={() => setServicesFor(r)}
                            aria-label={'View the ' + ap.length + ' services using ' + crName(r)}>{ap.length} service{ap.length === 1 ? '' : 's'}</button>
                        : <span className="chc-list-empty">None yet</span>}
                    </td>
                    <td><span className={'badge ' + (r.status === 'inactive' ? 'status-neutral' : 'status-active')}>{r.status === 'inactive' ? 'Inactive' : 'Active'}</span></td>
                    <td><Button size="sm" variant="secondary" onClick={open}>Edit</Button></td>
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={8} className="cr-empty">No rules match these filters.</td></tr>}
            </tbody>
          </table>
        </div>
        {servicesFor && <RuleServicesOverlay rule={servicesFor} onClose={() => setServicesFor(null)} />}
      </Panel>
    </div>
  );
}

/* ---- Builder ------------------------------------------------------------ */
/* A number and a unit, inline in the sentence. */
function CrSpanInput({ label, value, onChange, units, min = 0, invalid }) {
  return (
    <span className="cr-span">
      <span className={'form-input cr-num' + (invalid ? ' invalid' : '')}>
        <input type="number" min={min} step={1} inputMode="numeric" aria-label={label + ', number'}
          value={value.n === '' ? '' : value.n}
          onChange={e => onChange({ ...value, n: e.target.value === '' ? '' : parseInt(e.target.value, 10) })} />
      </span>
      <span className="cr-unit"><Dropdown id={null} value={value.unit} options={units} onChange={u => onChange({ ...value, unit: u })} /></span>
    </span>
  );
}
/* A bare number, inline in the sentence: an age. */
function CrNumInput({ label, value, onChange, min = 1, max = 120, invalid, disabled, placeholder }) {
  return (
    <span className={'form-input cr-num' + (invalid ? ' invalid' : '') + (disabled ? ' is-disabled' : '')}>
      <input type="number" min={min} max={max} step={1} inputMode="numeric" aria-label={label} disabled={disabled} placeholder={placeholder}
        value={value === '' ? '' : value} onChange={e => onChange(e.target.value === '' ? '' : parseInt(e.target.value, 10))} />
    </span>
  );
}
/* The example schedule for the rule being edited, beside the builder. */
function CrExample({ rule, hasErrors }) {
  const age = crIsAge(rule);
  /* Someone who turns the rule's age about 10 weeks from today, so an age
     rule shows something about to come due. */
  const [dob, setDob] = useState(() => isoOf(crAdd(addDays(TODAY, 75), { n: -rule.age, unit: 'years' })));
  /* A document completed a couple of months ago, or an older start date. */
  const [start, setStart] = useState(isoOf(addDays(TODAY, crIsDoc(rule) ? -60 : -200)));
  const anchorIso = age ? isoOf(crBirthday(dob, rule.age)) : start;
  /* With a birthday we can also show where an age range ends it. */
  const stopAge = age && rule.ages && rule.ages.max != null ? rule.ages.max + 1 : null;
  const stopAt = stopAge != null ? crBirthday(dob, stopAge) : null;
  const all = crSchedule(rule, anchorIso);
  const sched = stopAt ? all.filter(x => x.due < stopAt) : all;
  return (
    <div className="chc-sec">
      <h2 className="chc-sectitle">Example Schedule</h2>
      {age
        ? <DateField label="If the client was born on" value={dob} onChange={v => v && setDob(v)} quick={false} />
        : crIsDoc(rule)
          ? <DateField label={'If ' + (rule.docs[0] || 'the document') + ' is completed on'} value={start} onChange={v => v && setStart(v)} quick={false} />
          : <DateField label={'If the ' + crAnchorText(rule) + ' is'} value={start} onChange={v => v && setStart(v)} quick={false} />}
      {hasErrors && !sched.length ? null : sched.length ? (
        <table className="data-table cr-sched">
          <thead><tr><th>Due</th><th>Warning from</th><th>Status</th></tr></thead>
          <tbody>
            {sched.map((x, i) => (
              <tr key={i}>
                <td>{fmtDate(x.due)}</td>
                <td>{rule.warn.n ? fmtDate(x.warnFrom) : '—'}</td>
                <td><span className={'badge ' + (x.state === 'past' ? 'status-neutral' : x.state === 'warning' ? 'status-amber' : 'status-info')}>
                  {x.state === 'past' ? 'Past' : x.state === 'warning' ? 'Warning now' : 'Upcoming'}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <div className="cr-applied-empty">Nothing comes due before they turn {stopAge}.</div>}
      <div className="chc-note">
        As of today, {fmtDate(TODAY)}.{rule.repeat && sched.length === all.length ? ' First ' + sched.length + ' shown.' : ''}
        {stopAt && sched.length < all.length ? ' It stops on their ' + crOrd(stopAge) + ' birthday, ' + fmtDate(stopAt) + '.' : ''}
        {rule.repeat && rule.basis === 'completed' ? ' Assumes each is completed on its due date; completing early or late moves the next one.' : ''}
        {' '}Months that are too short end on their last day.
      </div>
    </div>
  );
}

function DueDateRuleEditPage({ id }) {
  const guard = useGuard();
  const rawNavigate = useRawNavigate();
  const [rules, setRules] = useDueDateRules();
  const isNew = id === 'new';
  const original = isNew ? null : rules.find(r => r.id === id);
  const blank = () => crNormalise({
    rule_id: 'DDR-' + Date.now().toString(36).toUpperCase(), status: 'active',
    first_due: { n: 30, unit: 'days' }, anchor: 'program-enroll', repeat: { n: 12, unit: 'months' },
    warn: { n: 30, unit: 'days' }, scope: { type: 'all' },
  });
  const [draft, setDraft] = useState(() => (isNew || !original ? blank() : clone(original)));
  useEffect(() => {
    const found = isNew ? null : rules.find(r => r.id === id);
    setDraft(isNew || !found ? blank() : clone(found));
  }, [id]);
  const [tried, setTried] = useState(false);
  const [showServices, setShowServices] = useState(false);
  /* The last interval, so turning repeat off and on again doesn't lose it. */
  const lastRepeat = useRef((original && original.repeat) || { n: 12, unit: 'months' });
  const dirty = isNew || (original ? JSON.stringify(draft) !== JSON.stringify(original) : false);
  useEffect(() => { if (dirty) guard.markDirty('Due Date Rule'); else guard.clearDirty(); }, [dirty]);
  useEffect(() => () => guard.clearDirty(), []);

  if (!isNew && !original) {
    return (
      <div className="page">
        <Breadcrumbs items={[{ label: 'Admin', to: '/admin' }, { label: 'Due Date Rules', to: CR_BASE }, { label: 'Not found' }]} />
        <h1 className="page-title">Rule not found</h1>
        <p className="page-sub">No due date rule matches <code>{id}</code>. It may already have been deleted.</p>
        <Button variant="secondary" onClick={() => guard.go(CR_BASE)}>Back to Due Date Rules</Button>
      </div>
    );
  }

  const patch = obj => setDraft(d => ({ ...d, ...obj }));
  const setScope = obj => setDraft(d => ({ ...d, scope: { ...d.scope, ...obj } }));
  const setAges = obj => setDraft(d => ({ ...d, ages: { ...d.ages, ...obj } }));
  const isAge = draft.anchor === 'age';
  const isDoc = draft.anchor === 'document';
  const applied = isNew ? [] : crApplied(draft.id);
  const templates = isNew ? [] : crTemplatesUsing(draft.id);
  /* Which documents and appointments the rule actually governs, across its
     services: "Informed Consent (36), Release of Information (21)". */
  const governedItems = (() => {
    const m = {};
    applied.forEach(s => s.governed.forEach(i => { m[i.name] = (m[i.name] || 0) + 1; }));
    return Object.keys(m).map(name => ({ name, n: m[name] })).sort((a, b) => b.n - a.n);
  })();
  /* Numbers can be mid-edit (blank) in the draft; everything derived reads a
     clean copy so the summary and schedule never show "NaN months". */
  const clean = crNormalise(draft);
  const others = rules.filter(r => r.id !== draft.id);

  /* A birthday is counted before or after; a start date only after. */
  const setAnchor = v => {
    if (v === 'age' && !isAge) return patch({ anchor: v, when: 'before' });
    /* Counted from another document, a rule is usually once per completion:
       the next completion starts it again. */
    if (v === 'document' && !isDoc) {
      if (draft.repeat) lastRepeat.current = draft.repeat;
      return patch({ anchor: v, when: 'after', repeat: null });
    }
    patch({ anchor: v, when: v === 'age' ? draft.when : 'after' });
  };
  const addCondition = k => patch(k === 'ages' ? { ages: { min: '', max: '' } } : { roles: [] });
  const removeCondition = k => patch({ [k]: null });
  const available = CR_CONDITIONS.filter(c => draft[c.key] == null);

  /* ---- Checks. Errors block Save; notes don't. */
  const errors = {};
  const badAge = (v, lo) => v !== '' && v != null && (v < lo || v > 120);
  if (isAge && (draft.age === '' || badAge(draft.age, 1))) errors.age = 'Enter an age from 1 to 120.';
  if (draft.first.n === '' || draft.first.n < 0) errors.first = isAge ? 'Enter 0 or more. 0 means due on the birthday.' : 'Enter 0 or more. 0 means due on the start date.';
  if (draft.repeat && (draft.repeat.n === '' || draft.repeat.n < 1)) errors.repeat = 'Enter 1 or more.';
  if (draft.warn.n === '' || draft.warn.n < 0) errors.warn = 'Enter 0 or more. 0 means no warning.';
  if (draft.scope.type === 'programs' && !draft.scope.programs.length) errors.programs = 'Choose at least one program.';
  if (draft.ages) {
    const { min, max } = draft.ages, a = clean.ages;
    if ((min === '' || min == null) && (max === '' || max == null)) errors.ages = 'Enter an age, or remove this condition.';
    else if (badAge(min, 0) || badAge(max, 0)) errors.ages = 'Enter ages from 0 to 120.';
    else if (a.min != null && a.max != null && a.min > a.max) errors.ages = 'The first age is higher than the second.';
    /* A birthday rule and an age range can't contradict each other. */
    else if (isAge && !errors.age && !errors.first) {
      const dob = '2000-01-01', first = crSchedule(clean, isoOf(crBirthday(dob, clean.age)), 1)[0];
      const at = first ? crAgeOn(dob, first.due) : null;
      if (at != null && ((a.min != null && at < a.min) || (a.max != null && at > a.max)))
        errors.ages = 'It’s first due when they’re ' + at + ', which is outside ' + crAgesText(a) + ', so it would never come due.';
    }
  }
  if (draft.roles && !draft.roles.length) errors.roles = 'Choose at least one role, or remove this condition.';
  if (isDoc && !draft.docs.length) errors.docs = 'Choose the document, or documents, whose completion starts it.';
  if (draft.allowStartOverride && !draft.overrideRoles.length) errors.overrideRoles = 'Choose at least one role, or turn this off.';
  const name = crName(clean);
  const clash = others.find(r => crName(r).toLowerCase() === name.toLowerCase());
  if (clash) errors.name = draft.name.trim() ? 'Another rule is already called this.' : 'Another rule has this exact logic, so the generated name is taken. Name this one, or change it.';
  const notes = [];
  if (!errors.warn && !errors.repeat && clean.repeat && clean.warn.n && crDays(clean.warn) >= crDays(clean.repeat))
    notes.push('The warning is as long as the cycle, so staff would be warned about the next one as soon as the last is due.');
  if (!isAge && !errors.warn && !errors.first && clean.warn.n && clean.first.n && crDays(clean.warn) > crDays(clean.first))
    notes.push('The first warning starts before the start date itself, so staff see it as soon as the start date is recorded.');
  /* A rule counted from a document it also governs restarts itself. */
  const selfStart = isDoc ? governedItems.filter(g => clean.docs.indexOf(g.name) !== -1).map(g => g.name) : [];
  if (selfStart.length)
    notes.push('It governs ' + crOr(selfStart) + ', which also starts it, so each completion schedules the next. If that’s the intent, “then due every … counted from the date it was last completed” says it more plainly.');
  if (isDoc && clean.repeat && !errors.repeat)
    notes.push('It repeats until one of these documents is completed again, which starts it over.');
  if (clean.anchor === 'discharge' && clean.repeat)
    notes.push('It starts at discharge and repeats, so discharged clients keep coming due on staff’s lists.');
  const twin = !clash && others.find(r => crGeneratedName(r) === crGeneratedName(clean));
  const hasErrors = Object.keys(errors).length > 0;
  const showErr = k => tried && errors[k];
  const err = k => showErr(k) && <div className="ff-error"><Icon name="warn" size={13} /> {errors[k]}</div>;

  const leave = () => { guard.clearDirty(); rawNavigate(CR_BASE); };
  const save = () => {
    setTried(true);
    if (hasErrors) return;
    const out = { ...clean, name: draft.name.trim(), updated: isoOf(TODAY), updatedBy: ME.id };
    setRules(rs => (rs.some(r => r.id === out.id) ? rs.map(r => (r.id === out.id ? out : r)) : rs.concat([out])));
    guard.setToast({ status: 'success', title: isNew ? 'Due date rule created' : 'Due date rule saved',
      detail: crName(out) + (applied.length ? ' · used by ' + applied.length + ' service' + (applied.length === 1 ? '' : 's') : '')
        + (out.status === 'inactive' ? ' · inactive, nothing is tracked' : '') });
    leave();
  };
  const discard = () => { if (isNew) leave(); else { setDraft(clone(original)); setTried(false); } };
  const remove = () => {
    setRules(rs => rs.filter(r => r.id !== draft.id));
    guard.setToast({ status: 'success', title: crName(original) + ' deleted' });
    leave();
  };
  const anchorOpts = CR_ANCHORS.map(a => ({ value: a.key, label: a.label }));
  const programOpts = CR_PROGRAMS.map(p => ({ value: p.id, label: p.name, meta: p.type }));
  const roleOpts = STAFF_ROLE_NAMES.map(r => ({ value: r, label: r }));
  const docOpts = SB_DOCS.map(d => ({ value: d.name, label: d.name, meta: d.category }));
  const toggleIn = (list, v) => (list.indexOf(v) !== -1 ? list.filter(x => x !== v) : list.concat([v]));
  const title = isNew ? 'New Due Date Rule' : crName(original);
  const removeBtn = (k, what) => (
    <button type="button" className="icon-btn cr-cond-x" aria-label={'Remove the ' + what + ' condition'} onClick={() => removeCondition(k)}><Icon name="close" size={13} /></button>
  );

  return (
    <div className="page chc cr">
      <Breadcrumbs items={[{ label: 'Admin', to: '/admin' }, { label: 'Due Date Rules', to: CR_BASE }, { label: isNew ? 'New Rule' : title }]} />
      <div className="page-head-row">
        <div>
          <h1 className="page-title">{title}</h1>
          {!isNew && <div className="page-sub">Last changed {fmtDate(original.updated)} by {sName(original.updatedBy)}.</div>}
        </div>
        <span className="spacer" />
        {dirty && !isNew && <span className="badge status-amber"><Icon name="edit" size={12} /> Unsaved changes</span>}
        <Button variant="ghost" onClick={discard} disabled={!isNew && !dirty}>{isNew ? 'Cancel' : 'Discard'}</Button>
        <Button variant="primary" onClick={save} disabled={!dirty}>{isNew ? 'Create Rule' : 'Save Changes'}</Button>
      </div>

      {!isNew && applied.length > 0 && dirty && (
        <div className="info-banner" role="note">
          <Icon name="info" size={20} />
          <div>Saving changes the due dates in the <b>{applied.length} service{applied.length === 1 ? '' : 's'}</b> that use this rule.</div>
        </div>
      )}

      <div className="cr-layout">
        <section className="panel chc-config">
          <div className="chc-sec">
            <h2 className="chc-sectitle">When Is It Due?</h2>
            <div className="cr-madlib">
              <div className="cr-line">
                <span className="cr-word">First due</span>
                <CrSpanInput label="First due" value={draft.first} units={CR_UNITS} min={0} invalid={showErr('first')} onChange={v => patch({ first: v })} />
                {isAge
                  ? <span className="cr-when"><Dropdown id="cr-when-select" value={draft.when} options={CR_WHEN} onChange={v => patch({ when: v })} /></span>
                  : <span className="cr-word">after the</span>}
                <span className={'cr-anchor' + (isAge ? ' cr-anchor--age' : isDoc ? ' cr-anchor--doc' : '')}>
                  <Dropdown id="cr-anchor-select" value={draft.anchor} options={anchorOpts} display={isAge ? 'the client turns' : isDoc ? 'completion of' : null} menuMinWidth={280} onChange={setAnchor} />
                </span>
                {isAge && <CrNumInput label="Age" value={draft.age} invalid={showErr('age')} onChange={v => patch({ age: v })} />}
                {isDoc && (
                  <span className={'cr-pick cr-pick--docs' + (showErr('docs') ? ' invalid' : '')}>
                    <MultiSelectDropdown id="cr-docs-select" label="Documents" placeholder="Select documents…" searchable selected={draft.docs}
                      display={crOr(draft.docs)} onToggle={n => patch({ docs: toggleIn(draft.docs, n) })} options={docOpts} />
                  </span>
                )}
              </div>
              {err('first')}{err('age')}{err('docs')}

              <div className="cr-line">
                <span className="cr-word">Then</span>
                <span className="cr-repeat">
                  <Dropdown id="cr-repeat-select" value={draft.repeat ? 'repeat' : 'once'}
                    options={[{ value: 'repeat', label: 'due every' }, { value: 'once', label: 'not due again' }]}
                    onChange={v => {
                      if (v === 'once') { if (draft.repeat) lastRepeat.current = draft.repeat; patch({ repeat: null }); }
                      else patch({ repeat: draft.repeat || lastRepeat.current });
                    }} />
                </span>
                {draft.repeat && (
                  <React.Fragment>
                    <CrSpanInput label="Due every" value={draft.repeat} units={CR_UNITS} min={1} invalid={showErr('repeat')} onChange={v => patch({ repeat: v })} />
                    <span className="cr-word">counted from</span>
                    <span className="cr-basis"><Dropdown id="cr-basis-select" value={draft.basis} options={CR_BASIS} onChange={v => patch({ basis: v })} /></span>
                  </React.Fragment>
                )}
              </div>
              {err('repeat')}

              <div className="cr-line">
                <span className="cr-word">Warn staff</span>
                <CrSpanInput label="Warn staff" value={draft.warn} units={CR_WARN_UNITS} min={0} invalid={showErr('warn')} onChange={v => patch({ warn: v })} />
                <span className="cr-word">before {draft.repeat ? 'each' : 'the'} due date</span>
              </div>
              {err('warn')}
            </div>
            {isDoc && <div className="chc-note">Each completion of {draft.docs.length === 2 ? 'either' : draft.docs.length > 2 ? 'any of these' : 'it'} starts the rule over for that client, and replaces a due date that’s still open.</div>}
            {isAge && clean.first.n === 0 && <div className="chc-note">0 means due on their {crOrd(clean.age)} birthday.</div>}
          </div>

          <div className="chc-sec">
            <h2 className="chc-sectitle">Which Clients?</h2>
            <div className="chc-note">All of these must be true. A rule stops for a client when they no longer match it.</div>
            <div className="cr-madlib">
              <div className="cr-line">
                <span className="cr-word">For clients {draft.anchor === 'discharge' ? 'discharged from' : 'in'}</span>
                <span className="cr-scope-type">
                  <Dropdown id="cr-scope-select" value={draft.scope.type}
                    options={[{ value: 'all', label: 'all programs' }, { value: 'programs', label: 'specific programs' }]} onChange={v => setScope({ type: v })} />
                </span>
                {draft.scope.type === 'programs' && (
                  <span className="cr-pick">
                    <MultiSelectDropdown id="cr-programs-select" label="Programs" placeholder="Select programs…" selected={draft.scope.programs}
                      display={crProgramNames(clean)} onToggle={pid => setScope({ programs: toggleIn(draft.scope.programs, pid) })} options={programOpts} />
                  </span>
                )}
              </div>
              {err('programs')}

              {draft.ages && (
                <div className="cr-line cr-cond">
                  <span className="cr-word">and aged</span>
                  <CrNumInput label="Youngest age" min={0} placeholder="0" value={draft.ages.min} invalid={showErr('ages')} onChange={v => setAges({ min: v })} />
                  <span className="cr-word">to</span>
                  <CrNumInput label="Oldest age" min={0} placeholder="Any" value={draft.ages.max} invalid={showErr('ages')} onChange={v => setAges({ max: v })} />
                  {removeBtn('ages', 'age')}
                </div>
              )}
              {err('ages')}

              {draft.roles && (
                <div className="cr-line cr-cond">
                  <span className="cr-word">and assigned to {draft.roles.length ? crArticle(draft.roles[0]).trim() : 'a'}</span>
                  <span className="cr-pick">
                    <MultiSelectDropdown id="cr-roles-select" label="Staff roles" placeholder="Select roles…" searchable selected={draft.roles}
                      display={crOr(draft.roles)} onToggle={r => patch({ roles: toggleIn(draft.roles, r) })} options={roleOpts} />
                  </span>
                  {removeBtn('roles', 'staff role')}
                </div>
              )}
              {err('roles')}

              {available.length > 0 && (
                <div className="cr-line">
                  <SbPickMenu label="And…" icon="plus" variant="ghost" searchable={false} minWidth={300}
                    options={available.map(c => ({ value: c.key, label: c.label, sub: c.sub }))} onPick={addCondition} />
                </div>
              )}
            </div>
            {notes.map(n => <div key={n} className="chc-note chc-note--warn"><Icon name="warn" size={15} /> {n}</div>)}
          </div>

          <div className="chc-sec">
            <h2 className="chc-sectitle">Staff Overrides</h2>
            <div className="chc-note">Both are off by default. Most standards shouldn’t bend client by client.</div>
            <div className="chc-switch">
              <Toggle checked={draft.allowCancel} onChange={v => patch({ allowCancel: v })} />
              <div className="chc-switch-text">
                <div className="chc-switch-name">Staff can mark it not needed for a client</div>
                <div className="chc-switch-help">For a due date that doesn’t apply to one client, so staff aren’t stuck with a reminder they can’t clear. The reason stays on the record, and it can be turned back on from the client’s due dates.</div>
              </div>
            </div>
            <div className="chc-switch">
              <Toggle checked={draft.allowStartOverride} onChange={v => patch({ allowStartOverride: v, overrideRoles: v && !draft.overrideRoles.length ? CR_OVERRIDE_DEFAULT.slice() : draft.overrideRoles })} />
              <div className="chc-switch-text">
                <div className="chc-switch-name">{isAge ? 'Allow a client’s date of birth to be corrected for this rule' : isDoc ? 'Allow the completion date it counts from to be changed' : 'Allow a client’s start date to be changed'}</div>
                <div className="chc-switch-help">{isAge
                  ? 'For a date of birth that’s wrong or estimated, with a reason. Every due date recalculates from it.'
                  : 'For a recorded date that’s wrong or doesn’t apply, with a reason. Every due date recalculates from it.'}</div>
                {draft.allowStartOverride && (
                  <div className="cr-override">
                    <div className="cr-line">
                      <span className="cr-word">Only</span>
                      <span className="cr-pick">
                        <MultiSelectDropdown id="cr-override-roles" label="Roles that can change it" placeholder="Select roles…" searchable selected={draft.overrideRoles}
                          display={crOr(draft.overrideRoles)} onToggle={r => patch({ overrideRoles: toggleIn(draft.overrideRoles, r) })} options={roleOpts} />
                      </span>
                      <span className="cr-word">can change it</span>
                    </div>
                    {err('overrideRoles')}
                    <div className="chc-switch-help">Everyone else sees the date, who changed it and why, but can’t change it.</div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="chc-sec">
            <h2 className="chc-sectitle">Name and Status</h2>
            <label className="form-field">
              <span>Rule name <span className="ff-req-txt">(optional)</span></span>
              <div className={'form-input' + (showErr('name') ? ' invalid' : '')}>
                <input value={draft.name} placeholder={crGeneratedName(clean)} onChange={e => patch({ name: e.target.value })} />
                {draft.name && <button type="button" className="icon-btn" aria-label="Use the generated name" onClick={() => patch({ name: '' })}><Icon name="close" size={13} /></button>}
              </div>
            </label>
            {showErr('name')
              ? err('name')
              : <div className="chc-note">{draft.name.trim() ? 'Clear it to go back to the generated name.' : 'Leave blank to use the generated name, which follows the rule as you change it.'}</div>}
            {twin && !draft.name.trim() && (
              <div className="chc-note chc-note--warn"><Icon name="warn" size={15} /> {crName(twin)} already has this logic.</div>
            )}
            <div className="chc-switch">
              <Toggle checked={draft.status !== 'inactive'} onChange={v => patch({ status: v ? 'active' : 'inactive' })} />
              <div className="chc-switch-text">
                <div className="chc-switch-name">Active</div>
                <div className="chc-switch-help">Inactive rules stay applied to their services but track nothing and remind no one until they’re turned back on.</div>
              </div>
            </div>
            {!isNew && (
              <div className="chc-presetfoot">
                <span className="spacer" />
                <Tooltip label={applied.length ? 'Used by ' + applied.length + ' service' + (applied.length === 1 ? '' : 's') + '. Remove it from them in Service Builder, or make it inactive.' : null} wide>
                  <Button size="sm" variant="ghost" disabled={applied.length > 0} onClick={remove}>Delete Rule</Button>
                </Tooltip>
              </div>
            )}
          </div>

          <div className="chc-sec">
            <h2 className="chc-sectitle">Applied To</h2>
            <div className="chc-note">
              Services subscribe to rules in <button type="button" className="lnk cr-inline-link" onClick={() => guard.go('/service-builder')}>Service Builder</button>,
              on the steps inside them or as a whole service’s deadline. Shown here so you can see what a change affects.
            </div>
            {applied.length ? (
              <div className="cr-applied-sum">
                <div className="cr-applied-count">
                  <b>{applied.length}</b> service{applied.length === 1 ? '' : 's'}
                  {templates.length > 0 && <span> · {templates.length} template{templates.length === 1 ? '' : 's'}</span>}
                </div>
                <div className="cr-applied-items">
                  Governs {governedItems.map((g, i) => <React.Fragment key={g.name}>{i > 0 && ', '}<b>{g.name}</b> ({g.n})</React.Fragment>)}
                </div>
                <Button size="sm" variant="secondary" onClick={() => setShowServices(true)}>View Services</Button>
              </div>
            ) : (
              <div className="cr-applied-empty">No service uses this rule yet. {isNew ? 'Once it’s saved, it can be applied to services in Service Builder.' : 'Apply it to services in Service Builder.'}</div>
            )}
          </div>
        </section>

        <aside className="panel cr-aside" aria-label="How this rule reads">
          <div className="chc-sec">
            <h2 className="chc-sectitle">How It Reads</h2>
            <CrSentence rule={clean} />
            <div className={'badge ' + (draft.status === 'inactive' ? 'status-neutral' : 'status-active')}>{draft.status === 'inactive' ? 'Inactive' : 'Active'}</div>
          </div>
          <CrExample key={isAge ? 'age' : isDoc ? 'doc' : 'start'} rule={clean} hasErrors={hasErrors} />
        </aside>
      </div>
      {showServices && <RuleServicesOverlay rule={original} onClose={() => setShowServices(false)} />}
    </div>
  );
}

/* ---- Services using a rule ---------------------------------------------
   A rule like Standard Annual Consent is used by dozens of services, soon
   hundreds, so the list lives behind a count rather than in a table cell.
   Searchable, scrollable, and it says what in each service the rule
   governs: steps, or the whole service as its deadline. Read-only: services
   subscribe to rules in Service Builder. */
function RuleServicesOverlay({ rule, onClose }) {
  useServices();
  return <ServicesUsingOverlay title={'Services Using ' + crName(rule)} rows={crApplied(rule.id)} templates={crTemplatesUsing(rule.id)}
    detailLabel="Rule governs" onClose={onClose} />;
}
