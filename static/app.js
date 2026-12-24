
// ════════════════════════════════════════════════════════════════════
//  HRPro app.js — Vercel (frontend) + Hugging Face (backend) version
//  All API calls go to the absolute backend URL below.
// ════════════════════════════════════════════════════════════════════

// ⚠️ SET THIS to your live Hugging Face Space URL (no trailing slash)
const BACKEND_URL = "https://hrhiringpro-hrpro.hf.space";

// ── Employee workspace mode ──────────────────────────────
// Opened from "My workspace" (?ws=1): this tab uses the employee sign-in, and
// the HR sign-in stored in the browser is left untouched.
(function () {
  if (/[?&]ws=1/.test(location.search)) sessionStorage.setItem('ws_mode', '1');
  if (sessionStorage.getItem('ws_mode') !== '1') return;

  if (/\/(login|signup|dashboard)\.html$/.test(location.pathname)) {
    sessionStorage.removeItem('ws_mode');
    location.replace('/workspace.html');
    return;
  }

  const proto = Storage.prototype;
  const get = proto.getItem;
  const remove = proto.removeItem;
  const swap = { token: 'emp_token', user: 'emp_user' };

  proto.getItem = function (k) {
    return get.call(this, this === localStorage && swap[k] ? swap[k] : k);
  };
  proto.removeItem = function (k) {
    if (this === localStorage && swap[k]) return;
    remove.call(this, k);
  };
})();

// ── Global API Helper ────────────────────────────────────
const API = {
  token: () => localStorage.getItem('token'),
  user: () => JSON.parse(localStorage.getItem('user') || 'null'),

  // Short-lived GET cache
  _cache: new Map(),
  _TTL: 10000,
  _LIVE: /\/(live|state|heartbeat)(\?|$)|\/monitoring\//,

  req(method, url, body = null) {
    const m = String(method).toUpperCase();

    if (m !== 'GET') {
      this._cache.clear();
      return this._fetch(method, url, body);
    }

    if (this._LIVE.test(url)) {
      return this._fetch(method, url, body);
    }

    const key = this.token() + '|' + url;
    const hit = this._cache.get(key);

    if (hit && Date.now() - hit.t < this._TTL) {
      return hit.p.then(d => JSON.parse(JSON.stringify(d)));
    }

    const p = this._fetch(method, url, body);
    this._cache.set(key, { t: Date.now(), p });

    p.catch(() => this._cache.delete(key));

    return p.then(d => JSON.parse(JSON.stringify(d)));
  },

  async _fetch(method, url, body = null) {
    const fullUrl = url.startsWith('http')
      ? url
      : `${BACKEND_URL}${url}`;

    const opts = {
      method,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.token()}`
      }
    };

    if (body) {
      opts.body = JSON.stringify(body);
    }

    const res = await fetch(fullUrl, opts);
    const data = await res.json().catch(() => ({}));

    if (res.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/login.html';
    }

    if (!res.ok) {
      throw new Error(data.detail || 'Request failed');
    }

    return data;
  },

  // Fetch binary data (PDF, CSV, etc.)
  async blob(url) {
    const fullUrl = url.startsWith('http')
      ? url
      : `${BACKEND_URL}${url}`;

    const res = await fetch(fullUrl, {
      headers: {
        'Authorization': `Bearer ${this.token()}`
      }
    });

    if (res.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/login.html';
    }

    if (!res.ok) {
      const err = await res.json().catch(() => ({
        detail: 'Download failed'
      }));

      throw new Error(err.detail || `HTTP ${res.status}`);
    }

    return res.blob();
  },

  async download(url, filename) {
    try {
      showToast('Downloading...', 'info', 1500);

      const blob = await this.blob(url);
      const objectUrl = window.URL.createObjectURL(blob);

      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = filename || 'download.pdf';

      document.body.appendChild(a);
      a.click();
      a.remove();

      window.URL.revokeObjectURL(objectUrl);
    } catch (e) {
      showToast('Download failed: ' + e.message, 'error');
    }
  },

  get: (url) => API.req('GET', url),
  post: (url, body) => API.req('POST', url, body),
  put: (url, body) => API.req('PUT', url, body),
  delete: (url) => API.req('DELETE', url),
};

// ── Clear GET cache on direct writes ──────────────────────
(function () {
  const orig = window.fetch.bind(window);

  window.fetch = function (input, init) {
    const m = String(
      (init && init.method) ||
      (input && input.method) ||
      'GET'
    ).toUpperCase();

    if (m === 'GET' || m === 'HEAD') {
      return orig(input, init);
    }

    API._cache.clear();

    return orig(input, init).finally(() => {
      API._cache.clear();
    });
  };
})();

// ── Auth Guard ────────────────────────────────────────────
function requireAuth() {
  if (!API.token()) {
    window.location.href = '/login.html';
    return false;
  }

  return true;
}

// ── Toast Notifications ───────────────────────────────────
function showToast(msg, type = 'success', duration = 3500) {
  let container = document.getElementById('toastContainer');

  if (!container) {
    container = document.createElement('div');
    container.id = 'toastContainer';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const icons = {
    success: 'fa-check-circle',
    error: 'fa-times-circle',
    warning: 'fa-exclamation-triangle',
    info: 'fa-info-circle'
  };

  const colors = {
    success: '#059669',
    error: '#dc2626',
    warning: '#d97706',
    info: '#2563eb'
  };

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;

  toast.innerHTML = `
    <i class="fas ${icons[type]}"
       style="color:${colors[type]};font-size:18px"></i>
    <span>${msg}</span>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity .3s';

    setTimeout(() => toast.remove(), 300);
  }, duration);
}

// ── Format helpers ────────────────────────────────────────
function fmtDate(d) {
  if (!d) return '-';

  return new Date(d).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

function fmtDateTime(d) {
  if (!d) return '-';

  return new Date(d).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function fmtCurrency(n) {
  return '$' + Number(n || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

// ── Status badge ──────────────────────────────────────────
function statusBadge(s) {
  const map = {
    pending: 'badge-pending',
    under_review: 'badge-shortlisted',
    shortlisted: 'badge-shortlisted',
    interview_scheduled: 'badge-interview',
    interviewing: 'badge-online',
    interview_completed: 'badge-interview',
    interview_passed: 'badge-passed',
    interview_failed: 'badge-failed',
    offer_sent: 'badge-offer',
    offer_accepted: 'badge-passed',
    hired: 'badge-hired',
    terminated: 'badge-rejected',
    rejected: 'badge-rejected',
    withdrawn: 'badge-draft',
    active: 'badge-active',
    closed: 'badge-rejected',
    draft: 'badge-draft',
    paid: 'badge-paid',
    unpaid: 'badge-pending',
    scheduled: 'badge-interview',
    completed: 'badge-passed',
    passed: 'badge-passed',
    failed: 'badge-failed',
    sent: 'badge-sent',
    accepted: 'badge-active',
    present: 'badge-active',
    absent: 'badge-rejected',
    half_day: 'badge-interview',
    leave: 'badge-pending',
    short_hours: 'badge-pending',
    in_progress: 'badge-online'
  };

  const labels = {
    pending: 'Pending',
    under_review: 'Under Review',
    shortlisted: 'Shortlisted',
    interview_scheduled: 'Interview Scheduled',
    interviewing: 'Interviewing',
    interview_completed: 'Interview Completed',
    interview_passed: 'Interview Passed',
    interview_failed: 'Interview Failed',
    offer_sent: 'Offer Sent',
    offer_accepted: 'Offer Accepted',
    hired: 'Hired',
    terminated: 'Terminated',
    rejected: 'Rejected',
    withdrawn: 'Withdrawn',
    active: 'Active',
    closed: 'Closed',
    draft: 'Draft',
    paid: 'Paid',
    unpaid: 'Unpaid',
    scheduled: 'Scheduled',
    completed: 'Completed',
    passed: 'Passed',
    failed: 'Failed',
    sent: 'Sent',
    accepted: 'Accepted',
    present: 'Present',
    absent: 'Absent',
    half_day: 'Half Day',
    leave: 'On Leave'
  };

  return `
    <span class="badge ${map[s] || 'badge-draft'}">
      ${labels[s] || s}
    </span>
  `;
}

// ── Navigation ────────────────────────────────────────────
function navigate(path) {
  if (
    path.startsWith('/') &&
    !path.includes('.') &&
    path !== '/'
  ) {
    path = path + '.html';
  }

  window.location.href = path;
}

// ── Sidebar active ────────────────────────────────────────
function setActiveNav() {
  const path = window.location.pathname;

  document.querySelectorAll('.nav-item').forEach(item => {
    item.classList.remove('active');

    if (
      item.dataset.path &&
      path.startsWith(item.dataset.path)
    ) {
      item.classList.add('active');
    }
  });
}

// ── Render sidebar user ────────────────────────────────────
function renderSidebarUser() {
  const user = API.user();

  if (!user) return;

  const el = document.getElementById('sidebarUser');

  if (el) {
    const initials = user.full_name
      ?.split(' ')
      .map(n => n[0])
      .join('')
      .substring(0, 2)
      .toUpperCase() || 'HR';

    el.innerHTML = `
      <div class="user-avatar">${initials}</div>
      <div class="user-info">
        <div class="name">${user.full_name || user.username}</div>
        <div class="role">${sessionStorage.getItem('ws_role') || user.role || 'Team member'}</div>
      </div>
    `;
  }
}

// ── Tab switching ─────────────────────────────────────────
function initTabs(containerId) {
  const container = document.getElementById(containerId);

  if (!container) return;

  // Get the tabs belonging to this tab bar.
  const tabs = Array.from(
    container.querySelectorAll('.tab[data-tab]')
  );

  // IMPORTANT:
  // Content panels are siblings of the tab bar on these pages.
  // Therefore, find them using their IDs instead of searching
  // inside the tab-button container.
  const panels = tabs
    .map(tab => document.getElementById(tab.dataset.tab))
    .filter(Boolean);

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      // Activate only the selected tab button.
      tabs.forEach(item => {
        item.classList.toggle('active', item === tab);
      });

      // Show only the selected content panel.
      panels.forEach(panel => {
        panel.classList.toggle(
          'active',
          panel.id === tab.dataset.tab
        );
      });
    });
  });
}

// ── Modal helpers ─────────────────────────────────────────
function openModal(id) {
  document.getElementById(id).style.display = 'flex';
  document.body.style.overflow = 'hidden';
}

function closeModal(id) {
  document.getElementById(id).style.display = 'none';
  document.body.style.overflow = '';
}

// Close modal on overlay click
document.addEventListener('click', e => {
  if (e.target.classList.contains('modal-overlay')) {
    e.target.style.display = 'none';
    document.body.style.overflow = '';
  }
});

// ── Logout ────────────────────────────────────────────────
function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  window.location.href = '/login.html';
}

// ── Sidebar open / close ────────────────────────────────────
const _isMobileView = () =>
  window.matchMedia('(max-width: 768px)').matches;

function openSidebar() {
  const sb = document.getElementById('sidebar');

  if (!sb) return;

  if (_isMobileView()) {
    sb.classList.add('open');
    document.body.classList.add('sidebar-open');
  } else {
    document.body.classList.remove('sidebar-collapsed');

    try {
      localStorage.setItem('sidebarCollapsed', '0');
    } catch (e) {}
  }
}

function closeSidebar() {
  const sb = document.getElementById('sidebar');

  if (!sb) return;

  if (_isMobileView()) {
    sb.classList.remove('open');
    document.body.classList.remove('sidebar-open');
  } else {
    document.body.classList.add('sidebar-collapsed');

    try {
      localStorage.setItem('sidebarCollapsed', '1');
    } catch (e) {}
  }
}

function toggleSidebar() {
  const sb = document.getElementById('sidebar');

  if (!sb) return;

  const isOpen = _isMobileView()
    ? sb.classList.contains('open')
    : !document.body.classList.contains('sidebar-collapsed');

  isOpen ? closeSidebar() : openSidebar();
}

// ── Sidebar controls ───────────────────────────────────────
function initSidebarControls() {
  const sb = document.getElementById('sidebar');

  if (!sb || sb.dataset.controls) return;

  sb.dataset.controls = '1';

  const logo = sb.querySelector('.sidebar-logo');

  if (logo && !logo.querySelector('.sidebar-close')) {
    const btn = document.createElement('button');

    btn.type = 'button';
    btn.className = 'sidebar-close';
    btn.title = 'Close menu';
    btn.setAttribute('aria-label', 'Close menu');
    btn.innerHTML = '<i class="fas fa-times"></i>';

    btn.addEventListener('click', closeSidebar);
    logo.appendChild(btn);
  }

  if (!document.querySelector('.sidebar-overlay')) {
    const ov = document.createElement('div');

    ov.className = 'sidebar-overlay';
    ov.addEventListener('click', closeSidebar);

    document.body.appendChild(ov);
  }

  try {
    if (
      !_isMobileView() &&
      localStorage.getItem('sidebarCollapsed') === '1'
    ) {
      document.body.classList.add('sidebar-collapsed');
    }
  } catch (e) {}

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && _isMobileView()) {
      closeSidebar();
    }
  });

  sb.addEventListener('click', e => {
    if (
      _isMobileView() &&
      e.target.closest('a.nav-item')
    ) {
      closeSidebar();
    }
  });

  window.addEventListener('resize', () => {
    if (!_isMobileView()) {
      sb.classList.remove('open');
      document.body.classList.remove('sidebar-open');
    }
  });
}

document.addEventListener(
  'DOMContentLoaded',
  initSidebarControls
);

// ── Copy to clipboard ─────────────────────────────────────
function copyToClipboard(text) {
  navigator.clipboard.writeText(text).then(() => {
    showToast('Copied to clipboard!', 'success', 2000);
  });
}

// ── Debounce ──────────────────────────────────────────────
function debounce(fn, ms = 300) {
  let t;

  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

// ── Skill tags input ──────────────────────────────────────
function initTagsInput(inputId, tagsId, hiddenId) {
  const input = document.getElementById(inputId);
  const tagsContainer = document.getElementById(tagsId);

  let tags = [];

  function render() {
    tagsContainer.innerHTML = tags.map(t => `
      <span class="tag">
        ${t}
        <i class="fas fa-times"
           onclick="removeTag('${t}', '${inputId}', '${tagsId}', '${hiddenId}')"
           style="cursor:pointer;margin-left:4px"></i>
      </span>
    `).join('');

    if (hiddenId) {
      document.getElementById(hiddenId).value =
        JSON.stringify(tags);
    }
  }

  if (input) {
    input.addEventListener('keydown', e => {
      if (
        (e.key === 'Enter' || e.key === ',') &&
        input.value.trim()
      ) {
        e.preventDefault();

        const val = input.value.trim().replace(',', '');

        if (val && !tags.includes(val)) {
          tags.push(val);
          render();
        }

        input.value = '';
      }
    });
  }

  window[`getTags_${hiddenId}`] = () => tags;

  window[`setTags_${hiddenId}`] = (t) => {
    tags = t;
    render();
  };

  window.removeTag = (t, inputId, tagsId, hiddenId) => {
    tags = tags.filter(x => x !== t);
    render();
  };
}

// ── Chart helper ──────────────────────────────────────────
function drawBarChart(
  canvasId,
  labels,
  data,
  color = '#6366f1'
) {
  const canvas = document.getElementById(canvasId);

  if (!canvas) return;

  const ctx = canvas.getContext('2d');

  const W = canvas.width = canvas.offsetWidth;
  const H = canvas.height = 200;

  ctx.clearRect(0, 0, W, H);

  const max = Math.max(...data, 1);
  const barW = (W - 60) / labels.length - 10;

  const padL = 40;
  const padB = 40;
  const chartH = H - padB - 10;

  ctx.strokeStyle = '#e5e7eb';
  ctx.lineWidth = 1;

  for (let i = 0; i <= 4; i++) {
    const y = 10 + (chartH / 4) * i;

    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(W - 10, y);
    ctx.stroke();

    ctx.fillStyle = '#9ca3af';
    ctx.font = '11px system-ui';
    ctx.textAlign = 'right';

    ctx.fillText(
      Math.round(max - (max / 4) * i),
      padL - 6,
      y + 4
    );
  }

  labels.forEach((label, i) => {
    const x = padL + i * (barW + 10);
    const barH = (data[i] / max) * chartH;
    const y = 10 + chartH - barH;

    const grad = ctx.createLinearGradient(
      0, y, 0, y + barH
    );

    grad.addColorStop(0, color);
    grad.addColorStop(1, color + '80');

    ctx.fillStyle = grad;

    ctx.beginPath();
    ctx.roundRect(x, y, barW, barH, 4);
    ctx.fill();

    ctx.fillStyle = '#6b7280';
    ctx.font = '10px system-ui';
    ctx.textAlign = 'center';

    ctx.fillText(label, x + barW / 2, H - 8);

    ctx.fillStyle = '#374151';
    ctx.font = 'bold 11px system-ui';

    ctx.fillText(
      data[i],
      x + barW / 2,
      y - 4
    );
  });
}

// ── Donut chart ────────────────────────────────────────────
function drawDonutChart(canvasId, segments) {
  const canvas = document.getElementById(canvasId);

  if (!canvas) return;

  const ctx = canvas.getContext('2d');

  const W = canvas.width = canvas.offsetWidth;
  const H = canvas.height = 200;

  const cx = W / 2;
  const cy = H / 2;
  const r = Math.min(W, H) / 2 - 20;
  const innerR = r * 0.6;

  const total =
    segments.reduce((a, s) => a + s.value, 0) || 1;

  ctx.clearRect(0, 0, W, H);

  let angle = -Math.PI / 2;

  segments.forEach(seg => {
    const slice =
      (seg.value / total) * 2 * Math.PI;

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, angle, angle + slice);
    ctx.closePath();

    ctx.fillStyle = seg.color;
    ctx.fill();

    angle += slice;
  });

  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, 2 * Math.PI);
  ctx.fillStyle = 'white';
  ctx.fill();

  ctx.fillStyle = '#1f2937';
  ctx.font = 'bold 20px system-ui';
  ctx.textAlign = 'center';

  ctx.fillText(total, cx, cy + 6);

  ctx.fillStyle = '#6b7280';
  ctx.font = '11px system-ui';

  ctx.fillText('Total', cx, cy + 22);
}

// ── HR notification bell ────────────────────────────────────
function initHrNotifications() {
  const bell = document.querySelector(
    '.header-btn[title="Notifications"]'
  );

  if (!bell || !API.token()) return;

  bell.style.position = 'relative';

  bell.insertAdjacentHTML(
    'beforeend',
    '<span id="notifBadge" style="display:none;position:absolute;top:-4px;right:-4px;background:#dc2626;color:#fff;border-radius:999px;font-size:11px;min-width:18px;height:18px;line-height:18px;text-align:center;padding:0 4px;font-weight:700"></span>'
  );

  const panel = document.createElement('div');

  panel.id = 'notifPanel';

  panel.style.cssText =
    'display:none;position:absolute;right:0;top:46px;width:340px;max-height:420px;overflow:auto;background:#fff;border:1px solid var(--border);border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.15);z-index:999;text-align:left';

  bell.parentElement.style.position = 'relative';
  bell.parentElement.appendChild(panel);

  const esc = v =>
    String(v ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));

  async function load() {
    try {
      const d = await API.get('/api/notifications');

      const b = document.getElementById('notifBadge');

      b.textContent =
        d.unread > 99 ? '99+' : d.unread;

      b.style.display = d.unread ? 'block' : 'none';

      panel.innerHTML =
        `<div style="display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border-bottom:1px solid var(--border)">
          <b>Notifications</b>
          <a href="#" id="notifReadAll" style="font-size:12px">Mark all read</a>
        </div>` +

        (
          d.items.length
            ? d.items.map(n => `
              <div data-id="${n.id}"
                   data-link="${esc(n.link || '')}"
                   style="padding:10px 14px;border-bottom:1px solid var(--border);cursor:pointer;${n.is_read ? 'opacity:.6' : 'background:#f5f7ff'}">

                <div style="font-weight:600;font-size:13px">
                  ${esc(n.title)}
                </div>

                ${n.body ? `
                  <div style="font-size:12px;color:var(--text-light)">
                    ${esc(n.body)}
                  </div>
                ` : ''}

                <div style="font-size:11px;color:var(--text-light);margin-top:2px">
                  ${fmtDateTime(n.created_at)}
                </div>
              </div>
            `).join('')

            : '<div style="padding:24px;text-align:center;color:var(--text-light)">You are all caught up.</div>'
        );

      const readAll = document.getElementById('notifReadAll');

      if (readAll) {
        readAll.onclick = async e => {
          e.preventDefault();

          await API.post(
            '/api/notifications/read',
            { all: true }
          );

          load();
        };
      }

      panel.querySelectorAll('[data-id]').forEach(el => {
        el.onclick = async () => {
          await API.post(
            '/api/notifications/read',
            { ids: [Number(el.dataset.id)] }
          );

          if (el.dataset.link) {
            window.location.href =
              '/' + el.dataset.link.replace(/^\//, '');
          } else {
            load();
          }
        };
      });

    } catch (e) {
      // Not logged in or offline: ignore.
    }
  }

  bell.addEventListener('click', e => {
    e.stopPropagation();

    panel.style.display =
      panel.style.display === 'block'
        ? 'none'
        : 'block';
  });

  document.addEventListener('click', e => {
    if (!panel.contains(e.target)) {
      panel.style.display = 'none';
    }
  });

  load();

  setInterval(() => {
    if (!document.hidden) {
      load();
    }
  }, 60000);
}

document.addEventListener(
  'DOMContentLoaded',
  initHrNotifications
);
