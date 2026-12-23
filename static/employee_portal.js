// ════════════════════════════════════════════════════════════════════
//  Employee portal sections. Loaded after the inline script in
//  employee_dashboard.html, which provides: BACKEND_URL, $, empReq, S (shift state),
//  hm(), openModal/closeModal, signOut().
// ════════════════════════════════════════════════════════════════════
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fD = d => d ? new Date(d.length <= 10 ? d + 'T00:00:00' : d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '-';
const fDT = d => d ? new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';
const money = n => Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const authHdr = () => ({ 'Authorization': `Bearer ${localStorage.getItem('emp_token')}` });

async function empUpload(url, formData) {
  const res = await fetch(`${BACKEND_URL}${url}`, { method: 'POST', headers: authHdr(), body: formData });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { signOut(); throw new Error('Session expired'); }
  if (!res.ok) throw new Error(data.detail || 'Upload failed');
  return data;
}
async function empBlob(url) {
  const res = await fetch(`${BACKEND_URL}${url}`, { headers: authHdr() });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || 'Download failed');
  return res.blob();
}
async function saveBlob(url, filename) {
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await empBlob(url)); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  } catch (e) { toast(e.message); }
}
function toast(msg) {
  let t = document.getElementById('empToast');
  if (!t) { t = document.createElement('div'); t.id = 'empToast'; t.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#1f2937;color:#fff;padding:12px 20px;border-radius:10px;z-index:9999;max-width:90vw;font-size:14px;box-shadow:0 8px 24px rgba(0,0,0,.25)'; document.body.appendChild(t); }
  t.textContent = msg; t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(() => t.style.display = 'none', 4500);
}
const fileLink = (kind, id, name) => `<a href="#" onclick="saveBlob('/api/files/${kind}/${id}', '${esc(name).replace(/'/g, '')}');return false"><i class="fas fa-paperclip"></i> ${esc(name)}</a>`;

// ───────────────────────── navigation ─────────────────────────
const LOADERS = { tasks: () => loadTasks(), requests: () => loadRequests(), leave: () => loadLeave(), pay: () => loadPay(), activity: () => loadActivity(), news: () => loadNews(), home: () => loadOverview() };
function showSection(name) {
  document.querySelectorAll('#empNav button').forEach(b => b.classList.toggle('active', b.dataset.sec === name));
  document.querySelectorAll('.sec').forEach(s => s.classList.toggle('active', s.id === 'sec-' + name));
  (LOADERS[name] || (() => {}))();
}
document.querySelectorAll('#empNav button').forEach(b => b.addEventListener('click', () => {
  showSection(b.dataset.sec);
  document.querySelector('.emp-shell')?.classList.remove('nav-open');
  document.getElementById('empMenuToggle')?.setAttribute('aria-expanded', 'false');
}));
const empMenuToggle = document.getElementById('empMenuToggle');
const empScrim = document.getElementById('empScrim');
if (empMenuToggle) empMenuToggle.addEventListener('click', () => {
  const shell = document.querySelector('.emp-shell');
  const opened = shell.classList.toggle('nav-open');
  empMenuToggle.setAttribute('aria-expanded', String(opened));
});
if (empScrim) empScrim.addEventListener('click', () => {
  document.querySelector('.emp-shell')?.classList.remove('nav-open');
  empMenuToggle?.setAttribute('aria-expanded', 'false');
});

// ───────────────────────── home overview + notifications ─────────────────────────
function setDot(id, n) { const el = $(id); el.textContent = n; el.classList.toggle('hidden', !n); }
async function loadOverview() {
  try {
    const o = await empReq('GET', '/api/employee/overview');
    $('ovCards').innerHTML = [
      ['fa-tasks', o.open_tasks, 'Open tasks', 'tasks'], ['fa-exclamation-circle', o.overdue_tasks, 'Overdue', 'tasks'],
      ['fa-redo', o.changes_requested, 'Changes requested', 'tasks'], ['fa-paperclip', o.open_requests, 'Requests from HR', 'requests']
    ].map(([ic, v, l, s]) => `<div class="stat-card" style="cursor:pointer" onclick="showSection('${s}')"><div class="stat-icon"><i class="fas ${ic}"></i></div><div><div class="stat-value">${v}</div><div class="stat-label">${l}</div></div></div>`).join('');
    setDot('dotTasks', o.open_tasks); setDot('dotRequests', o.open_requests); setBell(o.unread_notifications);
  } catch (e) { /* ignore */ }
  let box = $('homeNews');
  if (!box) { box = document.createElement('div'); box.className = 'card'; box.id = 'homeNews'; $('ovCards').after(box); }
  const head = '<div class="card-header"><h3><i class="fas fa-bullhorn"></i> Announcements</h3><a href="#" onclick="showSection(\'news\');return false">See all</a></div>';
  try {
    const news = (await empReq('GET', '/api/employee/announcements')).slice(0, 3);
    box.innerHTML = head + '<div class="card-body">' + (news.length ? news.map(a => `<div style="margin-bottom:10px"><b>${a.pinned ? '<i class="fas fa-thumbtack"></i> ' : ''}${esc(a.title)}</b><div class="text-sm text-light" style="white-space:pre-wrap">${esc(a.body.length > 160 ? a.body.slice(0, 160) + '…' : a.body)}</div></div>`).join('') : '<div class="text-sm text-light">No announcements right now.</div>') + '</div>';
  } catch (e) {
    box.innerHTML = head + `<div class="card-body text-sm text-light">Could not load announcements (${esc(e.message)}).</div>`;
  }
}
function setBell(n) { const c = $('bellCount'); c.textContent = n > 99 ? '99+' : n; c.classList.toggle('hidden', !n); }
const NOTIF_SECTION = { tasks: 'tasks', requests: 'requests', leave: 'leave', pay: 'pay', announcements: 'news' };
async function loadNotifs() {
  try {
    const d = await empReq('GET', '/api/employee/notifications');
    setBell(d.unread);
    $('notifPanelE').innerHTML = `<div style="display:flex;justify-content:space-between;padding:12px 14px;border-bottom:1px solid var(--border)"><b>Notifications</b><a href="#" onclick="readAllNotifs();return false" style="font-size:12px">Mark all read</a></div>` +
      (d.items.length ? d.items.map(n => `<div onclick="openNotif(${n.id}, '${esc(n.link || '')}')" style="padding:10px 14px;border-bottom:1px solid var(--border);cursor:pointer;${n.is_read ? 'opacity:.6' : 'background:#f5f7ff'}"><div style="font-weight:600;font-size:13px">${esc(n.title)}</div>${n.body ? `<div style="font-size:12px;color:var(--text-light)">${esc(n.body)}</div>` : ''}<div style="font-size:11px;color:var(--text-light)">${fDT(n.created_at)}</div></div>`).join('') : '<div style="padding:24px;text-align:center;color:var(--text-light)">You are all caught up.</div>');
  } catch (e) { /* ignore */ }
}
function toggleNotifs(ev) { ev.stopPropagation(); const p = $('notifPanelE'); p.style.display = p.style.display === 'block' ? 'none' : 'block'; if (p.style.display === 'block') loadNotifs(); }
document.addEventListener('click', e => { const p = $('notifPanelE'); if (p && !p.contains(e.target)) p.style.display = 'none'; });
async function openNotif(id, link) { await empReq('POST', '/api/employee/notifications/read', { ids: [id] }); $('notifPanelE').style.display = 'none'; if (NOTIF_SECTION[link]) showSection(NOTIF_SECTION[link]); loadNotifs(); }
async function readAllNotifs() { await empReq('POST', '/api/employee/notifications/read', { all: true }); loadNotifs(); }

// ───────────────────────── tasks ─────────────────────────
const PRI_CLS = { low: 'badge-draft', medium: 'badge-interview', high: 'badge-pending', urgent: 'badge-rejected' };
const TASK_ST = { todo: ['To do', 'badge-draft'], in_progress: ['In progress', 'badge-interview'], submitted: ['Waiting for review', 'badge-pending'], changes_requested: ['Changes requested', 'badge-rejected'], completed: ['Completed', 'badge-active'] };
const taskBadge = s => `<span class="badge ${(TASK_ST[s] || ['', 'badge-draft'])[1]}">${(TASK_ST[s] || [s])[0]}</span>`;
let curTask = null;

async function loadTasks() {
  const f = $('taskFilter').value;
  try {
    const rows = await empReq('GET', '/api/employee/tasks' + (f ? '?status=' + f : ''));
    $('taskList').innerHTML = rows.length ? rows.map(t => `<div class="row-card" onclick="openTask(${t.id})">
      <div><div class="font-bold">${esc(t.title)}</div><div class="text-xs text-light">${t.due_date ? 'Due ' + fD(t.due_date) : 'No due date'}${t.overdue ? ' · <span style="color:#dc2626">overdue</span>' : ''}</div></div>
      <div style="display:flex;gap:6px;align-items:center"><span class="badge ${PRI_CLS[t.priority]}">${t.priority}</span>${taskBadge(t.status)}</div></div>`).join('')
      : '<div class="empty-state"><i class="fas fa-check-double"></i><h3>Nothing here</h3><p>New tasks from HR will appear in this list.</p></div>';
  } catch (e) { toast(e.message); }
}
async function openTask(id) { try { smFiles = []; curTask = await empReq('GET', '/api/employee/tasks/' + id); renderTask(); openModal('taskModal'); } catch (e) { toast(e.message); } }
function renderTask() {
  const t = curTask, canSubmit = t.status !== 'completed' && t.status !== 'submitted';
  const last = t.submissions[t.submissions.length - 1];
  $('tmTitle').textContent = t.title;
  $('tmBody').innerHTML = `
    <div style="margin-bottom:12px">${taskBadge(t.status)} <span class="badge ${PRI_CLS[t.priority]}">${t.priority}</span> <span class="text-sm text-light">${t.due_date ? 'Due ' + fD(t.due_date) : 'No due date'}${t.overdue ? ' · overdue' : ''}</span></div>
    ${t.description ? `<p style="white-space:pre-wrap;margin-bottom:14px">${esc(t.description)}</p>` : ''}
    ${t.status === 'changes_requested' && last && last.feedback ? `<div class="alert alert-warning"><b>HR asked for changes:</b> ${esc(last.feedback)}</div>` : ''}
    ${t.status === 'completed' && last && last.feedback ? `<div class="alert alert-info"><b>HR feedback:</b> ${esc(last.feedback)}</div>` : ''}
    ${t.requests.filter(r => r.status === 'open').map(r => `<div class="alert alert-warning">HR needs: <b>${esc(r.title)}</b> <button class="btn btn-secondary btn-sm" onclick="closeModal('taskModal');openRespond(${r.id})">Respond</button></div>`).join('')}
    ${['todo', 'in_progress'].includes(t.status) ? `<div class="flex gap-2" style="margin-bottom:14px">${t.status === 'todo' ? '<button class="btn btn-secondary btn-sm" onclick="setTaskStatus(\'in_progress\')"><i class="fas fa-play"></i> Start working</button>' : '<button class="btn btn-secondary btn-sm" onclick="setTaskStatus(\'todo\')">Move back to To do</button>'}</div>` : ''}
    ${canSubmit ? `<div class="sub-box"><h4 style="margin-bottom:8px">${t.submissions.length ? 'Submit a new version' : 'Submit your work'}</h4>
      <textarea id="smNote" rows="3" placeholder="What did you do? Anything HR should know?" style="width:100%"></textarea>
      <div style="margin:8px 0">
        <label class="mf-drop" id="smDrop"><input type="file" id="smFile" multiple><i class="fas fa-cloud-arrow-up"></i><span><b>Attach files</b><small>Click to browse or drop several files here · up to ${MAX_FILES} files, 10 MB each</small></span></label>
        <div id="smList" class="mf-list"></div></div>
      <button class="btn btn-primary" id="smBtn" onclick="submitTask()"><i class="fas fa-paper-plane"></i> Submit for review</button></div>` : ''}
    ${t.submissions.length ? `<h4 style="margin:14px 0 8px">My submissions</h4>` + t.submissions.slice().reverse().map(s => `<div class="sub-box"><div class="flex" style="justify-content:space-between"><b>Version ${s.version}</b><span class="badge ${s.review_status === 'approved' ? 'badge-active' : s.review_status === 'pending' ? 'badge-pending' : 'badge-rejected'}">${s.review_status === 'pending' ? 'waiting for review' : s.review_status.replace('_', ' ')}</span></div><div class="text-xs text-light">${fDT(s.created_at)}</div>${s.note ? `<p style="margin:6px 0;white-space:pre-wrap">${esc(s.note)}</p>` : ''}${(s.files || []).map(f => `<div>${fileLink(f.kind, f.id, f.name)}</div>`).join('')}${s.feedback ? `<div class="text-sm" style="margin-top:6px"><b>HR:</b> ${esc(s.feedback)}</div>` : ''}</div>`).join('') : ''}
    <h4 style="margin:14px 0 8px">Discussion with HR</h4>
    <div class="thread" style="margin-bottom:10px">${t.comments.map(c => `<div class="msg ${c.author_type}"><small>${esc(c.author_name)} · ${fDT(c.created_at)}</small>${esc(c.body)}</div>`).join('') || '<div class="text-light text-sm">No messages yet.</div>'}</div>
    <div class="flex gap-2"><input type="text" id="cmBody" placeholder="Ask a question or leave an update…" style="flex:1" onkeydown="if(event.key==='Enter')sendTaskComment()"><button class="btn btn-primary" onclick="sendTaskComment()">Send</button></div>`;
  bindSmDrop();
}
async function setTaskStatus(s) { try { await empReq('POST', `/api/employee/tasks/${curTask.id}/status`, { status: s }); await openTask(curTask.id); loadTasks(); loadOverview(); } catch (e) { toast(e.message); } }
async function sendTaskComment() {
  const el = $('cmBody'); if (!el.value.trim()) return;
  try { const r = await empReq('POST', `/api/employee/tasks/${curTask.id}/comments`, { body: el.value }); curTask.comments = r.comments; renderTask(); } catch (e) { toast(e.message); }
}
// ── multi-file picker for task submissions ──
const MAX_FILES = 10;
let smFiles = [];
const fSize = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
function addSmFiles(list) {
  for (const f of list) {
    if (smFiles.length >= MAX_FILES) { toast(`You can attach up to ${MAX_FILES} files`); break; }
    if (!smFiles.some(x => x.name === f.name && x.size === f.size)) smFiles.push(f);
  }
  renderSmFiles();
}
function removeSmFile(i) { smFiles.splice(i, 1); renderSmFiles(); }
function renderSmFiles() {
  const el = $('smList'); if (!el) return;
  el.innerHTML = smFiles.map((f, i) => `<div class="mf-item"><i class="fas fa-file"></i><span class="mf-name">${esc(f.name)}</span><small>${fSize(f.size)}</small>
    <button type="button" class="mf-x" aria-label="Remove ${esc(f.name)}" onclick="removeSmFile(${i})"><i class="fas fa-times"></i></button></div>`).join('');
}
function bindSmDrop() {
  const inp = $('smFile'), drop = $('smDrop'); if (!inp) return;
  inp.addEventListener('change', () => { addSmFiles([...inp.files]); inp.value = ''; });
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => addSmFiles([...e.dataTransfer.files]));
  renderSmFiles();
}
async function submitTask() {
  const note = $('smNote').value.trim();
  if (!note && !smFiles.length) return toast('Add a note or attach a file first');
  const fd = new FormData(); fd.append('note', note); smFiles.forEach(f => fd.append('files', f));
  $('smBtn').disabled = true;
  try { await empUpload(`/api/employee/tasks/${curTask.id}/submit`, fd); toast('Submitted. HR has been notified.'); await openTask(curTask.id); loadTasks(); loadOverview(); }
  catch (e) { toast(e.message); $('smBtn').disabled = false; }
}

// ───────────────────────── requests from HR ─────────────────────────
let curReq = null, reqCache = [];
async function loadRequests() {
  try {
    reqCache = await empReq('GET', '/api/employee/requests');
    $('reqList').innerHTML = reqCache.length ? reqCache.map(r => `<div class="row-card" onclick="openRespond(${r.id})">
      <div><div class="font-bold"><i class="fas ${r.kind === 'file' ? 'fa-file-upload' : 'fa-comment-dots'}"></i> ${esc(r.title)}</div>
        <div class="text-xs text-light">${r.due_date ? 'Needed by ' + fD(r.due_date) + ' · ' : ''}${esc((r.details || '').slice(0, 120))}</div></div>
      <span class="badge ${r.status === 'open' ? 'badge-pending' : 'badge-active'}">${r.status === 'open' ? 'Waiting for you' : 'Sent'}</span></div>`).join('')
      : '<div class="empty-state"><i class="fas fa-inbox"></i><h3>No requests</h3><p>When HR asks you for a file or an update, it will show up here.</p></div>';
  } catch (e) { toast(e.message); }
}
function openRespond(id) {
  curReq = reqCache.find(r => r.id === id) || { id, title: 'Request', kind: 'file' };
  $('rmTitle').textContent = curReq.title;
  $('rmInfo').innerHTML = `${esc(curReq.details || '')}${curReq.due_date ? `<div class="text-xs text-light" style="margin-top:4px">Needed by ${fD(curReq.due_date)}</div>` : ''}${curReq.status === 'fulfilled' ? '<div class="alert alert-info" style="margin-top:8px">You already responded. Sending again replaces your answer.</div>' : ''}`;
  $('rmNote').value = curReq.response_note || ''; $('rmFile').value = ''; openModal('respModal');
}
async function sendResponse() {
  const fd = new FormData(); fd.append('note', $('rmNote').value); const f = $('rmFile').files[0]; if (f) fd.append('file', f);
  try { await empUpload(`/api/employee/requests/${curReq.id}/respond`, fd); closeModal('respModal'); toast('Sent to HR'); loadRequests(); loadOverview(); }
  catch (e) { toast(e.message); }
}

// ───────────────────────── leave ─────────────────────────
let holidaysUp = [];
async function loadLeave() {
  try {
    const [bal, reqs, hol] = await Promise.all([empReq('GET', '/api/employee/leave/balance'), empReq('GET', '/api/employee/leave/requests'), empReq('GET', '/api/employee/holidays')]);
    holidaysUp = hol.map(h => h.date);
    $('balYear').textContent = bal.year;
    $('balGrid').innerHTML = bal.balances.map(b => `<div class="bal"><b>${b.remaining === null ? '∞' : b.remaining}</b><span>${esc(b.leave_type)} left${b.allocated !== null ? ' of ' + b.allocated : ''}</span>${b.pending ? `<div class="text-xs text-light">${b.pending} pending</div>` : ''}<div class="text-xs text-light">${b.is_paid ? 'paid' : 'unpaid'}</div></div>`).join('');
    $('lvType').innerHTML = bal.balances.map(b => `<option value="${esc(b.leave_type)}" style="text-transform:capitalize">${esc(b.leave_type)}${b.remaining !== null ? ` (${b.remaining} left)` : ''}</option>`).join('');
    $('holidayNote').textContent = hol.length ? 'Upcoming holidays: ' + hol.slice(0, 3).map(h => `${h.name} (${fD(h.date)})`).join(', ') + '.' : '';
    $('lvList').innerHTML = reqs.length ? reqs.map(r => `<div class="row-card" style="cursor:default"><div><div class="font-bold" style="text-transform:capitalize">${esc(r.leave_type)} · ${r.days} day(s)</div><div class="text-xs text-light">${fD(r.start_date)}${r.end_date !== r.start_date ? ' → ' + fD(r.end_date) : ''}</div>${r.review_note ? `<div class="text-xs">HR: ${esc(r.review_note)}</div>` : ''}</div>
      <div style="text-align:right"><span class="badge ${{ pending: 'badge-pending', approved: 'badge-active', rejected: 'badge-rejected', cancelled: 'badge-draft' }[r.status]}">${r.status}</span>${['pending', 'approved'].includes(r.status) ? `<div><a href="#" class="text-xs" onclick="cancelLeave(${r.id});return false">Cancel</a></div>` : ''}</div></div>`).join('')
      : '<div style="padding:24px;text-align:center" class="text-light">No leave requests yet.</div>';
  } catch (e) { toast(e.message); }
}
function lvHint() {
  const s = $('lvStart').value, e = $('lvEnd').value || s; if (!s) return;
  let d = new Date(s + 'T00:00:00'), end = new Date(e + 'T00:00:00'), n = 0;
  if (end < d) { $('lvHintBox').textContent = 'End date is before the start date.'; return; }
  for (; d <= end; d.setDate(d.getDate() + 1)) { const iso = d.toISOString().slice(0, 10), wd = d.getDay(); if (wd !== 0 && wd !== 6 && !holidaysUp.includes(iso)) n++; }
  $('lvHintBox').textContent = `About ${n} working day(s). HR's calendar is the final count.`;
}
async function sendLeave() {
  try {
    const r = await empReq('POST', '/api/employee/leave/requests', { leave_type: $('lvType').value, start_date: $('lvStart').value, end_date: $('lvEnd').value || $('lvStart').value, reason: $('lvReason').value });
    toast(`${r.message} (${r.days} day(s))`); $('lvReason').value = ''; loadLeave();
  } catch (e) { toast(e.message); }
}
async function cancelLeave(id) { if (!confirm('Cancel this leave request?')) return; try { await empReq('POST', `/api/employee/leave/requests/${id}/cancel`); loadLeave(); loadMonths(); } catch (e) { toast(e.message); } }

// ───────────────────────── pay ─────────────────────────
async function loadPay() {
  try {
    const d = await empReq('GET', '/api/employee/payroll');
    const label = { paid: ['Paid', 'badge-active'], pending: ['Being processed', 'badge-pending'], not_generated: ['Not generated yet', 'badge-draft'] }[d.current_status] || [d.current_status, 'badge-draft'];
    $('payHead').innerHTML = `<div class="flex" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px"><div><div class="text-xs text-light">This month (${d.current_month})</div><div style="font-size:1.4rem;font-weight:700">Pay status</div></div><span class="badge ${label[1]}" style="font-size:.95rem;padding:6px 14px">${label[0]}</span></div>`;
    $('payBody').innerHTML = d.records.length ? d.records.map((r, i) => `<tr><td class="font-bold">${esc(r.month)}</td><td>${money(r.gross_salary)}</td><td>${money(r.total_deductions)}</td><td><b>${money(r.net_salary)}</b></td>
      <td><span class="badge ${r.status === 'paid' ? 'badge-active' : 'badge-pending'}">${r.status === 'paid' ? 'Paid' + (r.payment_date ? ' · ' + fD(r.payment_date) : '') : 'Pending'}</span></td>
      <td><button class="btn btn-secondary btn-sm" onclick="document.getElementById('pd${i}').classList.toggle('hidden')">Details</button> <button class="btn btn-secondary btn-sm" onclick="saveBlob('/api/employee/payroll/${r.id}/pdf', 'salary_${r.month}.pdf')"><i class="fas fa-download"></i> PDF</button></td></tr>
      <tr id="pd${i}" class="hidden"><td colspan="6" style="background:#fafbff"><div class="grid-2" style="padding:6px 4px"><div><b>Earnings</b><br>Basic ${money(r.basic_salary)} · HRA ${money(r.hra)} · Allowances ${money(r.allowances)} · Bonuses ${money(r.bonuses)}${r.overtime_pay ? ` · Overtime ${money(r.overtime_pay)} (${r.overtime_hours} h)` : ''}</div>
      <div><b>Deductions</b><br>PF ${money(r.pf)} · ESI ${money(r.esi)} · Tax ${money(r.professional_tax)} · TDS ${money(r.tds)} · Other ${money(r.other_deductions)}${r.attendance_deduction ? ` · Attendance ${money(r.attendance_deduction)}` : ''}</div></div></td></tr>`).join('')
      : '<tr><td colspan="6" style="text-align:center;padding:24px" class="text-light">No salary slips yet.</td></tr>';
  } catch (e) { toast(e.message); }
}

// ───────────────────────── news ─────────────────────────
async function loadNews() {
  try {
    const rows = await empReq('GET', '/api/employee/announcements');
    $('newsList').innerHTML = rows.length ? rows.map(a => `<div style="border-bottom:1px solid var(--border);padding:14px 0"><b>${a.pinned ? '<i class="fas fa-thumbtack" style="color:var(--primary)"></i> ' : ''}${esc(a.title)}</b><div class="text-xs text-light">${fDT(a.created_at)}</div><p style="margin-top:6px;white-space:pre-wrap">${esc(a.body)}</p></div>`).join('') : '<div class="empty-state"><i class="fas fa-bullhorn"></i><h3>No announcements</h3></div>';
  } catch (e) { toast(e.message); }
}

// ───────────────────────── my activity (transparency) ─────────────────────────
let monCfg = null;
async function loadActivity() {
  try {
    const [cfg, sum] = await Promise.all([empReq('GET', '/api/employee/monitoring/config'), empReq('GET', '/api/employee/monitoring/summary?days=7')]);
    monCfg = cfg;
    $('colList').innerHTML = sum.collected.map(x => `<li>${esc(x)}</li>`).join('');
    $('notColList').innerHTML = sum.not_collected.map(x => `<li>${esc(x)}</li>`).join('');
    $('retentionNote').textContent = `Detailed samples are kept ${sum.retention.samples_days} days${cfg.settings.screenshots_enabled ? ` and screenshots ${sum.retention.screenshots_days} days` : ''}. Daily totals are kept for reports.`;
    $('consentBox').innerHTML = !cfg.enabled ? '<div class="alert alert-info">Activity tracking is switched off for you.</div>'
      : cfg.consent_accepted ? '<div class="alert alert-success"><i class="fas fa-check-circle"></i> You have accepted the tracking notice. Tracking runs only while your shift is running and pauses on breaks.</div>'
      : '<div class="alert alert-warning">Nothing is recorded until you accept the notice. <button class="btn btn-primary btn-sm" onclick="showConsent()">Read and accept</button></div>';
    const dl = cfg.downloads || {};
    $('dlButtons').innerHTML = (dl.windows ? `<a class="btn btn-primary" href="${esc(dl.windows)}"><i class="fab fa-windows"></i> Windows</a> ` : '') + (dl.mac ? `<a class="btn btn-primary" href="${esc(dl.mac)}"><i class="fab fa-apple"></i> macOS</a>` : '') || '<span class="text-light text-sm">Ask HR for the desktop app installer.</span>';
    $('actBody').innerHTML = sum.days.length ? sum.days.map(d => `<tr><td>${fD(d.date)}</td><td>${hm(d.active_seconds)}</td><td>${hm(d.idle_seconds)}</td><td>${d.activity_pct === null ? '-' : d.activity_pct + '%'}</td><td>${d.keystrokes}</td><td>${d.clicks}</td><td>${esc(Object.keys(d.top_apps)[0] || '-')}</td></tr>`).join('') : '<tr><td colspan="7" style="text-align:center;padding:20px" class="text-light">Nothing recorded yet.</td></tr>';
    $('shotBox').innerHTML = sum.screenshots.length ? `<div class="shots">${sum.screenshots.slice(0, 12).map(s => `<div onclick="bigShot(${s.id})"><img id="es${s.id}" alt=""><div class="text-xs text-light">${fDT(s.taken_at)}</div></div>`).join('')}</div>` : '<span class="text-light text-sm">No screenshots.</span>';
    sum.screenshots.slice(0, 12).forEach(async s => { try { $('es' + s.id).src = URL.createObjectURL(await empBlob(`/api/monitoring/screenshots/${s.id}/image`)); } catch (e) { } });
    $('viewLog').innerHTML = sum.who_viewed_my_data.length ? sum.who_viewed_my_data.map(v => `<div style="padding:6px 0;border-bottom:1px solid var(--border)"><b>${esc(v.who)}</b> ${esc(v.what)} <span class="text-xs text-light">· ${fDT(v.when)}</span></div>`).join('') : '<span class="text-light text-sm">Nobody has opened your activity yet.</span>';
    updateTrackerLabel();
  } catch (e) { toast(e.message); }
}
function bigShot(id) { $('imgBig').src = $('es' + id).src; openModal('imgModal'); }
function showConsent() {
  $('cmCol').innerHTML = (monCfg ? monCfg.collected : []).map(x => `<li>${esc(x)}</li>`).join('');
  $('cmNot').innerHTML = (monCfg ? monCfg.not_collected : []).map(x => `<li>${esc(x)}</li>`).join('');
  openModal('consentModal');
}
async function acceptConsent() {
  try { const r = await empReq('POST', '/api/employee/monitoring/consent'); closeModal('consentModal'); toast(r.message); if (monCfg) monCfg.consent_accepted = true; if ($('sec-activity').classList.contains('active')) loadActivity(); }
  catch (e) { toast(e.message); }
}

// ───────────────────────── browser activity tracker ─────────────────────────
// Counts ONLY how many key presses / clicks / moves / scrolls happen inside this tab. It never reads which keys
// are pressed. It runs only while the consent notice is accepted and the shift timer is "working".
const trk = { keys: 0, clicks: 0, moves: 0, scrolls: 0, active: 0, idle: 0, last: Date.now(), start: null, buf: [], ticks: 0, lastPost: 0, agentActive: false, off: false };
['keydown'].forEach(ev => addEventListener(ev, () => { trk.keys++; trk.last = Date.now(); }, { passive: true, capture: true }));
['mousedown', 'touchstart'].forEach(ev => addEventListener(ev, () => { trk.clicks++; trk.last = Date.now(); }, { passive: true, capture: true }));
addEventListener('mousemove', () => { trk.moves++; trk.last = Date.now(); }, { passive: true, capture: true });
['scroll', 'wheel'].forEach(ev => addEventListener(ev, () => { trk.scrolls++; trk.last = Date.now(); }, { passive: true, capture: true }));

function trackerRunning() { return !!(monCfg && monCfg.enabled && monCfg.consent_accepted && !trk.off && typeof S !== 'undefined' && S && S.state === 'working' && !document.hidden); }
function updateTrackerLabel() {
  const el = $('trackerState'); if (!el) return;
  el.textContent = !monCfg || !monCfg.enabled ? '' : !monCfg.consent_accepted ? 'Browser tracking is off until you accept the notice.'
    : trk.agentActive ? 'The desktop app is reporting your activity, so this page is not counting.' : 'Browser tracking: counting activity inside this tab while your shift is running.';
}
function trackerTick() {
  if (!trackerRunning()) { trk.start = null; return; }
  const idleAfter = ((monCfg.settings && monCfg.settings.idle_threshold_seconds) || 120) * 1000;
  if (!trk.start) trk.start = new Date();
  if (Date.now() - trk.last <= idleAfter) trk.active++; else trk.idle++;
  if (++trk.ticks >= 60) {
    trk.buf.push({ ts: trk.start.toISOString(), active_seconds: trk.active, idle_seconds: trk.idle, keystrokes: trk.keys, clicks: trk.clicks, mouse_moves: trk.moves, scrolls: trk.scrolls, app: 'Web portal (browser)', title: document.title });
    Object.assign(trk, { keys: 0, clicks: 0, moves: 0, scrolls: 0, active: 0, idle: 0, ticks: 0, start: null });
    if (trk.buf.length > 200) trk.buf.shift();
  }
  if (trk.buf.length && Date.now() - trk.lastPost > 120000) flushTracker();
}
async function flushTracker() {
  trk.lastPost = Date.now();
  const batch = trk.buf.slice(0, 60);
  try {
    const r = await empReq('POST', '/api/employee/monitoring/activity', { source: 'browser', samples: batch });
    trk.buf.splice(0, batch.length);
    trk.agentActive = r.ignored === 'agent_active'; updateTrackerLabel();
  } catch (e) {
    if (e.message === 'consent_required') { monCfg.consent_accepted = false; trk.buf = []; updateTrackerLabel(); }
    else if (e.message === 'monitoring_disabled') { trk.off = true; trk.buf = []; }
    else if (/\b4\d\d\b|not|shift/i.test(e.message)) trk.buf.splice(0, batch.length);   // rejected: don't retry forever
  }
}
async function initMonitoring() {
  try {
    monCfg = await empReq('GET', '/api/employee/monitoring/config');
    if (monCfg.enabled && !monCfg.consent_accepted && !sessionStorage.getItem('consentAsked')) { sessionStorage.setItem('consentAsked', '1'); showConsent(); }
    updateTrackerLabel();
  } catch (e) { /* tracking is optional */ }
  setInterval(trackerTick, 1000);
}

// ───────────────────────── start ─────────────────────────
function portalReady() {
  loadOverview(); loadNotifs(); initMonitoring();
  setInterval(() => { if (!document.hidden) { loadNotifs(); loadOverview(); } }, 60000);
}

// ───────────────────────── my workspace (role-based modules) ─────────────────────────
(async function workspaceEntry() {
  try {
    const res = await fetch(`${BACKEND_URL}/api/workspace/access`, { headers: authHdr() });
    if (!res.ok) return;
    const data = await res.json();
    const btn = document.getElementById('navWorkspace');
    if (!btn || !((data.roles || []).length || (data.modules || []).length)) return;
    btn.classList.remove('hidden');
    const label = btn.querySelector('span');
    if (label) label.textContent = 'My workspace';
    btn.title = 'Modules your role allows';
  } catch (e) { /* no role, or offline: the portal still works */ }
})();

// Open the section named in the address, e.g. /employee_dashboard.html#leave
window.addEventListener('load', () => {
  const name = location.hash.slice(1);
  if (Object.hasOwn(LOADERS, name)) showSection(name);
});
