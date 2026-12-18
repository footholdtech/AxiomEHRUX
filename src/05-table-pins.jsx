/* ===== Pinned table columns (2026-12-18) =============================
   On a small laptop or tablet a wide table scrolls sideways inside its
   `.table-wrap`. Two columns stay put while it does:

     table.pin-first  the first column, when it is the person the row is
                      about (a client, a staff member). Pinned left, so the
                      row keeps its context while you read across it.
     table.pin-act    the last column, when it holds the row's actions
                      (Select ▾, Edit, Open). Pinned right, so the main thing
                      you can do with a row is never scrolled out of reach.

   The pinning itself is CSS (position: sticky, in discharge.css). This only
   tells the CSS when a pinned column is actually covering something, so the
   soft shadow that says "this is on top" appears only then:

     .table-wrap.pin-l  scrolled away from the start — the left pin overlays
     .table-wrap.pin-r  more to the right — the right pin overlays

   One observer for the whole app rather than a hook in every table: tables
   live in a dozen screens, and they all share the same wrapper.
   ==================================================================== */
(function installTablePins() {
  if (typeof window === 'undefined' || !window.MutationObserver) return;
  const seen = new WeakSet();
  const update = w => {
    const max = w.scrollWidth - w.clientWidth;
    w.classList.toggle('pin-l', w.scrollLeft > 1);
    w.classList.toggle('pin-r', max > 1 && w.scrollLeft < max - 1);
  };
  const ro = window.ResizeObserver
    ? new ResizeObserver(entries => entries.forEach(e => {
        const w = e.target.classList.contains('table-wrap') ? e.target : e.target.closest('.table-wrap');
        if (w) update(w);
      }))
    : null;
  const scan = () => {
    document.querySelectorAll('.table-wrap').forEach(w => {
      if (seen.has(w)) { update(w); return; }
      const t = w.querySelector('table.pin-first, table.pin-act');
      if (!t) return;
      seen.add(w);
      w.addEventListener('scroll', () => update(w), { passive: true });
      if (ro) { ro.observe(w); ro.observe(t); }
      update(w);
    });
  };
  let queued = 0;
  const mo = new MutationObserver(() => {
    if (!queued) queued = requestAnimationFrame(() => { queued = 0; scan(); });
  });
  const start = () => { mo.observe(document.body, { childList: true, subtree: true }); scan(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
