/* PlaceEditor — live preview with draggable element handles, arrow-key nudging, size and show/hide controls.
 *
 * The server renders the real document and reports the final box of every element (PDF points, origin bottom-left).
 * This component draws those boxes over the preview image; dragging or nudging changes `elements[id] = {dx, dy, scale, hide}`
 * (points / percent) and asks the server to render again, so what you see is exactly what the PDF will contain.
 *
 *   const ed = PlaceEditor.create(host, {
 *     catalog: [{id, label, side?}],          // every element that can be placed
 *     layout: 'column' | 'row',               // how multiple pages are arranged
 *     groupKey: 'page' | 'side',              // property of a box that says on which preview page it lives
 *     elements: {},                           // initial overrides
 *     fetcher: async (elements) => ({pages:[{image,w,h}], elements:[{id,label,hidden,x,y,w,h,page|side}], missing:[...] }),
 *     onChange: (elements) => {},             // called after every user change
 *     emptyText: '...'
 *   });
 *   ed.refresh();  ed.setElements(obj);  ed.getElements();  ed.reset();
 */
(function () {
  const CSS = `
  .pe{display:grid;gap:12px}
  .pe-stage{display:flex;gap:14px;align-items:flex-start;justify-content:center;flex-wrap:wrap;background:repeating-conic-gradient(#eef1f7 0% 25%,#f7f8fc 0% 50%) 50%/18px 18px;border:1px solid #e1e6ef;border-radius:12px;padding:14px;min-height:180px;position:relative}
  .pe-stage.column{flex-direction:column;align-items:center}
  .pe-page{position:relative;line-height:0;box-shadow:0 6px 20px #1c284a22;background:#fff;max-width:100%;touch-action:none}
  .pe-page img{width:100%;height:auto;display:block;user-select:none;-webkit-user-drag:none}
  .pe-box{position:absolute;border:1.5px dashed #5146d8aa;background:#5146d812;border-radius:3px;cursor:grab;box-sizing:border-box;min-width:6px;min-height:6px}
  .pe-box:hover{background:#5146d826;border-color:#5146d8}
  .pe-box.sel{border:2px solid #5146d8;background:#5146d82e;z-index:3}
  .pe-box.dragging{cursor:grabbing}
  .pe-box.ghost{border-color:#a0a7b8;background:#ffffff80;border-style:dotted}
  .pe-box .pe-tag{position:absolute;left:-2px;top:-17px;background:#5146d8;color:#fff;font:700 9px/1 system-ui,sans-serif;padding:3px 5px;border-radius:4px;white-space:nowrap;display:none;pointer-events:none}
  .pe-box.sel .pe-tag,.pe-box:hover .pe-tag{display:block}
  .pe-box.ghost .pe-tag{background:#7b8498}
  .pe-load{position:absolute;right:10px;top:8px;background:#25234f;color:#fff;font:700 10px system-ui,sans-serif;padding:4px 8px;border-radius:99px;opacity:0;transition:.2s;pointer-events:none;z-index:6}
  .pe-load.on{opacity:.92}
  .pe-empty{display:grid;place-items:center;text-align:center;color:#8c96a8;font-size:12px;padding:30px;min-height:150px;width:100%}
  .pe-warn{background:#fff7e8;border:1px solid #f6dfae;color:#8a5a00;border-radius:10px;padding:9px 12px;font-size:12px;line-height:1.5}
  .pe-warn a{color:#5146d8;font-weight:700;cursor:pointer;text-decoration:underline}
  .pe-chips{display:flex;flex-wrap:wrap;gap:6px}
  .pe-chip{border:1px solid #dfe5ee;background:#fff;color:#44516a;border-radius:99px;padding:5px 10px;font:600 11px system-ui,sans-serif;cursor:pointer}
  .pe-chip.sel{background:#25234f;color:#fff;border-color:#25234f}
  .pe-chip.off{opacity:.55;text-decoration:line-through}
  .pe-chip.moved:after{content:' •';color:#f59e0b}
  .pe-panel{background:#fafbfe;border:1px solid #e8edf4;border-radius:12px;padding:12px;display:grid;gap:10px}
  .pe-panel h4{margin:0;font-size:13px;color:#25314a;display:flex;justify-content:space-between;align-items:center;gap:8px}
  .pe-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
  .pe-pad{display:grid;grid-template-columns:repeat(3,34px);grid-template-rows:repeat(3,34px);gap:4px}
  .pe-pad button{border:1px solid #d9dfeb;background:#fff;border-radius:8px;cursor:pointer;color:#3a465e;font-size:13px}
  .pe-pad button:hover{background:#eef0ff;border-color:#9b96f0}
  .pe-pad .mid{background:#f0f2f8;cursor:default}
  .pe-fields{display:grid;grid-template-columns:repeat(2,minmax(80px,1fr));gap:8px;flex:1;min-width:210px}
  .pe-fields label{font:700 10px system-ui,sans-serif;color:#6b778c;display:block;margin-bottom:3px;text-transform:uppercase;letter-spacing:.04em}
  .pe-fields input[type=number],.pe-fields select{width:100%;border:1px solid #dfe5ee;border-radius:8px;padding:6px 8px;font:12px system-ui,sans-serif;background:#fff}
  .pe-size{grid-column:1/-1}
  .pe-size input[type=range]{width:100%;accent-color:#5146d8}
  .pe-btn{border:1px solid #e4e8f0;background:#f0f2f8;color:#43516a;border-radius:8px;padding:6px 10px;font:700 11px system-ui,sans-serif;cursor:pointer}
  .pe-btn:hover{background:#e6e9f5}
  .pe-hint{font-size:11px;color:#8792a4;line-height:1.45}
  .pe-check{display:flex;gap:6px;align-items:center;font:600 12px system-ui,sans-serif;color:#44516a}
  `;
  function injectCss() {
    if (document.getElementById('pe-css')) return;
    const s = document.createElement('style'); s.id = 'pe-css'; s.textContent = CSS; document.head.appendChild(s);
  }
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function create(host, opts) {
    injectCss();
    const state = {
      elements: JSON.parse(JSON.stringify(opts.elements || {})), boxes: [], pages: [], missing: [], selected: null,
      seq: 0, timer: null, loading: false, step: 2, drag: null, lastError: '',
    };
    const catalog = opts.catalog || [];
    const labelOf = (id) => (catalog.find((c) => c.id === id) || {}).label || id;
    const groupKey = opts.groupKey || 'page';

    host.classList.add('pe');
    host.innerHTML = `
      <div class="pe-warn" data-role="warn" style="display:none"></div>
      <div class="pe-stage ${opts.layout === 'row' ? '' : 'column'}" data-role="stage"><div class="pe-load" data-role="load">Updating…</div><div class="pe-empty">${esc(opts.emptyText || 'Preview will appear here')}</div></div>
      <div class="pe-hint">Drag any dotted box on the preview, or pick an element below and use the arrows. Changes are redrawn by the server, so the preview is exactly what is printed.</div>
      <div class="pe-chips" data-role="chips"></div>
      <div class="pe-panel" data-role="panel"></div>`;
    const stage = host.querySelector('[data-role=stage]');
    const chips = host.querySelector('[data-role=chips]');
    const panel = host.querySelector('[data-role=panel]');
    const warn = host.querySelector('[data-role=warn]');
    const loadEl = host.querySelector('[data-role=load]');

    const ov = (id) => state.elements[id] || (state.elements[id] = {});
    const get = (id) => Object.assign({ dx: 0, dy: 0, scale: 100 }, state.elements[id] || {});
    const boxOf = (id) => state.boxes.find((b) => b.id === id);
    const isHidden = (id) => { const b = boxOf(id); const o = state.elements[id]; if (o && 'hide' in o) return !!o.hide; return b ? !!b.hidden : false; };

    function changed() {
      // drop empty overrides to keep the payload small
      Object.keys(state.elements).forEach((k) => { const o = state.elements[k]; if (!o || !Object.keys(o).length) delete state.elements[k]; });
      if (opts.onChange) opts.onChange(JSON.parse(JSON.stringify(state.elements)));
      schedule();
    }
    function schedule(ms) {
      clearTimeout(state.timer);
      state.timer = setTimeout(refresh, ms == null ? 320 : ms);
    }

    async function refresh() {
      const my = ++state.seq;
      state.loading = true; loadEl.classList.add('on');
      try {
        const res = await opts.fetcher(JSON.parse(JSON.stringify(state.elements)));
        if (my !== state.seq) return;
        state.pages = res.pages || []; state.boxes = res.elements || []; state.missing = res.missing || []; state.meta = res; state.lastError = '';
        draw();
      } catch (e) {
        if (my !== state.seq) return;
        state.lastError = e.message || 'Preview failed';
        stage.querySelectorAll('.pe-page').forEach((n) => n.remove());
        let em = stage.querySelector('.pe-empty');
        if (!em) { em = document.createElement('div'); em.className = 'pe-empty'; stage.appendChild(em); }
        em.textContent = state.lastError;
      } finally {
        if (my === state.seq) { state.loading = false; loadEl.classList.remove('on'); }
      }
    }

    function draw() {
      stage.querySelectorAll('.pe-page,.pe-empty').forEach((n) => n.remove());
      if (!state.pages.length) { const e = document.createElement('div'); e.className = 'pe-empty'; e.textContent = opts.emptyText || 'Nothing to preview yet'; stage.appendChild(e); }
      state.pages.forEach((pg, idx) => {
        const wrap = document.createElement('div');
        wrap.className = 'pe-page'; wrap.dataset.idx = idx;
        const maxw = opts.maxPageWidth ? (typeof opts.maxPageWidth === 'function' ? opts.maxPageWidth(pg) : opts.maxPageWidth) : null;
        if (maxw) wrap.style.width = maxw + 'px';
        const img = document.createElement('img'); img.src = pg.image; img.alt = 'Preview page ' + (idx + 1); img.draggable = false;
        wrap.appendChild(img);
        state.boxes.filter((b) => groupIndex(b) === idx).forEach((b) => wrap.appendChild(makeBox(b, pg)));
        stage.appendChild(wrap);
      });
      renderWarn(); renderChips(); renderPanel();
    }
    function groupIndex(b) {
      if (groupKey === 'side') return b.side === 'back' ? 1 : 0;
      return (b.page || 1) - 1;
    }
    function makeBox(b, pg) {
      const d = document.createElement('div');
      const hiddenNow = isHidden(b.id);
      d.className = 'pe-box' + (state.selected === b.id ? ' sel' : '') + (hiddenNow ? ' ghost' : '');
      d.dataset.id = b.id; d.tabIndex = 0;
      d.style.left = (b.x / pg.w * 100) + '%';
      d.style.top = ((pg.h - b.y - b.h) / pg.h * 100) + '%';
      d.style.width = (b.w / pg.w * 100) + '%';
      d.style.height = (b.h / pg.h * 100) + '%';
      d.innerHTML = `<span class="pe-tag">${esc(b.label || labelOf(b.id))}${hiddenNow ? ' (hidden)' : ''}</span>`;
      d.addEventListener('pointerdown', (ev) => startDrag(ev, b, pg, d));
      d.addEventListener('keydown', (ev) => key(ev, b.id));
      return d;
    }

    function startDrag(ev, b, pg, el) {
      ev.preventDefault(); ev.stopPropagation();
      select(b.id, true);
      const page = el.parentElement; const rect = page.getBoundingClientRect();
      state.drag = { id: b.id, x0: ev.clientX, y0: ev.clientY, ptPerPx: pg.w / rect.width, base: get(b.id), el, moved: false };
      el.classList.add('dragging'); el.setPointerCapture(ev.pointerId);
      const move = (e) => {
        const dr = state.drag; if (!dr) return;
        const dxPx = e.clientX - dr.x0, dyPx = e.clientY - dr.y0;
        if (Math.abs(dxPx) + Math.abs(dyPx) > 2) dr.moved = true;
        dr.el.style.transform = `translate(${dxPx}px,${dyPx}px)`;
        dr.dxPt = dxPx * dr.ptPerPx; dr.dyPt = -dyPx * dr.ptPerPx;
      };
      const up = () => {
        el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
        const dr = state.drag; state.drag = null; if (!dr) return;
        el.classList.remove('dragging');
        if (dr.moved) {
          const o = ov(dr.id);
          o.dx = round1(clamp(dr.base.dx + (dr.dxPt || 0), -600, 600)); o.dy = round1(clamp(dr.base.dy + (dr.dyPt || 0), -840, 840));
          changed();
        } else { el.style.transform = ''; }
      };
      el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    }
    const round1 = (v) => Math.round(v * 10) / 10;

    function key(ev, id) {
      const k = ev.key; const st = ev.shiftKey ? 5 : 1;
      const map = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, st], ArrowDown: [0, -st] };
      if (map[k]) { ev.preventDefault(); nudge(id, map[k][0], map[k][1]); }
    }
    function nudge(id, ddx, ddy) {
      const o = ov(id), g = get(id);
      o.dx = round1(clamp(g.dx + ddx, -600, 600)); o.dy = round1(clamp(g.dy + ddy, -840, 840)); changed();
    }

    function select(id, keepPanel) {
      state.selected = id;
      stage.querySelectorAll('.pe-box').forEach((n) => n.classList.toggle('sel', n.dataset.id === id));
      renderChips(); if (!keepPanel || true) renderPanel();
    }

    function renderWarn() {
      const miss = (state.missing || []).filter((m) => (opts.relevantMissing ? opts.relevantMissing.includes(m) : true));
      if (!miss.length) { warn.style.display = 'none'; return; }
      const names = { logo: 'company logo', stamp: 'company stamp', signature: 'signature' };
      warn.style.display = 'block';
      warn.innerHTML = `Not uploaded yet: <b>${miss.map((m) => names[m] || m).join(', ')}</b>. They cannot appear on the document until a file is uploaded` +
        (opts.missingHelp ? ` — ${opts.missingHelp}` : '') + '.';
    }

    function renderChips() {
      const ids = catalog.length ? catalog.map((c) => c.id) : state.boxes.map((b) => b.id);
      const present = new Set(state.boxes.map((b) => b.id));
      chips.innerHTML = ids.filter((id) => present.has(id)).map((id) => {
        const o = state.elements[id] || {};
        const moved = (o.dx || o.dy || (o.scale && o.scale !== 100));
        return `<button type="button" class="pe-chip ${state.selected === id ? 'sel' : ''} ${isHidden(id) ? 'off' : ''} ${moved ? 'moved' : ''}" data-id="${esc(id)}">${esc(labelOf(id))}</button>`;
      }).join('');
      chips.querySelectorAll('.pe-chip').forEach((c) => c.addEventListener('click', () => select(c.dataset.id)));
    }

    function renderPanel() {
      const id = state.selected;
      if (!id) { panel.innerHTML = `<div class="pe-hint">Select an element (click it on the preview or choose a button above) to move, resize or hide it.</div><div class="pe-row"><button type="button" class="pe-btn" data-act="resetall">Reset all positions</button></div>`; bindPanel(); return; }
      const g = get(id), b = boxOf(id);
      const hid = isHidden(id);
      const missingAsset = b && b.hidden && !(state.elements[id] && 'hide' in state.elements[id]) && opts.assetOf && opts.assetOf(id) && (state.missing || []).includes(opts.assetOf(id));
      panel.innerHTML = `
        <h4><span>${esc(labelOf(id))}</span><label class="pe-check"><input type="checkbox" data-act="visible" ${hid ? '' : 'checked'}> Show</label></h4>
        ${missingAsset ? `<div class="pe-warn">This item has no uploaded file yet, so nothing is drawn.</div>` : ''}
        <div class="pe-row">
          <div class="pe-pad">
            <span></span><button type="button" data-nudge="0,1" title="Up">▲</button><span></span>
            <button type="button" data-nudge="-1,0" title="Left">◀</button><span class="mid"></span><button type="button" data-nudge="1,0" title="Right">▶</button>
            <span></span><button type="button" data-nudge="0,-1" title="Down">▼</button><span></span>
          </div>
          <div class="pe-fields">
            <div><label>Left / right (pt)</label><input type="number" step="1" data-field="dx" value="${g.dx}"></div>
            <div><label>Up / down (pt)</label><input type="number" step="1" data-field="dy" value="${g.dy}"></div>
            <div><label>Step</label><select data-act="step">${[1, 2, 5, 10, 20].map((s) => `<option value="${s}" ${state.step === s ? 'selected' : ''}>${s} pt per click</option>`).join('')}</select></div>
            <div><label>Size</label><input type="number" min="30" max="300" step="5" data-field="scale" value="${g.scale}"></div>
            <div class="pe-size"><input type="range" min="30" max="300" step="5" data-field="scale" value="${g.scale}"></div>
          </div>
        </div>
        <div class="pe-row"><button type="button" class="pe-btn" data-act="reset">Reset this element</button><button type="button" class="pe-btn" data-act="resetall">Reset all</button></div>`;
      bindPanel();
    }
    function bindPanel() {
      panel.querySelectorAll('[data-nudge]').forEach((btn) => btn.addEventListener('click', () => {
        const [x, y] = btn.dataset.nudge.split(',').map(Number); if (state.selected) nudge(state.selected, x * state.step, y * state.step);
      }));
      panel.querySelectorAll('[data-field]').forEach((inp) => inp.addEventListener('change', () => {
        if (!state.selected) return; const f = inp.dataset.field; let v = parseFloat(inp.value); if (isNaN(v)) v = f === 'scale' ? 100 : 0;
        const o = ov(state.selected);
        if (f === 'scale') o.scale = clamp(v, 30, 300); else o[f] = round1(clamp(v, -840, 840));
        changed();
      }));
      panel.querySelectorAll('input[type=range][data-field]').forEach((inp) => inp.addEventListener('input', () => {
        panel.querySelectorAll('input[type=number][data-field=scale]').forEach((n) => { n.value = inp.value; });
      }));
      const vis = panel.querySelector('[data-act=visible]');
      if (vis) vis.addEventListener('change', () => { if (!state.selected) return; ov(state.selected).hide = !vis.checked; changed(); });
      const step = panel.querySelector('[data-act=step]');
      if (step) step.addEventListener('change', () => { state.step = Number(step.value) || 2; });
      panel.querySelectorAll('[data-act=reset]').forEach((b) => b.addEventListener('click', () => { if (state.selected) { delete state.elements[state.selected]; changed(); } }));
      panel.querySelectorAll('[data-act=resetall]').forEach((b) => b.addEventListener('click', () => { state.elements = {}; changed(); }));
    }

    stage.addEventListener('pointerdown', (e) => { if (e.target === stage || e.target.tagName === 'IMG') { state.selected = null; stage.querySelectorAll('.pe-box.sel').forEach((n) => n.classList.remove('sel')); renderChips(); renderPanel(); } });

    return {
      refresh: (ms) => schedule(ms == null ? 0 : ms),
      setElements(obj, noFetch) { state.elements = JSON.parse(JSON.stringify(obj || {})); if (!noFetch) schedule(0); },
      getElements() { return JSON.parse(JSON.stringify(state.elements)); },
      reset() { state.elements = {}; changed(); },
      select,
      get meta() { return state.meta; },
    };
  }
  window.PlaceEditor = { create };
})();
