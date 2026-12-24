/* ════════════════════════════════════════════════════════════════════════════
   HRPro UI 2.0 — shared runtime
   One file drives the app shell for every HR page:
     • one source of truth for the sidebar navigation (no more pages with a
       different menu), active-state detection, mobile drawer
     • theme switch (light / dark, remembered) + header user menu
     • command palette (⌘K / Ctrl+K) — jump to any page or action
     • table toolkit — instant search, column sort, CSV export, row count
     • KPI count-up, load progress bar, back-to-top, a11y touches
   It never replaces page logic and fails soft when a page has no API helper.
   ════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var THEME_KEY = 'hrpro-theme';

  /* ── Navigation: the single source of truth ─────────────────────────── */
  var NAV = [
    { title: 'Overview', items: [
      { href: '/dashboard.html', icon: 'fa-gauge-high',  label: 'Dashboard',           path: '/dashboard' },
      { href: '/reports.html',   icon: 'fa-chart-pie',   label: 'Reports & Analytics', path: '/reports' },
      { href: '/calendar.html',  icon: 'fa-calendar-days', label: 'Team Calendar',     path: '/calendar' }
    ]},
    { title: 'Hiring', items: [
      { href: '/jobs.html',         icon: 'fa-briefcase',        label: 'Job Postings', path: '/jobs' },
      { href: '/applications.html', icon: 'fa-file-alt',         label: 'Applications', path: '/applications' },
      { href: '/assessments.html',  icon: 'fa-clipboard-check',  label: 'Assessments',  path: '/assessments' },
      { href: '/interviews.html',   icon: 'fa-video',            label: 'Interviews',   path: '/interviews' },
      { href: '/interns.html',      icon: 'fa-graduation-cap',   label: 'Internships',  path: '/interns' }
    ]},
    { title: 'People', items: [
      { href: '/employees.html', icon: 'fa-users',           label: 'Employees',        path: '/employees' },
      { href: '/attendance.html', icon: 'fa-fingerprint',     label: 'Attendance & Time', path: '/attendance' },
      { href: '/leave.html',      icon: 'fa-umbrella-beach', label: 'Leave',            path: '/leave' },
      { href: '/payroll.html',    icon: 'fa-dollar-sign',    label: 'Payroll',          path: '/payroll' },
      { href: '/documents.html',  icon: 'fa-file-signature', label: 'Documents Studio', path: '/documents' },
      { href: '/monitoring.html', icon: 'fa-desktop',        label: 'Monitoring',       path: '/monitoring' }
    ]},
    { title: 'Workspace', items: [
      { href: '/tasks.html',          icon: 'fa-list-check',         label: 'Tasks',                path: '/tasks' },
      { href: '/announcements.html',  icon: 'fa-bullhorn',           label: 'Announcements',        path: '/announcements' },
      { href: '/email_templates.html', icon: 'fa-envelope-open-text', label: 'Email Templates',     path: '/email_templates' },
      { href: '/hr_management.html',  icon: 'fa-sliders',            label: 'HR Management Centre', path: '/hr_management' }
    ]}
  ];

  /* Employee workspace mode: show only the pages the assigned role allows */
  try {
    if (sessionStorage.getItem('ws_mode') === '1') {
      var allowed = JSON.parse(sessionStorage.getItem('ws_pages') || '[]').map(function (m) { return m.page; });
      var items = [{ href: '/workspace.html', icon: 'fa-arrow-left', label: 'Back to my workspace', path: '/workspace' }];
      NAV.forEach(function (g) { g.items.forEach(function (it) { if (allowed.indexOf(it.href) > -1) items.push(it); }); });
      NAV = [{ title: 'My workspace', items: items }];
    }
  } catch (e) {}

  /* Extra entries for the command palette only */
  var EXTRA = [
    { href: '/employee_dashboard.html', icon: 'fa-id-badge',    label: 'Employee portal',      group: 'Portals' },
    { href: '/intern_dashboard.html',   icon: 'fa-user-graduate', label: 'Intern portal',      group: 'Portals' },
    { href: '/self_service.html',       icon: 'fa-headset',     label: 'Documents & support centre', group: 'Portals' },
    { href: '/apply.html',              icon: 'fa-globe',       label: 'Public careers page',  group: 'Portals' }
  ];

  /* HR team members (not owner/admin): hide menu links their role does not cover */
  function limitMenu() {
    var token = localStorage.getItem('token'), u = null;
    try { u = JSON.parse(localStorage.getItem('user') || 'null'); } catch (e) {}
    if (sessionStorage.getItem('ws_mode') === '1' || !token || !u || /^(owner|admin)$/i.test(u.role || '')) return;
    var need = { dashboard: ['dashboard.'], jobs: ['recruitment.'], applications: ['recruitment.'], assessments: ['recruitment.'],
      interviews: ['recruitment.'], calendar: ['recruitment.', 'leave.'], interns: ['internship.'], employees: ['employee.'],
      attendance: ['attendance.'], leave: ['leave.'], payroll: ['payroll.'], documents: ['documents.'], tasks: ['tasks.'],
      announcements: ['announcements.'], email_templates: ['communication.'], monitoring: ['monitoring.'], reports: ['reports.'] };
    var base = typeof BACKEND_URL !== 'undefined' ? BACKEND_URL : 'https://hrhiringpro-hrpro.hf.space';
    fetch(base + '/api/hrms/my-access', { headers: { Authorization: 'Bearer ' + token } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (a) {
        if (!a || a.permissions.indexOf('*') > -1) return;
        document.querySelectorAll('.sidebar-nav a[href]').forEach(function (link) {
          var page = (link.getAttribute('href').match(/([a-z_-]+)\.html/) || [])[1];
          var wanted = need[page];
          if (wanted && !a.permissions.some(function (p) { return wanted.some(function (w) { return p.indexOf(w) === 0; }); })) link.style.display = 'none';
        });
        var label = document.querySelector('#sidebarUser .role');
        var roles = (a.assignments || []).map(function (x) { return x.role; }).join(', ');
        if (label && roles) label.textContent = roles;
      }).catch(function () {});
  }
  window.addEventListener('load', limitMenu);

  /* ── tiny helpers ───────────────────────────────────────────────────── */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toast(msg, type, ms) {
    if (typeof window.showToast === 'function') return window.showToast(msg, type || 'success', ms);
    var c = $('#toastContainer');
    if (!c) { c = document.createElement('div'); c.id = 'toastContainer'; c.className = 'toast-container'; document.body.appendChild(c); }
    var t = document.createElement('div');
    t.className = 'toast ' + (type || 'success');
    t.textContent = msg;
    c.appendChild(t);
    setTimeout(function () { t.remove(); }, ms || 3200);
  }
  function initials(name) {
    return String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2)
      .map(function (w) { return w[0]; }).join('').toUpperCase() || 'HR';
  }
  function colorClass(name) {
    var sum = 0, s = String(name || '');
    for (var i = 0; i < s.length; i++) sum += s.charCodeAt(i);
    return 'c' + ((sum % 5) + 1);
  }
  function currentUser() {
    try { return JSON.parse(localStorage.getItem('user') || 'null'); } catch (e) { return null; }
  }
  function isAuthed() {
    return !!(localStorage.getItem('token') || localStorage.getItem('emp_token') || localStorage.getItem('intern_token'));
  }
  function isMobile() { return window.matchMedia('(max-width: 768px)').matches; }

  function openSidebar() {
    var sb = $('#sidebar'); if (!sb) return;
    if (isMobile()) {
      sb.classList.add('open');
      document.body.classList.add('sidebar-open');
      var t = $('.sidebar-toggle'); if (t) t.setAttribute('aria-expanded', 'true');
    } else {
      document.body.classList.remove('sidebar-collapsed');
      try { localStorage.setItem('sidebarCollapsed', '0'); } catch (e) {}
    }
  }
  function closeSidebar() {
    var sb = $('#sidebar'); if (!sb) return;
    sb.classList.remove('open');
    document.body.classList.remove('sidebar-open');
    var t = $('.sidebar-toggle'); if (t) t.setAttribute('aria-expanded', 'false');
    if (!isMobile()) {
      document.body.classList.add('sidebar-collapsed');
      try { localStorage.setItem('sidebarCollapsed', '1'); } catch (e) {}
    }
  }
  function toggleSidebar() {
    var sb = $('#sidebar'); if (!sb) return;
    if (isMobile()) { sb.classList.contains('open') ? closeSidebar() : openSidebar(); }
    else { document.body.classList.contains('sidebar-collapsed') ? openSidebar() : closeSidebar(); }
  }
  // a page that ships its own toggleSidebar (or never loads app.js) must still work
  window.toggleSidebar = toggleSidebar;
  window.openSidebar = openSidebar;
  window.closeSidebar = closeSidebar;

  /* ── Theme ──────────────────────────────────────────────────────────── */
  function applyTheme(theme) {
    if (theme === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
    else document.documentElement.removeAttribute('data-theme');
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) {}
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0a0c18' : '#f3f4fa');
    $$('.ui-theme-toggle').forEach(function (b) {
      b.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
      b.title = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
    });
  }
  function toggleTheme() {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    applyTheme(dark ? 'light' : 'dark');
  }

  /* ── Sidebar ────────────────────────────────────────────────────────── */
  function activePath() {
    var p = window.location.pathname.replace(/\/index\.html$/, '/dashboard.html');
    return p || '/';
  }
  function isActive(path) {
    var here = activePath();
    if (here === path) return true;
    if (path === '/dashboard') return here === '/dashboard.html' || here === '/';
    return here.indexOf(path) === 0 && (here.charAt(path.length) === '.' || here.charAt(path.length) === '/');
  }
  function navHtml() {
    var html = '<button type="button" class="ui-nav-search" data-cmd-open aria-label="Search pages (Ctrl K)">' +
      '<i class="fas fa-magnifying-glass"></i><span>Search…</span><kbd>⌘K</kbd></button>';
    NAV.forEach(function (group) {
      html += '<div class="nav-section"><div class="nav-section-title">' + esc(group.title) + '</div>';
      group.items.forEach(function (it) {
        html += '<a href="' + it.href + '" class="nav-item' + (isActive(it.path) ? ' active' : '') + '" data-path="' + it.path + '">' +
          '<i class="fas ' + it.icon + '"></i><span>' + esc(it.label) + '</span></a>';
      });
      html += '</div>';
    });
    html += '<div class="nav-section"><div class="nav-section-title">Account</div>' +
      '<a href="#" class="nav-item" data-ui-logout><i class="fas fa-sign-out-alt"></i><span>Log out</span></a></div>';
    return html;
  }
  function renderNav() {
    var sb = $('#sidebar');
    if (!sb) return;
    var nav = $('.sidebar-nav', sb);
    if (!nav) {
      nav = document.createElement('nav');
      nav.className = 'sidebar-nav';
      sb.appendChild(nav);
    }
    nav.innerHTML = navHtml();

    // brand subtitle
    var logo = $('.sidebar-logo', sb);
    if (logo && !$('.ui-brand-sub', logo)) {
      var h2 = $('h2', logo);
      if (h2) {
        var s = document.createElement('small');
        s.className = 'ui-brand-sub';
        s.textContent = 'People Platform';
        h2.appendChild(s);
      }
    }
    // theme + help row at the bottom of the sidebar
    if (!sb.querySelector('.sidebar-foot')) {
      var foot = document.createElement('div');
      foot.className = 'sidebar-foot';
      foot.innerHTML = '<button type="button" class="ui-side-btn" data-theme-toggle>' +
        '<i class="fas fa-moon"></i><span class="ui-side-label">Dark mode</span></button>' +
        '<a class="ui-side-btn" href="/employee_dashboard.html" title="Employee self-service portal">' +
        '<i class="fas fa-id-badge"></i><span>Portals</span></a>';
      sb.appendChild(foot);
    }
    var sidebarUser = $('#sidebarUser');
    if (sidebarUser && !sidebarUser.innerHTML.trim()) {
      var u = currentUser();
      if (u) {
        sidebarUser.innerHTML = '<div class="user-avatar">' + esc(initials(u.full_name || u.username)) + '</div>' +
          '<div class="user-info"><div class="name">' + esc(u.full_name || u.username || 'Signed in') + '</div>' +
          '<div class="role">' + esc(sessionStorage.getItem('ws_role') || u.role || 'Team member') + '</div></div>';
      }
    }
  }

  /* ── Header ─────────────────────────────────────────────────────────── */
  function renderHeader() {
    var actions = $('.header-actions');
    if (!actions) return;
    var u = currentUser();

    if (!$('.ui-back-btn')) {
      var titleWrap = $('.header > div:first-child') || $('.header');
      if (titleWrap) {
        var back = document.createElement('button');
        back.type = 'button';
        back.className = 'header-btn ui-back-btn';
        back.title = 'Back';
        back.setAttribute('aria-label', 'Go back');
        back.innerHTML = '<i class="fas fa-arrow-left"></i>';
        back.addEventListener('click', function () {
          if (window.history.length > 1) window.history.back();
          else window.location.href = '/dashboard.html';
        });
        titleWrap.insertBefore(back, titleWrap.firstChild);
      }
    }
    if (!$('.ui-header-search')) {
      var search = document.createElement('button');
      search.type = 'button';
      search.className = 'ui-header-search';
      search.setAttribute('data-cmd-open', '');
      search.innerHTML = '<i class="fas fa-magnifying-glass"></i><span>Search or jump to…</span><kbd>⌘K</kbd>';
      actions.insertBefore(search, actions.firstChild);
    }
    if (!$('.ui-theme-toggle')) {
      var theme = document.createElement('button');
      theme.type = 'button';
      theme.className = 'ui-theme-toggle';
      theme.setAttribute('data-theme-toggle', '');
      theme.setAttribute('aria-label', 'Toggle dark mode');
      theme.innerHTML = '<i class="fas fa-moon"></i><i class="fas fa-sun"></i>';
      actions.appendChild(theme);
    }
    if (!$('.ui-user-menu')) {
      // reuse the existing profile button as the menu trigger
      var old = actions.querySelector('.header-btn[title="Profile"]');
      var wrap = document.createElement('div');
      wrap.className = 'ui-user-menu';
      wrap.innerHTML =
        '<button type="button" class="ui-avatar" data-user-menu aria-haspopup="true" aria-expanded="false" title="Account">' +
        esc(initials(u && (u.full_name || u.username))) + '</button>' +
        '<div class="ui-menu" hidden>' +
        '<div class="ui-menu-head"><b>' + esc((u && (u.full_name || u.username)) || 'Signed in') + '</b>' +
        '<span>' + esc((u && (u.email || u.role)) || '') + '</span></div>' +
        '<a class="ui-menu-item" href="/dashboard.html"><i class="fas fa-gauge-high"></i>Dashboard</a>' +
        '<a class="ui-menu-item" href="/employee_dashboard.html"><i class="fas fa-id-badge"></i>Employee portal</a>' +
        '<a class="ui-menu-item" href="/intern_dashboard.html"><i class="fas fa-user-graduate"></i>Intern portal</a>' +
        '<div class="ui-menu-sep"></div>' +
        '<button type="button" class="ui-menu-item" data-theme-toggle><i class="fas fa-circle-half-stroke"></i>Switch theme</button>' +
        '<button type="button" class="ui-menu-item" data-cmd-open><i class="fas fa-magnifying-glass"></i>Search <kbd style="margin-left:auto">⌘K</kbd></button>' +
        '<div class="ui-menu-sep"></div>' +
        '<button type="button" class="ui-menu-item danger" data-ui-logout><i class="fas fa-sign-out-alt"></i>Log out</button>' +
        '</div>';
      if (old && old.parentNode === actions) actions.replaceChild(wrap, old);
      else actions.appendChild(wrap);
    }
    // page title: keep the top bar in sync with the document title when a page
    // forgot to fill it in itself
    var titleEl = document.getElementById('pageTitle');
    if (titleEl) {
      var docTitle = (document.title || '').replace(/\s*[-–|]\s*HRPro.*$/i, '').trim();
      var current = (titleEl.textContent || '').trim();
      if (docTitle && (current === 'HRPro' || current === '')) titleEl.textContent = docTitle;
    }

    // a11y labels for icon-only buttons
    $$('.header-actions .header-btn').forEach(function (b) {
      if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', b.title || 'Action');
    });
    var toggle = $('.sidebar-toggle');
    if (toggle && !toggle.getAttribute('aria-label')) {
      toggle.setAttribute('aria-label', 'Toggle navigation'); toggle.setAttribute('aria-expanded', 'false');
    }
  }

  /* ── Command palette ────────────────────────────────────────────────── */
  var cmdEl = null, cmdIndex = 0, cmdItems = [];

  function commandData() {
    var out = [];
    NAV.forEach(function (g) {
      g.items.forEach(function (it) {
        out.push({ label: it.label, icon: it.icon, href: it.href, group: g.title });
      });
    });
    EXTRA.forEach(function (it) { out.push(it); });
    out.push({ label: 'Toggle dark mode', icon: 'fa-circle-half-stroke', action: 'theme', group: 'Actions' });
    out.push({ label: 'Print this page', icon: 'fa-print', action: 'print', group: 'Actions' });
    out.push({ label: 'Reload data', icon: 'fa-rotate', action: 'reload', group: 'Actions' });
    out.push({ label: 'Log out', icon: 'fa-sign-out-alt', action: 'logout', group: 'Actions' });
    return out;
  }

  function buildCmd() {
    if (cmdEl) return cmdEl;
    cmdEl = document.createElement('div');
    cmdEl.className = 'ui-cmd';
    cmdEl.hidden = true;
    cmdEl.innerHTML =
      '<div class="ui-cmd-backdrop" data-cmd-close></div>' +
      '<div class="ui-cmd-box" role="dialog" aria-modal="true" aria-label="Search pages">' +
        '<div class="ui-cmd-input"><i class="fas fa-magnifying-glass"></i>' +
          '<input type="text" placeholder="Search pages and actions…" autocomplete="off" spellcheck="false" aria-label="Search">' +
          '<kbd>esc</kbd></div>' +
        '<div class="ui-cmd-list" role="listbox"></div>' +
        '<div class="ui-cmd-foot"><span><kbd>↑</kbd><kbd>↓</kbd> navigate</span><span><kbd>↵</kbd> open</span>' +
          '<span><kbd>⌘K</kbd> toggle</span></div>' +
      '</div>';
    document.body.appendChild(cmdEl);

    var input = $('input', cmdEl);
    input.addEventListener('input', function () { renderCmd(input.value); });
    cmdEl.addEventListener('click', function (e) {
      if (e.target.closest('[data-cmd-close]')) closeCmd();
    });
    cmdEl.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); moveCmd(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); moveCmd(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); runCmd(cmdItems[cmdIndex]); }
      else if (e.key === 'Escape') { closeCmd(); }
    });
    return cmdEl;
  }
  function renderCmd(q) {
    var list = $('.ui-cmd-list', cmdEl);
    var query = String(q || '').trim().toLowerCase();
    var data = commandData();
    if (query) {
      data = data.filter(function (d) {
        return (d.label + ' ' + (d.group || '') + ' ' + (d.href || '')).toLowerCase().indexOf(query) >= 0;
      });
    }
    cmdItems = data; cmdIndex = 0;
    if (!data.length) {
      list.innerHTML = '<div class="ui-cmd-empty">No match for “' + esc(q) + '”.</div>';
      return;
    }
    var html = '', lastGroup = '';
    data.forEach(function (d, i) {
      if (d.group !== lastGroup) { html += '<div class="ui-cmd-group">' + esc(d.group || '') + '</div>'; lastGroup = d.group; }
      html += '<button type="button" class="ui-cmd-item" role="option" data-i="' + i + '" aria-selected="' + (i === 0) + '">' +
        '<i class="fas ' + d.icon + '"></i><span>' + esc(d.label) + '</span>' +
        (d.href ? '<span class="hint">' + esc(d.href.replace('/.html', '').replace('.html', '')) + '</span>' : '') +
        '</button>';
    });
    list.innerHTML = html;
    $$('.ui-cmd-item', list).forEach(function (el) {
      el.addEventListener('click', function () { runCmd(cmdItems[Number(el.dataset.i)]); });
      el.addEventListener('mousemove', function () {
        cmdIndex = Number(el.dataset.i);
        $$('.ui-cmd-item', list).forEach(function (x, ix) { x.setAttribute('aria-selected', ix === cmdIndex ? 'true' : 'false'); });
      });
    });
  }
  function moveCmd(step) {
    if (!cmdItems.length) return;
    cmdIndex = (cmdIndex + step + cmdItems.length) % cmdItems.length;
    var list = $('.ui-cmd-list', cmdEl);
    $$('.ui-cmd-item', list).forEach(function (x, ix) { x.setAttribute('aria-selected', ix === cmdIndex ? 'true' : 'false'); });
    var active = $('.ui-cmd-item[aria-selected="true"]', list);
    if (active) active.scrollIntoView({ block: 'nearest' });
  }
  function runCmd(item) {
    if (!item) return;
    closeCmd();
    if (item.href) { window.location.href = item.href; return; }
    if (item.action === 'theme') toggleTheme();
    else if (item.action === 'print') window.print();
    else if (item.action === 'reload') window.location.reload();
    else if (item.action === 'logout') doLogout();
  }
  function openCmd() {
    buildCmd();
    cmdEl.hidden = false;
    renderCmd('');
    var input = $('input', cmdEl);
    input.value = '';
    setTimeout(function () { input.focus(); }, 30);
  }
  function closeCmd() { if (cmdEl) cmdEl.hidden = true; }

  /* ── Logout ─────────────────────────────────────────────────────────── */
  function doLogout() {
    if (typeof window.logout === 'function') { window.logout(); return; }
    ['token', 'user', 'emp_token', 'emp_user', 'intern_token', 'intern_user'].forEach(function (k) {
      try { localStorage.removeItem(k); } catch (e) {}
    });
    window.location.href = '/login.html';
  }

  /* ── Table toolkit: search, sort, CSV, count ────────────────────────── */
  function tableText(td) { return (td.innerText || td.textContent || '').replace(/\s+/g, ' ').trim(); }

  function enhanceTable(wrap) {
    if (wrap.dataset.uiTable) return;
    var table = wrap.querySelector('table');
    if (!table) return;
    wrap.dataset.uiTable = '1';
    wrap.classList.add('ui-table-wrap');
    var tbody = table.tBodies[0];
    if (!tbody) return;

    // tools live beside the scroll container, so they stay put while the
    // table scrolls sideways on a phone
    var tools;
    var shell = document.createElement('div');
    shell.className = 'ui-table-shell';
    wrap.parentNode.insertBefore(shell, wrap);
    shell.appendChild(tools = document.createElement('div'));
    shell.appendChild(wrap);
    tools.className = 'ui-table-tools';
    tools.innerHTML =
      '<div class="ui-table-search"><i class="fas fa-magnifying-glass"></i>' +
      '<input type="search" placeholder="Search this table…" aria-label="Search table"></div>' +
      '<span class="ui-table-count"></span>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-export title="Download as CSV">' +
      '<i class="fas fa-download"></i> CSV</button>';

    var input = tools.querySelector('input');
    var count = tools.querySelector('.ui-table-count');

    function rows() {
      return Array.prototype.slice.call(tbody.rows).filter(function (r) {
        return !r.dataset.uiEmpty && r.cells.length > 1 && !r.querySelector('.empty-state');
      });
    }
    function refreshCount(shown) {
      var total = rows().length;
      count.textContent = (typeof shown === 'number' && shown !== total)
        ? shown + ' of ' + total + ' rows'
        : total + (total === 1 ? ' row' : ' rows');
    }
    function filter() {
      var q = input.value.trim().toLowerCase();
      var shown = 0;
      rows().forEach(function (r) {
        var hit = !q || r.innerText.toLowerCase().indexOf(q) >= 0;
        r.style.display = hit ? '' : 'none';
        if (hit) shown++;
      });
      var empty = tbody.querySelector('[data-ui-empty]');
      if (!shown && !empty && rows().length) {
        empty = document.createElement('tr');
        empty.dataset.uiEmpty = '1';
        empty.innerHTML = '<td colspan="' + (table.tHead ? table.tHead.rows[0].cells.length : 4) +
          '" class="ui-table-empty">Nothing matches “' + esc(input.value) + '”.</td>';
        tbody.appendChild(empty);
      } else if (empty && shown) {
        empty.remove();
      }
      refreshCount(shown);
    }
    input.addEventListener('input', filter);

    // phone layout: turn rows into labelled cards when the table is wide
    function labelCells() {
      if (!table.tHead || !table.tBodies[0]) return;
      var heads = Array.prototype.map.call(table.tHead.rows[0].cells, tableText);
      Array.prototype.forEach.call(table.tBodies[0].rows, function (r) {
        Array.prototype.forEach.call(r.cells, function (c, i) {
          if (!c.dataset.label && heads[i]) c.dataset.label = heads[i];
        });
      });
    }
    function syncCardMode() {
      var cols = table.tHead ? table.tHead.rows[0].cells.length : 0;
      wrap.classList.toggle('table-card', cols >= 4);
      labelCells();
    }
    syncCardMode();

    // sortable headers
    if (table.tHead && table.tHead.rows.length) {
      Array.prototype.slice.call(table.tHead.rows[0].cells).forEach(function (th, idx) {
        if (th.dataset.noSort !== undefined) return;
        th.classList.add('ui-sortable');
        th.insertAdjacentHTML('beforeend', '<i class="fas fa-sort ui-sort-ico"></i>');
        th.addEventListener('click', function () { sortBy(idx, th); });
      });
    }
    function sortBy(idx, th) {
      var asc = !th.classList.contains('ui-sort-asc');
      Array.prototype.forEach.call(table.tHead.rows[0].cells, function (x) {
        x.classList.remove('ui-sort-asc', 'ui-sort-desc');
      });
      th.classList.add(asc ? 'ui-sort-asc' : 'ui-sort-desc');
      var list = rows();
      list.sort(function (a, b) {
        var av = tableText(a.cells[idx] || {}), bv = tableText(b.cells[idx] || {});
        var an = parseFloat(av.replace(/[^0-9.\-]/g, '')), bn = parseFloat(bv.replace(/[^0-9.\-]/g, ''));
        var numeric = !isNaN(an) && !isNaN(bn) && /[0-9]/.test(av) && /[0-9]/.test(bv);
        var r = numeric ? an - bn : av.localeCompare(bv, undefined, { sensitivity: 'base' });
        return asc ? r : -r;
      });
      list.forEach(function (r) { tbody.appendChild(r); });
      filter();
    }

    tools.querySelector('[data-export]').addEventListener('click', function () {
      var head = table.tHead ? Array.prototype.map.call(table.tHead.rows[0].cells, tableText) : [];
      var body = Array.prototype.filter.call(tbody.rows, function (r) {
        return !r.dataset.uiEmpty && r.style.display !== 'none';
      }).map(function (r) { return Array.prototype.map.call(r.cells, tableText); });
      var name = (document.title || 'export').replace(/\s*[-–|].*$/, '').trim() || 'export';
      exportCsv(name.toLowerCase().replace(/\s+/g, '-') + '-' + new Date().toISOString().slice(0, 10) + '.csv',
        [head].concat(body));
    });

    // keep the counter honest when the page re-renders the rows
    new MutationObserver(function () { syncCardMode(); filter(); }).observe(tbody, { childList: true });
    refreshCount();
  }

  function exportCsv(filename, matrix) {
    var csv = matrix.map(function (row) {
      return row.map(function (cell) {
        var s = String(cell == null ? '' : cell).replace(/"/g, '""');
        return /[",\n]/.test(s) ? '"' + s + '"' : s;
      }).join(',');
    }).join('\r\n');
    var blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1500);
    toast('Downloaded ' + filename, 'info', 2200);
  }

  function enhanceAllTables() {
    $$('.table-wrapper').forEach(enhanceTable);
    $$('table').forEach(function (t) {
      if (!t.closest('.table-wrapper') && t.rows.length > 1 && t.parentNode) {
        var wrap = document.createElement('div');
        wrap.className = 'table-wrapper';
        t.parentNode.insertBefore(wrap, t);
        wrap.appendChild(t);
        enhanceTable(wrap);
      }
    });
  }

  /* ── KPI count-up ───────────────────────────────────────────────────── */
  function countUp() {
    $$('.stat-value, .ui-kpi-val').forEach(function (el) {
      if (el.dataset.counted) return;
      var raw = (el.textContent || '').trim();
      var m = raw.match(/^([^0-9\-]*)(-?[\d,]+(?:\.\d+)?)(.*)$/);
      if (!m) return;
      var target = parseFloat(m[2].replace(/,/g, ''));
      if (!isFinite(target) || target === 0) return;
      el.dataset.counted = '1';
      var prefix = m[1], suffix = m[3], decimals = (m[2].split('.')[1] || '').length;
      var start = performance.now(), dur = 650;
      function frame(now) {
        var p = Math.min(1, (now - start) / dur);
        var eased = 1 - Math.pow(1 - p, 3);
        var val = target * eased;
        el.textContent = prefix + val.toLocaleString(undefined, {
          minimumFractionDigits: decimals, maximumFractionDigits: decimals
        }) + suffix;
        if (p < 1) requestAnimationFrame(frame);
        else el.textContent = raw;
      }
      requestAnimationFrame(frame);
    });
  }

  /* ── Load progress bar ──────────────────────────────────────────────── */
  function progressBar() {
    var bar = document.createElement('div');
    bar.className = 'ui-progress';
    bar.innerHTML = '<i></i>';
    document.body.appendChild(bar);
    var fill = bar.firstChild;
    requestAnimationFrame(function () { fill.style.width = '62%'; });
    var done = function () {
      fill.style.width = '100%';
      bar.classList.add('done');
      setTimeout(function () { bar.remove(); }, 600);
    };
    if (document.readyState === 'complete') setTimeout(done, 250);
    else window.addEventListener('load', function () { setTimeout(done, 200); });
    setTimeout(done, 6000);
  }

  /* ── Back to top ────────────────────────────────────────────────────── */
  function backToTop() {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ui-top';
    btn.setAttribute('aria-label', 'Back to top');
    btn.innerHTML = '<i class="fas fa-arrow-up"></i>';
    document.body.appendChild(btn);
    btn.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
    window.addEventListener('scroll', function () {
      btn.classList.toggle('show', window.scrollY > 460);
    }, { passive: true });
  }

  /* ── Mobile drawer helpers ──────────────────────────────────────────── */
  function ensureDrawerParts() {
    var sb = $('#sidebar');
    if (!sb) return;
    if (!$('.sidebar-overlay')) {
      var ov = document.createElement('div');
      ov.className = 'sidebar-overlay';
      ov.addEventListener('click', closeSidebar);
      document.body.appendChild(ov);
    }
    if (!$('.sidebar-close')) {
      var logo = $('.sidebar-logo', sb);
      if (logo) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sidebar-close';
        btn.setAttribute('aria-label', 'Close navigation');
        btn.innerHTML = '<i class="fas fa-xmark"></i>';
        btn.addEventListener('click', closeSidebar);
        logo.appendChild(btn);
      }
    }
  }

  function drawerBehaviour() {
    document.addEventListener('click', function (e) {
      if (document.body.classList.contains('sidebar-open') &&
          !e.target.closest('#sidebar') && !e.target.closest('.sidebar-toggle')) {
        closeSidebar();
      }
      if (e.target.closest('.sidebar-toggle')) {
        var toggle = e.target.closest('.sidebar-toggle');
        setTimeout(function () {
          toggle.setAttribute('aria-expanded',
            document.body.classList.contains('sidebar-open') ? 'true' : 'false');
        }, 0);
      }
    });
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeSidebar(); closeUserMenu(); }
      var typing = /^(input|textarea|select)$/i.test((e.target.tagName || '')) || e.target.isContentEditable;
      if (((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) || (e.altKey && (e.key === 'k' || e.key === 'K'))) {
        e.preventDefault(); openCmd(); return;
      }
      if (e.key === '/' && !typing) { e.preventDefault(); openCmd(); }
    });
  }

  function closeUserMenu() {
    var menu = $('.ui-user-menu .ui-menu');
    var btn = $('[data-user-menu]');
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }
  function userMenuBehaviour() {
    document.addEventListener('click', function (e) {
      var trigger = e.target.closest('[data-user-menu]');
      var menu = $('.ui-user-menu .ui-menu');
      if (trigger && menu) {
        e.preventDefault();
        var open = menu.hidden;
        menu.hidden = !open;
        trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
        return;
      }
      if (!e.target.closest('.ui-user-menu')) closeUserMenu();
    });
  }

  /* ── Action wiring ──────────────────────────────────────────────────── */
  function wireActions() {
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-theme-toggle]')) { e.preventDefault(); toggleTheme(); return; }
      if (e.target.closest('[data-cmd-open]')) { e.preventDefault(); openCmd(); return; }
      if (e.target.closest('[data-ui-logout]')) { e.preventDefault(); doLogout(); return; }
    });
  }

  /* ── Page polish ────────────────────────────────────────────────────── */
  function polish() {
    // meta tags
    if (!$('meta[name="theme-color"]')) {
      var meta = document.createElement('meta');
      meta.name = 'theme-color';
      meta.content = document.documentElement.getAttribute('data-theme') === 'dark' ? '#0a0c18' : '#f3f4fa';
      document.head.appendChild(meta);
    }
    if (!$('link[rel="icon"]')) {
      var icon = document.createElement('link');
      icon.rel = 'icon';
      icon.href = 'data:image/svg+xml,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#5b5bd6"/>' +
        '<text x="32" y="43" font-family="Segoe UI,Arial" font-size="30" font-weight="700" fill="white" text-anchor="middle">H</text></svg>');
      document.head.appendChild(icon);
    }
    // skip link
    if (!$('.ui-skip') && $('.main-content')) {
      var skip = document.createElement('a');
      skip.className = 'ui-skip';
      skip.href = '#pageContent';
      skip.textContent = 'Skip to main content';
      document.body.insertBefore(skip, document.body.firstChild);
      var target = $('.page-content');
      if (target && !target.id) target.id = 'pageContent';
      else if (target && target.id !== 'pageContent') target.id = 'pageContent';
    }
    // preload Inter (fancy typography that degrades gracefully offline)
    if (!$('link[data-inter]')) {
      var pre = document.createElement('link');
      pre.rel = 'preconnect'; pre.href = 'https://fonts.gstatic.com'; pre.crossOrigin = '';
      document.head.appendChild(pre);
      var font = document.createElement('link');
      font.rel = 'stylesheet';
      font.dataset.inter = '1';
      font.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap';
      document.head.appendChild(font);
    }
    // aria for icon-only buttons everywhere
    $$('button').forEach(function (b) {
      if (!b.getAttribute('aria-label') && b.title && !b.textContent.trim()) b.setAttribute('aria-label', b.title);
    });
  }

  /* ── Global error surface (never silent failures) ───────────────────── */
  var lastErrorAt = 0;
  function surfaceErrors() {
    window.addEventListener('unhandledrejection', function (e) {
      var raw = e && e.reason && (e.reason.message || e.reason.detail) || '';
      if (!raw) return;
      if (Date.now() - lastErrorAt < 4000) return;
      lastErrorAt = Date.now();
      // never put a stack-trace style message in front of a user
      var technical = /is not a function|undefined|null|Cannot read|JSON|Unexpected token|of null|__|stack/i.test(raw);
      var friendly = technical
        ? 'Something went wrong while loading this section. Refresh the page to try again.'
        : String(raw).slice(0, 180);
      toast(friendly, 'error', 4200);
      try { console.warn('[HRPro UI]', raw); } catch (err) {}
    });
  }

  /* ── Public helpers for the new pages ───────────────────────────────── */
  window.HRUI = {
    esc: esc, toast: toast, initials: initials, colorClass: colorClass,
    openSidebar: openSidebar, closeSidebar: closeSidebar,
    exportCsv: exportCsv, toggleTheme: toggleTheme,
    applyTheme: applyTheme, openCmd: openCmd
  };

  /* ── Boot ───────────────────────────────────────────────────────────── */
  function boot() {
    applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
    renderNav();
    ensureDrawerParts();
    renderHeader();
    drawerBehaviour();
    userMenuBehaviour();
    wireActions();
    polish();
    progressBar();
    backToTop();
    enhanceAllTables();
    countUp();
    surfaceErrors();

    // pages re-render their tables and counters after fetching — keep the
    // toolkit attached and the numbers animated without page changes.
    var pending = null;
    new MutationObserver(function (muts) {
      var worth = muts.some(function (m) {
        return m.target && (m.target.closest && (m.target.closest('.table-wrapper') || m.target.closest('.stats-grid'))) ||
          Array.prototype.some.call(m.addedNodes || [], function (n) {
            return n.nodeType === 1 && (n.matches('.table-wrapper, .stats-grid') || n.querySelector('.table-wrapper, .stats-grid'));
          });
      });
      if (!worth) return;
      clearTimeout(pending);
      pending = setTimeout(function () { enhanceAllTables(); countUp(); }, 220);
    }).observe(document.body, { childList: true, subtree: true });

    window.addEventListener('hashchange', function () { renderNav(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

/* ════════════════════════════════════════════════════════════════════════════
   Charts & data helpers — used by the new Attendance / Reports / Calendar
   pages. Colours follow the active theme, so dark mode stays readable.
   ════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var U = window.HRUI = window.HRUI || {};

  function cssVar(name, fallback) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }
  function themeColors() {
    return {
      brand: '#6d5ef0',
      brand2: '#a855f7',
      grid: cssVar('--line', '#e6e8f4'),
      text: cssVar('--muted', '#6a7192'),
      ink: cssVar('--ink', '#12162e'),
      surface: cssVar('--surface', '#fff')
    };
  }
  function fit(canvas, height) {
    var dpr = window.devicePixelRatio || 1;
    var w = canvas.clientWidth || canvas.parentNode.clientWidth || 320;
    var h = height || canvas.clientHeight || 200;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.height = h + 'px';
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, w: w, h: h };
  }

  /* Vertical bars with rounded tops and value labels */
  U.barChart = function (canvas, labels, values, opts) {
    if (!canvas) return;
    opts = opts || {};
    var c = themeColors();
    var box = fit(canvas, opts.height || 210);
    var ctx = box.ctx, W = box.w, H = box.h;
    ctx.clearRect(0, 0, W, H);
    var max = Math.max.apply(null, values.concat([1]));
    function compact(n) {
      var v = Number(n) || 0;
      if (Math.abs(v) >= 1000000) return (v / 1000000).toFixed(v % 1000000 === 0 ? 1 : 2).replace(/\.0$/, '') + 'M';
      if (Math.abs(v) >= 10000) return Math.round(v / 1000) + 'k';
      return String(Math.round(v * 100) / 100);
    }
    ctx.font = '10px Inter, system-ui';
    var axisW = 0;
    for (var gi = 0; gi <= 4; gi++) axisW = Math.max(axisW, ctx.measureText(compact(max - (max / 4) * gi)).width);
    var padL = Math.ceil(axisW) + 12, padR = 8, padT = 18, padB = 26;
    var plotW = Math.max(10, W - padL - padR), plotH = Math.max(10, H - padT - padB);

    ctx.strokeStyle = c.grid; ctx.lineWidth = 1; ctx.fillStyle = c.text;
    for (var g = 0; g <= 4; g++) {
      var y = padT + (plotH / 4) * g;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillText(compact(max - (max / 4) * g), padL - 6, y + 3);
    }
    var slot = plotW / values.length;
    var barW = Math.max(6, Math.min(46, slot * 0.52));
    values.forEach(function (v, i) {
      var h = (v / max) * plotH;
      var x = padL + slot * i + (slot - barW) / 2;
      var y = padT + plotH - h;
      var grad = ctx.createLinearGradient(0, y, 0, padT + plotH);
      grad.addColorStop(0, c.brand2); grad.addColorStop(1, c.brand);
      ctx.fillStyle = grad;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, barW, Math.max(2, h), [6, 6, 2, 2]);
      else ctx.rect(x, y, barW, Math.max(2, h));
      ctx.fill();
      ctx.fillStyle = c.ink; ctx.font = '700 10.5px Inter, system-ui'; ctx.textAlign = 'center';
      if (v > 0) ctx.fillText(compact(v), x + barW / 2, y - 5);
      ctx.fillStyle = c.text; ctx.font = '10px Inter, system-ui';
      ctx.fillText(String(labels[i] || ''), x + barW / 2, H - 8);
    });
  };

  /* Donut with centre total */
  U.donutChart = function (canvas, segments, opts) {
    if (!canvas) return;
    opts = opts || {};
    var c = themeColors();
    var box = fit(canvas, opts.height || 210);
    var ctx = box.ctx, W = box.w, H = box.h;
    ctx.clearRect(0, 0, W, H);
    var total = segments.reduce(function (a, s) { return a + (Number(s.value) || 0); }, 0);
    var cx = W / 2, cy = H / 2, r = Math.min(W, H) / 2 - 6, inner = r * 0.64;
    if (!total) {
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = c.grid; ctx.fill();
    } else {
      var angle = -Math.PI / 2;
      segments.forEach(function (s) {
        var slice = (Number(s.value) || 0) / total * Math.PI * 2;
        if (slice <= 0) return;
        ctx.beginPath(); ctx.arc(cx, cy, r, angle, angle + slice); ctx.arc(cx, cy, inner, angle + slice, angle, true);
        ctx.closePath(); ctx.fillStyle = s.color; ctx.fill();
        angle += slice;
      });
    }
    ctx.beginPath(); ctx.arc(cx, cy, inner - 1, 0, Math.PI * 2); ctx.fillStyle = c.surface; ctx.fill();
    ctx.fillStyle = c.ink; ctx.textAlign = 'center'; ctx.font = '800 19px Inter, system-ui';
    ctx.fillText(opts.centerLabel != null ? String(opts.centerLabel) : String(total), cx, cy + 2);
    ctx.fillStyle = c.text; ctx.font = '10.5px Inter, system-ui';
    ctx.fillText(opts.centerCaption || 'total', cx, cy + 17);
  };

  /* Tiny sparkline for KPI tiles */
  U.spark = function (canvas, values, color) {
    if (!canvas || !values || values.length < 2) return;
    var box = fit(canvas, 34);
    var ctx = box.ctx, W = box.w, H = box.h;
    ctx.clearRect(0, 0, W, H);
    var max = Math.max.apply(null, values), min = Math.min.apply(null, values);
    var span = max - min || 1;
    var pts = values.map(function (v, i) {
      return [8 + (W - 16) * (i / (values.length - 1)), H - 5 - ((v - min) / span) * (H - 12)];
    });
    var grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, (color || '#6d5ef0') + '44'); grad.addColorStop(1, (color || '#6d5ef0') + '00');
    ctx.beginPath(); ctx.moveTo(pts[0][0], H);
    pts.forEach(function (p) { ctx.lineTo(p[0], p[1]); });
    ctx.lineTo(pts[pts.length - 1][0], H); ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
    ctx.beginPath(); pts.forEach(function (p, i) { i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); });
    ctx.strokeStyle = color || '#6d5ef0'; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke();
  };

  /* API wrapper: token, JSON, friendly errors, 401 → login */
  U.api = async function (path, opts) {
    opts = opts || {};
    var token = localStorage.getItem('token') || localStorage.getItem('emp_token') || localStorage.getItem('intern_token');
    var base = window.BACKEND_URL || 'https://hrhiringpro-hrpro.hf.space';
    var headers = Object.assign({ Authorization: 'Bearer ' + token }, opts.headers || {});
    var body = opts.body;
    if (body && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    var res = await fetch(base + path, { method: opts.method || 'GET', headers: headers, body: body });
    var data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (res.status === 401) {
      localStorage.removeItem('token'); localStorage.removeItem('user');
      window.location.href = '/login.html';
      throw new Error('Session expired');
    }
    if (!res.ok) throw new Error((data && (data.detail || data.message)) || ('Request failed (' + res.status + ')'));
    return data;
  };

  U.money = function (n, currency) {
    var v = Number(n || 0);
    try {
      return v.toLocaleString(undefined, { style: 'currency', currency: currency || 'PKR', maximumFractionDigits: 0 });
    } catch (e) { return (currency || 'PKR') + ' ' + v.toLocaleString(); }
  };
  U.num = function (n, dec) {
    var v = Number(n || 0);
    return v.toLocaleString(undefined, { minimumFractionDigits: dec || 0, maximumFractionDigits: dec || 0 });
  };
  U.monthName = function (ym) {
    var parts = String(ym || '').split('-');
    if (parts.length < 2) return ym || '';
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
    return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  };
  U.shortMonth = function (ym) {
    var parts = String(ym || '').split('-');
    if (parts.length < 2) return ym || '';
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
    return d.toLocaleDateString(undefined, { month: 'short' });
  };
  U.todayKey = function () {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  };
  U.secToClock = function (s) {
    s = Math.max(0, Math.floor(Number(s) || 0));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h + 'h ' + String(m).padStart(2, '0') + 'm';
  };
  U.debounce = function (fn, ms) {
    var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms || 250); };
  };
  U.qs = function (k) { return new URLSearchParams(location.search).get(k); };
})();
