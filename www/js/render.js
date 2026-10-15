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

  const appLogoSvg = `<svg width="24" height="24" viewBox="0 0 100 100" style="vertical-align:middle;margin-right:8px;border-radius:6px;flex-shrink:0"><rect width="100" height="100" rx="22" fill="#141420" stroke="rgba(167,139,250,0.4)" stroke-width="4"/><path d="M28 54 l16 16 l30 -38" stroke="url(#logoGrad)" stroke-width="12" fill="none" stroke-linecap="round" stroke-linejoin="round"/><defs><linearGradient id="logoGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#a78bfa"/><stop offset="100%" stop-color="#67e8f9"/></linearGradient></defs></svg>`;

  function topbar(title, opts = {}) {
    return `<div class="topbar">
      ${opts.back ? `<button class="icon-btn" data-action="back">←</button>` : ''}
      <h1 style="display:flex;align-items:center">${opts.logo ? appLogoSvg : ''}<span>${esc(title)}</span></h1>
      ${opts.right || ''}
    </div>`;
  }

  function navIcon(name) {
    const icons = {
      dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
      students: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="8" r="2.6"/><path d="M15.5 14c2.7.3 4.7 2.6 4.7 6"/></svg>',
      mark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6 9 17l-5-5"/></svg>',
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
      ['subjects', '#/subjects', 'Subjects'],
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
    ${topbar('CR Attendance', { logo: true })}
    <div class="content">
      <div class="card glow">
        <div class="row between">
          <div>
            <div class="stat-label">Overall class attendance</div>
            <div class="stat-num">${pctStr(d.overallPct)}</div>
          </div>
          ${d.currentMonthPct !== undefined && d.currentMonthPct !== null ? `
          <div style="text-align:right">
            <div class="stat-label">This Month (${esc(d.currentMonthShort || '')})</div>
            <div class="stat-num" style="font-size:22px;color:${pctColor(d.currentMonthPct, d.threshold)}">${pctStr(d.currentMonthPct)}</div>
            <a href="#/monthly" class="sub" style="text-decoration:none;color:var(--accent2);display:inline-block;margin-top:2px">Monthly Stats &rarr;</a>
          </div>` : ''}
        </div>
      </div>
      <div class="grid-3">
        <div class="card"><div class="stat-num">${d.totalStudents}</div><div class="stat-label">Students</div></div>
        <div class="card"><div class="stat-num" style="color:var(--present);font-size:24px">${d.presentToday}</div><div class="stat-label">Present today</div></div>
        <div class="card"><div class="stat-num" style="color:var(--absent)">${d.absentToday}</div><div class="stat-label">Absent today</div></div>
      </div>

      <div class="section-title">Today &middot; ${esc(d.todayDayName)}</div>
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
          <button class="btn sm" data-action="go-mark-session" data-date="${d.todayIso}" data-session="morning" style="flex:1;display:flex;align-items:center;justify-content:center;gap:6px">
            🌅 Morning (${morningCount})
          </button>
          <button class="btn sm" data-action="go-mark-session" data-date="${d.todayIso}" data-session="afternoon" style="flex:1;display:flex;align-items:center;justify-content:center;gap:6px">
            🌇 Afternoon (${afternoonCount})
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

      <div class="section-title">Latest import</div>
      <div class="card">
        ${d.lastImport
          ? `<div class="small">Imported ${esc(fmtDate(d.lastImport.at.slice(0,10)))} — ${d.lastImport.inserted} new, ${d.lastImport.updated} updated${d.lastImport.conflictsRemaining ? `, <span style="color:var(--warn)">${d.lastImport.conflictsRemaining} unresolved conflicts</span>` : ''}.</div>`
          : `<div class="empty small">No Excel import yet.</div>`}
        <div style="margin-top:10px"><a href="#/import" class="btn sm block">Import / Re-sync Excel</a></div>
      </div>
    </div>`;
  }

  // ---------------- Students ----------------
  function studentsList(d) {
    const sortLabels = { name: 'Name', roll: 'Roll No', low: 'Lowest %', high: 'Highest %' };
    const sortLabel = sortLabels[d.sort] || 'Name';
    return `
    ${topbar('Students', { right: `<button class="icon-btn" data-action="open-sort" title="Tap to toggle sort">Sort: ${sortLabel}</button>` })}
    <div class="content">
      <input id="student-search" placeholder="Search name, roll or register no." value="${esc(d.query||'')}" />
      <div class="tabbar" style="margin-top:10px;margin-bottom:6px">
        <span class="chip ${(!d.sort||d.sort==='name')?'active':''}" data-action="set-student-sort" data-sort="name">Name</span>
        <span class="chip ${d.sort==='roll'?'active':''}" data-action="set-student-sort" data-sort="roll">Roll No</span>
        <span class="chip ${d.sort==='low'?'active':''}" data-action="set-student-sort" data-sort="low">Lowest %</span>
        <span class="chip ${d.sort==='high'?'active':''}" data-action="set-student-sort" data-sort="high">Highest %</span>
      </div>
      <div style="margin-top:8px" class="card">
        ${d.students.length === 0 ? `<div class="empty">No students found.</div>` :
        d.students.map(s => `
        <a href="#/students/${s.id}" class="list-item" style="text-decoration:none;color:inherit">
          <div class="avatar">${initials(s.name)}</div>
          <div style="flex:1">
            <div class="name">${esc(s.name)}</div>
            <div class="sub">Roll ${esc(s.rollNo||'—')}${s.regNo ? ' · ' + esc(s.regNo) : ''}</div>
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
        <button class="btn primary block" style="margin-top:12px" data-action="export-student-card" data-id="${s.id}">Export Report Card as Image</button>
      </div>

      <div class="section-title">Monthly Attendance Percentage</div>
      <div>
        ${(!d.monthlyStats || d.monthlyStats.length === 0) ? `<div class="card"><div class="empty small">No monthly records yet.</div></div>` :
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

      <div class="section-title">Subject Breakdown &amp; Margins</div>
      <div>
        ${subEntries.length === 0 ? `<div class="card"><div class="empty small">No attendance recorded yet.</div></div>` :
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
      <label>Full name</label>
      <input id="f-name" value="${esc(s.name||'')}" placeholder="Student name" />
      <label>Register number</label>
      <input id="f-regno" value="${esc(s.regNo||'')}" placeholder="e.g. 23EDXXX" />
      <label>Roll number</label>
      <input id="f-rollno" value="${esc(s.rollNo||'')}" placeholder="e.g. 1" />
      <div class="btn-row" style="margin-top:20px">
        <button class="btn primary block" data-action="save-student" data-id="${s.id||''}">Save</button>
      </div>
      ${d.student ? `<button class="btn danger block" style="margin-top:10px" data-action="delete-student" data-id="${s.id}">Remove student</button>` : ''}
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
        <a href="#/calendar/${d.date}" class="small" style="text-decoration:none;font-weight:600;color:var(--primary);display:inline-flex;align-items:center;gap:4px">
          📅 Change Day Status (Leave / Exam) &rarr;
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
      <div class="section-title">Session Bulk Marking · ${esc(d.dayName)}</div>
      <div class="grid-2">
        <div class="card glow" style="padding:14px">
          <div class="row between">
            <div style="font-weight:700;font-size:15px">🌅 Morning</div>
            ${morningDone ? `<span class="badge present">Done</span>` : ''}
          </div>
          <div class="sub" style="margin:4px 0 10px">${morningClasses.length} class(es) &middot; P1–P4</div>
          <div style="display:flex;flex-direction:column;gap:6px">
            <button class="btn sm primary block" data-action="go-mark-session" data-date="${d.date}" data-session="morning">
              Mark Morning
            </button>
            <button class="btn sm block" data-action="quick-mark-session-present" data-date="${d.date}" data-session="morning" title="1-Tap Mark All Present">
              All Present (1-Tap)
            </button>
          </div>
        </div>

        <div class="card glow" style="padding:14px">
          <div class="row between">
            <div style="font-weight:700;font-size:15px">🌇 Afternoon</div>
            ${afternoonDone ? `<span class="badge present">Done</span>` : ''}
          </div>
          <div class="sub" style="margin:4px 0 10px">${afternoonClasses.length} class(es) &middot; P5–P8</div>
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

      <div class="section-title">${esc(d.dayName)}'s Classes &middot; Edit by Subject</div>
      <div class="card">
        ${d.classes.length === 0 ? `<div class="empty">No classes scheduled this day. You can still mark a subject/period manually.</div>` :
          d.classes.map(c => `
          <div class="list-item">
            <div class="avatar">P${c.period}</div>
            <div style="flex:1">
              <div class="name">${esc(c.subjectName)}</div>
              <div class="sub">${esc(c.time||'')}${c.marked ? ` · <span style="color:var(--present)">${c.present}P</span> / <span style="color:var(--absent)">${c.absent}A</span>` : ' · Not marked'}</div>
            </div>
            <button class="btn sm ${c.marked ? '' : 'primary'}" data-action="go-mark-period" data-date="${d.date}" data-period="${c.period}" data-code="${esc(c.code)}">
              ${c.marked ? 'Edit' : 'Mark'}
            </button>
          </div>`).join('')}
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
    return `
    ${topbar(`${d.subjectName} · P${d.period}`, { back: true })}
    <div class="content">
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
      <div class="card">
        ${d.rows.map(r => `
        <div class="mark-row">
          <div class="row"><div class="avatar" style="width:30px;height:30px;font-size:11px">${initials(r.name)}</div>
            <span class="name" style="font-size:14px">${esc(r.name)}</span></div>
          <div class="toggle-pa" data-student="${r.studentId}">
            <button class="${r.status==='P'?'on p':''}" data-action="set-status" data-student="${r.studentId}" data-status="P">P</button>
            <button class="${r.status==='A'?'on a':''}" data-action="set-status" data-student="${r.studentId}" data-status="A">A</button>
          </div>
        </div>`).join('')}
      </div>
      <div class="btn-row" style="margin-top:16px">
        <button class="btn primary block" data-action="save-period">Save attendance</button>
      </div>
      <div class="btn-row" style="margin-top:10px">
        <button class="btn ${d.locked?'':'danger'} block" data-action="toggle-lock">${d.locked ? 'Unlock period' : 'Lock period'}</button>
      </div>
    </div>`;
  }

  function markSession(d) {
    const isMorning = d.session === 'morning';
    const title = isMorning ? 'Morning Session (P1–P4)' : 'Afternoon Session (P5–P8)';
    const icon = isMorning ? '🌅' : '🌇';
    return `
    ${topbar(`${icon} ${title}`, { back: true })}
    <div class="content">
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
          <div class="row">
            <div class="avatar" style="width:30px;height:30px;font-size:11px">${initials(r.name)}</div>
            <div>
              <span class="name" style="font-size:14px">${esc(r.name)}</span>
              ${r.rollNo ? `<span class="sub" style="font-size:11px;margin-left:6px;color:var(--text-dim)">#${esc(r.rollNo)}</span>` : ''}
            </div>
          </div>
          <div class="toggle-pa" data-student="${r.studentId}">
            <button class="${r.status==='P'?'on p':''}" data-action="session-set-status" data-student="${r.studentId}" data-status="P">P</button>
            <button class="${r.status==='A'?'on a':''}" data-action="session-set-status" data-student="${r.studentId}" data-status="A">A</button>
          </div>
        </div>`).join('')}
      </div>

      <div class="btn-row" style="margin-top:16px">
        <button class="btn primary block" data-action="save-session">Save ${isMorning ? 'Morning' : 'Afternoon'} Attendance (${d.classes.length} Classes)</button>
      </div>
    </div>`;
  }

  // ---------------- Subjects ----------------
  function subjectsList(d) {
    return `
    ${topbar('Subjects')}
    <div class="content">
      <div class="card">
        ${d.subjects.length === 0 ? `<div class="empty">No subjects yet — import an Excel file first.</div>` :
        d.subjects.map(s => `
        <a href="#/subjects/${encodeURIComponent(s.code)}" class="list-item" style="text-decoration:none;color:inherit">
          <div style="flex:1">
            <div class="name">${esc(s.code)}</div>
            <div class="sub">${esc(s.name)}</div>
          </div>
          <div class="name" style="color:${s.pct===null?'var(--text-dim)':pctColor(s.pct, d.threshold)}">${pctStr(s.pct)}</div>
        </a>`).join('')}
      </div>
    </div>`;
  }

  function subjectDetail(d) {
    const filter = d.filter || 'all';
    let displayedStudents = d.students;
    if (filter === 'below') displayedStudents = d.students.filter(s => s.pct !== null && s.pct < (d.threshold || 75));
    else if (filter === 'above') displayedStudents = d.students.filter(s => s.pct !== null && s.pct >= (d.threshold || 75));

    return `
    ${topbar(d.code, { back: true })}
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
        <button class="btn primary block" style="margin-top:12px" data-action="export-subject-card" data-code="${esc(d.code)}">Export Subject Stats as Image</button>
      </div>

      <div class="section-title">Monthly Attendance Trend</div>
      <div class="card">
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
            <div class="avatar">${initials(s.name)}</div>
            <div style="flex:1">
              <div class="name">${esc(s.name)}</div>
              <div class="sub">Conducted: ${s.total} &middot; <span style="color:var(--present)">${s.present}P</span> / <span style="color:var(--absent)">${s.absent}A</span></div>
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
            ${(d.studentsList || []).map(s => `<option value="${s.id}">${esc(s.name)} (${s.rollNo || '—'})</option>`).join('')}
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
                <div class="avatar">${initials(st.name || 'Student')}</div>
                <div style="flex:1">
                  <div class="name">${esc(st.name || s.studentId)}</div>
                  <div class="sub">
                    Roll ${esc(st.rollNo || '—')} &middot;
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
    return `
    ${topbar('More')}
    <div class="content">
      <div class="card">
        <a href="#/monthly" class="list-item" style="text-decoration:none;color:inherit">
          <div style="flex:1">
            <div class="name">Monthly Attendance Stats</div>
            <div class="sub">Month-by-month attendance percentage &amp; defaulters</div>
          </div>
          <span class="sub" style="font-size:16px">&rarr;</span>
        </a>
        <a href="#/reports" class="list-item" style="text-decoration:none;color:inherit"><div class="name">Reports</div></a>
        <a href="#/calendar" class="list-item" style="text-decoration:none;color:inherit"><div class="name">Calendar</div></a>
        <a href="#/low-attendance" class="list-item" style="text-decoration:none;color:inherit"><div class="name">Low attendance</div></a>
        <a href="#/import" class="list-item" style="text-decoration:none;color:inherit"><div class="name">Import / Re-sync Excel</div></a>
        <a href="#/backup" class="list-item" style="text-decoration:none;color:inherit"><div class="name">Backup &amp; restore</div></a>
        <a href="#/settings" class="list-item" style="text-decoration:none;color:inherit"><div class="name">Settings</div></a>
      </div>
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
    const isConfigured = !!(sc.syncKey && sc.supabaseUrl && sc.supabaseAnonKey);
    const dotColor     = isConfigured ? 'var(--present)' : '#555';
    const statusLabel  = isConfigured ? lastSyncLabel : 'Not configured — fill in the fields below';
    return `
    ${topbar('Settings', { back: true })}
    <div class="content">
      <div class="section-title" style="margin-top:0">Theme</div>
      <div class="card tabbar" style="margin-bottom:0">
        ${['system','light','dark'].map(t => `<span class="chip ${d.theme===t?'active':''}" data-action="set-theme" data-value="${t}">${t[0].toUpperCase()+t.slice(1)}</span>`).join('')}
      </div>

      <div class="section-title">☁️ Cloud Sync</div>
      <div class="card">
        <div class="row between" style="margin-bottom:10px;align-items:center">
          <div>
            <div class="small" style="font-weight:600">Cloud Sync</div>
            <div class="small muted" style="margin-top:2px">Syncs automatically across all devices</div>
          </div>
          <span style="font-size:20px">☁️</span>
        </div>

        <label style="margin-top:4px">Room Key <span class="muted small">(shared across your devices)</span></label>
        <div style="display:flex;gap:8px;align-items:center">
          <input id="sync-key" placeholder="e.g. ED-1A-2026" value="${esc(sc.syncKey||'')}" style="flex:1;margin:0" />
          <button class="btn" data-action="copy-sync-key" style="padding:0 14px;height:44px;flex-shrink:0;font-size:18px" title="Copy room key">📋</button>
        </div>

        <div class="row between" style="margin-top:14px">
          <span class="small">Auto-sync when connected</span>
          <input type="checkbox" id="sync-auto" ${sc.autoSync!==false?'checked':''} style="width:auto;margin:0" />
        </div>

        <div class="btn-row" style="margin-top:14px">
          <button class="btn primary block" data-action="save-sync-config">Save &amp; Sync</button>
          <button class="btn block" data-action="sync-now">Sync Now 🔄</button>
        </div>

        <div class="small" style="margin-top:10px;display:flex;align-items:center;gap:6px" id="sync-status-text">
          <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${dotColor};flex-shrink:0"></span>
          ${esc(statusLabel)}
        </div>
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
    esc, initials, fmtDate, fmtDateShort, dayNameOf, pctStr, pctClass, pctColor, barRow, subjectMarginChip, DAY_NAMES,
    topbar, bottomNav,
    dashboard, studentsList, studentDetail, studentForm,
    markHome, markPeriod, markSession,
    subjectsList, subjectDetail,
    lowAttendance, calendarHome, calendarDay,
    reports, monthlyView, more, importHome, importPreview, importSuccess, renderAIParsedPreview, backup, settings,
    imagePreviewModal, confirmModal, promptModal, marginBadge,
  };
})();
