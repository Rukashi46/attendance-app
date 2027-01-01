/* ---------------------------------------------------------------------
 * Pure view-template functions. Each takes plain data and returns an
 * HTML string. All interactivity happens via data-action attributes
 * handled by the delegated click/change listeners in app.js.
 * ------------------------------------------------------------------- */
const Render = (() => {

  const DAY_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function initials(name) {
    const parts = esc(name).trim().split(/\s+/);
    return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase();
  }
  function avatarLabel(rollNo, name) {
    const r = String(rollNo ?? '').trim();
    if (!r) return initials(name || 'Student');
    return esc(r.length <= 4 ? r : r.slice(-2));
  }
  function fmtDate(iso) {
    if (!iso) return '';
    const d = new Date(iso + 'T00:00:00');
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function fmtDateShort(iso) {
    const d = new Date(iso + 'T00:00:00');
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }
  function fmtMonth(ym) {
    if (!ym) return '';
    const parts = ym.split('-');
    if (parts.length < 2) return ym;
    const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, 1);
    return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }
  function fmtMonthShort(ym) {
    if (!ym) return '';
    const parts = ym.split('-');
    if (parts.length < 2) return ym;
    const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, 1);
    return d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  }
  function dayNameOf(iso) {
    const d = new Date(iso + 'T00:00:00');
    return DAY_NAMES[d.getDay()];
  }
  function pctStr(p) { return p === null || p === undefined ? '—' : p.toFixed(1) + '%'; }
  // Color tiers are relative to the configured attendance target, not a
  // hardcoded 75/65 — e.g. if target is 80%, "warn" starts at 70%, not 65%.
  function pctClass(p, target = 75) {
    if (p === null || p === undefined) return '';
    if (p >= target) return '';
    if (p >= target - 10) return 'warn';
    return 'bad';
  }
  function pctColor(p, target = 75) {
    const cls = pctClass(p, target);
    return cls === 'bad' ? 'var(--absent)' : cls === 'warn' ? 'var(--warn)' : 'var(--present)';
  }
  function barRow(label, p, target = 75) {
    const cls = pctClass(p, target);
    return `<div class="row between small" style="margin-bottom:6px">
      <span>${esc(label)}</span><span class="muted">${pctStr(p)}</span>
    </div>
    <div class="bar-track" style="margin-bottom:12px">
      <div class="bar-fill ${cls}" style="width:${p===null?0:Math.min(100,p)}%"></div>
    </div>`;
  }
  // ONE unambiguous can-miss indicator per subject. Quota-aware when a
  // semester quota is configured; otherwise says so plainly and fabricates
  // nothing. Never shown alongside the quota-free `margin()` figure.
  function subjectMarginChip(v) {
    if (!v || !v.allocated) {
      return `<span class="chip-margin neutral">Semester quota not set</span>`;
    }
    const sm = v.semesterMargin;
    if (!sm) return `<span class="chip-margin neutral">Semester quota not set</span>`;
    const cls = sm.possible === false ? 'need' : 'safe';
    return `<span class="chip-margin ${cls}">${esc(sm.text)}</span>`;
  }

  const appLogoSvg = `<svg width="26" height="26" viewBox="0 0 100 100" style="vertical-align:middle;margin-right:9px;border-radius:7px;flex-shrink:0"><rect width="100" height="100" rx="24" fill="#141420" stroke="rgba(139,92,246,0.45)" stroke-width="4"/><path d="M28 54 l16 16 l30 -38" stroke="url(#logoGrad)" stroke-width="12" fill="none" stroke-linecap="round" stroke-linejoin="round"/><defs><linearGradient id="logoGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#8b5cf6"/><stop offset="100%" stop-color="#22d3ee"/></linearGradient></defs></svg>`;

  function uiIcon(name) {
    const icons = {
      back: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
      plus: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
      search: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
      calendar: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
      chart: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 3v18h18"/><path d="M7 14l4-4 4 3 5-6"/></svg>',
      alert: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>',
      upload: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
      shield: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
      settings: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
      chevron: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 18l6-6-6-6"/></svg>',
      sun: '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
      sunset: '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 10V2M4.93 10.93l1.41 1.41M2 18h2M20 18h2M19.07 10.93l-1.41 1.41M22 22H2M16 18a4 4 0 0 0-8 0"/></svg>',
      sparkles: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3z"/><path d="M5 3v4M3 5h4M19 17v4M17 19h4"/></svg>',
      camera: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>',
      zap: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
      layers: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
      clock: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>',
    };
    return icons[name] || '';
  }

  function progressRing(pct, target = 75, size = 68) {
    const val = pct === null || pct === undefined ? 0 : Math.max(0, Math.min(100, pct));
    const r = (size - 8) / 2;
    const c = 2 * Math.PI * r;
    const offset = c - (val / 100) * c;
    const color = pct === null || pct === undefined ? 'var(--muted)' : pctColor(pct, target);
    return `
    <div class="progress-ring-wrap" style="width:${size}px;height:${size}px">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="transform:rotate(-90deg)">
        <circle cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="var(--card-border)" stroke-width="6"/>
        <circle cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="${color}" stroke-width="6"
          stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"/>
      </svg>
    </div>`;
  }

  function topbar(title, opts = {}) {
    return `<div class="topbar">
      ${opts.back ? `<button class="icon-btn" data-action="back" aria-label="Back">${uiIcon('back')}</button>` : ''}
      <h1 style="display:flex;align-items:center">${opts.logo ? appLogoSvg : ''}<span>${esc(title)}</span></h1>
      ${opts.right || ''}
    </div>`;
  }

  function navIcon(name) {
    const icons = {
      dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
      students: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="8" r="2.6"/><path d="M15.5 14c2.7.3 4.7 2.6 4.7 6"/></svg>',
      mark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6 9 17l-5-5"/></svg>',
      reports: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="M7 14l4-4 4 3 5-6"/></svg>',
      subjects: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
      more: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>',
    };
    return icons[name] || '';
  }

  function bottomNav(active) {
    const items = [
      ['dashboard', '#/dashboard', 'Home'],
      ['students', '#/students', 'Students'],
      ['mark', '#/mark', 'Mark'],
      ['reports', '#/reports', 'Reports'],
      ['more', '#/more', 'More'],
    ];
    return items.map(([key, href, label]) =>
      `<a href="${href}" class="${active === key ? 'active' : ''}">${navIcon(key)}<span>${label}</span></a>`
    ).join('');
  }

  // ---------------- Dashboard ----------------
  function dashboard(d) {
    const morningCount = d.todayClasses.filter(c => c.period <= 4).length;
    const afternoonCount = d.todayClasses.filter(c => c.period > 4).length;
    return `
    ${topbar('CR Attendance', { logo: true, right: `<a href="#/semesters" class="icon-btn" style="text-decoration:none;font-size:12px">${esc(d.activeSemesterName || 'Semester 1')} &#9662;</a>` })}
    <div class="content">
      <button class="sync-line" data-action="sync-status" id="sync-status-text">Checking sync…</button>
      <div class="card glow">
        <div class="row between" style="align-items:center">
          <div class="row" style="gap:14px">
            ${progressRing(d.overallPct, d.threshold, 64)}
            <div>
              <div class="stat-label">Overall Class Attendance</div>
              <div class="stat-num">${pctStr(d.overallPct)}</div>
            </div>
          </div>
          ${d.currentMonthPct !== undefined && d.currentMonthPct !== null ? `
          <div style="text-align:right">
            <div class="stat-label">${esc(d.currentMonthShort || 'This Month')}</div>
            <div class="stat-num" style="font-size:21px;color:${pctColor(d.currentMonthPct, d.threshold)}">${pctStr(d.currentMonthPct)}</div>
            <a href="#/monthly" class="sub" style="text-decoration:none;color:var(--accent2);font-weight:600;display:inline-block;margin-top:3px">Monthly &rarr;</a>
          </div>` : ''}
        </div>
      </div>
      <div class="grid-3">
        <div class="kpi-tile"><div class="stat-num" style="font-size:24px">${d.totalStudents}</div><div class="stat-label">Students</div></div>
        <div class="kpi-tile"><div class="stat-num" style="color:var(--present);font-size:24px">${d.presentToday}</div><div class="stat-label">Present today</div></div>
        <div class="kpi-tile"><div class="stat-num" style="color:var(--absent);font-size:24px">${d.absentToday}</div><div class="stat-label">Absent today</div></div>
      </div>

      <div class="section-title">
        <span>Today &middot; ${esc(d.todayDayName)}</span>
        <a href="#/timetable" style="text-decoration:none;color:var(--accent);font-size:11.5px;text-transform:none;letter-spacing:0">Edit Timetable &rarr;</a>
      </div>
      ${(() => {
        const ev = d.todayEvent;
        const isNoClass = ev && typeof Norm !== 'undefined' && Norm.isNoClassDay(ev.type);
        if (isNoClass) {
          const meta = Norm.getCalendarTypeMeta(ev.type);
          return `
          <div class="card glow" style="border-left:4px solid ${meta.color};margin-bottom:12px">
            <div class="row between" style="align-items:flex-start">
              <div>
                <span class="badge" style="background:${meta.color}22;color:${meta.color};font-size:12px;margin-bottom:6px">
                  ${meta.emoji} ${meta.label}
                </span>
                <div class="name" style="font-size:17px">${esc(ev.reason || meta.label)}</div>
                <div class="sub" style="margin-top:4px">
                  ${ev.type === 'INTERNAL_EXAM'
                    ? 'Internal examination conducted today. Normal subject teaching attendance is not required.'
                    : 'Declared holiday / no-class day. Classes are suspended and not counted in attendance totals.'}
                </div>
              </div>
            </div>
            <div style="margin-top:12px">
              <a href="#/calendar/${d.todayIso}" class="btn sm" style="text-decoration:none;display:inline-block">Academic Calendar &rarr;</a>
            </div>
          </div>`;
        }
        return `
        <div class="row" style="margin-bottom:10px;gap:8px">
          <button class="btn sm" data-action="go-mark-session" data-date="${d.todayIso}" data-session="morning" style="flex:1">
            ${uiIcon('sun')} <span>Morning (${morningCount})</span>
          </button>
          <button class="btn sm" data-action="go-mark-session" data-date="${d.todayIso}" data-session="afternoon" style="flex:1">
            ${uiIcon('sunset')} <span>Afternoon (${afternoonCount})</span>
          </button>
        </div>

        <div class="card">
          ${d.todayClasses.length === 0 ? `<div class="empty small">No classes scheduled today.</div>` :
            d.todayClasses.map(c => `
            <div class="list-item">
              <div class="avatar">P${c.period}</div>
              <div style="flex:1">
                <div class="name">${esc(c.subjectName)}</div>
                <div class="sub">${esc(c.time || '')}</div>
              </div>
              ${c.done
                ? `<div class="row" style="gap:6px">
                     <span class="badge present">Done · ${c.present}/${c.present + c.absent}</span>
                     <button class="btn sm" data-action="go-mark-period" data-date="${d.todayIso}" data-period="${c.period}" data-code="${esc(c.code)}">Edit</button>
                   </div>`
                : `<button class="btn sm primary" data-action="go-mark-period" data-date="${d.todayIso}" data-period="${c.period}" data-code="${esc(c.code)}">Mark</button>`}
            </div>`).join('')}
        </div>`;
      })()}

      <div class="section-title">Attention needed</div>
      <div class="card">
        ${d.lowCount === 0 ? `<div class="empty small">No students below ${d.threshold}% right now.</div>` :
          `<div class="row between"><span>${d.lowCount} student(s) below ${d.threshold}%</span>
           <a href="#/low-attendance" class="btn sm">View</a></div>`}
      </div>

    </div>`;
  }

  // ---------------- Join ----------------
  function join() {
    return `
    ${topbar('CR Attendance', { logo: true })}
    <div class="content">
      <div class="card">
        <h2 style="margin:0 0 4px;font-size:20px">Join your class</h2>
        <p class="muted small" style="margin:0 0 12px">Ask your class representative for the Room Key.</p>
        <label for="sync-key">Room Key</label>
        <input id="sync-key" autocomplete="off" autocapitalize="off" spellcheck="false" />
        <button class="btn primary block" style="margin-top:14px" data-action="join-class">Join class</button>
      </div>
      <div class="section-title">Class representative</div>
      <div class="card">
        <p class="muted small" style="margin:0 0 12px">Setting up a new class? Import your register, then create a Room Key in Settings.</p>
        <a href="#/import" class="btn block">Import Excel register</a>
        <a href="#/students/new" class="btn block" style="margin-top:8px">Add students by hand</a>
      </div>
    </div>`;
  }

  // ---------------- Students ----------------
  function studentsList(d) {
    const sortLabels = { roll: 'Roll No', name: 'Name', low: 'Lowest %', high: 'Highest %' };
    const sortLabel = sortLabels[d.sort] || 'Roll No';
    return `
    ${topbar('Students', { right: `<button class="icon-btn" data-action="open-sort" title="Tap to toggle sort">Sort: ${sortLabel}</button>` })}
    <div class="content">
      <div class="search-wrap">
        ${uiIcon('search')}
        <input id="student-search" placeholder="Search name, roll or register no." value="${esc(d.query||'')}" />
      </div>
      <div class="tabbar" style="margin-top:10px;margin-bottom:6px">
        <span class="chip ${(!d.sort || d.sort==='roll')?'active':''}" data-action="set-student-sort" data-sort="roll">Attendance Order (Roll #)</span>
        <span class="chip ${d.sort==='name'?'active':''}" data-action="set-student-sort" data-sort="name">Name</span>
        <span class="chip ${d.sort==='low'?'active':''}" data-action="set-student-sort" data-sort="low">Lowest %</span>
        <span class="chip ${d.sort==='high'?'active':''}" data-action="set-student-sort" data-sort="high">Highest %</span>
      </div>
      <div style="margin-top:8px" class="card">
        ${d.students.length === 0 ? `<div class="empty">No students found.</div>` :
        d.students.map(s => `
        <a href="#/students/${s.id}" class="list-item" style="text-decoration:none;color:inherit">
          <div class="avatar" style="font-weight:700">${avatarLabel(s.rollNo, s.name)}</div>
          <div style="flex:1">
            <div class="name">${esc(s.name)}</div>
            <div class="sub">Roll #${esc(s.rollNo||'—')}${s.regNo ? ' · ' + esc(s.regNo) : ''}</div>
          </div>
          <div style="text-align:right">
            <div class="name" style="color:${s.pct===null?'var(--text-dim)':pctColor(s.pct, d.threshold)}">${pctStr(s.pct)}</div>
          </div>
        </a>`).join('')}
      </div>
    </div>
    <button class="fab" data-action="add-student">+</button>`;
  }

  function marginBadge(m) {
    if (!m || m.type === 'none') return `<span class="chip-margin neutral">—</span>`;
    if (m.type === 'safe') {
      return `<span class="chip-margin safe" title="Can miss classes safely">${m.count > 0 ? `+${m.count} can miss` : 'On edge (0)'}</span>`;
    }
    return `<span class="chip-margin need" title="Classes needed to reach target">-${m.count} need to attend</span>`;
  }

  function studentDetail(d) {
    const s = d.student;
    const subEntries = Object.entries(d.stats.subjects || {}).sort((a,b)=>a[0].localeCompare(b[0]));
    const log = d.absenceLog || { totalAbsentPeriods: 0, totalAbsentDays: 0, fullDaysCount: 0, halfDaysCount: 0, partialDaysCount: 0, absentDates: [], byMonth: [], bySubject: [] };
    const monthFilter = d.absenceMonthFilter || 'all';
    const activeTab = d.activeTab || 'all';
    const filteredAbsentDates = monthFilter === 'all'
      ? log.absentDates
      : log.absentDates.filter(day => day.monthKey === monthFilter);

    return `
    ${topbar(s.name, { back: true, right: `<button class="icon-btn" data-action="edit-student" data-id="${s.id}">Edit</button>` })}
    <div class="content">
      <div class="card glow">
        <div class="row between">
          <div>
            <div class="stat-label">Overall attendance</div>
            <div class="stat-num">${pctStr(d.stats.pct)}</div>
          </div>
          <div style="text-align:right">
            ${marginBadge(d.stats.margin)}
            <div class="sub" style="margin-top:4px">Target: ${d.threshold || 75}%</div>
          </div>
        </div>
        <div class="grid-3" style="margin-top:14px">
          <div><div class="stat-num" style="font-size:20px">${d.stats.total}</div><div class="stat-label">Total Periods</div></div>
          <div><div class="stat-num" style="font-size:20px;color:var(--present)">${d.stats.present}</div><div class="stat-label">Present</div></div>
          <div><div class="stat-num" style="font-size:20px;color:var(--absent)">${d.stats.absent}</div><div class="stat-label">Absent</div></div>
        </div>
        <div class="row between" style="margin-top:10px">
          <span class="small muted">Roll ${esc(s.rollNo||'—')} ${s.regNo ? '· Reg. ' + esc(s.regNo) : ''}</span>
        </div>
        <div class="btn-row" style="margin-top:12px">
          <button class="btn primary block" data-action="export-student-card" data-id="${s.id}">Export Card (PNG)</button>
          ${log.totalAbsentPeriods > 0 ? `
          <button class="btn block" data-action="copy-student-absence-notice" data-id="${s.id}">📋 Copy Absences</button>
          ` : ''}
        </div>
      </div>

      <!-- Navigation & Collapse Filter Bar -->
      <div class="tabbar" style="margin-top:14px;margin-bottom:12px;overflow-x:auto">
        <button class="chip ${activeTab === 'all' ? 'active' : ''}" data-action="switch-student-tab" data-tab="all" data-id="${s.id}" style="font-weight:600">
          📑 All Sections
        </button>
        <button class="chip ${activeTab === 'absentees' ? 'active' : ''}" data-action="switch-student-tab" data-tab="absentees" data-id="${s.id}" style="font-weight:600">
          🚨 Absentee Log (${log.totalAbsentDays}d)
        </button>
        <button class="chip ${activeTab === 'monthly' ? 'active' : ''}" data-action="switch-student-tab" data-tab="monthly" data-id="${s.id}" style="font-weight:600">
          📅 Monthly Stats (${d.monthlyStats ? d.monthlyStats.length : 0}m)
        </button>
        <button class="chip ${activeTab === 'subjects' ? 'active' : ''}" data-action="switch-student-tab" data-tab="subjects" data-id="${s.id}" style="font-weight:600">
          📚 Subjects (${subEntries.length})
        </button>
      </div>

      <!-- Section 1: Collapsible Absentee Log -->
      ${(activeTab === 'all' || activeTab === 'absentees') ? `
      <details class="collapse-card" id="student-section-absentees" open>
        <summary class="collapse-header">
          <div style="display:flex;align-items:center;gap:8px">
            <span style="font-size:16px">🚨</span>
            <span>Absentee Log &amp; Missed Classes</span>
            ${log.totalAbsentPeriods > 0 ? `
            <span class="badge ${log.fullDaysCount > 0 ? 'absent' : 'warn'}" style="font-size:11px">
              ${log.totalAbsentDays}d &middot; ${log.totalAbsentPeriods} classes
            </span>` : `<span class="badge present" style="font-size:11px">100% Present</span>`}
          </div>
          <span class="collapse-arrow">▼</span>
        </summary>
        <div class="collapse-content">
          ${log.totalAbsentPeriods === 0 ? `
          <div style="border-left:4px solid var(--present);background:rgba(52,211,153,0.08);padding:12px;border-radius:10px;margin:6px 0">
            <div style="font-weight:700;color:var(--present)">🌟 100% Perfect Attendance</div>
            <div class="small muted" style="margin-top:2px">No missed classes recorded for this student across the semester!</div>
          </div>
          ` : `
          <div class="grid-3" style="margin-top:6px;margin-bottom:10px">
            <div class="sub-card" style="margin:0;padding:10px;text-align:center">
              <div class="stat-num" style="font-size:19px;color:var(--absent)">${log.totalAbsentPeriods}</div>
              <div class="stat-label" style="font-size:11px">Classes Missed</div>
            </div>
            <div class="sub-card" style="margin:0;padding:10px;text-align:center">
              <div class="stat-num" style="font-size:19px;color:var(--warn)">${log.totalAbsentDays}</div>
              <div class="stat-label" style="font-size:11px">Days Absent</div>
            </div>
            <div class="sub-card" style="margin:0;padding:10px;text-align:center">
              <div class="stat-num" style="font-size:19px">${log.fullDaysCount}</div>
              <div class="stat-label" style="font-size:11px">Full Days</div>
            </div>
          </div>

          ${log.byMonth.length > 1 ? `
          <div class="tabbar" style="margin-bottom:10px">
            <button class="chip ${monthFilter === 'all' ? 'active' : ''}" data-action="filter-student-absence-month" data-month="all" style="font-size:12px;font-weight:600">
              All (${log.totalAbsentDays}d)
            </button>
            ${log.byMonth.map(m => `
            <button class="chip ${monthFilter === m.key ? 'active' : ''}" data-action="filter-student-absence-month" data-month="${m.key}" style="font-size:12px;font-weight:600">
              ${m.label.split(' ')[0]} (${m.days}d)
            </button>`).join('')}
          </div>` : ''}

          <div style="display:flex;flex-direction:column;gap:8px">
            ${filteredAbsentDates.map(day => {
              const badgeClass = day.sessionType === 'FULL_DAY' ? 'absent' : (day.sessionType === 'FORENOON' || day.sessionType === 'AFTERNOON' ? 'warn' : 'muted');
              return `
              <div class="sub-card" style="margin-bottom:0">
                <div class="sub-card-header" style="margin-bottom:6px">
                  <div>
                    <div class="name" style="font-size:14px">
                      ${fmtDate(day.date)} <span class="muted" style="font-size:12px;font-weight:normal">(${day.dayName})</span>
                    </div>
                    <div class="sub" style="font-size:12px">
                      Missed <b>${day.absentCount}</b> period${day.absentCount > 1 ? 's' : ''} ${day.totalConducted ? `out of ${day.totalConducted} classes` : ''}
                    </div>
                  </div>
                  <span class="badge ${badgeClass}" style="font-size:11px">
                    ${esc(day.sessionLabel)}
                  </span>
                </div>

                <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">
                  ${day.periods.map(p => `
                  <div style="background:rgba(248,113,113,0.1);border:1px solid rgba(248,113,113,0.25);border-radius:8px;padding:4px 8px;font-size:12px;display:inline-flex;align-items:center;gap:6px">
                    <span style="font-weight:700;color:var(--absent)">P${p.period}</span>
                    <span style="color:var(--text)">${esc(p.subjectName || p.subjectCode)}</span>
                    <span class="muted" style="font-size:10.5px">(${esc(p.subjectCode)})</span>
                  </div>`).join('')}
                </div>

                <div style="display:flex;justify-content:flex-end;margin-top:8px">
                  <a href="#/calendar/${day.date}" style="font-size:11.5px;color:var(--accent);text-decoration:none;font-weight:600">
                    View Day Attendance &rarr;
                  </a>
                </div>
              </div>`;
            }).join('')}
          </div>
          `}
        </div>
      </details>
      ` : ''}

      <!-- Section 2: Collapsible Monthly Attendance Stats -->
      ${(activeTab === 'all' || activeTab === 'monthly') ? `
      <details class="collapse-card" id="student-section-monthly" ${activeTab === 'monthly' ? 'open' : ''}>
        <summary class="collapse-header">
          <div style="display:flex;align-items:center;gap:8px">
            <span style="font-size:16px">📅</span>
            <span>Monthly Attendance Percentage</span>
            <span class="badge ${pctClass(d.stats.pct, d.threshold) === 'bad' ? 'absent' : 'present'}" style="font-size:11px">
              ${d.monthlyStats ? d.monthlyStats.length : 0} Month(s)
            </span>
          </div>
          <span class="collapse-arrow">▼</span>
        </summary>
        <div class="collapse-content">
          ${(!d.monthlyStats || d.monthlyStats.length === 0) ? `<div class="empty small">No monthly records yet.</div>` :
            d.monthlyStats.map(m => {
              const cls = pctClass(m.pct, d.threshold);
              return `
              <div class="sub-card">
                <div class="sub-card-header">
                  <div>
                    <div class="name">${esc(m.label)}</div>
                    <div class="sub">${m.total} class(es) conducted</div>
                  </div>
                  <div style="text-align:right">
                    <div class="name" style="color:${m.pct===null?'var(--text-dim)':pctColor(m.pct, d.threshold)}">${pctStr(m.pct)}</div>
                    ${marginBadge(m.margin)}
                  </div>
                </div>
                <div class="bar-track" style="margin-bottom:8px">
                  <div class="bar-fill ${cls}" style="width:${m.pct===null?0:Math.min(100,m.pct)}%"></div>
                </div>
                <div class="sub-metrics">
                  <span>Total: <b>${m.total}</b></span>
                  <span style="color:var(--present)">Attended: <b>${m.present}</b></span>
                  <span style="color:${m.absent > 0 ? 'var(--absent)' : 'inherit'}">Missed: <b>${m.absent}</b></span>
                </div>
              </div>`;
            }).join('')}
        </div>
      </details>
      ` : ''}

      <!-- Section 3: Collapsible Subject Breakdown & Margins -->
      ${(activeTab === 'all' || activeTab === 'subjects') ? `
      <details class="collapse-card" id="student-section-subjects" ${activeTab === 'subjects' || activeTab === 'all' ? 'open' : ''}>
        <summary class="collapse-header">
          <div style="display:flex;align-items:center;gap:8px">
            <span style="font-size:16px">📚</span>
            <span>Subject Breakdown &amp; Margins</span>
            <span class="badge muted" style="font-size:11px">
              ${subEntries.length} Subjects
            </span>
          </div>
          <span class="collapse-arrow">▼</span>
        </summary>
        <div class="collapse-content">
          ${subEntries.length === 0 ? `<div class="empty small">No attendance recorded yet.</div>` :
            subEntries.map(([code, v]) => {
              const subName = d.subjectNames[code] || code;
              const cls = pctClass(v.pct, d.threshold);
              return `
              <div class="sub-card">
                <div class="sub-card-header">
                  <div>
                    <div class="name">${esc(subName)}</div>
                    <div class="sub">${esc(code)}</div>
                  </div>
                  <div style="text-align:right">
                    <div class="name" style="color:${v.pct===null?'var(--text-dim)':pctColor(v.pct, d.threshold)}">${pctStr(v.pct)}</div>
                    ${subjectMarginChip(v)}
                  </div>
                </div>
                <div class="bar-track" style="margin-bottom:8px">
                  <div class="bar-fill ${cls}" style="width:${v.pct===null?0:Math.min(100,v.pct)}%"></div>
                </div>
                <div class="sub-metrics">
                  <span>Conducted: <b>${v.conducted ?? v.total}</b></span>
                  <span style="color:var(--present)">Present: <b>${v.present}</b></span>
                  <span style="color:var(--absent)">Absent: <b>${v.absent}</b></span>
                </div>
                ${v.allocated ? `
                <div style="margin-top:8px;padding:6px 10px;border-radius:8px;background:rgba(103,232,249,0.08);border:1px solid rgba(103,232,249,0.15)">
                  <span style="color:var(--accent2);font-size:11.5px">Semester Planned Periods: <b>${v.allocated}</b> &middot; Remaining: <b>${Math.max(0, v.allocated - v.conducted)}</b></span>
                </div>` : `
                <div style="margin-top:8px;font-size:11.5px" class="muted">Semester quota not set for this subject.</div>`}
              </div>`;
            }).join('')}
        </div>
      </details>
      ` : ''}

      <div class="section-title">Recent days</div>
      <div class="card">
        ${d.recentDays.length === 0 ? `<div class="empty small">No records yet.</div>` :
          d.recentDays.map(day => `
          <a href="#/calendar/${day.date}" class="list-item" style="text-decoration:none;color:inherit">
            <div style="flex:1">
              <div class="name">${esc(fmtDate(day.date))}</div>
              <div class="sub">${day.present}P / ${day.absent}A</div>
            </div>
          </a>`).join('')}
      </div>
    </div>`;
  }

  function studentForm(d) {
    const s = d.student || {};
    return `
    ${topbar(d.student ? 'Edit student' : 'Add student', { back: true })}
    <div class="content">
      <div class="card">
        <label style="margin-top:0">Full name</label>
        <input id="f-name" value="${esc(s.name||'')}" placeholder="Student name" />
        <label>Register number</label>
        <input id="f-regno" value="${esc(s.regNo||'')}" placeholder="e.g. 23EDXXX" />
        <label>Roll number</label>
        <input id="f-rollno" value="${esc(s.rollNo||'')}" placeholder="e.g. 1" />
        <div class="btn-row" style="margin-top:20px">
          <button class="btn primary block" data-action="save-student" data-id="${s.id||''}">Save</button>
        </div>
        ${d.student ? `<button class="btn danger block" style="margin-top:10px" data-action="delete-student" data-id="${s.id}">Remove student</button>` : ''}
      </div>
    </div>`;
  }

  // ---------------- Mark attendance ----------------
  function markHome(d) {
    const isNoClass = d.calendarEvent && typeof Norm !== 'undefined' && Norm.isNoClassDay(d.calendarEvent.type);
    const calMeta = isNoClass ? Norm.getCalendarTypeMeta(d.calendarEvent.type) : null;
    const morningClasses = d.classes.filter(c => c.period <= 4);
    const afternoonClasses = d.classes.filter(c => c.period > 4);
    const morningDone = morningClasses.length > 0 && morningClasses.every(c => c.marked);
    const afternoonDone = afternoonClasses.length > 0 && afternoonClasses.every(c => c.marked);

    return `
    ${topbar('Mark Attendance')}
    <div class="content">
      <label style="margin-top:0">Date</label>
      <input type="date" id="mark-date" value="${d.date}" max="${d.today}" />
      <div class="row between" style="margin:6px 0 12px;align-items:center">
        <span class="small muted">Day: <b>${esc(d.dayName)}</b></span>
        <a href="#/calendar/${d.date}" class="small" style="text-decoration:none;font-weight:600;color:var(--accent);display:inline-flex;align-items:center;gap:5px">
          ${uiIcon('calendar')} <span>Day Status (Leave / Exam)</span>
        </a>
      </div>

      ${isNoClass ? `
      <div class="card glow" style="border-left:4px solid ${calMeta.color};margin-top:14px">
        <div style="display:flex;align-items:flex-start;gap:12px">
          <span style="font-size:28px;line-height:1">${calMeta.emoji}</span>
          <div style="flex:1">
            <span class="badge" style="background:${calMeta.color}22;color:${calMeta.color};font-size:12px">
              ${calMeta.label}
            </span>
            <div class="name" style="font-size:17px;margin-top:4px">${esc(d.calendarEvent.reason || calMeta.label)}</div>
            <div class="sub" style="margin-top:6px;line-height:1.4">
              ${d.calendarEvent.type === 'INTERNAL_EXAM'
                ? 'Internal examination date. Regular teaching attendance is not required or counted.'
                : 'Declared holiday / no-class day. Regular teaching periods are suspended and not counted as held or absent.'}
            </div>
          </div>
        </div>
        <div class="btn-row" style="margin-top:14px">
          <a href="#/calendar/${d.date}" class="btn sm block" style="text-decoration:none;text-align:center">
            Manage Date in Academic Calendar &rarr;
          </a>
        </div>
      </div>
      ` : `
      <div class="section-title">Session Bulk Marking &middot; ${esc(d.dayName)}</div>
      <div class="grid-2">
        <div class="session-card">
          <div class="session-card-head">
            <div class="row" style="gap:8px">
              <span class="session-icon">${uiIcon('sun')}</span>
              <div>
                <div style="font-weight:700;font-size:14.5px">Morning</div>
                <div class="sub" style="margin-top:0">${morningClasses.length} class(es) &middot; P1–P4</div>
              </div>
            </div>
            ${morningDone ? `<span class="badge present">Done</span>` : ''}
          </div>
          <div style="display:flex;flex-direction:column;gap:6px">
            <button class="btn sm primary block" data-action="go-mark-session" data-date="${d.date}" data-session="morning">
              Mark Morning
            </button>
            <button class="btn sm block" data-action="quick-mark-session-present" data-date="${d.date}" data-session="morning" title="1-Tap Mark All Present">
              All Present (1-Tap)
            </button>
          </div>
        </div>

        <div class="session-card">
          <div class="session-card-head">
            <div class="row" style="gap:8px">
              <span class="session-icon afternoon">${uiIcon('sunset')}</span>
              <div>
                <div style="font-weight:700;font-size:14.5px">Afternoon</div>
                <div class="sub" style="margin-top:0">${afternoonClasses.length} class(es) &middot; P5–P8</div>
              </div>
            </div>
            ${afternoonDone ? `<span class="badge present">Done</span>` : ''}
          </div>
          <div style="display:flex;flex-direction:column;gap:6px">
            <button class="btn sm primary block" data-action="go-mark-session" data-date="${d.date}" data-session="afternoon">
              Mark Afternoon
            </button>
            <button class="btn sm block" data-action="quick-mark-session-present" data-date="${d.date}" data-session="afternoon" title="1-Tap Mark All Present">
              All Present (1-Tap)
            </button>
          </div>
        </div>
      </div>

      <div class="section-title">
        <span>${esc(d.dayName)}'s Classes &middot; Edit by Subject</span>
        <a href="#/timetable" style="text-decoration:none;color:var(--accent);font-size:11.5px;text-transform:none;letter-spacing:0">Weekly Timetable &rarr;</a>
      </div>
      <div class="card">
        ${d.classes.length === 0 ? `<div class="empty">No classes scheduled this day. You can still mark a subject/period manually.</div>` :
          d.classes.map(c => `
          <div class="list-item">
            <div class="avatar">P${c.period}</div>
            <div style="flex:1;min-width:0">
              <div class="name">${esc(c.subjectName)}</div>
              <div class="sub">${esc(c.time||'')}${c.marked ? ` · <span style="color:var(--present)">${c.present}P</span> / <span style="color:var(--absent)">${c.absent}A</span>` : ' · Not marked'}</div>
            </div>
            <div class="row" style="gap:6px;flex-shrink:0">
              <button class="btn sm" data-action="swap-date-period" data-date="${d.date}" data-period="${c.period}" data-code="${esc(c.code)}" title="Change timetable permanently from this date onwards">Change</button>
              <button class="btn sm ${c.marked ? '' : 'primary'}" data-action="go-mark-period" data-date="${d.date}" data-period="${c.period}" data-code="${esc(c.code)}">
                ${c.marked ? 'Edit' : 'Mark'}
              </button>
            </div>
          </div>`).join('')}
        <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--card-border)">
          <button class="btn sm block" data-action="add-date-period" data-date="${d.date}">+ Change / Add Period from ${esc(fmtDateShort(d.date))}</button>
        </div>
      </div>

      <div class="section-title">Or pick manually</div>
      <div class="card">
        <label style="margin-top:0">Subject</label>
        <select id="manual-subject">
          <option value="">Select subject</option>
          ${d.subjects.map(s => `<option value="${esc(s.code)}">${esc(s.code)} — ${esc(s.name)}</option>`).join('')}
        </select>
        <label>Period</label>
        <select id="manual-period">
          ${Array.from({length:8},(_,i)=>i+1).map(p=>`<option value="${p}">Period ${p}</option>`).join('')}
        </select>
        <button class="btn primary block" style="margin-top:14px" data-action="go-mark-manual">Open student list</button>
      </div>
      `}
    </div>`;
  }

  function markPeriod(d) {
    const isNoClass = d.calendarEvent && Norm.isNoClassDay(d.calendarEvent.type);
    const calMeta = isNoClass ? Norm.getCalendarTypeMeta(d.calendarEvent.type) : null;
    const pCount = d.rows.filter(r => r.status === 'P').length;
    const aCount = d.rows.length - pCount;
    return `
    ${topbar(`${d.subjectName} · P${d.period}`, { back: true })}
    <div class="content has-sticky-bar">
      ${isNoClass ? `
      <div class="card glow" style="border-left:4px solid ${calMeta.color};margin-bottom:12px;padding:12px">
        <div class="row between" style="align-items:center">
          <div>
            <div style="font-weight:700;color:${calMeta.color}">${calMeta.emoji} ${calMeta.label} Declared</div>
            <div class="small muted" style="margin-top:2px">Attendance saved here is excluded from stats &amp; quotas unless restored in Calendar.</div>
          </div>
          <a href="#/calendar/${d.date}" class="btn sm" style="text-decoration:none">Calendar &rarr;</a>
        </div>
      </div>
      ` : ''}
      <div class="row between" style="margin-bottom:10px">
        <span class="muted small">${esc(fmtDate(d.date))}</span>
        ${d.locked ? `<span class="badge muted">Locked</span>` : ''}
      </div>
      <div class="btn-row" style="margin-bottom:14px">
        <button class="btn block" data-action="mark-all" data-status="P">Mark all present</button>
        <button class="btn block" data-action="mark-all" data-status="A">Mark all absent</button>
      </div>
      <p class="small muted" style="margin:0 2px 8px">Everyone starts as present. Tap the absent students.</p>
      <div class="card">
        ${d.rows.map(r => `
        <button type="button" class="mark-row" data-action="toggle-row" data-student="${esc(r.studentId)}" aria-pressed="${r.status === 'A'}">
          <span class="avatar">${avatarLabel(r.rollNo, r.name)}</span>
          <span class="mark-name">${esc(r.name)}</span>
          <span class="status-pill">${r.status === 'A' ? 'Absent' : 'Present'}</span>
        </button>`).join('')}
      </div>
      <div class="btn-row" style="margin-top:12px">
        <button class="btn ${d.locked?'':'danger'} block" data-action="toggle-lock">${d.locked ? 'Unlock period' : 'Lock period'}</button>
      </div>
    </div>
    <div class="sticky-save-bar">
      <div class="live-counts" id="mark-live-counts">
        <span class="badge present">${pCount} P</span>
        <span class="badge absent">${aCount} A</span>
      </div>
      <button class="btn primary" data-action="save-period" style="flex:1">Save attendance</button>
    </div>`;
  }

  function markSession(d) {
    const isMorning = d.session === 'morning';
    const title = isMorning ? 'Morning Session (P1–P4)' : 'Afternoon Session (P5–P8)';
    const pCount = d.rows.filter(r => r.status === 'P').length;
    const aCount = d.rows.length - pCount;
    return `
    ${topbar(title, { back: true })}
    <div class="content has-sticky-bar">
      <div class="card" style="margin-bottom:12px">
        <div class="row between">
          <span class="muted small">${esc(fmtDate(d.date))} &middot; ${esc(d.dayName)}</span>
          <span class="badge ${isMorning ? 'present' : 'warn'}">${d.classes.length} class(es) scheduled</span>
        </div>
        <div class="small" style="margin-top:6px;color:var(--text-dim)">
          Applies attendance to: <b>${d.classes.map(c => `P${c.period}: ${esc(c.subjectName)}`).join(', ') || 'Scheduled session classes'}</b>
        </div>
      </div>

      <div class="btn-row" style="margin-bottom:14px">
        <button class="btn block" data-action="session-mark-all" data-status="P">Mark all present</button>
        <button class="btn block" data-action="session-mark-all" data-status="A">Mark all absent</button>
      </div>

      <div class="card">
        ${d.rows.map(r => `
        <div class="mark-row">
          <div class="row" style="align-items:center;gap:10px">
            <div class="avatar" style="width:32px;height:32px;font-size:12px;font-weight:700;background:var(--card-sub);color:var(--accent)">${avatarLabel(r.rollNo, r.name)}</div>
            <div>
              <span class="name" style="font-size:14px;font-weight:600">${esc(r.name)}</span>
              ${r.rollNo ? `<div class="sub" style="font-size:11px;color:var(--text-dim)">Roll #${esc(r.rollNo)}</div>` : ''}
            </div>
          </div>
          <div class="toggle-pa" data-student="${r.studentId}">
            <button class="${r.status==='P'?'on p':''}" data-action="session-set-status" data-student="${r.studentId}" data-status="P">P</button>
            <button class="${r.status==='A'?'on a':''}" data-action="session-set-status" data-student="${r.studentId}" data-status="A">A</button>
          </div>
        </div>`).join('')}
      </div>
    </div>
    <div class="sticky-save-bar">
      <div class="live-counts" id="mark-live-counts">
        <span class="badge present">${pCount} P</span>
        <span class="badge absent">${aCount} A</span>
      </div>
      <button class="btn primary" data-action="save-session" style="flex:1">Save ${isMorning ? 'Morning' : 'Afternoon'} (${d.classes.length})</button>
    </div>`;
  }

  // ---------------- Subjects ----------------
  function subjectsList(d) {
    const validPcts = (d.subjects || []).map(s => s.pct).filter(p => p !== null && p !== undefined);
    const avgPct = validPcts.length ? validPcts.reduce((a, b) => a + b, 0) / validPcts.length : null;
    const totalCount = d.totalCount !== undefined ? d.totalCount : d.subjects.length;

    return `
    ${topbar('Subjects', { right: `<div class="row" style="gap:6px"><a href="#/ai-scan-timetable" class="icon-btn" style="text-decoration:none">✨ AI Scan</a><button class="icon-btn primary" data-action="add-subject">${uiIcon('plus')} Add</button></div>` })}
    <div class="content">
      <div class="card glow" style="padding:14px 16px">
        <div class="row between">
          <div>
            <div class="stat-label">Active Subjects</div>
            <div class="stat-num" style="font-size:24px">${totalCount}</div>
          </div>
          <div style="text-align:right">
            <div class="stat-label">Average Attendance</div>
            <div class="stat-num" style="font-size:22px;color:${avgPct===null?'var(--text-dim)':pctColor(avgPct, d.threshold)}">${pctStr(avgPct)}</div>
          </div>
        </div>
      </div>

      <div class="search-wrap" style="margin-bottom:12px">
        ${uiIcon('search')}
        <input id="subject-search" placeholder="Search by subject code or name..." value="${esc(d.query||'')}" />
      </div>

      ${d.subjects.length === 0 ? `
      <div class="card">
        <div class="empty">
          <div style="font-weight:600;margin-bottom:6px">${d.query ? 'No matching subjects' : 'No subjects yet'}</div>
          <div class="small muted" style="margin-bottom:14px">${d.query ? 'Try a different search term.' : 'Add your first subject or import an Excel file.'}</div>
          ${!d.query ? `<button class="btn primary sm" data-action="add-subject">${uiIcon('plus')} Add Subject</button>` : ''}
        </div>
      </div>` :
      d.subjects.map(s => {
        const cls = pctClass(s.pct, d.threshold);
        return `
        <a href="#/subjects/${encodeURIComponent(s.code)}" class="subject-list-card">
          <div class="row between" style="align-items:flex-start">
            <div style="min-width:0;flex:1">
              <div class="row" style="gap:8px;margin-bottom:4px">
                <span class="subject-code-tag">${esc(s.code)}</span>
                ${s.conducted ? `<span class="small muted">${s.conducted} period${s.conducted===1?'':'s'}${s.allocated ? ` / ${s.allocated}` : ''}</span>` : `<span class="small muted">No classes yet</span>`}
              </div>
              <div class="name">${esc(s.name)}</div>
            </div>
            <div style="text-align:right;flex-shrink:0">
              <div class="stat-num" style="font-size:20px;color:${s.pct===null?'var(--text-dim)':pctColor(s.pct, d.threshold)}">${pctStr(s.pct)}</div>
            </div>
          </div>
          <div class="bar-track">
            <div class="bar-fill ${cls}" style="width:${s.pct===null?0:Math.min(100,s.pct)}%"></div>
          </div>
        </a>`;
      }).join('')}
    </div>
    <button class="fab" data-action="add-subject" aria-label="Add Subject">+</button>`;
  }

  function subjectForm(d) {
    const s = d.subject || null;
    const isEdit = !!s;
    return `
    ${topbar(isEdit ? `Edit ${s.code}` : 'Add Subject', { back: true })}
    <div class="content">
      <div class="card">
        <label style="margin-top:0">Subject Code</label>
        <input id="sf-code" value="${esc(s ? s.code : '')}" placeholder="e.g. CS301 or AMED" ${isEdit ? 'readonly style="opacity:0.65;cursor:not-allowed"' : ''} />
        ${isEdit ? `<div class="sub" style="font-size:11.5px">Subject code cannot be changed after creation.</div>` : ''}

        <label>Subject Name</label>
        <input id="sf-name" value="${esc(s ? s.name : '')}" placeholder="e.g. Applied Mathematics for Engineering Design" />

        <label>Semester Planned Periods <span class="muted" style="font-weight:400">(optional)</span></label>
        <input id="sf-allocated" type="number" min="1" max="500" value="${esc(d.allocated || '')}" placeholder="e.g. 45" />

        <div class="btn-row" style="margin-top:20px">
          <button class="btn primary block" data-action="save-subject" data-code="${esc(s ? s.code : '')}">
            ${isEdit ? 'Save Changes' : 'Add Subject'}
          </button>
        </div>
        ${isEdit ? `
        <button class="btn danger block" style="margin-top:10px" data-action="delete-subject" data-code="${esc(s.code)}">
          Remove Subject
        </button>` : ''}
      </div>
    </div>`;
  }

  function subjectDetail(d) {
    const filter = d.filter || 'all';
    let displayedStudents = d.students;
    if (filter === 'below') displayedStudents = d.students.filter(s => s.pct !== null && s.pct < (d.threshold || 75));
    else if (filter === 'above') displayedStudents = d.students.filter(s => s.pct !== null && s.pct >= (d.threshold || 75));

    return `
    ${topbar(d.code, { back: true, right: `<button class="icon-btn" data-action="edit-subject" data-code="${esc(d.code)}">Edit</button>` })}
    <div class="content">
      <div class="card glow">
        <div class="stat-label">${esc(d.name)}</div>
        <div class="stat-num">${pctStr(d.pct)}</div>
        <div class="small muted">Class average attendance</div>
        <div class="grid-3" style="margin-top:14px">
          <div><div class="stat-num" style="font-size:20px;color:var(--accent)">${d.conducted || 0}</div><div class="stat-label">Conducted Periods</div></div>
          <div><div class="stat-num" style="font-size:20px;color:var(--present)">${d.above}</div><div class="stat-label">Above ${d.threshold||75}%</div></div>
          <div><div class="stat-num" style="font-size:20px;color:var(--absent)">${d.below}</div><div class="stat-label">Below ${d.threshold||75}%</div></div>
        </div>
        <div class="row between" style="margin-top:10px">
          <span class="small muted">Semester Planned Periods: <b>${d.allocatedPeriods ? d.allocatedPeriods : 'Not set'}</b>${d.allocatedPeriods ? ` &middot; Remaining: <b>${Math.max(0, d.allocatedPeriods - (d.conducted||0))}</b>` : ''}</span>
          <button class="btn sm" data-action="set-allocated-periods" data-code="${esc(d.code)}" title="Set total semester planned periods for this subject">
            ${d.allocatedPeriods ? `Edit (${d.allocatedPeriods})` : 'Set Semester Planned Periods'}
          </button>
        </div>
        <div class="btn-row" style="margin-top:12px">
          <button class="btn primary block" data-action="export-subject-card" data-code="${esc(d.code)}">Export Stats Image</button>
          <a href="#/timetable" class="btn block">Timetable</a>
        </div>
      </div>

      <details class="collapse-card" open style="margin-top:14px">
        <summary class="collapse-header">
          <div style="display:flex;align-items:center;gap:8px">
            <span style="font-size:16px">📅</span>
            <span>Monthly Attendance Trend</span>
            <span class="badge present" style="font-size:11px">
              ${d.monthlyStats ? d.monthlyStats.length : 0} Months &middot; ${d.conducted || 0} Classes
            </span>
          </div>
          <span class="collapse-arrow">▼</span>
        </summary>
        <div class="collapse-content">
          ${(!d.monthlyStats || d.monthlyStats.length === 0) ? `<div class="empty small">No monthly records yet.</div>` :
            d.monthlyStats.map(m => {
              const cls = pctClass(m.pct, d.threshold);
              return `
              <div class="list-item" style="padding:10px 0">
                <div style="flex:1">
                  <div class="name" style="font-size:14px">${esc(m.label)}</div>
                  <div class="sub">${m.conducted} classes conducted &middot; <span style="color:var(--present)">${m.present}P</span> / <span style="color:${m.absent > 0 ? 'var(--absent)' : 'inherit'}">${m.absent}A</span></div>
                  <div class="bar-track" style="margin-top:6px">
                    <div class="bar-fill ${cls}" style="width:${m.pct===null?0:Math.min(100,m.pct)}%"></div>
                  </div>
                </div>
                <div style="text-align:right;margin-left:14px">
                  <div class="name" style="color:${m.pct===null?'var(--text-dim)':pctColor(m.pct, d.threshold)}">${pctStr(m.pct)}</div>
                </div>
              </div>`;
            }).join('')}
        </div>
      </details>

      <div class="section-title">Filter Students</div>
      <div class="tabbar" style="margin-bottom:10px">
        <span class="chip ${filter==='all'?'active':''}" data-action="filter-subject-students" data-filter="all" data-code="${esc(d.code)}">All (${d.students.length})</span>
        <span class="chip ${filter==='below'?'active':''}" data-action="filter-subject-students" data-filter="below" data-code="${esc(d.code)}">Below ${d.threshold||75}% (${d.below})</span>
        <span class="chip ${filter==='above'?'active':''}" data-action="filter-subject-students" data-filter="above" data-code="${esc(d.code)}">Above ${d.threshold||75}% (${d.above})</span>
      </div>

      <div class="section-title">Student Breakdown (${displayedStudents.length})</div>
      <div class="card">
        ${displayedStudents.length === 0 ? `<div class="empty small">No students in this view.</div>` :
          displayedStudents.map(s => `
          <a href="#/students/${s.studentId}" class="list-item" style="text-decoration:none;color:inherit">
            <div class="avatar" style="font-weight:700">${avatarLabel(s.rollNo, s.name)}</div>
            <div style="flex:1">
              <div class="name">${esc(s.name)}</div>
              <div class="sub">${s.rollNo ? `Roll #${esc(s.rollNo)} &middot; ` : ''}Attended: <b>${s.present}</b>/${s.total} &middot; <span style="color:${s.absent > 0 ? 'var(--absent)' : 'inherit'}">${s.absent} absent</span></div>
            </div>
            <div style="text-align:right">
              <div class="name" style="color:${s.pct===null?'var(--text-dim)':pctColor(s.pct, d.threshold)}">${pctStr(s.pct)}</div>
              ${subjectMarginChip({ allocated: d.allocatedPeriods, semesterMargin: s.semesterMargin })}
            </div>
          </a>`).join('')}
      </div>
    </div>`;
  }

  // ---------------- Low attendance ----------------
  function lowAttendance(d) {
    return `
    ${topbar('Low Attendance', { back: true })}
    <div class="content">
      <div class="tabbar">
        ${[65,75,80,85,90].map(t => `<span class="chip ${t===d.threshold?'active':''}" data-action="set-threshold" data-value="${t}">${t}%</span>`).join('')}
      </div>
      <div class="card">
        <div class="row between" style="margin-bottom:10px">
          <span class="small muted">Total Defaulters: <b>${d.rows.length}</b></span>
          <button class="btn sm primary" data-action="export-defaulters-notice-img">Export Notice Image</button>
        </div>
        ${d.rows.length === 0 ? `<div class="empty">No students below ${d.threshold}%.</div>` :
        d.rows.map(r => `
        <a href="#/students/${r.studentId}" class="list-item" style="text-decoration:none;color:inherit">
          <div class="avatar">${initials(r.name)}</div>
          <div style="flex:1">
            <div class="name">${esc(r.name)}</div>
            <div class="sub">Total: ${r.total} &middot; ${r.present}P / <span style="color:var(--absent)">${r.absent}A</span></div>
          </div>
          <div style="text-align:right">
            <div class="name" style="color:${pctColor(r.pct, d.threshold)}">${pctStr(r.pct)}</div>
            ${marginBadge(r.margin)}
          </div>
        </a>`).join('')}
      </div>
    </div>`;
  }

  // ---------------- Calendar ----------------
  function calendarHome(d) {
    const declaredEvents = d.declaredEvents || [];
    return `
    ${topbar('Academic Calendar', { back: true })}
    <div class="content">
      <div class="card glow">
        <div class="stat-label">Select Date</div>
        <input type="date" id="cal-date" value="${d.date}" style="font-size:16px;margin:8px 0" />
        <button class="btn primary block" data-action="go-calendar-day" data-date="${d.date}">Manage Day Status &rarr;</button>
      </div>

      <div class="section-title">Declared Holidays &amp; Non-Teaching Days (${declaredEvents.length})</div>
      <div class="card">
        ${declaredEvents.length === 0 ? `<div class="empty small">No holidays or special days declared yet. Pick any date above to declare a Government Holiday, College Holiday, Class Leave, or Internal Exam.</div>` :
          declaredEvents.map(ev => {
            const meta = Norm.getCalendarTypeMeta(ev.type);
            return `
            <div class="list-item" style="align-items:center">
              <div style="font-size:22px;line-height:1;width:32px;text-align:center">${meta.emoji}</div>
              <div style="flex:1">
                <div class="name">${esc(fmtDate(ev.date))} &middot; <span class="badge" style="background:${meta.color}22;color:${meta.color}">${esc(meta.label)}</span></div>
                <div class="sub">${esc(ev.reason || meta.label)}</div>
              </div>
              <a href="#/calendar/${ev.date}" class="btn sm" style="text-decoration:none">Edit</a>
            </div>`;
          }).join('')}
      </div>

      <div class="section-title">Recent Attendance Records</div>
      <div class="card">
        ${d.recentDates.length === 0 ? `<div class="empty small">No attendance recorded yet.</div>` :
          d.recentDates.map(dt => `
          <a href="#/calendar/${dt}" class="list-item" style="text-decoration:none;color:inherit">
            <div style="flex:1">
              <div class="name">${esc(fmtDate(dt))}</div>
              <div class="sub">${esc(dayNameOf(dt))}</div>
            </div>
            <span class="muted small">&rarr;</span>
          </a>`).join('')}
      </div>
    </div>`;
  }

  function calendarDay(d) {
    const ev = d.currentEvent || null;
    const currentType = ev ? ev.type : 'NORMAL';
    const currentMeta = Norm.getCalendarTypeMeta(currentType);
    const isNoClass = Norm.isNoClassDay(currentType);

    const typeOptions = [
      { code: 'NORMAL', label: 'Normal Working Day', emoji: '✅' },
      { code: 'GOVERNMENT_HOLIDAY', label: 'Government Holiday', emoji: '🌴' },
      { code: 'COLLEGE_HOLIDAY', label: 'College Holiday', emoji: '🏫' },
      { code: 'CLASS_LEAVE', label: 'Class Leave', emoji: '🚫' },
      { code: 'INTERNAL_EXAM', label: 'Internal Examination', emoji: '📝' },
      { code: 'OTHER_NO_CLASS', label: 'Other No-Class Day', emoji: '⏸️' },
    ];

    return `
    ${topbar(fmtDate(d.date), { back: true })}
    <div class="content">
      <div class="card glow">
        <div class="row between" style="align-items:center;margin-bottom:8px">
          <div>
            <div class="name" style="font-size:17px">${esc(dayNameOf(d.date))} &middot; ${esc(fmtDate(d.date))}</div>
            <div class="sub">Academic Day Status</div>
          </div>
          <span class="badge" style="background:${currentMeta.color}22;color:${currentMeta.color};font-size:13px;padding:4px 10px">
            ${currentMeta.emoji} ${currentMeta.label}
          </span>
        </div>

        <label style="margin-top:10px">Status</label>
        <select id="cal-status-select" style="font-size:15px">
          ${typeOptions.map(opt => `<option value="${opt.code}" ${currentType===opt.code?'selected':''}>${opt.emoji} ${opt.label}</option>`).join('')}
        </select>

        <label>Reason / Note</label>
        <input id="cal-reason-input" placeholder="e.g. Independence Day, First Internal Exam" value="${esc(ev ? ev.reason : '')}" />

        <div class="btn-row" style="margin-top:14px">
          <button class="btn primary block" data-action="save-calendar-status" data-date="${d.date}">Save Day Status</button>
          ${isNoClass ? `<button class="btn danger block" data-action="remove-calendar-status" data-date="${d.date}">Restore Working Day</button>` : ''}
        </div>
      </div>

      ${isNoClass ? `
      <div class="card" style="border-left:4px solid ${currentMeta.color}">
        <div style="font-weight:700;color:${currentMeta.color}">${currentMeta.emoji} ${currentMeta.label} Declared</div>
        <div class="small muted" style="margin-top:4px">
          ${currentType === 'INTERNAL_EXAM'
            ? 'Internal examination periods do not count as regular teaching attendance and do not consume subject quota.'
            : 'Classes on this date are excluded from total held periods and attendance calculations (never counted as absences).'}
        </div>
      </div>
      ` : ''}

      <div class="section-title">Recorded Periods for this Day (${d.periods.length})</div>
      ${d.periods.length === 0 ? `<div class="card"><div class="empty small">No attendance recorded for this date.</div></div>` : `
        ${isNoClass ? `
        <div class="card" style="border-left:4px solid var(--warn, #f59e0b);margin-bottom:12px">
          <div style="font-weight:600;font-size:14px;color:var(--warn, #f59e0b)">⚠️ ${d.periods.length} Period(s) Marked on this Day (${d.totalRecords || 0} student records)</div>
          <div class="small muted" style="margin-top:4px;line-height:1.4">
            Because this date is set as <b>${currentMeta.label}</b>, these records are <b>automatically excluded</b> from total classes held, attendance %, and quotas (zero absences counted). You do not have to delete them unless you want to clean them up.
          </div>
          <div style="margin-top:10px">
            <button class="btn sm danger" data-action="clear-day-attendance" data-date="${d.date}">
              🗑️ Delete Marked Attendance Records for this Day
            </button>
          </div>
        </div>
        ` : ''}
        ${d.periods.map(p => `
        <a href="#/mark/period/${d.date}/${p.period}/${encodeURIComponent(p.subjectCode)}" class="card" style="display:block;text-decoration:none;color:inherit;margin-bottom:8px">
          <div class="row between" style="align-items:center">
            <div>
              <div class="name">P${p.period} — ${esc(p.subjectCode)}</div>
              ${isNoClass ? '<div class="sub" style="color:var(--warn, #f59e0b);font-size:11px">Excluded from % &amp; quotas (' + esc(currentMeta.label) + ')</div>' : ''}
            </div>
            <div class="row" style="gap:6px;align-items:center">
              ${isNoClass ? '<span class="badge muted" style="font-size:11px">Excluded</span>' : ''}
              <span class="badge present">${p.present} P</span>
              <span class="badge absent">${p.absent} A</span>
            </div>
          </div>
        </a>`).join('')}
      `}
    </div>`;
  }

  // ---------------- Reports ----------------
  function reports(d) {
    return `
    ${topbar('Reports', { back: true })}
    <div class="content">
      <div class="card glow">
        <div class="stat-label">Class average attendance</div>
        <div class="stat-num">${pctStr(d.classPct)}</div>
      </div>

      <!-- Image Export Hub -->
      <div class="section-title">Export Stats as Image (WhatsApp / Print)</div>
      <div class="card">
        <p class="small muted" style="margin-top:0">Export formatted, high-resolution PNG image cards ready to share on WhatsApp groups or download:</p>
        <div class="btn-row" style="margin-bottom:10px">
          <button class="btn primary block" data-action="export-class-summary-img">Export Class Summary Image</button>
          <button class="btn danger block" data-action="export-defaulters-notice-img">Export Defaulters Notice Image</button>
        </div>
        <label>Or export individual student report card:</label>
        <div class="row" style="gap:8px">
          <select id="quick-student-export" style="flex:1">
            <option value="">Select a student...</option>
            ${(d.studentsList || []).map(s => `<option value="${s.id}">Roll #${esc(s.rollNo || '—')} &middot; ${esc(s.name)}</option>`).join('')}
          </select>
          <button class="btn" data-action="export-quick-student-card">Generate Image</button>
        </div>
      </div>

      <!-- Detailed Subject-wise Stats Table -->
      <div class="section-title">Subject Attendance Statistics</div>
      <div class="card">
        <div class="stats-table-wrap">
          <table class="stats-table">
            <thead>
              <tr>
                <th>Subject</th>
                <th>Conducted</th>
                <th>Avg %</th>
                <th>Present</th>
                <th>Absent</th>
                <th>&lt;${d.threshold||75}%</th>
              </tr>
            </thead>
            <tbody>
              ${d.subjects.map(s => `
              <tr>
                <td>
                  <a href="#/subjects/${encodeURIComponent(s.code)}" style="text-decoration:none">
                    <b>${esc(s.code)}</b>
                    <div class="sub" style="font-size:11px">${esc(s.name || '')}</div>
                  </a>
                </td>
                <td><b>${s.conducted || 0}</b></td>
                <td><span style="color:${pctColor(s.pct, d.threshold)}"><b>${pctStr(s.pct)}</b></span></td>
                <td style="color:var(--present)">${s.present || 0}</td>
                <td style="color:${s.absent > 0 ? 'var(--absent)' : 'inherit'}">${s.absent || 0}</td>
                <td><span class="badge ${s.below > 0 ? 'absent' : 'muted'}">${s.below || 0}</span></td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Monthly Attendance Summary -->
      <div class="section-title">Monthly Attendance</div>
      <div class="card">
        <div class="row between" style="margin-bottom:8px">
          <div>
            <div class="name">Monthly Attendance Statistics</div>
            <div class="sub">Detailed month-by-month attendance percentage &amp; defaulters</div>
          </div>
          <a href="#/monthly" class="btn sm primary" style="text-decoration:none;display:inline-flex;align-items:center;white-space:nowrap">Open Monthly Stats &rarr;</a>
        </div>
        ${d.currentMonth ? `
        <div class="grid-3" style="margin-top:12px;padding-top:12px;border-top:1px solid var(--card-border)">
          <div>
            <div class="stat-num" style="font-size:18px;color:${pctColor(d.currentMonth.pct, d.threshold)}">${pctStr(d.currentMonth.pct)}</div>
            <div class="stat-label">${esc(d.currentMonth.shortLabel || 'This Month')} %</div>
          </div>
          <div>
            <div class="stat-num" style="font-size:18px">${d.currentMonth.workingPeriods || 0}</div>
            <div class="stat-label">Working Periods</div>
          </div>
          <div>
            <div class="stat-num" style="font-size:18px;color:${(d.currentMonth.belowCount || 0) > 0 ? 'var(--absent)' : 'var(--present)'}">${d.currentMonth.belowCount || 0}</div>
            <div class="stat-label">Below ${d.threshold}%</div>
          </div>
        </div>` : ''}
      </div>

      <div class="section-title">File Export (Spreadsheets)</div>
      <div class="card btn-row">
        <button class="btn block" data-action="export" data-format="csv">Export CSV</button>
        <button class="btn block" data-action="export" data-format="xlsx">Export Excel</button>
      </div>
    </div>`;
  }

  // ---------------- Monthly Attendance Stats (Dedicated Screen) ----------------
  function monthlyView(d) {
    return `
    ${topbar('Monthly Attendance', { back: true })}
    <div class="content">
      <!-- Month Filter Chips -->
      ${d.monthlyList && d.monthlyList.length > 0 ? `
      <div class="tabbar" style="margin-bottom:12px">
        <span class="chip ${d.selectedMonth === 'all' ? 'active' : ''}" data-action="select-monthly-month" data-month="all">
          All Months Overview (${d.monthlyList.length})
        </span>
        ${d.monthlyList.map(m => `
        <span class="chip ${d.selectedMonth === m.key ? 'active' : ''}" data-action="select-monthly-month" data-month="${m.key}">
          ${esc(m.shortLabel)} &middot; <b style="color:${d.selectedMonth === m.key ? 'inherit' : pctColor(m.pct, d.threshold)}">${pctStr(m.pct)}</b>
        </span>`).join('')}
      </div>` : ''}

      ${(!d.monthlyList || d.monthlyList.length === 0) ? `
      <div class="card"><div class="empty small">No attendance records found for monthly calculation. Mark attendance or import data first.</div></div>` :
      d.selectedMonth === 'all' ? `
      <!-- All Months Comparison Cards -->
      <div style="display:flex;flex-direction:column;gap:12px">
        ${d.monthlyList.map(m => {
          const cls = pctClass(m.pct, d.threshold);
          return `
          <div class="card" style="margin-bottom:0">
            <div class="row between" style="margin-bottom:8px">
              <div>
                <div class="name" style="font-size:16px">${esc(m.label)}</div>
                <div class="sub">${m.workingPeriods} working periods &middot; ${m.uniqueDates} day(s)</div>
              </div>
              <div style="text-align:right">
                <div class="stat-num" style="font-size:22px;color:${pctColor(m.pct, d.threshold)}">${pctStr(m.pct)}</div>
                <span class="badge ${cls === 'bad' ? 'absent' : (cls === 'warn' ? 'warn' : 'present')}">${cls === 'bad' ? 'Shortage' : (cls === 'warn' ? 'Warning' : 'Good')}</span>
              </div>
            </div>
            <div class="bar-track" style="margin-bottom:10px">
              <div class="bar-fill ${cls}" style="width:${m.pct===null?0:Math.min(100,m.pct)}%"></div>
            </div>
            <div class="grid-3" style="margin-bottom:10px">
              <div><div class="stat-num" style="font-size:16px">${m.workingPeriods}</div><div class="stat-label">Conducted</div></div>
              <div><div class="stat-num" style="font-size:16px;color:var(--present)">${m.present}</div><div class="stat-label">Present</div></div>
              <div><div class="stat-num" style="font-size:16px;color:var(--absent)">${m.absent}</div><div class="stat-label">Absent</div></div>
            </div>
            <div class="row between" style="padding-top:8px;border-top:1px solid var(--card-border)">
              <span class="small muted">
                <span style="color:var(--present)">${m.aboveCount} &ge; ${d.threshold}%</span> &middot;
                <span style="color:${m.belowCount > 0 ? 'var(--absent)' : 'inherit'}">${m.belowCount} &lt; ${d.threshold}%</span>
              </span>
              <button class="btn sm" data-action="select-monthly-month" data-month="${m.key}">View Details &rarr;</button>
            </div>
          </div>`;
        }).join('')}
      </div>` : `
      <!-- Single Month Drill-down View -->
      ${(() => {
        const m = d.selectedMonthData || d.monthlyList[0];
        if (!m) return '';
        const cls = pctClass(m.pct, d.threshold);
        const filter = d.monthlyStudentFilter || 'all';
        let displayedStudents = m.students;
        if (filter === 'below') displayedStudents = m.students.filter(s => s.pct !== null && s.pct < (d.threshold || 75));
        return `
        <div class="card glow">
          <div class="row between">
            <div>
              <div class="stat-label">${esc(m.label)} Class Attendance</div>
              <div class="stat-num" style="color:${pctColor(m.pct, d.threshold)}">${pctStr(m.pct)}</div>
            </div>
            <div style="text-align:right">
              <span class="badge ${cls === 'bad' ? 'absent' : (cls === 'warn' ? 'warn' : 'present')}" style="font-size:13px;padding:4px 10px">
                ${cls === 'bad' ? 'Shortage (<' + d.threshold + '%)' : (cls === 'warn' ? 'Warning' : 'On Track')}
              </span>
              <div class="sub" style="margin-top:4px">Target: ${d.threshold}%</div>
            </div>
          </div>
          <div class="bar-track" style="margin-top:10px;margin-bottom:12px">
            <div class="bar-fill ${cls}" style="width:${m.pct===null?0:Math.min(100,m.pct)}%"></div>
          </div>
          <div class="grid-3" style="margin-top:10px">
            <div><div class="stat-num" style="font-size:18px">${m.workingPeriods}</div><div class="stat-label">Working Periods</div></div>
            <div><div class="stat-num" style="font-size:18px;color:var(--present)">${m.present}</div><div class="stat-label">Present Records</div></div>
            <div><div class="stat-num" style="font-size:18px;color:var(--absent)">${m.absent}</div><div class="stat-label">Absent Records</div></div>
          </div>
          <div class="row between" style="margin-top:12px;padding-top:10px;border-top:1px solid var(--card-border)">
            <span class="small muted">
              Students: <b>${m.students.length}</b> total &middot;
              <b style="color:var(--present)">${m.aboveCount} &ge; ${d.threshold}%</b> &middot;
              <b style="color:${m.belowCount > 0 ? 'var(--absent)' : 'inherit'}">${m.belowCount} &lt; ${d.threshold}%</b>
            </span>
          </div>
          <div class="btn-row" style="margin-top:12px">
            <button class="btn sm primary block" data-action="export-monthly-summary-img" data-month="${m.key}">
              Export ${esc(m.shortLabel)} Card (PNG)
            </button>
            <button class="btn sm block" data-action="export-monthly" data-format="xlsx" data-month="${m.key}">
              Export ${esc(m.shortLabel)} Excel
            </button>
          </div>
        </div>

        <!-- Monthly Subject Breakdown -->
        <div class="section-title">${esc(m.shortLabel)} Subject Attendance %</div>
        <div class="card">
          <div class="stats-table-wrap">
            <table class="stats-table">
              <thead>
                <tr>
                  <th>Subject</th>
                  <th>Conducted</th>
                  <th>Monthly %</th>
                  <th>Present</th>
                  <th>Absent</th>
                  <th>&lt;${d.threshold}%</th>
                </tr>
              </thead>
              <tbody>
                ${m.subjects.length === 0 ? `<tr><td colspan="6" class="empty small">No subject records for this month.</td></tr>` :
                  m.subjects.map(s => {
                    const subName = d.subjectNames?.[s.code] || '';
                    return `
                    <tr>
                      <td>
                        <a href="#/subjects/${encodeURIComponent(s.code)}" style="text-decoration:none">
                          <b>${esc(s.code)}</b>
                          ${subName ? `<div class="sub" style="font-size:11px">${esc(subName)}</div>` : ''}
                        </a>
                      </td>
                      <td><b>${s.conducted}</b></td>
                      <td><span style="color:${pctColor(s.pct, d.threshold)}"><b>${pctStr(s.pct)}</b></span></td>
                      <td style="color:var(--present)">${s.present}</td>
                      <td style="color:${s.absent > 0 ? 'var(--absent)' : 'inherit'}">${s.absent}</td>
                      <td><span class="badge ${s.below > 0 ? 'absent' : 'muted'}">${s.below}</span></td>
                    </tr>`;
                  }).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- Monthly Student Breakdown -->
        <div class="section-title">${esc(m.shortLabel)} Student Attendance % (${displayedStudents.length})</div>
        <div class="tabbar" style="margin-bottom:10px">
          <span class="chip ${filter==='all'?'active':''}" data-action="filter-monthly-students" data-filter="all">All (${m.students.length})</span>
          <span class="chip ${filter==='below'?'active':''}" data-action="filter-monthly-students" data-filter="below">Below ${d.threshold}% (${m.belowCount})</span>
        </div>
        <div class="card">
          ${displayedStudents.length === 0 ? `<div class="empty small">No students in this view.</div>` :
            displayedStudents.map(s => {
              const st = d.studentMap?.[s.studentId] || {};
              return `
              <a href="#/students/${s.studentId}" class="list-item" style="text-decoration:none;color:inherit">
                <div class="avatar" style="font-weight:700">${avatarLabel(st.rollNo, st.name || 'Student')}</div>
                <div style="flex:1">
                  <div class="name">${esc(st.name || s.studentId)}</div>
                  <div class="sub">
                    Roll #${esc(st.rollNo || '—')} &middot;
                    Attended: <b>${s.present}</b>/${s.total} &middot;
                    <span style="color:${s.absent > 0 ? 'var(--absent)' : 'inherit'}">${s.absent} absent</span>
                  </div>
                </div>
                <div style="text-align:right">
                  <div class="name" style="color:${s.pct===null?'var(--text-dim)':pctColor(s.pct, d.threshold)}">${pctStr(s.pct)}</div>
                  <span class="chip-margin ${s.pct >= d.threshold ? 'safe' : 'need'}" style="font-size:10.5px">
                    ${s.pct >= d.threshold ? 'Safe' : 'Shortage'}
                  </span>
                </div>
              </a>`;
            }).join('')}
        </div>
        `;
      })()}
      `}
    </div>`;
  }

  // ---------------- Image Preview Modal ----------------
  function imagePreviewModal(d) {
    return `
    <div class="modal-backdrop" id="app-modal-backdrop">
      <div class="modal-card">
        <div class="modal-header">
          <h3>${esc(d.title || 'Export Preview')}</h3>
          <button class="icon-btn" data-action="close-modal" style="border:none;background:transparent;font-size:18px">✕</button>
        </div>
        <div class="modal-body">
          <img src="${d.imageUrl}" class="modal-img-preview" alt="Preview" />
        </div>
        <div class="modal-footer">
          <button class="btn primary block" data-action="modal-download" data-filename="${esc(d.filename)}">Download PNG</button>
          <button class="btn block" data-action="modal-share" data-title="${esc(d.title)}" data-filename="${esc(d.filename)}">Share</button>
        </div>
      </div>
    </div>`;
  }

  // ---------------- Confirm / Prompt modals (replace native confirm()/prompt()) ----------------
  function confirmModal(d) {
    return `
    <div class="modal-backdrop" id="app-modal-backdrop">
      <div class="modal-card">
        <div class="modal-header">
          <h3>${esc(d.title)}</h3>
          <button class="icon-btn" data-action="confirm-modal-no" style="border:none;background:transparent;font-size:18px">✕</button>
        </div>
        <div class="modal-body form-body">
          <p class="small" style="margin:0;white-space:pre-line;line-height:1.5">${esc(d.message)}</p>
        </div>
        <div class="modal-footer">
          <button class="btn block" data-action="confirm-modal-no">Cancel</button>
          <button class="btn ${d.danger ? 'danger' : 'primary'} block" data-action="confirm-modal-yes">${esc(d.confirmLabel || 'Confirm')}</button>
        </div>
      </div>
    </div>`;
  }

  function promptModal(d) {
    return `
    <div class="modal-backdrop" id="app-modal-backdrop">
      <div class="modal-card">
        <div class="modal-header">
          <h3>${esc(d.title)}</h3>
          <button class="icon-btn" data-action="prompt-modal-cancel" style="border:none;background:transparent;font-size:18px">✕</button>
        </div>
        <div class="modal-body form-body">
          ${d.label ? `<label style="margin-top:0">${esc(d.label)}</label>` : ''}
          <input id="prompt-modal-input" type="number" inputmode="numeric" min="1" value="${esc(d.value)}" placeholder="${esc(d.placeholder || '')}" />
        </div>
        <div class="modal-footer">
          <button class="btn block" data-action="prompt-modal-cancel">Cancel</button>
          <button class="btn primary block" data-action="prompt-modal-ok">Save</button>
        </div>
      </div>
    </div>`;
  }

  // ---------------- Semesters Manager ----------------
  function semestersList(d) {
    const list = d.semesters || [];
    const active = list.find(s => s.isActive) || list[0];
    return `
    ${topbar('Semesters', { back: true, right: `<button class="icon-btn primary" data-action="open-new-semester-modal">${uiIcon('plus')} New Semester</button>` })}
    <div class="content">
      <div class="card glow" style="padding:14px 16px">
        <div class="row between" style="align-items:flex-start">
          <div>
            <div class="stat-label">Active Semester</div>
            <div class="stat-num" style="font-size:22px;margin-top:2px">${esc(active ? active.name : 'Semester 1')}</div>
            <div class="sub" style="margin-top:4px">Each semester keeps its own subjects, timetable &amp; attendance.</div>
          </div>
          <span class="badge present">Active</span>
        </div>
        ${active && active.summary ? `
        <div class="grid-3" style="margin-top:14px">
          <div class="kpi-tile"><div class="stat-num" style="font-size:19px">${active.summary.subjectsCount || 0}</div><div class="stat-label">Subjects</div></div>
          <div class="kpi-tile"><div class="stat-num" style="font-size:19px">${active.summary.timetableCount || 0}</div><div class="stat-label">TT Slots</div></div>
          <div class="kpi-tile"><div class="stat-num" style="font-size:19px;color:${active.summary.overallPct==null?'var(--text-dim)':pctColor(active.summary.overallPct, d.threshold)}">${pctStr(active.summary.overallPct)}</div><div class="stat-label">Overall %</div></div>
        </div>` : ''}
        <div class="btn-row" style="margin-top:12px">
          <a href="#/subjects" class="btn sm block">Manage Subjects</a>
          <a href="#/timetable" class="btn sm block">Timetable</a>
          <a href="#/ai-scan-timetable" class="btn sm primary block">✨ AI Scan</a>
        </div>
      </div>

      <div class="section-title">All Semesters (${list.length})</div>
      ${list.map(s => `
      <div class="card" style="padding:14px 16px;${s.isActive ? 'border-color:rgba(139,92,246,0.45)' : ''}">
        <div class="row between" style="align-items:flex-start">
          <div style="min-width:0;flex:1">
            <div class="row" style="gap:8px;margin-bottom:4px">
              <div class="name" style="font-size:16px">${esc(s.name)}</div>
              ${s.isActive ? `<span class="badge present">Active</span>` : `<span class="badge muted">Archived</span>`}
            </div>
            <div class="sub">
              ${s.startDate ? `From ${esc(fmtDate(s.startDate))} &middot; ` : ''}
              ${s.summary ? `${s.summary.subjectsCount || 0} subjects &middot; ${(s.summary.attendanceCount || 0).toLocaleString()} records` : ''}
              ${s.summary && s.summary.overallPct != null ? ` &middot; <b style="color:${pctColor(s.summary.overallPct, d.threshold)}">${pctStr(s.summary.overallPct)}</b>` : ''}
            </div>
          </div>
          ${!s.isActive ? `
          <div class="row" style="gap:6px;flex-shrink:0">
            <button class="btn sm primary" data-action="switch-semester" data-id="${esc(s.id)}">Switch</button>
            <button class="btn sm danger" data-action="delete-semester" data-id="${esc(s.id)}" title="Delete archived semester">✕</button>
          </div>` : ''}
        </div>
      </div>`).join('')}

      <button class="btn primary block" style="margin-top:8px" data-action="open-new-semester-modal">
        ${uiIcon('plus')} Start New Semester (Fresh Timetable &amp; Attendance)
      </button>
    </div>`;
  }

  function newSemesterModal(d) {
    return `
    <div class="modal-backdrop" id="app-modal-backdrop">
      <div class="modal-card">
        <div class="modal-header">
          <h3>Start New Semester</h3>
          <button class="icon-btn" data-action="close-modal" style="border:none;background:transparent;font-size:18px">✕</button>
        </div>
        <div class="modal-body form-body">
          <div class="sub" style="margin-bottom:10px">Your current semester's attendance, subjects, and timetable will be safely archived so you can switch back anytime.</div>
          <label style="margin-top:0">New Semester Name</label>
          <input id="new-sem-name" value="${esc(d.suggestedName || 'Semester 2')}" placeholder="e.g. Semester 2 or Even Sem 2027" />

          <label>Start Date</label>
          <input id="new-sem-date" type="date" value="${esc(d.today || '')}" />

          <div class="row" style="margin-top:14px;gap:10px;align-items:center">
            <input type="checkbox" id="new-sem-keep-subjects" style="width:auto;margin:0" />
            <label for="new-sem-keep-subjects" style="margin:0;font-weight:500;color:var(--text)">Copy current subject list (timetable still starts fresh)</label>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn" data-action="close-modal">Cancel</button>
          <button class="btn primary block" data-action="create-semester">Start Semester</button>
        </div>
      </div>
    </div>`;
  }

  function aiTimetableScan(d) {
    const geminiKey = d.geminiKey || (typeof localStorage !== 'undefined' ? localStorage.getItem('gemini_api_key') || '' : '');
    const res = d.result || null;
    const daysOrder = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return `
    ${topbar('AI Timetable & Subject Scan', { back: true })}
    <div class="content">
      <div class="card glow" style="padding:14px 16px">
        <div class="row" style="gap:8px">
          <span style="color:var(--accent);display:inline-flex">${uiIcon('sparkles')}</span>
          <div class="name" style="font-size:15px">Scan Timetable Image or Text</div>
        </div>
        <div class="sub" style="margin-top:4px">Upload a photo or screenshot of your college timetable (or paste text). AI extracts all <b>subjects</b> and <b>weekly periods</b>.</div>
      </div>

      <div class="card">
        <label style="margin-top:0">1. Timetable Photo / Screenshot</label>
        <input type="file" id="tt-scan-file" accept="image/*" style="display:none" />
        <button class="btn block" data-action="trigger-tt-scan-file" style="border-style:dashed;padding:18px 14px;flex-direction:column;gap:8px">
          <span style="color:var(--accent);display:inline-flex">${uiIcon('camera')}</span>
          <span>${d.imageName ? `Selected: ${esc(d.imageName)}` : 'Tap to Take Photo or Upload Timetable Image'}</span>
        </button>
        ${d.imagePreviewUrl ? `
        <div style="margin-top:10px;text-align:center">
          <img src="${d.imagePreviewUrl}" alt="Timetable preview" style="max-width:100%;max-height:220px;border-radius:12px;border:1px solid var(--card-border)" />
          <div style="margin-top:8px">
            <button class="btn sm ghost" data-action="clear-tt-scan-image" style="color:var(--text-dim)">Remove Image</button>
          </div>
        </div>` : ''}

        <label>2. Or Paste Timetable Text / Notes <span class="muted" style="font-weight:400">(optional)</span></label>
        <textarea id="tt-scan-text" rows="4" placeholder="Example:&#10;Mon: P1 AMED, P2 QCD, P3 Seminar, P4 VAC&#10;Tue: P1 VL, P2 VL, P3 VL, P4 VL">${esc(d.text || '')}</textarea>

        <label>3. Apply Timetable From Date</label>
        <input type="date" id="tt-scan-effective-date" value="${esc(d.effectiveDate || '')}" />

        <label>4. Gemini API Key <span class="muted" style="font-weight:400">(required for image scan)</span></label>
        <input id="tt-scan-gemini-key" type="password" value="${esc(geminiKey)}" placeholder="AIzaSy..." />

        ${d.error ? `<div class="error-banner" role="alert">${esc(d.error)}</div>` : ''}

        <div class="btn-row" style="margin-top:14px">
          <button class="btn primary block" data-action="run-ai-tt-scan" ${d.loading ? 'disabled' : ''}>
            ${d.loading ? '<span class="spinner"></span> Scanning...' : `${uiIcon('sparkles')} <span>Scan with Gemini AI</span>`}
          </button>
          <button class="btn block" data-action="run-offline-tt-parse" ${d.loading ? 'disabled' : ''}>
            ${uiIcon('zap')} <span>Parse Text</span>
          </button>
        </div>
      </div>

      ${res ? `
      <div class="section-title">Detected Subjects (${res.subjects.length})</div>
      <div class="card">
        ${res.subjects.length === 0 ? `<div class="empty small">No subjects detected.</div>` :
          res.subjects.map((s, idx) => `
          <div class="list-item">
            <input type="checkbox" class="tt-scan-subj-chk" data-idx="${idx}" ${s.selected !== false ? 'checked' : ''} style="width:auto;margin:0" />
            <div style="flex:1;min-width:0">
              <div class="row" style="gap:6px">
                <span class="subject-code-tag" style="padding:2px 7px;font-size:11px">${esc(s.code)}</span>
                ${s.exists ? `<span class="badge muted" style="font-size:10.5px">Existing</span>` : `<span class="badge present" style="font-size:10.5px">New</span>`}
              </div>
              <div class="name" style="margin-top:2px">${esc(s.name)}</div>
            </div>
          </div>`).join('')}
      </div>

      <div class="section-title">Detected Timetable (${res.timetable.length} slots)</div>
      <div class="card">
        ${res.timetable.length === 0 ? `<div class="empty small">No timetable slots detected.</div>` :
          daysOrder.map(day => {
            const slots = res.timetable.filter(t => t.day === day).sort((a, b) => a.period - b.period);
            if (!slots.length) return '';
            return `
            <div style="margin-bottom:12px">
              <div class="small" style="font-weight:700;color:var(--accent);margin-bottom:6px">${day}</div>
              ${slots.map(t => `
              <div class="row between" style="padding:6px 0;border-bottom:1px solid var(--card-border);font-size:13px">
                <div><b>P${t.period}</b> &middot; <span class="subject-code-tag" style="padding:1px 6px;font-size:10.5px">${esc(t.code)}</span> ${esc(t.subject)}</div>
                <span class="muted small">${esc(t.time || '')}</span>
              </div>`).join('')}
            </div>`;
          }).join('')}
        <button class="btn primary block" style="margin-top:10px" data-action="commit-ai-tt-scan">
          Save ${res.subjects.length} Subjects &amp; ${res.timetable.length} Timetable Slots
        </button>
      </div>` : ''}
    </div>`;
  }

  // ---------------- Timetable Manager ----------------
  function timetableManager(d) {
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const activeDay = d.day || 'Monday';
    const effDate = d.effectiveDate || '';
    const revisions = d.revisions || [];
    return `
    ${topbar('Timetable', { back: true, right: `<a href="#/ai-scan-timetable" class="icon-btn primary" style="text-decoration:none">✨ AI Scan</a>` })}
    <div class="content">
      <div class="card glow" style="padding:14px 15px">
        <div class="name" style="font-size:14.5px">Permanent Timetable Changes</div>
        <div class="sub" style="margin-top:3px">Any change you save applies permanently from the <b>Effective From</b> date onwards until the next change — past dates stay untouched.</div>
        <label style="margin-top:10px">Effective From Date</label>
        <input type="date" id="tt-effective-date" value="${esc(effDate)}" />
        ${revisions.length > 0 ? `
        <div class="tabbar" style="margin-top:8px;margin-bottom:0">
          ${revisions.map(r => `
          <span class="chip ${r === effDate ? 'active' : ''}" data-action="select-timetable-revision" data-date="${r}" style="font-size:11.5px;padding:4px 10px">
            From ${esc(fmtDateShort(r))}
          </span>`).join('')}
        </div>` : ''}
      </div>

      <div class="tabbar" style="margin-bottom:12px">
        ${days.map(day => `
        <span class="chip ${activeDay === day ? 'active' : ''}" data-action="select-timetable-day" data-day="${day}">
          ${day.slice(0, 3)}
        </span>`).join('')}
      </div>

      <div class="section-title">${esc(activeDay)} &middot; Periods 1–8</div>
      <div class="card">
        ${d.slots.map(slot => `
        <div class="list-item">
          <div class="avatar ${slot.entry ? '' : 'soft'}">P${slot.period}</div>
          <div style="flex:1;min-width:0">
            ${slot.entry ? `
              <div class="row" style="gap:6px;margin-bottom:2px">
                <span class="subject-code-tag" style="padding:2px 7px;font-size:11px">${esc(slot.entry.code)}</span>
                <span class="small muted">${esc(slot.entry.time || slot.defaultTime)}</span>
              </div>
              <div class="name">${esc(slot.entry.subject || slot.entry.code)}</div>
            ` : `
              <div class="name muted">Unassigned</div>
              <div class="sub">${esc(slot.defaultTime)}</div>
            `}
          </div>
          <button class="btn sm ${slot.entry ? '' : 'primary'}" data-action="edit-timetable-slot" data-day="${esc(activeDay)}" data-period="${slot.period}">
            ${slot.entry ? 'Edit' : 'Assign'}
          </button>
        </div>`).join('')}
      </div>
    </div>`;
  }

  function timetableSlotModal(d) {
    const title = `${d.day} · Period ${d.period}`;
    const effDate = d.effectiveDate || '';
    const currentCode = d.current ? d.current.code : '';
    const currentTime = (d.current && d.current.time) || d.defaultTime || '';
    const options = d.subjectOptions || [];

    return `
    <div class="modal-backdrop" id="app-modal-backdrop">
      <div class="modal-card">
        <div class="modal-header">
          <h3>${esc(title)}</h3>
          <button class="icon-btn" data-action="close-modal" style="border:none;background:transparent;font-size:18px">✕</button>
        </div>
        <div class="modal-body form-body">
          <div class="sub" style="margin-bottom:10px">Applies permanently from <b>${esc(fmtDate(effDate))}</b> onwards until the next timetable change.</div>
          <label style="margin-top:0">Subject / Activity</label>
          <select id="tt-slot-subject">
            <option value="">Select subject or activity...</option>
            ${options.map(opt => `<option value="${esc(opt.code)}" ${Norm.isSameSubject(opt.code, currentCode, options, []) ? 'selected' : ''}>${esc(opt.code)} — ${esc(opt.name)}</option>`).join('')}
          </select>

          ${!d.periodFixed ? `
          <label>Period</label>
          <select id="tt-slot-period">
            ${Array.from({length:8},(_,i)=>i+1).map(p=>`<option value="${p}" ${p===d.period?'selected':''}>Period ${p}</option>`).join('')}
          </select>` : `<input type="hidden" id="tt-slot-period" value="${d.period}" />`}

          <label>Time Slot</label>
          <input id="tt-slot-time" value="${esc(currentTime)}" placeholder="e.g. 09.00-09.50" />
        </div>
        <div class="modal-footer">
          ${d.current ? `<button class="btn danger" data-action="clear-timetable-slot" data-day="${esc(d.day||'')}" data-date="${esc(effDate)}" data-period="${d.period}" data-return="${esc(d.returnTo||'timetable')}">Remove</button>` : `<button class="btn" data-action="close-modal">Cancel</button>`}
          <button class="btn primary block" data-action="save-timetable-slot" data-day="${esc(d.day||'')}" data-date="${esc(effDate)}" data-return="${esc(d.returnTo||'timetable')}">Save Change</button>
        </div>
      </div>
    </div>`;
  }

  function importSuccess(r) {
    return `
    <div class="card">
      <div class="row" style="gap:8px;margin-bottom:12px">
        <span class="badge present">✓ Import Complete &amp; Verified</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;font-size:13px">
        <div class="row between"><span>Students:</span><b>${r.studentsDetected ?? '—'}</b></div>
        <div class="row between"><span>Subjects:</span><b>${r.subjectsDetected ?? '—'}</b></div>
        <div class="row between"><span>Dates:</span><b>${r.datesDetected ?? '—'}</b></div>
        <div class="row between" style="padding-top:6px;border-top:1px solid var(--card-border)"><span>Total Rows Processed:</span><b>${r.recordsDetected ?? r.written ?? 0}</b></div>
        <div class="row between"><span>New Attendance Created:</span><b style="color:var(--present)">+${r.newRecords ?? 0}</b></div>
        <div class="row between"><span>Attendance Records Updated:</span><b style="color:var(--accent2)">${r.updatedRecords ?? 0}</b></div>
        <div class="row between"><span>Already Existing / Duplicates Skipped:</span><b>${r.duplicatesPrevented ?? 0}</b></div>
        ${r.cleanedDuplicates ? `<div class="row between"><span>Legacy Duplicates Cleaned:</span><b style="color:var(--present)">${r.cleanedDuplicates}</b></div>` : ''}
        ${r.conflictsRemaining ? `<div class="row between"><span>Conflicts Kept (Manual):</span><b style="color:var(--warn)">${r.conflictsRemaining}</b></div>` : ''}
      </div>
      <button class="btn primary block" style="margin-top:14px" data-action="import-done">Done &rarr;</button>
    </div>`;
  }

  // ---------------- More / Import / Settings ----------------
  function more() {
    const groups = [
      {
        title: 'Academic',
        items: [
          { href: '#/subjects', icon: 'layers', title: 'Subjects', sub: 'Subject list and planned periods' },
          { href: '#/semesters', icon: 'layers', title: 'Semesters', sub: 'Switch semester or start new semester & timetable' },
          { href: '#/timetable', icon: 'clock', title: 'Timetable', sub: 'Edit weekly schedule, Seminar, Library & labs' },
          { href: '#/calendar', icon: 'calendar', title: 'Academic Calendar', sub: 'Holidays, leaves & internal exams' },
        ],
      },
      {
        title: 'Analytics & Reports',
        items: [
          { href: '#/monthly', icon: 'chart', title: 'Monthly Attendance Stats', sub: 'Month-by-month attendance & defaulters' },
          { href: '#/reports', icon: 'chart', title: 'Reports & Export', sub: 'Subject table, PNG cards & Excel/CSV' },
          { href: '#/low-attendance', icon: 'alert', title: 'Low Attendance', sub: 'Students below target threshold' },
        ],
      },
      {
        title: 'Data & App',
        items: [
          { href: '#/import', icon: 'upload', title: 'Import / Re-sync Excel', sub: 'Master register or AI text paste' },
          { href: '#/backup', icon: 'shield', title: 'Backup & Restore', sub: 'Export or restore JSON database' },
          { href: '#/settings', icon: 'settings', title: 'Settings', sub: 'Theme, cloud sync, class info & reset' },
        ],
      },
    ];
    return `
    ${topbar('More')}
    <div class="content">
      ${groups.map((g, idx) => `
      <div class="section-title" style="${idx === 0 ? 'margin-top:4px' : ''}">${g.title}</div>
      <div class="card" style="padding:4px 14px">
        ${g.items.map(it => `
        <a href="${it.href}" class="more-item">
          <div class="more-icon">${uiIcon(it.icon)}</div>
          <div style="flex:1;min-width:0">
            <div class="name">${it.title}</div>
            <div class="sub">${it.sub}</div>
          </div>
          <span class="muted">${uiIcon('chevron')}</span>
        </a>`).join('')}
      </div>`).join('')}
    </div>`;
  }

  function importHome(d = {}) {
    const activeTab = d.tab || 'excel';
    const targetDate = d.targetDate || '2026-10-15';
    const geminiKey = d.geminiKey || (typeof localStorage !== 'undefined' ? localStorage.getItem('gemini_api_key') || '' : '');
    const aiText = d.aiText || '';
    const aiParsed = d.aiParsedStudents || null;

    return `
    ${topbar('Import Attendance', { back: true })}
    <div class="content">
      <div class="tabbar" style="margin-bottom:14px">
        <button class="chip ${activeTab === 'excel' ? 'active' : ''}" data-action="switch-import-tab" data-tab="excel" style="font-weight:600">
          📁 Excel Workbook
        </button>
        <button class="chip ${activeTab === 'ai' ? 'active' : ''}" data-action="switch-import-tab" data-tab="ai" style="font-weight:600">
          🤖 AI Smart Import / Paste
        </button>
      </div>

      ${activeTab === 'excel' ? `
      <div class="card glow">
        <div style="font-weight:700;font-size:15px;margin-bottom:4px">📥 Auto-Detect Attendance Workbook</div>
        <p class="small muted" style="margin-top:0">
          Select your <b>.xlsx</b> attendance workbook. The smart importer automatically recognizes:
        </p>
        <div class="small" style="line-height:1.6;margin-bottom:12px">
          <div>✨ <b>MASTER ATTENDANCE</b> (Forenoon / Afternoon daily register from July to Oct 15)</div>
          <div>✨ <b>Subject Sheets</b> (AMED, QCD, VAC, AMMV, etc.)</div>
          <div>✨ <b>Class Timetable</b> (Period-by-period class schedule)</div>
        </div>
        <div style="background:rgba(103,232,249,0.08);border:1px solid rgba(103,232,249,0.25);border-radius:10px;padding:8px 12px;margin-bottom:12px;font-size:12px;color:var(--text)">
          💡 <i>Note:</i> Today's attendance (<b>15/10/2026</b>) recorded in Master Attendance is automatically populated for each subject on the timetable!
        </div>

        <div style="background:rgba(167,139,250,0.08);border:1px solid rgba(167,139,250,0.25);border-radius:10px;padding:12px;margin-bottom:14px">
          <div style="font-weight:600;font-size:14px;color:var(--accent2);margin-bottom:4px">
            ⚡ Quick Restore Pre-bundled Attendance (Up to 15/10/2026)
          </div>
          <div class="small muted" style="margin-bottom:10px">
            Erased your app data? 1-Tap restore all 11 students in exact attendance order (#1 ANCY to #11 YUVAGANESH) and all 6,424 records from 01/07 to 15/10/2026 without needing to upload Excel!
          </div>
          <button class="btn primary block" data-action="restore-initial-data">
            ⚡ Load Pre-bundled Records (01/07 to 15/10/2026)
          </button>
        </div>

        <input type="file" id="import-file" accept=".xlsx,.xls" />
      </div>
      <div id="import-result"></div>
      ` : `
      <div class="card glow">
        <div style="font-weight:700;font-size:15px;margin-bottom:4px">🤖 AI Smart Attendance Parser</div>
        <p class="small muted" style="margin-top:0">
          Paste WhatsApp attendance messages, copied spreadsheet cells, or absentee lists. AI will automatically match students and populate records.
        </p>

        <label style="margin-top:10px">Date of Attendance</label>
        <input type="date" id="ai-target-date" value="${targetDate}" style="margin-bottom:10px" />

        <div style="display:flex;align-items:center;justify-content:space-between;margin-top:6px;margin-bottom:4px">
          <label style="margin:0">Attendance Text / Notice</label>
          <span class="small muted" style="cursor:pointer;color:var(--accent)" data-action="ai-paste-sample">Insert Sample Notice</span>
        </div>
        <textarea id="ai-raw-text" rows="5" placeholder="Paste attendance notice or student list here... Examples:&#10;• WhatsApp: 'Absentees today: Karthick S, Nithish Kumar (AN)'&#10;• Spreadsheet row: '1  ANCY P  P  P'&#10;• 'Karthick absent full day, Nithish absent AN only'">${esc(aiText)}</textarea>

        <div style="margin-top:10px">
          <details style="font-size:12.5px;color:var(--text-dim);margin-bottom:10px">
            <summary style="cursor:pointer;color:var(--accent);font-weight:600">⚙️ Optional: Gemini AI API Key (for advanced reasoning)</summary>
            <div style="margin-top:8px">
              <input type="password" id="ai-gemini-key" placeholder="Enter Google Gemini API Key" value="${esc(geminiKey)}" />
              <div class="small muted" style="margin-top:4px">Stored locally on this device. Instant Smart NLP parser works without any key!</div>
            </div>
          </details>
        </div>

        <div class="btn-row" style="margin-top:10px">
          <button class="btn primary block" data-action="ai-parse-smart">⚡ Smart Parse (Instant)</button>
          <button class="btn block" data-action="ai-parse-gemini">🤖 Ask Gemini AI</button>
        </div>
      </div>

      <div id="ai-parse-result">
        ${aiParsed ? renderAIParsedPreview(aiParsed, targetDate) : ''}
      </div>
      `}
    </div>`;
  }

  function renderAIParsedPreview(parsedStudents, targetDate) {
    if (!parsedStudents || !parsedStudents.length) return '';
    const total = parsedStudents.length;
    const absents = parsedStudents.filter(s => s.fnStatus === 'A' || s.anStatus === 'A').length;
    const presents = total - absents;

    return `
    <div class="card" style="margin-top:14px;border-left:4px solid var(--accent)">
      <div class="row between" style="margin-bottom:8px">
        <div style="font-weight:700;font-size:15px">Parsed Attendance Preview</div>
        <span class="badge ${absents > 0 ? 'warn' : 'present'}">${presents} P &middot; ${absents} A</span>
      </div>
      <div class="small muted" style="margin-bottom:12px">
        Date: <b>${fmtDate(targetDate)}</b> &bull; Click FN or AN chips to toggle status before committing:
      </div>

      <div style="display:flex;flex-direction:column;gap:8px">
        ${parsedStudents.map((item, idx) => {
          const s = item.student;
          return `
          <div class="mark-row" style="padding:8px 4px">
            <div style="flex:1">
              <div class="name" style="font-size:14px">${esc(s.name)}</div>
              <div class="sub" style="font-size:12px">Roll No: ${esc(s.rollNo || '—')}</div>
            </div>
            <div style="display:flex;gap:6px">
              <button class="chip ${item.fnStatus === 'P' ? 'active' : ''}" style="margin:0;font-weight:700;${item.fnStatus === 'P' ? 'background:rgba(52,211,153,0.85);color:#06281d;' : 'background:rgba(248,113,113,0.85);color:#2a0c0c;'}" data-action="toggle-ai-session" data-idx="${idx}" data-session="FN">
                FN: ${item.fnStatus}
              </button>
              <button class="chip ${item.anStatus === 'P' ? 'active' : ''}" style="margin:0;font-weight:700;${item.anStatus === 'P' ? 'background:rgba(52,211,153,0.85);color:#06281d;' : 'background:rgba(248,113,113,0.85);color:#2a0c0c;'}" data-action="toggle-ai-session" data-idx="${idx}" data-session="AN">
                AN: ${item.anStatus}
              </button>
            </div>
          </div>`;
        }).join('')}
      </div>

      <div class="btn-row" style="margin-top:16px">
        <button class="btn block" data-action="clear-ai-parse">Clear</button>
        <button class="btn primary block" data-action="commit-ai-records">Commit ${total} Records &rarr;</button>
      </div>
    </div>`;
  }

  function importPreview(r) {
    return `
    <div class="card">
      <div class="section-title" style="margin-top:0">Preview</div>
      <div class="row between small" style="margin-bottom:4px"><span>Students detected</span><b>${r.studentsDetected}</b></div>
      <div class="row between small" style="margin-bottom:4px"><span>Subjects detected</span><b>${r.subjectsDetected}</b></div>
      <div class="row between small" style="margin-bottom:4px"><span>Dates detected</span><b>${r.datesDetected}</b></div>
      <div class="row between small" style="margin-bottom:4px"><span>Attendance records</span><b>${r.recordsDetected}</b></div>
      <div class="row between small" style="margin-bottom:4px"><span>New records</span><b style="color:var(--present)">${r.newRecords}</b></div>
      <div class="row between small" style="margin-bottom:4px"><span>Already up to date</span><b>${r.duplicatesPrevented}</b></div>
      <div class="row between small" style="margin-bottom:4px"><span>Records to update</span><b style="color:var(--warn)">${r.updatedRecords}</b></div>
      <div class="row between small" style="margin-bottom:4px"><span>Conflicts (manual vs import)</span><b style="color:${r.potentialConflicts?'var(--absent)':'inherit'}">${r.potentialConflicts}</b></div>
      ${r.timetableVersions ? `
      <div class="row between small" style="margin-bottom:4px">
        <span>Timetable versions</span>
        <b style="color:var(--present)">${esc(r.timetableVersions)}</b>
      </div>` : ''}
      ${r.hasMasterSheet ? `
      <div class="card" style="margin:10px 0;border-left:4px solid var(--accent);background:rgba(167,139,250,0.08)">
        <div style="font-weight:700;color:var(--accent)">📋 Master Attendance Sheet Included</div>
        <div class="small" style="margin-top:4px">
          Forenoon &amp; Afternoon marks from <b>MASTER ATTENDANCE</b> are merged into individual subjects according to your timetable (including today: <b>15/10/2026</b>)!
        </div>
      </div>` : ''}
      ${r.detectedLeaves && r.detectedLeaves.length > 0 ? `
      <div class="card" style="margin:10px 0;border-left:4px solid var(--present);background:rgba(52,211,153,0.08)">
        <div style="font-weight:700;color:var(--present)">🍃 Explicit Leaves Recognized from Excel (${r.detectedLeaves.length})</div>
        <div class="small" style="margin-top:4px">
          The following date(s) contain explicit leave markers (e.g. Leave / Holiday / Exam):
          <div style="margin-top:6px;line-height:1.6">
            ${r.detectedLeaves.map(l => `&bull; <b>${fmtDate(l.date)}</b> &middot; <span class="muted">${esc(l.reason)}</span>`).join('<br/>')}
          </div>
        </div>
        <label style="display:flex;align-items:center;gap:8px;margin-top:8px;font-size:13px;cursor:pointer">
          <input type="checkbox" id="import-add-detected-leaves" style="width:auto;margin:0" />
          Save these dates as Class Leaves in Academic Calendar (Optional)
        </label>
      </div>` : ''}
      ${r.holidaySkippedCount ? `
      <div class="card" style="margin:10px 0;border-left:4px solid var(--warn);background:rgba(251,191,36,0.08)">
        <div style="font-weight:700;color:var(--warn)">⚠️ Academic Calendar Notice</div>
        <div class="small" style="margin-top:4px">
          <b>${r.holidaySkippedCount}</b> records fall on declared holidays or exam dates (${esc(r.holidayDatesList || '')}).
        </div>
        <label style="display:flex;align-items:center;gap:8px;margin-top:8px;font-size:13px;cursor:pointer">
          <input type="checkbox" id="import-skip-holidays" checked style="width:auto;margin:0" />
          Skip records on declared holiday / exam dates (Recommended)
        </label>
      </div>` : ''}
      ${!r.timetableFound ? `<div class="small" style="color:var(--warn);margin-top:8px">No timetable sheet recognized — "Today's Classes" will be limited until one is added.</div>` : ''}
      ${r.unrecognized.length ? `<div class="small muted" style="margin-top:8px">Sheets not recognized as attendance data: ${r.unrecognized.map(esc).join(', ')}</div>` : ''}
      <div class="btn-row" style="margin-top:14px">
        <button class="btn block" data-action="cancel-import">Cancel</button>
        <button class="btn primary block" data-action="commit-import">Import</button>
      </div>
      ${r.potentialConflicts ? `<div class="small muted" style="margin-top:10px">Conflicting records (previously corrected by hand) will be left untouched unless you resolve them after import.</div>` : ''}
    </div>`;
  }

  function backup(d) {
    return `
    ${topbar('Backup & Restore', { back: true })}
    <div class="content">
      <div class="card">
        <p class="small muted">Back up the entire attendance database to a file you can store safely, and restore it later on this or another device.</p>
        <div class="btn-row">
          <button class="btn block" data-action="backup-export">Export backup</button>
          <button class="btn block" data-action="backup-import-trigger">Restore backup</button>
        </div>
        <input type="file" id="backup-file" accept=".json" style="display:none" />
      </div>
    </div>`;
  }

  function settings(d) {
    const sc = d.syncConfig || {};
    // Format last-sync timestamp for display
    let lastSyncLabel = 'Not synced yet';
    if (sc.lastSync) {
      try {
        const dt = new Date(sc.lastSync);
        lastSyncLabel = 'Last synced: ' + dt.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
          + ' at ' + dt.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
      } catch (e) { lastSyncLabel = sc.lastSync.slice(0, 16).replace('T', ' '); }
    }
    return `
    ${topbar('Settings', { back: true })}
    <div class="content">
      <div class="section-title" style="margin-top:0">Theme</div>
      <div class="card tabbar" style="margin-bottom:0">
        ${['system','light','dark'].map(t => `<span class="chip ${d.theme===t?'active':''}" data-action="set-theme" data-value="${t}">${t[0].toUpperCase()+t.slice(1)}</span>`).join('')}
      </div>

      <div class="section-title">Class sync</div>
      <div class="card">
        ${sc.linked ? `
        <div class="name">Room Key: ${esc(sc.syncKey)}</div>
        <div class="sub" style="margin:4px 0 12px">${esc(lastSyncLabel)}</div>
        <button class="btn primary block" data-action="share-class">Invite classmates</button>
        ${sc.pin ? `<p class="small muted" style="margin:10px 0 0">You have CR access on this device.</p>` : `
        <label for="cr-pin">CR PIN</label>
        <input id="cr-pin" type="password" autocomplete="off" />
        <button class="btn block" style="margin-top:8px" data-action="unlock-cr">Unlock CR access</button>`}
        <div class="btn-row" style="margin-top:8px">
          <button class="btn block" data-action="sync-now">Sync now</button>
          <button class="btn block" data-action="leave-class">Stop syncing</button>
        </div>` : `
        <p class="small muted" style="margin:0 0 10px">Not syncing. Join an existing class, or create one from the device that has the correct data.</p>
        <label for="sync-key">Room Key</label>
        <input id="sync-key" value="${esc(sc.syncKey || '')}" autocomplete="off" autocapitalize="off" spellcheck="false" />
        <button class="btn primary block" style="margin-top:12px" data-action="join-class">Join class</button>
        <label for="cr-pin">CR PIN (only to create a class)</label>
        <input id="cr-pin" type="password" autocomplete="new-password" />
        <button class="btn block" style="margin-top:8px" data-action="create-class">Create class from this device</button>`}
      </div>

      <div class="section-title">Class setup</div>
      <div class="card">
        <label style="margin-top:0">Class name</label>
        <input id="s-classname" value="${esc(d.classInfo.className||'')}" />
        <label>Department</label>
        <input id="s-dept" value="${esc(d.classInfo.department||'')}" />
        <label>Section</label>
        <input id="s-section" value="${esc(d.classInfo.section||'')}" />
        <label>Semester</label>
        <input id="s-semester" value="${esc(d.classInfo.semester||'')}" />
        <label>Academic year</label>
        <input id="s-year" value="${esc(d.classInfo.academicYear||'')}" />
        <button class="btn primary block" style="margin-top:14px" data-action="save-class-info">Save</button>
      </div>

      <div class="section-title">Data Management</div>
      <div class="card">
        <div style="margin-bottom:14px;padding:12px;background:rgba(167,139,250,0.08);border-radius:10px;border:1px solid rgba(167,139,250,0.25)">
          <div style="font-weight:600;font-size:14px;color:var(--accent2);display:flex;align-items:center;gap:6px">
            <span>⚡ Load Up-to-Date Attendance (01/07 to 15/10/2026)</span>
          </div>
          <div class="small muted" style="margin-top:4px;margin-bottom:10px">
            Instantly restores all 11 students in canonical attendance order (#1 ANCY to #11 YUVAGANESH), all 11 subjects, the new July 10 timetable, and 6,424 attendance records up to today (15/10/2026).
          </div>
          <button class="btn primary block" data-action="restore-initial-data">Restore Up-to-Date Attendance</button>
        </div>

        <div style="margin-bottom:12px">
          <div style="font-weight:600;font-size:15px">Attendance Records</div>
          <div class="small muted" style="margin-top:2px">
            Current attendance records: <b>${(d.attendanceCount || 0).toLocaleString()}</b>
          </div>
          <div class="small muted" style="margin-top:4px">
            Permanently removes all attendance records so you can start fresh or re-import from Excel. Students, subjects, timetable, quota settings, and calendar are preserved.
          </div>
        </div>
        <button class="btn danger block" data-action="prompt-clear-attendance">Clear Attendance Data</button>

        <div style="margin-top:18px;padding-top:14px;border-top:1px dashed var(--card-border)">
          <div style="font-weight:600;font-size:14px;color:var(--absent)">Factory Reset</div>
          <div class="small muted" style="margin-top:2px;margin-bottom:10px">
            Completely erase all application data (students, subjects, timetable, settings, attendance).
          </div>
          <button class="btn block" style="border-color:var(--absent);color:var(--absent)" data-action="prompt-factory-reset">Factory Reset</button>
        </div>
      </div>

      <div class="section-title">Low attendance threshold</div>
      <div class="card tabbar" style="margin-bottom:0">
        ${[65,70,75,80].map(t => `<span class="chip ${d.threshold===t?'active':''}" data-action="set-threshold-default" data-value="${t}">${t}%</span>`).join('')}
      </div>
    </div>`;
  }

  return {
    join,
    esc, initials, fmtDate, fmtDateShort, dayNameOf, pctStr, pctClass, pctColor, barRow, subjectMarginChip, DAY_NAMES,
    topbar, bottomNav,
    dashboard, studentsList, studentDetail, studentForm,
    markHome, markPeriod, markSession,
    subjectsList, subjectDetail, subjectForm,
    timetableManager, timetableSlotModal,
    semestersList, newSemesterModal,
    aiTimetableScan,
    lowAttendance, calendarHome, calendarDay,
    reports, monthlyView, more, importHome, importPreview, importSuccess, renderAIParsedPreview, backup, settings,
    imagePreviewModal, confirmModal, promptModal, marginBadge,
  };
})();
