/* ===== Services, the staff side =====================================
   Two ways in, because staff think both ways.

   DOCUMENT FIRST, the everyday case. Under Notes, a clinician picks
   Progress Note. Before the note opens they're asked which service they
   performed and the date of service. The list holds only services that
   include that note, that their role and specific security allow, and that
   fit this client's enrollments. The version in effect on the date of
   service is the one applied, so a backdated note keeps the old code.

   WORKFLOW FIRST, for collections like an intake or a discharge. The chart's
   Services page lists the client's open services with their steps and
   deadline, what's been completed, and Start Service.

   A service instance belongs to the client: one service, performed (or
   under way) on a date of service. It's what ties a workflow's steps
   together. Due dates themselves are per client, per document, per rule.

   Fictional clients and staff throughout; see 55-service-builder.jsx for the
   admin side and the shared store.
   ================================================================ */

/* ---- Finding what to offer ----------------------------------------- */
/* Any service, live or not, that includes this document. If none does, the
   note opens as it always has. */
const sbServicesWithDoc = doc => SB_STORE.get().services.filter(s => s.versions.some(v => v.config.steps.some(x => x.kind === 'Document' && x.name === doc)));

/* Notes open in the note editor, so the service question comes first. A
   note a service uses counts even if it isn't one of the alert-driven
   START_NOTE_TYPES (Psychotherapy Progress Note, Nurse Progress Note). */
/* Agencies file these checklists with their notes, whatever the builder's
   category says, so they start the way a note does: choose the service first. */
const SB_CHECKLIST_NOTES = ['CalWORKs 3-Month Checklist', 'CalWORKs 6-Month Checklist', 'CalWORKs Annual Checklist'];
const sbIsNoteDoc = name => START_NOTE_TYPES.indexOf(name) !== -1 || SB_CHECKLIST_NOTES.indexOf(name) !== -1 || !!(SB_DOC[name] && SB_DOC[name].category === 'Note' && sbServicesWithDoc(name).length);
const sbNoteDocs = () => SB_DOCS.filter(d => (d.category === 'Note' || SB_CHECKLIST_NOTES.indexOf(d.name) !== -1) && sbServicesWithDoc(d.name).length).map(d => d.name);

function sbOffered({ client, date, doc, staffId = ME.id }) {
  const offered = [], hidden = [];
  SB_STORE.get().services.forEach(s => {
    if (s.status !== 'active') return;
    const ver = sbVersionAt(s, date);
    const any = ver || sbLatest(s);
    if (doc && !any.config.steps.some(x => x.kind === 'Document' && x.name === doc)) return;
    if (!ver) return hidden.push({ s, fails: [{ key: 'date', text: 'Not in effect until ' + fmtDate(s.versions.find(v => v.effective).effective) + '.' }] });
    if (doc && !ver.config.steps.some(x => x.kind === 'Document' && x.name === doc)) return;
    const el = sbEligibility(ver.config, staffId, client);
    if (el.ok) offered.push({ s, ver });
    else hidden.push({ s, fails: el.fails });
  });
  offered.sort((a, b) => a.s.name.localeCompare(b.s.name));
  return { offered, hidden };
}
const sbInstancesFor = cid => SB_STORE.get().instances.filter(i => i.client_id === cid);
const sbServiceById = id => SB_STORE.get().services.find(s => s.service_id === id);
const sbInstVersion = i => { const s = sbServiceById(i.service_id); return s ? s.versions.find(v => v.version === i.version) || sbLatest(s) : null; };

/* ---- Due dates ---------------------------------------------------------
   A deadline counts from the instance's start date (the referral, the
   discharge) unless it's anchored to an enrollment, which the client has.
   A repeating rule's due date is the first one on or after the date of
   service. */
function sbAnchorFor(anchor, client, inst) {
  if ((anchor === 'program-enroll' || anchor === 'client-enroll') && client.enrollment_date) return inst.anchor_date && inst.anchor_date !== inst.date_of_service ? inst.anchor_date : client.enrollment_date;
  return inst.anchor_date || inst.date_of_service;
}
/* The last time any of these documents was completed for the client, on
   any of their services. A rule counted from a document starts there. */
function sbLastCompleted(cid, docs) {
  let last = null, name = null;
  sbInstancesFor(cid).forEach(i => {
    const v = sbInstVersion(i);
    if (!v) return;
    i.steps.forEach(st => {
      const def = v.config.steps.find(x => x.step_id === st.step_id);
      if (def && def.kind === 'Document' && docs.indexOf(def.name) !== -1 && st.status === 'done' && st.done_on && (!last || st.done_on > last)) { last = st.done_on; name = def.name; }
    });
  });
  return last ? { date: last, name } : null;
}
function sbDueFor(rule, client, inst) {
  if (!rule) return null;
  /* An age rule counts from the birthday it names; a document rule from the
     last completion of one of its documents, so nothing is due before one. */
  const anchor = crIsAge(rule) ? (client.dob ? isoOf(crBirthday(client.dob, rule.age)) : null)
    : crIsDoc(rule) ? (sbLastCompleted(client.client_id, rule.docs) || {}).date
    : sbAnchorFor(rule.anchor, client, inst);
  if (!anchor) return null;
  const list = crSchedule(rule, anchor, rule.repeat ? 60 : 1);
  const dos = new Date(inst.date_of_service + 'T00:00:00');
  return list.find(x => x.due >= dos) || list[list.length - 1] || null;
}
const SB_DUE_STATE = { past: ['Overdue', 'status-inactive'], warning: ['Due soon', 'status-amber'], upcoming: ['Due', 'status-info'] };
function SbDueBadge({ due }) {
  if (!due) return null;
  const st = SB_DUE_STATE[due.state];
  return <span className={'badge ' + st[1]}>{st[0]} {fmtDate(due.due)}</span>;
}

/* ---- Recording -------------------------------------------------------- */
function sbSetInstances(fn) { SB_STORE.set(st => ({ ...st, instances: fn(st.instances) })); }
function sbMarkStep(instId, stepId, date, extra) {
  sbSetInstances(list => list.map(i => {
    if (i.instance_id !== instId) return i;
    const steps = i.steps.map(x => (x.step_id === stepId ? { ...x, status: 'done', done_on: date || TODAY_ISO, ...(extra || {}) } : x));
    const ver = sbInstVersion({ ...i });
    const req = ver ? ver.config.steps.filter(s => s.required).map(s => s.step_id) : [];
    const complete = (!ver || ver.config.steps.length < 2) && req.every(id => (steps.find(x => x.step_id === id) || {}).status === 'done');
    /* A service with several steps is completed by a person, not by its last
       step (see sbReady and sbCompleteInstance). */
    return { ...i, steps, draft: false, status: complete ? 'complete' : i.status };
  }));
}
/* Start a service for a client. Returns the new instance. */
function sbStartInstance(client, s, ver, date, doneStepId) {
  const steps = ver.config.steps.map(x => ({ step_id: x.step_id, status: x.step_id === doneStepId ? 'done' : 'todo', done_on: x.step_id === doneStepId ? date : null }));
  const req = ver.config.steps.filter(x => x.required).map(x => x.step_id);
  const complete = ver.config.steps.length < 2 && req.every(id => (steps.find(x => x.step_id === id) || {}).status === 'done');
  const inst = { instance_id: sbId('SI'), client_id: client.client_id, service_id: s.service_id, version: ver.version,
    date_of_service: date, anchor_date: date, started_by: ME.id, status: complete ? 'complete' : 'open', steps };
  sbSetInstances(list => list.concat([inst]));
  return inst;
}
/* Every required step done, the service still open: it's the clinician's call
   to close it. Single-step services close themselves when the note is signed. */
const sbReady = (i, ver) => !!ver && i.status === 'open' && ver.config.steps.length > 1
  && ver.config.steps.filter(x => x.required).every(x => (i.steps.find(y => y.step_id === x.step_id) || {}).status === 'done');
function sbCompleteInstance(id) { sbSetInstances(list => list.map(i => (i.instance_id === id ? { ...i, status: 'complete', completed_on: TODAY_ISO, completed_by: ME.id } : i))); }
function sbCancelInstance(id, reason, note) { sbSetInstances(list => list.map(i => (i.instance_id === id ? { ...i, status: 'canceled', canceled_on: TODAY_ISO, canceled_by: ME.id, cancel_reason: reason, cancel_note: note || '' } : i))); }
/* A document completed anywhere on the chart (a module form, the Discharge
   Plan) completes the matching step of any open service for that client. */
function sbDocFiled(cid, doc, date) {
  sbInstancesFor(cid).filter(i => i.status === 'open').forEach(i => {
    const ver = sbInstVersion(i); if (!ver) return;
    const st = ver.config.steps.find(x => x.name === doc && (i.steps.find(y => y.step_id === x.step_id) || {}).status !== 'done');
    if (st) sbMarkStep(i.instance_id, st.step_id, date);
  });
}
/* The open step a chart page would complete, for its banner. */
function sbOpenStepFor(cid, doc) {
  for (const i of sbInstancesFor(cid).filter(x => x.status === 'open')) {
    const ver = sbInstVersion(i); if (!ver) continue;
    const ix = ver.config.steps.findIndex(x => x.name === doc && (i.steps.find(y => y.step_id === x.step_id) || {}).status !== 'done');
    if (ix !== -1) return { inst: i, ver, ix, s: sbServiceById(i.service_id) };
  }
  return null;
}

/* The choice made on the Services page, carried into the note it opens. */
const SB_NOTE_SEL = {};
const sbSelKey = (cid, doc) => cid + '|' + doc;
const takeSbSel = (cid, doc) => { const k = sbSelKey(cid, doc), v = SB_NOTE_SEL[k]; delete SB_NOTE_SEL[k]; return v || null; };

/* ---- Choosing the service ---------------------------------------------- */
/* Shared by the note (doc given) and Start Service (no doc). Calls
   onStart({ service_id, version, instance_id, date }). */
function ServiceStartForm({ client, doc, initial, onStart, onCancel, startLabel }) {
  useServices();
  const [date, setDate] = useState(initial ? initial.date : TODAY_ISO);
  const [val, setVal] = useState(initial ? (initial.instance_id ? 'inst:' + initial.instance_id : 'svc:' + initial.service_id) : '');
  const [why, setWhy] = useState(false);
  const [tried, setTried] = useState(false);
  const all = sbOffered({ client, date, doc });
  /* Start Service (no document) lists workflows; a note asks about every service that allows it. */
  const offered = doc ? all.offered : all.offered.filter(o => sbIsWorkflow(o.s));
  const hidden = doc ? all.hidden : all.hidden.filter(h => sbIsWorkflow(h.s));
  /* Open workflows that still need this document come first: "continue". */
  const open = doc ? sbInstancesFor(client.client_id).filter(i => i.status === 'open').map(i => {
    const ver = sbInstVersion(i), s = sbServiceById(i.service_id);
    if (!ver || !s) return null;
    const ix = ver.config.steps.findIndex(x => x.name === doc && (i.steps.find(y => y.step_id === x.step_id) || {}).status !== 'done');
    return ix === -1 ? null : { i, s, ver, ix };
  }).filter(Boolean) : [];
  const opts = open.map(o => ({ value: 'inst:' + o.i.instance_id, label: o.s.name,
    sub: 'Continue · step ' + (o.ix + 1) + ' of ' + o.ver.config.steps.length + ' · started ' + fmtDate(o.i.date_of_service), tags: [{ label: 'In progress', tone: 'info' }] }))
    .concat(offered.map(o => ({ value: 'svc:' + o.s.service_id, label: o.s.name,
      sub: [sbProgramsLabel(o.ver.config.programs.filter(p => (client.program_ids || []).indexOf(p) !== -1), 1), o.ver.config.duration_min ? o.ver.config.duration_min + ' min' : null,
        o.ver.config.steps.length > 1 ? o.ver.config.steps.length + ' steps' : null].filter(Boolean).join(' · ') })));
  const chosen = val.indexOf('inst:') === 0 ? open.find(o => 'inst:' + o.i.instance_id === val)
    : val ? offered.find(o => 'svc:' + o.s.service_id === val) : null;
  /* A date change can take the chosen service out of the list. */
  useEffect(() => { if (val && !chosen) setVal(''); }, [date]);
  const ver = chosen ? chosen.ver : null, cfg = ver ? ver.config : null;
  const latest = chosen ? sbLatest(chosen.s) : null;
  const start = () => {
    setTried(true);
    if (!chosen || !date) return;
    onStart({ service_id: chosen.s.service_id, version: ver.version, instance_id: chosen.i ? chosen.i.instance_id : null, date: chosen.i ? chosen.i.date_of_service : date });
  };
  const err = tried && !chosen ? (opts.length ? 'Choose the service you performed.' : null) : null;
  return (
    <div className="sb-start">
      <div className="ovl-grid ovl-grid--2">
        <DateField label="Date of service" required value={date} onChange={v => v && setDate(v)} hint={chosen && chosen.i ? 'Continuing a service started ' + fmtDate(chosen.i.date_of_service) + '.' : null} />
        <Field label={doc ? 'Which service did you perform?' : 'Service'} required error={err}>
          {opts.length
            ? <Dropdown id="sb-start-service" value={val} options={opts} placeholder="Choose a service" invalid={!!err} onChange={setVal}
                display={chosen ? chosen.s.name : null} menuMinWidth={380} />
            : <div className="sb-start-none">No service {doc ? 'with a ' + doc + ' ' : ''}is available to you for {client.shortName} on this date.</div>}
        </Field>
      </div>
      {cfg && (
        <div className="sb-applied">
          <div className="sb-applied-head">
            <b>{chosen.s.name}</b>
            <span className="sb-applied-ver">Version {ver.version}{latest.version !== ver.version ? ', the one in effect on ' + fmtDate(chosen.i ? chosen.i.date_of_service : date) : ''}</span>
          </div>
          <dl className="sb-dl sb-dl--inline">
            <dt>Program</dt><dd>{sbProgramsLabel(cfg.programs.filter(p => (client.program_ids || []).indexOf(p) !== -1), 1)}</dd>
            <dt>Billing</dt><dd>{cfg.codes.length ? cfg.codes.map(sbCodeLabel).join(', ') : 'Not billed'}</dd>
            {cfg.duration_min ? <React.Fragment><dt>Duration</dt><dd>{cfg.duration_min} min</dd></React.Fragment> : null}
            <dt>Diagnosis</dt><dd>{(SB_PREC[cfg.precedence] || {}).name}</dd>
            {cfg.sensitivity !== 'Standard' && <React.Fragment><dt>Sensitivity</dt><dd>{cfg.sensitivity}</dd></React.Fragment>}
          </dl>
          {cfg.steps.length > 1 && (
            <div className="chc-note">
              {doc ? 'This ' + doc + ' is one of ' + cfg.steps.length + ' steps' : 'It has ' + cfg.steps.length + ' steps'}: {cfg.steps.map(x => x.name).join(', ')}.
              {' '}The rest appear on {client.shortName}’s Services page.
            </div>
          )}
        </div>
      )}
      {hidden.length > 0 && (
        <div className="sb-why">
          <button type="button" className="lnk sb-why-btn" aria-expanded={why} onClick={() => setWhy(w => !w)}>
            <Icon name={why ? 'chevronUp' : 'chevronDown'} size={14} /> Why don’t I see a service? ({hidden.length})
          </button>
          {why && (
            <ul className="sb-why-list">
              {hidden.map(h => <li key={h.s.service_id}><b>{h.s.name}</b>: {h.fails.map(f => f.text).join(' ')}</li>)}
            </ul>
          )}
        </div>
      )}
      <div className="note-foot">
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <span className="spacer" />
        <Button variant="primary" onClick={start} disabled={!opts.length}>{startLabel || 'Start ' + (doc || 'Service')}</Button>
      </div>
    </div>
  );
}

/* What the chosen service applied, at the top of the note. */
function SbAppliedLine({ client, service, onChange }) {
  const s = sbServiceById(service.service_id);
  if (!s) return null;
  const ver = s.versions.find(v => v.version === service.version) || sbLatest(s);
  const cfg = ver.config;
  const inst = service.instance_id && SB_STORE.get().instances.find(i => i.instance_id === service.instance_id);
  return (
    <div className="chc-note chc-note--info note-link sb-applied-line"><Icon name="uiTaskListLTR" size={15} />
      <div>
        <b>{s.name}</b> · Version {ver.version} · {fmtDate(service.date)}
        {' · '}{sbProgramsLabel(cfg.programs.filter(p => (client.program_ids || []).indexOf(p) !== -1), 1)}
        {cfg.codes.length ? ' · ' + cfg.codes.map(sbCodeLabel).join(', ') : ' · not billed'}
        {inst ? ' · step of an open service' : ''}
        {onChange && <React.Fragment>{' '}<button type="button" className="lnk cr-inline-link" onClick={onChange}>Change</button></React.Fragment>}
      </div>
    </div>
  );
}

/* Signing a note under a service. */
function sbRecordNote(client, doc, service) {
  const s = sbServiceById(service.service_id); if (!s) return null;
  const ver = s.versions.find(v => v.version === service.version) || sbLatest(s);
  const step = ver.config.steps.find(x => x.kind === 'Document' && x.name === doc);
  if (service.instance_id) { if (step) sbMarkStep(service.instance_id, step.step_id, service.date); return { s, workflow: true }; }
  const inst = sbStartInstance(client, s, ver, service.date, step ? step.step_id : null);
  return { s, workflow: inst.status === 'open' };
}

/* ---- Working through a service -----------------------------------------
   A service is steps done in succession, often over days. While you work one
   the chart wears a progress rail (ServiceRail): every step, where you are,
   and what is next. Saving a step offers the next one, so the sequence is
   never something to remember. `SB_RUN` is which open service you are in. It
   is a session thing: leaving clears it, the service itself stays open, and
   the Services tab and your tasks bring you back. */
const SB_RUN = (() => {
  let id = null; const subs = new Set();
  return { get: () => id, set(v) { if (v === id) return; id = v; subs.forEach(f => f()); }, sub(f) { subs.add(f); return () => subs.delete(f); } };
})();
function useSbRun() {
  const [, force] = useState(0);
  useEffect(() => SB_RUN.sub(() => force(x => x + 1)), []);
  return SB_RUN.get();
}
const sbStepStatus = (i, st) => (i.steps.find(y => y.step_id === st.step_id) || {}).status;
const sbStepWaits = (i, ver, st) => !!st.after && sbStepStatus(i, ver.config.steps.find(x => x.step_id === st.after) || {}) !== 'done';
/* What to do next: a required step that isn't waiting, else an optional one. */
function sbNextStep(i, ver) {
  const open = ver.config.steps.filter(st => sbStepStatus(i, st) !== 'done' && !sbStepWaits(i, ver, st));
  return open.find(st => st.required) || open[0] || null;
}
/* Open one step of a service, and make that service the one in the rail. An
   appointment is scheduled, not filled in, so it hands off to `schedule`. */
function sbGoStep(client, i, s, ver, st, onOpenTab, schedule) {
  SB_RUN.set(i.instance_id);
  if (st.kind === 'Appointment') return schedule({ i, st });
  if (sbIsNoteDoc(st.name)) SB_NOTE_SEL[sbSelKey(client.client_id, st.name)] = { service_id: s.service_id, version: ver.version, instance_id: i.instance_id, date: i.date_of_service };
  onOpenTab(st.name);
}

/* Open for a long time vs. closed: the rail is an accordion. It stays however
   you left it while you move between tabs. */
const SB_RAIL = { open: true };

/* One-line reason a service can't be completed yet. */
const sbLeft = (i, ver) => ver.config.steps.filter(x => x.required && sbStepStatus(i, x) !== 'done');

/* ---- Service actions ------------------------------------------------------
   One menu for everything you can do to a whole service, so the next one
   (handing it to another clinician) is a new row, not a new button. Used by
   the rail and by each open service on the Services page. */
function ServiceActions({ client, inst, s, ver, onOpenTab, onExit, showComplete }) {
  const guard = useGuard();
  const [open, setOpen] = useState(false);
  const [dlg, setDlg] = useState(null);
  const ref = useRef(null), menuRef = useRef(null);
  useOutside([ref, menuRef], () => setOpen(false));
  const ready = sbReady(inst, ver);
  const left = sbLeft(inst, ver);
  const linkable = ver.config.steps.filter(st => st.kind === 'Document' && sbStepStatus(inst, st) !== 'done');
  const pick = fn => () => { setOpen(false); fn(); };
  const item = (label, fn, why, extra) => (
    <button type="button" role="menuitem" className={'dd-opt' + (extra ? ' ' + extra : '')} disabled={!!why} title={why || undefined} onClick={pick(fn)}>{label}</button>
  );
  const finish = () => {
    sbCompleteInstance(inst.instance_id);
    if (SB_RUN.get() === inst.instance_id) SB_RUN.set(null);
    setDlg(null);
    guard.setToast({ status: 'success', title: s.name + ' completed', detail: client.shortName + '’s service is closed and off your tasks.' });
    if (onOpenTab) onOpenTab('Services');
  };
  const cancel = (reason, note) => {
    sbCancelInstance(inst.instance_id, reason, note);
    if (SB_RUN.get() === inst.instance_id) SB_RUN.set(null);
    setDlg(null);
    guard.setToast({ status: 'info', title: s.name + ' canceled', detail: 'Documents already filed stay in ' + client.shortName + '’s chart.' });
    if (onOpenTab) onOpenTab('Services');
  };
  return (
    <span ref={ref} className="sb-actions">
      {showComplete && ready && <Button size="sm" variant="primary" onClick={() => setDlg('complete')}>Complete Service</Button>}
      <button type="button" className="btn btn-secondary sm sb-actions-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        Service Actions <Icon name="chevronDown" size={14} />
      </button>
      {open && (
        <FloatMenu anchorRef={ref} menuRef={menuRef} className="dd-menu" role="menu" minWidth={240} align="right" onClose={() => setOpen(false)}>
          <div className="dd-list">
            {item('Complete Service', () => setDlg('complete'), ready ? null : 'Finish the required steps first: ' + sbPlural(left.length, 'step') + ' left.')}
            {item('Link Existing Document…', () => setDlg('link'), linkable.length ? null : 'Every document step is already done.')}
            {onExit && item('Save and Exit', onExit)}
            {item('Delegate Service…', () => {}, 'Handing a service to another clinician isn’t available yet.')}
            <div className="dd-sep" role="separator" />
            {item('Cancel Service…', () => setDlg('cancel'))}
          </div>
        </FloatMenu>
      )}
      {dlg === 'complete' && <CompleteServiceDialog client={client} inst={inst} s={s} ver={ver} onClose={() => setDlg(null)} onConfirm={finish} />}
      {dlg === 'cancel' && <CancelServiceDialog client={client} s={s} onClose={() => setDlg(null)} onConfirm={cancel} />}
      {dlg === 'link' && <LinkDocumentDialog client={client} inst={inst} s={s} ver={ver} onClose={() => setDlg(null)} />}
    </span>
  );
}

function CompleteServiceDialog({ client, inst, s, ver, onClose, onConfirm }) {
  const skipped = ver.config.steps.filter(x => !x.required && sbStepStatus(inst, x) !== 'done');
  return (
    <Overlay title="Complete Service" subtitle={s.name + ' · ' + client.displayName} size="sm" onClose={onClose}
      footer={<React.Fragment><Button variant="ghost" onClick={onClose}>Not Yet</Button><span className="spacer" /><Button variant="primary" onClick={onConfirm}>Complete Service</Button></React.Fragment>}>
      <p className="sb-dlg-text">Every required step is done. Completing the service closes it and takes it off your tasks.</p>
      {skipped.length > 0 && (
        <div className="chc-note chc-note--info"><Icon name="info" size={15} />
          <div><b>{sbPlural(skipped.length, 'optional step')} not done:</b> {skipped.map(x => x.name).join(', ')}. {skipped.length === 1 ? 'It' : 'They'} will be left out. Documents can still be filed on the chart later.</div>
        </div>
      )}
    </Overlay>
  );
}

const SB_CANCEL_REASONS = ['Started in error', 'Client declined or withdrew', 'Replaced by another service', 'Client discharged or transferred', 'Other'];
function CancelServiceDialog({ client, s, onClose, onConfirm }) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const bad = tried && (!reason || (reason === 'Other' && !note.trim()));
  const go = () => { setTried(true); if (!reason || (reason === 'Other' && !note.trim())) return; onConfirm(reason, note.trim()); };
  return (
    <Overlay title="Cancel Service" subtitle={s.name + ' · ' + client.displayName} size="sm" onClose={onClose}
      footer={<React.Fragment><Button variant="ghost" onClick={onClose}>Keep Service</Button><span className="spacer" /><Button variant="primary" onClick={go}>Cancel Service</Button></React.Fragment>}>
      <p className="sb-dlg-text">Canceling closes the service without completing it. Documents already filed stay in the chart; they just stop counting toward this service.</p>
      <Field label="Reason" required error={tried && !reason ? 'Choose a reason.' : null}>
        <Dropdown id="sb-cancel-reason" value={reason} options={SB_CANCEL_REASONS} placeholder="Choose a reason" invalid={tried && !reason} onChange={setReason} />
      </Field>
      <Field label="Note" required={reason === 'Other'} error={bad && reason === 'Other' && !note.trim() ? 'Say what happened.' : null}>
        <textarea className={'ta' + (bad && reason === 'Other' && !note.trim() ? ' invalid' : '')} rows={3} value={note} aria-label="Note" onChange={e => setNote(e.target.value)} />
      </Field>
    </Overlay>
  );
}

/* ---- Linking a document that already exists -------------------------------
   Steps can be done out of order, and by someone else: a survey the client
   answered yesterday, a note another clinician wrote. Linking says "this one
   counts for this service". It is unusual, so it is two moves: choose the
   record, then confirm what is odd about it. The record itself is unchanged;
   its author stays its author. */
function sbRecordsFor(client, doc) {
  const spec = specForModule(doc);
  return spec.rows(client).map((r, ix) => ({
    id: r.id || doc + '-' + ix, date: r.date || r.at || TODAY_ISO, by: r.by_staff_id || r.staff_id || null,
    summary: spec.cols.slice(1, 2).map(([, get]) => get(r)).join(' ') || doc, status: r.status || null,
  })).sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
function LinkDocumentDialog({ client, inst, s, ver, onClose }) {
  const guard = useGuard();
  const steps = ver.config.steps.filter(st => st.kind === 'Document' && sbStepStatus(inst, st) !== 'done');
  const [stepId, setStepId] = useState(steps.length === 1 ? steps[0].step_id : '');
  const [recId, setRecId] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [ok, setOk] = useState(false);
  const step = steps.find(x => x.step_id === stepId) || null;
  const recs = step ? sbRecordsFor(client, step.name) : [];
  const rec = recs.find(r => r.id === recId) || null;
  useEffect(() => { setRecId(''); setConfirming(false); setOk(false); }, [stepId]);
  const flags = [];
  if (rec && rec.by && rec.by !== ME.id) flags.push('It was entered by ' + sName(rec.by) + ', not you. ' + sName(rec.by).split(' ')[0] + ' stays its author.');
  if (rec && String(rec.date) < inst.date_of_service) flags.push('It is dated ' + fmtDate(rec.date) + ', before this service began on ' + fmtDate(inst.date_of_service) + '.');
  if (rec && rec.status === 'Draft') flags.push('It is still a draft.');
  const link = () => {
    sbMarkStep(inst.instance_id, step.step_id, rec.date, { linked: { record_id: rec.id, date: rec.date, by: rec.by, summary: rec.summary, linked_by: ME.id, linked_on: TODAY_ISO } });
    guard.setToast({ status: 'success', title: step.name + ' linked', detail: 'The ' + fmtDate(rec.date) + ' record now counts as a step of ' + s.name + '.' });
    onClose();
  };
  const footer = confirming
    ? <React.Fragment><Button variant="ghost" onClick={() => setConfirming(false)}>Back</Button><span className="spacer" /><Button variant="primary" disabled={!ok} onClick={link}>Link to Service</Button></React.Fragment>
    : <React.Fragment><Button variant="ghost" onClick={onClose}>Cancel</Button><span className="spacer" /><Button variant="primary" disabled={!rec} onClick={() => setConfirming(true)}>Continue</Button></React.Fragment>;
  return (
    <Overlay title="Link Existing Document" subtitle={s.name + ' · ' + client.displayName} size="md" onClose={onClose} footer={footer}>
      {!confirming ? (
        <React.Fragment>
          <p className="sb-dlg-text">Use a document already on the chart for one of this service’s steps, instead of filing a new one.</p>
          <Field label="Step" required>
            <Dropdown id="sb-link-step" value={stepId} options={steps.map(st => ({ value: st.step_id, label: st.name, sub: st.required ? 'Required' : 'Optional' }))} placeholder="Choose a step" onChange={setStepId} />
          </Field>
          {step && (
            <Field label={step.name + ' on the chart'} required>
              {recs.length ? (
                <ul className="sb-link-list" role="radiogroup" aria-label={'Existing ' + step.name}>
                  {recs.map(r => (
                    <li key={r.id}>
                      <button type="button" role="radio" aria-checked={recId === r.id} className={'sb-link-row' + (recId === r.id ? ' is-on' : '')} onClick={() => setRecId(r.id)}>
                        <span className="sb-link-dot" aria-hidden="true" />
                        <span className="sb-link-text"><b>{fmtDate(r.date)}</b> · {r.summary}<span className="sb-link-sub">{r.by ? sName(r.by) : 'Unknown author'}{r.status ? ' · ' + r.status : ''}</span></span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <div className="sb-start-none">There is no {step.name} on {client.shortName}’s chart to link.</div>}
            </Field>
          )}
        </React.Fragment>
      ) : (
        <React.Fragment>
          <p className="sb-dlg-text">Link the <b>{fmtDate(rec.date)} {step.name}</b> to <b>{s.name}</b> as step {ver.config.steps.indexOf(step) + 1}?</p>
          {flags.length > 0 && (
            <div className="chc-note chc-note--warn"><Icon name="warn" size={15} />
              <div><b>Check before you link it.</b><ul className="sb-flags">{flags.map((f, k) => <li key={k}>{f}</li>)}</ul></div>
            </div>
          )}
          <Checkbox checked={ok} onChange={setOk} label={'This ' + step.name + ' belongs with ' + s.name + ' for ' + client.shortName + '.'} />
          <p className="sb-dlg-fine">The record itself isn’t changed. The step will read “Done · linked”, with who linked it and when.</p>
        </React.Fragment>
      )}
    </Overlay>
  );
}

/* The rail itself. Sits under the chart's tabs on every tab but Services, which
   is the overview and has the steps on the page. An accordion: closed, it is a
   title and a progress bar. */
function ServiceRail({ client, tab, onOpenTab }) {
  const guard = useGuard();
  const runId = useSbRun();
  const [store] = useServices();
  const [rules] = useDueDateRules();
  const [scheduling, setScheduling] = useState(null);
  const [saved, setSaved] = useState(null);
  const [open, setOpenState] = useState(SB_RAIL.open);
  const setOpen = v => { SB_RAIL.open = v; setOpenState(v); };
  const seen = useRef(null);
  const inst = runId ? store.instances.find(x => x.instance_id === runId) : null;
  const s = inst ? sbServiceById(inst.service_id) : null;
  const ver = inst ? sbInstVersion(inst) : null;
  const doneKey = inst ? inst.steps.filter(x => x.status === 'done').map(x => x.step_id).join() : '';
  /* Someone else's service never trails you onto another chart. A canceled or
     completed one has nothing left to guide. */
  useEffect(() => { if (inst && (inst.client_id !== client.client_id || inst.status !== 'open')) SB_RUN.set(null); }, [runId, client.client_id, inst && inst.status]);
  /* A step finished while the rail is up: say so, and offer the next. */
  useEffect(() => {
    if (!inst || !ver) { seen.current = null; return; }
    const cur = doneKey ? doneKey.split(',') : [];
    const prev = seen.current;
    if (prev && prev.id === inst.instance_id) {
      const fresh = cur.filter(x => prev.ids.indexOf(x) === -1);
      if (fresh.length) setSaved(ver.config.steps.find(x => x.step_id === fresh[fresh.length - 1]));
    } else setSaved(null);
    seen.current = { id: inst.instance_id, ids: cur };
  }, [doneKey, runId]);

  if (!inst || !s || !ver || inst.client_id !== client.client_id || inst.status !== 'open' || tab === 'Services') return null;
  const cfg = ver.config, steps = cfg.steps;
  if (steps.length < 2) return null;
  const rule = id => rules.find(r => r.id === id);
  const req = steps.filter(x => x.required);
  const doneN = req.filter(x => sbStepStatus(inst, x) === 'done').length;
  const dl = sbDueFor(rule(cfg.deadline_rule_id), client, inst);
  const next = sbNextStep(inst, ver);
  const ready = sbReady(inst, ver);
  const optLeft = steps.filter(x => !x.required && sbStepStatus(inst, x) !== 'done');
  const here = steps.findIndex(x => x.name === tab);
  const nowIx = here !== -1 ? here : next ? steps.indexOf(next) : steps.length - 1;
  const go = st => { setSaved(null); sbGoStep(client, inst, s, ver, st, onOpenTab, setScheduling); };
  const exit = () => { SB_RUN.set(null); setSaved(null); guard.setToast({ status: 'info', title: s.name + ' saved for later', detail: 'It stays open. Pick it up from the Services tab or your tasks.' }); };
  const pct = req.length ? Math.round((doneN / req.length) * 100) : 0;
  const bodyId = 'sb-rail-body-' + inst.instance_id;

  return (
    <section className={'sb-rail' + (open ? '' : ' is-collapsed')} aria-label={s.name + ' progress'}>
      <div className="sb-rail-head">
        <button type="button" className="sb-rail-toggle" aria-expanded={open} aria-controls={bodyId}
          aria-label={(open ? 'Collapse ' : 'Expand ') + s.name + ' steps'} onClick={() => setOpen(!open)}>
          <Icon name={open ? 'chevronUp' : 'chevronDown'} size={18} />
        </button>
        <div className="sb-rail-titles">
          <div className="sb-rail-title">{s.name}</div>
          {dl && !ready && <div className="sb-rail-due"><SbDueBadge due={dl} /></div>}
          <div className="sb-rail-sub">{ready ? 'Ready to complete' : 'Step ' + (nowIx + 1) + ' of ' + steps.length} · {doneN} of {sbPlural(req.length, 'required step')} done</div>
        </div>
        <span className="spacer" />
        <ServiceActions client={client} inst={inst} s={s} ver={ver} onOpenTab={onOpenTab} onExit={exit} />
      </div>
      <div className="sb-rail-bar" role="progressbar" aria-valuemin={0} aria-valuemax={req.length} aria-valuenow={doneN} aria-label={doneN + ' of ' + req.length + ' required steps done'}>
        <span style={{ width: pct + '%' }} />
      </div>
      {open && (
        <ol className="sb-rail-steps" id={bodyId}>
          {steps.map((st, ix) => {
            const rec = inst.steps.find(y => y.step_id === st.step_id) || {};
            const isDone = rec.status === 'done';
            const waits = !isDone && sbStepWaits(inst, ver, st);
            const cur = ix === here;
            const stateWord = isDone ? (rec.linked ? 'Done · linked' : 'Done') : waits ? 'Waits for step ' + (steps.findIndex(x => x.step_id === st.after) + 1) : cur ? 'You are here' : next === st ? 'Next' : 'Not started';
            return (
              <li key={st.step_id}>
                <button type="button" className={'sb-rail-step' + (isDone ? ' is-done' : '') + (cur ? ' is-current' : '') + (waits ? ' is-waiting' : '') + (st.required ? '' : ' is-optional')}
                  aria-current={cur ? 'step' : undefined} disabled={waits} onClick={() => !cur && go(st)}>
                  <span className="sb-rail-num" aria-hidden="true">{isDone ? <Icon name="check" size={14} /> : ix + 1}</span>
                  <span className="sb-rail-text">
                    <span className="sb-rail-name">{st.name}</span>
                    <span className="sb-rail-state">
                      <span className={'sb-rail-req' + (st.required ? '' : ' is-opt')}>{st.required ? 'Required' : 'Optional'}</span>
                      <span className="sb-rail-st"> · {stateWord}{st.kind === 'Appointment' ? ' · appointment' : ''}</span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {(saved || ready) && (
        <div className="sb-rail-next" role="status">
          <Icon name="alertSuccess" size={18} />
          <div className="sb-rail-next-text">
            {ready
              ? <React.Fragment><b>{saved ? saved.name + ' saved. ' : ''}Every required step is done.</b> {optLeft.length ? 'Optional: ' + optLeft.map(x => x.name).join(', ') + '.' : ''}</React.Fragment>
              : <React.Fragment><b>{saved ? saved.name + ' saved.' : 'Saved.'}</b> {next ? 'Next' + (next.required ? '' : ' (optional)') + ': ' + next.name + '.' : 'The remaining steps are waiting on another step.'}</React.Fragment>}
          </div>
          {ready
            ? <ServiceCompleteButton client={client} inst={inst} s={s} ver={ver} onOpenTab={onOpenTab} />
            : next && <Button size="sm" variant="primary" onClick={() => go(next)}>{next.kind === 'Appointment' ? 'Schedule ' : 'Continue to '}{next.name}</Button>}
          {!ready && <Button size="sm" variant="ghost" onClick={() => setSaved(null)}>Not Now</Button>}
          {ready && saved && <Button size="sm" variant="ghost" onClick={() => setSaved(null)}>Not Now</Button>}
        </div>
      )}
      {scheduling && (
        <ScheduleAppointmentOverlay client={client} onClose={() => setScheduling(null)}
          onScheduled={f => sbMarkStep(scheduling.i.instance_id, scheduling.st.step_id, f.date)} />
      )}
    </section>
  );
}

/* A primary Complete Service button that carries its own confirmation, for
   places that want the action beside a message rather than in the menu. */
function ServiceCompleteButton({ client, inst, s, ver, onOpenTab }) {
  const guard = useGuard();
  const [dlg, setDlg] = useState(false);
  const finish = () => {
    sbCompleteInstance(inst.instance_id);
    if (SB_RUN.get() === inst.instance_id) SB_RUN.set(null);
    setDlg(false);
    guard.setToast({ status: 'success', title: s.name + ' completed', detail: client.shortName + '’s service is closed and off your tasks.' });
    if (onOpenTab) onOpenTab('Services');
  };
  return (
    <React.Fragment>
      <Button size="sm" variant="primary" onClick={() => setDlg(true)}>Complete Service</Button>
      {dlg && <CompleteServiceDialog client={client} inst={inst} s={s} ver={ver} onClose={() => setDlg(false)} onConfirm={finish} />}
    </React.Fragment>
  );
}

/* Approvals & Tasks: one row per open service, until it is done. */
function serviceNotifs() {
  return SB_STORE.get().instances.filter(i => i.status === 'open' && i.started_by === ME.id && sbInstIsWorkflow(i)).map(i => {
    const s = sbServiceById(i.service_id), ver = sbInstVersion(i), c = CLIENT_BY_ID[i.client_id];
    if (!s || !ver || !c) return null;
    const next = sbNextStep(i, ver), ready = sbReady(i, ver);
    const total = ver.config.steps.length, doneN = i.steps.filter(x => x.status === 'done').length;
    return { notification_id: 'SVN-' + i.instance_id, instance_id: i.instance_id, ready, category: 'task', kind: 'service', source: 'Services',
      title: ready ? 'Complete ' + s.name : 'Complete the next step in ' + s.name,
      detail: ready ? 'Every required step is done · ready to complete · started ' + fmtDate(i.date_of_service)
        : (next ? next.name + ' · ' : '') + doneN + ' of ' + sbPlural(total, 'step') + ' done · started ' + fmtDate(i.date_of_service),
      client_id: i.client_id, created: i.date_of_service + 'T09:00:00', status: 'open', read: false, urgent: false, done: null, from_staff_id: null, feed: 'Services' };
  }).filter(Boolean);
}

/* ---- The chart's Services page ------------------------------------------ */
function ClientServicesPage({ client, onOpenTab, startId }) {
  const guard = useGuard();
  const [store] = useServices();
  const [rules] = useDueDateRules();
  /* `startId`: arrived from a service in the left nav, so Start Service is
     already open with that service chosen. */
  /* An `SI-…` id is an open service to pick up (from a task); an `SVC-…` id
     is a service to start. */
  const resumeId = startId && startId.indexOf('SI-') === 0 ? startId : null;
  const startSvc = startId && !resumeId ? startId : null;
  const [starting, setStarting] = useState(!!startSvc);
  useEffect(() => { if (startSvc) setStarting(true); }, [startSvc]);
  useEffect(() => {
    if (!resumeId) return;
    const i = SB_STORE.get().instances.find(x => x.instance_id === resumeId);
    const s = i && sbServiceById(i.service_id), ver = i && sbInstVersion(i);
    const st = ver && i.status === 'open' && !sbReady(i, ver) ? sbNextStep(i, ver) : null;
    guard.go('/chart/' + client.client_id + '/services', { client: client.client_id });
    /* After the chart's own mount effect, which resets the tab to the URL's. */
    /* No cleanup: resetting the URL below clears `resumeId`, which would cancel it. */
    setTimeout(() => { if (st) sbGoStep(client, i, s, ver, st, onOpenTab, setScheduling); }, 0);
  }, [resumeId]);
  const closeStart = () => {
    setStarting(false);
    /* Back to the plain Services URL, so choosing the same service in the nav
       again opens it again. */
    if (startSvc) guard.go('/chart/' + client.client_id + '/services', { client: client.client_id });
  };
  const [scheduling, setScheduling] = useState(null);
  /* Workflows only: a single note under a service is just that note. */
  const mine = store.instances.filter(i => i.client_id === client.client_id && sbInstIsWorkflow(i));
  const open = mine.filter(i => i.status === 'open').sort((a, b) => a.date_of_service.localeCompare(b.date_of_service));
  const done = mine.filter(i => i.status === 'complete' || i.status === 'canceled').sort((a, b) => b.date_of_service.localeCompare(a.date_of_service));
  const rule = id => rules.find(r => r.id === id);

  const openStep = (i, s, ver, st) => sbGoStep(client, i, s, ver, st, onOpenTab, setScheduling);
  const onStart = sel => {
    closeStart();
    const s = sbServiceById(sel.service_id), ver = s.versions.find(v => v.version === sel.version);
    const steps = ver.config.steps;
    if (steps.length === 1 && steps[0].kind === 'Document') {
      if (sbIsNoteDoc(steps[0].name)) SB_NOTE_SEL[sbSelKey(client.client_id, steps[0].name)] = sel;
      else sbStartInstance(client, s, ver, sel.date, null);
      return onOpenTab(steps[0].name);
    }
    /* A multi-step service opens on its first step, with the rail up. */
    const inst = sbStartInstance(client, s, ver, sel.date, null);
    const first = sbNextStep(inst, ver);
    guard.setToast({ status: 'success', title: s.name + ' started', detail: sbPlural(steps.length, 'step') + ' for ' + client.shortName + '. The steps stay above while you work.' });
    if (first) sbGoStep(client, inst, s, ver, first, onOpenTab, setScheduling);
  };

  return (
    <div className="pf-page sb-client">
      <Panel title={'Open Services (' + open.length + ')'}
        action={<Button size="sm" variant="primary" onClick={() => setStarting(true)}><Icon name="plus" size={14} /> Start Service</Button>}>
        {!open.length && <div className="cr-applied-empty">Nothing in progress. A service with several steps, like an intake or a discharge, shows here from the moment it starts.</div>}
        <div className="sb-insts">
          {open.map(i => {
            const s = sbServiceById(i.service_id), ver = sbInstVersion(i);
            if (!s || !ver) return null;
            const cfg = ver.config;
            const dl = cfg.steps.length > 1 ? sbDueFor(rule(cfg.deadline_rule_id), client, i) : null;
            const req = cfg.steps.filter(x => x.required);
            const doneN = req.filter(x => (i.steps.find(y => y.step_id === x.step_id) || {}).status === 'done').length;
            return (
              <section key={i.instance_id} className="sb-inst" aria-label={s.name}>
                <div className="sb-inst-head">
                  {/* Words on the left, free to wrap; the buttons keep their own box on the right. */}
                  <div className="sb-inst-info">
                    <h3 className="sb-inst-name">{s.name}{i.draft && <span className="badge status-amber sb-inst-draft">Draft</span>}</h3>
                    {dl && <div className="sb-inst-due"><SbDueBadge due={dl} /></div>}
                    <div className="sb-inst-meta">Version {ver.version} · {i.draft ? 'drafted from an appointment for ' : 'started '}{fmtDate(i.date_of_service)} by {sName(i.started_by)}
                      {dl && rule(cfg.deadline_rule_id) ? ' · all required steps due ' + sbDeadlinePhrase(rule(cfg.deadline_rule_id)) : ''}
                      {' · '}{doneN} of {sbPlural(req.length, 'required step')} done</div>
                  </div>
                  <div className="sb-inst-acts">
                  {cfg.steps.length > 1 && (() => {
                    const nx = sbNextStep(i, ver), ready = sbReady(i, ver);
                    return (
                      <React.Fragment>
                        {ready && <span className="badge status-active">Ready to complete</span>}
                        {!ready && nx && <Button size="sm" variant="primary" onClick={() => openStep(i, s, ver, nx)}>{doneN ? 'Resume' : 'Begin'}: {nx.name}</Button>}
                        <ServiceActions client={client} inst={i} s={s} ver={ver} onOpenTab={onOpenTab} showComplete />
                      </React.Fragment>
                    );
                  })()}
                  </div>
                </div>
                {/* Steps read top to bottom, and so does their progress: the line between them fills as they are done. */}
                <ol className="sb-inst-steps" aria-label={doneN + ' of ' + req.length + ' required steps done'}>
                  {cfg.steps.map((st, ix) => {
                    const rec = i.steps.find(y => y.step_id === st.step_id) || {};
                    const isDone = rec.status === 'done';
                    const waits = st.after && (i.steps.find(y => y.step_id === st.after) || {}).status !== 'done';
                    const waitIx = waits ? cfg.steps.findIndex(x => x.step_id === st.after) : -1;
                    const own = st.rule_ids.map(rule).filter(Boolean);
                    const due = isDone ? null : st.required && dl ? dl : own.length ? sbDueFor(own[0], client, i) : null;
                    return (
                      <li key={st.step_id} className={'sb-inst-step' + (isDone ? ' is-done' : '') + (ix > 0 && (i.steps.find(y => y.step_id === cfg.steps[ix - 1].step_id) || {}).status === 'done' ? ' prev-done' : '')}>
                        <span className="sb-inst-ico">{isDone ? <Icon name="alertSuccess" size={18} /> : <span className="sb-dot" aria-hidden="true" />}</span>
                        <span className="sb-inst-text">
                          <span className="sb-inst-stepname">{st.name}{!st.required && <span className="sb-staff-opt"> · optional</span>}</span>
                          <span className="sb-inst-stepsub">
                            {st.kind}{st.required ? '' : ' · optional'}
                            {isDone ? ' · done ' + fmtDate(rec.done_on) : ''}
                            {isDone && rec.linked ? ' · linked from the ' + fmtDate(rec.linked.date) + ' record' + (rec.linked.by ? ' by ' + sName(rec.linked.by) : '') + ', by ' + sName(rec.linked.linked_by) + ' ' + fmtDate(rec.linked.linked_on) : ''}
                            {!isDone && st.required && dl && own.length ? ' · then ' + own.map(crName).join(', ') : ''}
                            {!isDone && !dl && own.length ? ' · ' + own.map(crName).join(', ') : ''}
                            {/* Counted from another document: say which, so the date makes sense. */}
                            {!isDone && !dl && own[0] && crIsDoc(own[0]) && (() => {
                              const from = sbLastCompleted(client.client_id, own[0].docs);
                              return from ? ' · counted from the ' + from.name + ' completed ' + fmtDate(from.date) : ' · not due until ' + crOr(own[0].docs) + ' is completed';
                            })()}
                          </span>
                        </span>
                        {!isDone && due && <SbDueBadge due={due} />}
                        {!isDone && (waits
                          ? <span className="sb-inst-wait">Waits for step {waitIx + 1}</span>
                          : <Button size="sm" variant="secondary" onClick={() => openStep(i, s, ver, st)}>{st.kind === 'Appointment' ? 'Schedule' : 'Open'}</Button>)}
                      </li>
                    );
                  })}
                </ol>
              </section>
            );
          })}
        </div>
      </Panel>

      <Panel title={'Completed & Canceled Services (' + done.length + ')'}>
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Date of Service</th><th>Service</th><th>Version</th><th>Steps Done</th><th>By</th></tr></thead>
            <tbody>
              {done.map(i => {
                const s = sbServiceById(i.service_id), ver = sbInstVersion(i);
                if (!s || !ver) return null;
                const names = ver.config.steps.filter(x => (i.steps.find(y => y.step_id === x.step_id) || {}).status === 'done').map(x => x.name);
                return (
                  <tr key={i.instance_id}>
                    <td>{fmtDate(i.date_of_service)}</td>
                    <td className="wrap"><b>{s.name}</b>{i.status === 'canceled' && <React.Fragment> <span className="badge status-neutral" title={i.cancel_reason + (i.cancel_note ? ': ' + i.cancel_note : '')}>Canceled</span></React.Fragment>}</td>
                    <td>Version {ver.version}</td>
                    <td className="wrap">{names.join(', ') || '—'}</td>
                    <td>{sName(i.started_by)}</td>
                  </tr>
                );
              })}
              {!done.length && <tr><td colSpan={5} className="cam-empty">Nothing completed yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>

      {starting && (
        <Overlay title="Start Service" subtitle={client.displayName} size="md" onClose={closeStart}>
          <ServiceStartForm client={client} onStart={onStart} onCancel={closeStart} startLabel="Start Service"
            initial={startSvc ? { service_id: startSvc, date: TODAY_ISO } : undefined} />
        </Overlay>
      )}
      {scheduling && (
        <ScheduleAppointmentOverlay client={client} onClose={() => setScheduling(null)}
          onScheduled={f => sbMarkStep(scheduling.i.instance_id, scheduling.st.step_id, f.date)} />
      )}
    </div>
  );
}

/* The banner a chart page shows when saving it completes a service step. */
function SbStepBanner({ client, doc }) {
  useServices();
  const run = useSbRun();
  const o = sbOpenStepFor(client.client_id, doc);
  if (!o || !o.s) return null;
  /* The progress rail above the page already says this. */
  if (run === o.inst.instance_id && o.ver.config.steps.length > 1) return null;
  return (
    <div className="chc-note chc-note--info note-link"><Icon name="uiTaskListLTR" size={15} />
      <div><b>Step {o.ix + 1} of {o.ver.config.steps.length} in {o.s.name}.</b> Saving {/^[AEIOU]/.test(doc) ? 'an' : 'a'} {doc} completes it.</div>
    </div>
  );
}


/* ---- Starting a service from the left nav --------------------------------
   Clients › Services lists every active service the signed-in role may see
   (role, program, site and sensitivity: the same checks as the Start Service
   list, minus the client). It is a flat list, alphabetical. Seeing one does
   not mean it fits the chart you are in, so a click decides:

     · a client is in context and the service fits → their Services page, with
       Start Service open and that service chosen (the date is still asked);
     · it doesn't fit, or there is no client → the client picker for that
       service, listing only the clients it does fit, with a note saying why. */
/* A service is either a rule set on documentation (one step: it governs what a
   note or appointment can use) or a workflow with a name (several steps, done
   in succession). Only workflows are things to start, track and complete; a
   one-step service is chosen while documenting, never from a menu. */
const sbIsWorkflow = s => !!s && sbLatest(s).config.steps.length > 1;
const sbInstIsWorkflow = i => { const v = sbInstVersion(i); return !!v && v.config.steps.length > 1; };
function sbNavServices() {
  return SB_STORE.get().services
    .filter(s => s.status === 'active' && sbIsWorkflow(s) && sbEligibility(sbLatest(s).config, ME.id, null).ok)
    .sort((a, b) => a.name.localeCompare(b.name));
}
function sbNavStart(guard, s) {
  const c = guard.client;
  if (c && sbOffered({ client: c, date: TODAY_ISO }).offered.some(o => o.s.service_id === s.service_id))
    return guard.go('/chart/' + c.client_id + '/services/' + s.service_id, { client: c.client_id });
  /* Keep whoever is in context: the picker names them, and switching away from
     them goes through the usual unsaved-changes handling. */
  return guard.go('/module/services/' + s.service_id, c ? { client: c.client_id } : undefined);
}
