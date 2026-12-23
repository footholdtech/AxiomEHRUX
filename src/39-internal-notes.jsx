/* ===== Internal Notes, a client page ================================
   Staff-only notes about the client in context, on a page of their own
   rather than in a dialog (Jira AX2-10730, 2026-12-15). Some agencies use
   these notes as a contact log or an audit trail, so a client can have
   dozens a week; a dialog was too cramped to find, read or filter them.

   Same shape as other client pages: a History section, then an Input
   section, each a collapsible card with an id for deep links
   (#internal-notes-history, #internal-notes-input).

   History follows the story:
   - Columns: a selection checkbox, Triggered Notifications, Topic, Notes,
     Importance, Deleted, Create Info, Update Info, Action. Importance is
     plain text. Rows all look the same; the only fill is the selected-row
     state. Triggered Notifications is the first sort on offer (notes that
     notified the care team come to the top) and is disabled when no note
     here did.
   - Newest first. Every column but the checkbox and Action sorts: first
     click (dates and Importance descending, text ascending), second click
     reverses, third returns to newest first. Importance sorts by rank.
   - Paged: 5, 10, 15, 20, 50 or 100 rows (10 by default), "Showing x to y
     of n rows", "(filtered from N)" when a filter is on.
   - Search, Importance, Topic, Show Deleted Notes (off by default), and
     Clear Filters. These follow production's CRM › Prospective Clients:
     with two or more rows checked, the search and filters give way to the
     bulk buttons, in the same place.
   - The Action cell is the Select menu: Edit, Mark as Read (only on a note
     sent to you and still unread) and Delete. Delete is a soft delete, as in
     production; the UI says "deleted", never "expired".
   - An unread care-team note can't be deleted until it is read, so the read
     receipt can't be erased. A bulk delete says how many were skipped and
     deletes the rest.

   Input: Importance, Topic and Notes, all required, and Notify Care Team
   (off by default; set when the note is first saved). The client comes from
   the page, never from a field or from whatever is behind a dialog.

   State (search, filters, sort, page) lasts while you stay on the page.
   The chart keys this page by client, so switching clients starts clean.
   Every client has View, Save and Delete here: the prototype has one
   signed-in user, so Specific Security isn't modelled. All data is
   fictional (16-records.jsx, client_notes.json).
   ================================================================ */

const IN_PAGE_SIZES = [5, 10, 15, 20, 50, 100];
const IN_IMP_RANK = { Critical: 4, High: 3, Medium: 2, Low: 1 };
const IN_F0 = { q: '', importance: '', topic: '' };
const IN_SORT0 = { by: null, dir: 'desc' };            // newest first by create date
const IN_FIRST_DESC = ['notify', 'at', 'updated', 'importance']; // these start descending
const IN_BLANK = { id: null, importance: '', topic: '', body: '', notify: false };
const inWho = id => (id === ME.id ? ME.name : sName(id));
const inStamp = iso => fmtDate(iso.slice(0, 10)) + ' ' + noteTime(iso);
const IN_SORT_KEY = {
  notify: n => (n.notify_team ? 1 : 0),
  topic: n => (n.topic || '').toLowerCase(),
  body: n => (n.body || '').toLowerCase(),
  importance: n => IN_IMP_RANK[n.importance] || 0,
  deleted: n => (n.deleted ? 1 : 0),
  at: n => n.timestamp,
  updated: n => n.updated_at || '',
};
/* "Internal Note for Samuel “Sam” Weiss successfully added." One sentence,
   no system internals. */
const inToast = (guard, client, k, done) => guard.setToast({ status: 'success',
  title: (k > 1 ? k + ' Internal Notes' : 'Internal Note') + ' for ' + client.displayName + ' successfully ' + done + '.' });
/* Open this client's Internal Notes page, optionally at a section. */
function openInternalNotes(guard, client, section) {
  IN_FOCUS = section || null;
  const live = window.location.hash.replace(/^#/, '');
  /* Already in this client's chart: switch the tab (see ChartPage). */
  if (guard.clientId === client.client_id && live.indexOf('/chart/' + client.client_id) === 0) {
    window.dispatchEvent(new CustomEvent('axiom-chart-tab', { detail: 'Internal Notes' }));
    /* Already on the page: go to the section asked for, or the top. */
    if (document.querySelector('.in-page')) inGoTo();
    return;
  }
  guard.go('/chart/' + client.client_id + '/internal-notes', { client: client.client_id });
}
/* Arriving on the page starts at its top, like any other page. Only an
   explicit "add" (Client Summary's Add Internal Note) lands on the Input
   section, with focus in its first field: that's the task the person asked
   for. Chart tabs don't change the route, so the router's own reset to the
   top doesn't cover arriving here from another tab; this does. */
function inGoTo() {
  const id = IN_FOCUS; IN_FOCUS = null;
  if (!id) { window.scrollTo(0, 0); return; }
  /* A beat after mount: the chart settles its tabs and scroll first. */
  setTimeout(() => {
    const el = document.getElementById(id); if (!el) return;
    inScrollTo(el);
    if (id === 'internal-notes-input') { const x = document.getElementById('in-f-imp'); x && x.focus({ preventScroll: true }); }
  }, 120);
}
/* scrollIntoView would park the section under the pinned client header, so
   its heading is hidden. Scroll so it lands just below the header instead. */
function inScrollTo(el, smooth) {
  const chrome = document.querySelector('.chart-chrome');
  const below = chrome ? chrome.getBoundingClientRect().bottom : 0;
  const top = el.getBoundingClientRect().top + window.scrollY - below - 12;
  window.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' });
}
let IN_FOCUS = null;

function InternalNotesPage({ client }) {
  useRecordsVersion();
  const guard = useGuard();
  const all = getNotes(client);
  const [f, setF] = useState(IN_F0);
  const [showDeleted, setShowDeleted] = useState(false);
  const [sort, setSort] = useState(IN_SORT0);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [sel, setSel] = useState([]);
  const [draft, setDraft] = useState(IN_BLANK);
  const [tried, setTried] = useState(false);
  const [confirm, setConfirm] = useState(null);       // { notes: [...] }
  const returnTo = useRef(null);                     // note id whose Select button gets focus back

  /* Opened at a section (the header button, Client Summary): go there. */
  useEffect(() => { inGoTo(); }, []);

  /* Unsaved input is guarded like any other form. */
  const dirty = !!(draft.importance || draft.topic || draft.body.trim());
  useEffect(() => { if (dirty) guard.markDirty('Internal Note'); else guard.clearDirty(); }, [dirty]);
  useEffect(() => () => guard.clearDirty(), []);
  /* After Update or Cancel, focus goes back to that row's Select button. */
  useEffect(() => {
    if (!returnTo.current) return;
    const b = document.querySelector('[data-in-select="' + returnTo.current + '"]');
    returnTo.current = null;
    if (b) b.focus();
  });

  /* ---- Filtering, sorting, paging */
  const q = f.q.trim().toLowerCase();
  const filterOn = !!(q || f.importance || f.topic);
  const base = all.filter(n => showDeleted || !n.deleted);
  /* Triggered Notifications is only a sort when some note here triggered one. */
  const hasNotify = base.some(n => n.notify_team);
  const sortBy = sort.by === 'notify' && !hasNotify ? null : sort.by;
  const list = base.filter(n => (!f.importance || n.importance === f.importance)
    && (!f.topic || n.topic === f.topic)
    && (!q || [n.topic, n.body, n.importance, inWho(n.author_staff_id)].some(v => String(v || '').toLowerCase().indexOf(q) !== -1)))
    .sort((a, b) => {
      const key = IN_SORT_KEY[sortBy];
      if (key) { const x = key(a), y = key(b); const d = x < y ? -1 : x > y ? 1 : 0; if (d) return sort.dir === 'asc' ? d : -d; }
      return b.timestamp.localeCompare(a.timestamp);
    });
  const pages = Math.max(1, Math.ceil(list.length / size));
  const p = Math.min(page, pages - 1);
  const rows = list.slice(p * size, (p + 1) * size);
  /* Only rows on this page can be selected, so a bulk action never touches
     a note you can't see. Deleted notes can't be selected. */
  const selectable = rows.filter(n => !n.deleted);
  const picked = rows.filter(n => sel.indexOf(n.note_id) !== -1);
  const allOn = selectable.length > 0 && selectable.every(n => sel.indexOf(n.note_id) !== -1);
  const bulk = picked.length > 1;

  const refilter = fn => { fn(); setPage(0); setSel([]); };
  const setFilter = (k, v) => refilter(() => setF(x => ({ ...x, [k]: v })));
  const toggleSort = key => refilter(() => setSort(s => {
    const first = IN_FIRST_DESC.indexOf(key) !== -1 ? 'desc' : 'asc';
    if (s.by !== key) return { by: key, dir: first };
    if (s.dir === first) return { by: key, dir: first === 'asc' ? 'desc' : 'asc' };
    return IN_SORT0;
  }));
  const goPage = i => { setPage(i); setSel([]); };
  const toggle = (id, on) => setSel(s => (on ? s.concat([id]) : s.filter(x => x !== id)));

  /* Topics: the agency's, Other last, plus any already used on this chart. */
  const topicOpts = NOTE_TOPICS.concat(all.map(n => n.topic).filter(t => t && NOTE_TOPICS.indexOf(t) === -1));
  const impOpts = NOTE_IMPORTANCE.slice().sort((a, b) => IN_IMP_RANK[b] - IN_IMP_RANK[a]);

  /* ---- Input */
  const errs = {
    importance: !draft.importance ? 'Select an importance.' : null,
    topic: !draft.topic ? 'Select a topic.' : null,
    body: !draft.body.trim() ? 'Notes are required.' : null,
  };
  const set = (k, v) => setDraft(d => ({ ...d, [k]: v }));
  const clearForm = () => { setDraft(IN_BLANK); setTried(false); };
  const save = () => {
    setTried(true);
    if (errs.importance || errs.topic || errs.body) return;
    if (draft.id) {
      editNote(draft.id, { topic: draft.topic, importance: draft.importance, body: draft.body.trim() });
      inToast(guard, client, 1, 'updated');
      returnTo.current = draft.id;
    } else {
      addNote(client, { body: draft.body.trim(), topic: draft.topic, importance: draft.importance, notify: draft.notify });
      inToast(guard, client, 1, 'added');
      /* The new note is at the top of the default order: show it. */
      setSort(IN_SORT0); setPage(0); setSel([]);
    }
    clearForm();
  };
  const cancel = () => { if (draft.id) returnTo.current = draft.id; clearForm(); };
  const startEdit = n => {
    setDraft({ id: n.note_id, importance: n.importance || '', topic: n.topic || '', body: n.body || '', notify: !!n.notify_team });
    setTried(false);
    /* After the Select menu has closed and handed focus back to its
       button: then move to the form's first field. */
    setTimeout(() => {
      const el = document.getElementById('internal-notes-input'); if (!el) return;
      inScrollTo(el, true);
      const x = document.getElementById('in-f-imp'); x && x.focus({ preventScroll: true });
    }, 60);
  };

  /* ---- Delete (one or several), behind the confirmation */
  const doDelete = notes => {
    notes.forEach(n => deleteNote(n.note_id));
    if (draft.id && notes.some(n => n.note_id === draft.id)) clearForm();
    setSel([]); setConfirm(null);
    inToast(guard, client, notes.length, 'deleted');
  };
  /* Reading a note you were sent is how you clear it: here, in the flyout, or
     in the chart's Client Notes thread. All of them set the same read state. */
  const markRead = n => {
    setNoteRead(n.note_id, true);
    guard.setToast({ status: 'success', title: 'Marked as read', detail: n.topic + ' · ' + client.displayName });
  };

  /* ---- Table pieces */
  /* A plain function, not a component, so the header keeps focus on re-sort. */
  const sortTh = (k, label, disabled, why) => {
    const on = sortBy === k;
    return (
      <th key={k} aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
        <button type="button" className={'in-th' + (on ? ' is-on' : '')} disabled={disabled} title={disabled ? why : undefined} onClick={() => toggleSort(k)}>
          {label}<Icon name={on ? (sort.dir === 'asc' ? 'chevronUp' : 'chevronDown') : 'sort'} size={14} className="in-th-ico" />
        </button>
      </th>
    );
  };
  const start = list.length ? p * size + 1 : 0, end = Math.min(list.length, (p + 1) * size);
  const nums = [];
  for (let i = 0; i < pages; i++) {
    if (pages > 7 && i > 0 && i < pages - 1 && Math.abs(i - p) > 1) { if (nums[nums.length - 1] !== '…') nums.push('…'); continue; }
    nums.push(i);
  }
  const empty = filterOn ? 'No notes match these filters.'
    : showDeleted || !all.length ? 'No notes for this client.'
    : 'No current notes. Check Show Deleted Notes to see deleted notes.';

  return (
    <div className="pf-page in-page">
      <Panel id="internal-notes-history" title="Internal Notes History">
        {/* CRM › Prospective Clients: search and filters with 0 or 1 rows
            checked; the bulk buttons replace them with 2 or more. */}
        {bulk ? (
          <div className="in-toolbar in-bulk" role="toolbar" aria-label={'Actions for ' + picked.length + ' selected notes'}>
            <Button size="sm" variant="secondary" onClick={() => setConfirm({ notes: picked })}><Icon name="trash" size={14} /> Delete</Button>
          </div>
        ) : (
          <div className="in-toolbar" role="search" aria-label="Filter notes">
            <div className="form-input in-search">
              <Icon name="search" size={16} />
              <input value={f.q} placeholder="Search" aria-label="Search notes by text, topic, importance or author" onChange={e => setFilter('q', e.target.value)} />
              {f.q && <button type="button" className="icon-btn" aria-label="Clear search" onClick={() => setFilter('q', '')}><Icon name="close" size={13} /></button>}
            </div>
            <span className="spacer" />
            {filterOn && <button type="button" className="lnk" onClick={() => refilter(() => setF(IN_F0))}>Clear Filters</button>}
            <Checkbox checked={showDeleted} label="Show Deleted Notes" onChange={v => refilter(() => setShowDeleted(v))} />
            <span className="in-filter"><Dropdown id="in-imp" value={f.importance} display={f.importance || 'All Importance'}
              options={[{ value: '', label: 'All Importance' }].concat(impOpts.map(x => ({ value: x, label: x })))} onChange={v => setFilter('importance', v)} /></span>
            <span className="in-filter in-filter--topic"><Dropdown id="in-topic" value={f.topic} display={f.topic || 'All Topics'} menuMinWidth={260}
              options={[{ value: '', label: 'All Topics' }].concat(topicOpts.map(x => ({ value: x, label: x })))} onChange={v => setFilter('topic', v)} /></span>
          </div>
        )}

        {list.length ? (
          <div className="table-wrap">
            <table className="data-table in-table pin-act">
              <thead><tr>
                <th className="in-col-check">
                  <Checkbox checked={allOn} indeterminate={picked.length > 0 && !allOn} disabled={!selectable.length}
                    ariaLabel={allOn ? 'Clear selection' : 'Select all ' + selectable.length + ' notes on this page'}
                    onChange={v => setSel(v ? selectable.map(n => n.note_id) : [])} />
                </th>
                {/* First, so it is the first sort on offer: notes that sent a
                    notification come to the top. Off when none did. */}
                {sortTh('notify', 'Triggered Notifications', !hasNotify, 'No note for this client triggered a notification.')}
                {sortTh('topic', 'Topic')}
                {sortTh('body', 'Notes')}
                {sortTh('importance', 'Importance')}
                {sortTh('deleted', 'Deleted')}
                {sortTh('at', 'Create Info')}
                {sortTh('updated', 'Update Info')}
                <th className="in-col-act">Action</th>
              </tr></thead>
              <tbody>
                {rows.map(n => {
                  const on = sel.indexOf(n.note_id) !== -1;
                  return (
                    <tr key={n.note_id} className={on ? 'is-selected' : null}>
                      <td className="in-col-check">
                        {!n.deleted && <Checkbox checked={on} ariaLabel={'Select the ' + n.topic + ' note from ' + fmtDate(n.timestamp.slice(0, 10))} onChange={v => toggle(n.note_id, v)} />}
                      </td>
                      <td>{n.notify_team ? 'Yes' : 'No'}</td>
                      {/* The header badge counts notes sent to the care team
                          that this user hasn't read; the same red dot marks
                          each one here so it can be found. */}
                      <td className="in-col-topic">
                        {noteNeedsRead(n) && <React.Fragment><span className="cn-dot" title="Unread: sent to the care team" aria-hidden="true" /><span className="sr-only">Unread: </span></React.Fragment>}
                        {n.topic}
                      </td>
                      <td className="wrap in-col-body">{n.body}</td>
                      <td>{n.importance}</td>
                      <td>{n.deleted ? 'Yes' : 'No'}</td>
                      <td className="in-col-info">{inStamp(n.timestamp)} by {inWho(n.author_staff_id)}</td>
                      <td className="in-col-info">{n.updated_at ? inStamp(n.updated_at) + ' by ' + inWho(n.updated_by_staff_id) : ''}</td>
                      <td className="in-col-act"><InNoteMenu note={n} onEdit={() => startEdit(n)} onMarkRead={() => markRead(n)} onDelete={() => setConfirm({ notes: [n] })} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <div className="in-empty" role="status">{empty}</div>}

        {/* The standard table footer. */}
        <div className="in-pager">
          <span className="in-size"><Dropdown id="in-size" value={String(size)} options={IN_PAGE_SIZES.map(String)} onChange={v => { setSize(+v); setPage(0); setSel([]); }} /></span>
          <span className="in-pager-desc">
            rows per page. Showing {start} to {end} of {list.length} row{list.length === 1 ? '' : 's'}
            {filterOn && list.length < base.length ? ' (filtered from ' + base.length + ')' : ''}
          </span>
          <span className="spacer" />
          <nav className="in-pages" aria-label="Pages">
            <button type="button" className="icon-btn" aria-label="Previous page" disabled={p === 0} onClick={() => goPage(p - 1)}><Icon name="chevronLeft" size={16} /></button>
            {nums.map((i, k) => (i === '…'
              ? <span key={'g' + k} className="in-page-gap" aria-hidden="true">…</span>
              : <button key={i} type="button" className={'in-page-btn' + (i === p ? ' is-on' : '')} aria-label={'Page ' + (i + 1)} aria-current={i === p ? 'page' : undefined} onClick={() => goPage(i)}>{i + 1}</button>))}
            <button type="button" className="icon-btn" aria-label="Next page" disabled={p >= pages - 1} onClick={() => goPage(p + 1)}><Icon name="chevronRight" size={16} /></button>
          </nav>
        </div>
      </Panel>

      <Panel id="internal-notes-input" title="Internal Notes Input">
        <div className="in-form">
          <div className="in-form-row">
            <Field label="Importance" required error={tried ? errs.importance : null}>
              <Dropdown id="in-f-imp" value={draft.importance} options={impOpts} placeholder="Please select an option" invalid={tried && !!errs.importance} onChange={v => set('importance', v)} />
            </Field>
            <Field label="Topic" required error={tried ? errs.topic : null}>
              <Dropdown id="in-f-topic" value={draft.topic} options={NOTE_TOPICS} placeholder="Please select an option" invalid={tried && !!errs.topic} menuMinWidth={280} onChange={v => set('topic', v)} />
            </Field>
          </div>
          <Field label="Notes" required error={tried ? errs.body : null} wide>
            <textarea className={'ta in-text' + (tried && errs.body ? ' invalid' : '')} rows={3} value={draft.body} aria-label="Notes"
              placeholder="Please input..." onChange={e => set('body', e.target.value)} />
          </Field>
          {/* Notifying has a cost, so it is a choice made here, where the note
              is written: it adds to every care-team member's count until they
              mark it read. It is set when the note is first saved. */}
          <div className="in-form-notify">
            <span className="cn-imp-opt">
              <Checkbox checked={draft.notify} disabled={!!draft.id} onChange={v => set('notify', v)} label="Notify Care Team" />
              <Tooltip wide label={NOTIFY_TEAM_TIP}>
                <button type="button" className="icon-btn cn-imp-info" aria-label={'About notifying the care team: ' + NOTIFY_TEAM_TIP}><Icon name="info" size={15} /></button>
              </Tooltip>
            </span>
            {!!draft.id && <span className="ovl-hint">Set when the note was first saved.</span>}
          </div>
          <div className="in-form-acts">
            <Button variant="primary" onClick={save}>{draft.id ? 'Update' : 'Save'}</Button>
            <Button variant="secondary" onClick={draft.id ? cancel : clearForm}>{draft.id ? 'Cancel' : 'Reset'}</Button>
          </div>
        </div>
      </Panel>

      {confirm && (() => {
        const k = confirm.notes.length, one = k === 1;
        /* Notify Care Team is a person deciding a note matters enough to
           interrupt someone, and the read receipt is how a care team checks
           it landed. So an unread note can't be deleted at all, and there is
           nothing dangerous left to warn about: the dialog says what will and
           won't happen, plainly, with no warning banner. Same test as the red
           dot in the table. */
        const blocked = confirm.notes.filter(noteNeedsRead);
        const deletable = confirm.notes.filter(n => !noteNeedsRead(n));
        const u = blocked.length, r = deletable.length;
        const question = one
          ? 'Delete the ' + confirm.notes[0].topic + ' note for ' + client.name + '? It will be hidden from the notes list. Check Show Deleted Notes to see it again.'
          : 'Delete ' + k + ' notes for ' + client.name + '? They will be hidden from the notes list. Check Show Deleted Notes to see them again.';
        /* Nothing selected can be deleted: explain, with one way out. */
        if (!r) return (
          <Overlay size="sm" title={one ? 'Unread Note' : 'Unread Notes'} onClose={() => setConfirm(null)}
            footer={<Button variant="primary" onClick={() => setConfirm(null)}>Close</Button>}>
            <p className="in-confirm">{one
              ? 'The ' + confirm.notes[0].topic + ' note is unread and must be read before deleting. Mark it as read from its Select menu, then delete it.'
              : 'All ' + k + ' of these notes are unread and must be read before deleting. Mark them as read from their Select menus, then delete them.'}</p>
          </Overlay>
        );
        return (
          <Overlay size="sm" title={one && !u ? 'Delete Note' : 'Delete Notes'} onClose={() => setConfirm(null)}
            footer={<React.Fragment>
              <Button variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button>
              <Button variant="primary" onClick={() => doDelete(deletable)}>{!u && one ? 'Delete' : 'Delete ' + r}</Button>
            </React.Fragment>}>
            <p className="in-confirm">{u
              ? u + ' of these ' + k + ' notes ' + (u === 1 ? 'is' : 'are') + ' unread and must be read before deleting. Are you sure you want to delete the other ' + (r === 1 ? 'note' : r + ' notes') + '?'
              : question}</p>
          </Overlay>
        );
      })()}
    </div>
  );
}

/* The Action cell is the Select menu, as in other AxiomEHR tables. */
function InNoteMenu({ note, onEdit, onMarkRead, onDelete }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null), menuRef = useRef(null);
  useOutside([ref, menuRef], () => setOpen(false));
  const pick = fn => () => { setOpen(false); fn(); };
  return (
    <span ref={ref} className="in-act">
      <button type="button" className="in-select" data-in-select={note.note_id} aria-haspopup="menu" aria-expanded={open}
        aria-label={'Actions for the ' + note.topic + ' note'} onClick={() => setOpen(o => !o)}>
        <span>Select</span><Icon name="chevronDown" size={14} />
      </button>
      {open && (
        <FloatMenu anchorRef={ref} menuRef={menuRef} className="dd-menu" role="menu" minWidth={140} align="right" onClose={() => setOpen(false)}>
          <div className="dd-list">
            <button type="button" role="menuitem" className="dd-opt" onClick={pick(onEdit)}>Edit</button>
            {noteNeedsRead(note) && <button type="button" role="menuitem" className="dd-opt" onClick={pick(onMarkRead)}>Mark as Read</button>}
            {!note.deleted && <button type="button" role="menuitem" className="dd-opt" onClick={pick(onDelete)}>Delete</button>}
          </div>
        </FloatMenu>
      )}
    </span>
  );
}
