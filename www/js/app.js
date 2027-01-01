/* ---------------------------------------------------------------------
 * App controller: data cache, router, and all user-triggered actions.
 * ------------------------------------------------------------------- */
(() => {
  const view = () => document.getElementById('view');
  const nav = () => document.getElementById('bottomnav');

  let cache = {
    students: [], subjects: [], timetable: [], attendance: [],
    threshold: 75, theme: 'system', classInfo: {}, lastImport: null,
    allocatedPeriods: {}, timetableOverrides: {}, academicCalendar: {},
    semesters: [], activeSemesterId: null,
    syncConfig: { enabled: false, syncKey: '', autoSync: true }
  };

  const DEFAULT_PERIOD_TIMES = {
    1: '09.00-09.50', 2: '09.50-10.40', 3: '10.50-11.40', 4: '11.40-12.30',
    5: '01.30-02.20', 6: '02.20-03.10', 7: '03.10-04.00', 8: '04.00-04.40',
  };
  const SPECIAL_ACTIVITIES = [
    { code: 'SEMINAR', name: 'Seminar' },
    { code: 'LIBRARY', name: 'Library' },
    { code: 'PLACEMENT', name: 'Placement Training' },
    { code: 'FREE', name: 'Free / Study Hour' },
  ];
  const timetableState = { day: null, effectiveDate: todayIso() };
  let ttScanState = { imageBase64: '', mimeType: '', imageName: '', imagePreviewUrl: '', text: '', effectiveDate: todayIso(), result: null };

  // Transient (non-persisted) UI state
  const studentsState = { query: '', sort: 'roll' };
  const subjectsState = { query: '' };
  let _statsCache = null;
  function getStats() {
    if (!_statsCache) {
      _statsCache = Calc.buildStats(cache.attendance, cache.academicCalendar);
    }
    return _statsCache;
  }
  const markHomeState = { date: todayIso() };
  const calendarState = { date: todayIso() };
  const monthlyState = { selectedMonth: null, monthlyStudentFilter: 'all' };
  let lowAttThreshold = null;
  let markPeriodState = null;
  let markSessionState = null;
  let importState = null;
  let importUIState = { tab: 'excel', targetDate: '2026-10-15', aiText: '', aiParsedStudents: null };
  let backupPending = false;
  let activeModalCanvas = null;
  let pendingModalResolve = null;

  function showImageModal(canvas, title, filename) {
    closeModal(); // clear any existing modal (and its stale canvas) FIRST
    activeModalCanvas = canvas; // THEN set the new canvas, so it isn't wiped out
    const imageUrl = canvas.toDataURL('image/png');
    const modalHtml = Render.imagePreviewModal({ title, imageUrl, filename });
    const div = document.createElement('div');
    div.id = 'active-modal-container';
    div.innerHTML = modalHtml;
    document.body.appendChild(div);
  }

  function closeModal() {
    const el = document.getElementById('active-modal-container');
    if (el) el.remove();
    activeModalCanvas = null;
    if (pendingModalResolve) { const r = pendingModalResolve; pendingModalResolve = null; r(null); }
  }

  // ---- In-app replacements for confirm() / prompt() / alert() ---------
  // The app must never rely on native browser dialogs for normal workflows.
  function openConfirmModal({ title = 'Please confirm', message = '', confirmLabel = 'Confirm', danger = false } = {}) {
    closeModal();
    return new Promise((resolve) => {
      pendingModalResolve = resolve;
      const div = document.createElement('div');
      div.id = 'active-modal-container';
      div.innerHTML = Render.confirmModal({ title, message, confirmLabel, danger });
      document.body.appendChild(div);
      window.__resolveActiveModal = (val) => {
        pendingModalResolve = null;
        closeModal();
        resolve(val);
      };
    });
  }

  function openPromptModal({ title = 'Enter a value', label = '', value = '', placeholder = '', numeric = true } = {}) {
    closeModal();
    return new Promise((resolve) => {
      pendingModalResolve = resolve;
      const div = document.createElement('div');
      div.id = 'active-modal-container';
      div.innerHTML = Render.promptModal({ title, label, value, placeholder });
      document.body.appendChild(div);
      const input = document.getElementById('prompt-modal-input');
      if (input) { input.focus(); input.select(); }
      window.__resolveActiveModal = (val) => {
        pendingModalResolve = null;
        closeModal();
        resolve(val);
      };
    });
  }

  function showToast(message, type = 'success', duration = 3200) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 250);
    }, duration);
  }
  window.addEventListener('app:toast', (e) => {
    showToast(e.detail?.message || '', e.detail?.type || 'success');
  });

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function studentById(id) {
    if (!id) return null;
    return Norm.resolveStudent(id, cache.students);
  }
  function subjectByCode(code) {
    if (!code) return null;
    const can = Norm.resolveSubjectCode(code, cache.subjects, cache.timetable);
    return cache.subjects.find((s) => s.code === can) ||
           cache.subjects.find((s) => Norm.isSameSubject(s.code, code, cache.subjects, cache.timetable)) ||
           { code, name: code };
  }
  function matchSubjectByNormCode(normCode) {
    return subjectByCode(normCode);
  }
  function nameKeyOf(studentId) {
    const s = studentById(studentId);
    return s ? (s.nameKey || Norm.nameKey(s.name)) : '';
  }

  function getTimetableSubjectOptions() {
    const map = new Map();
    for (const s of cache.subjects) {
      map.set(Norm.codeClean(s.code), { code: s.code, name: s.name || s.code });
    }
    for (const act of SPECIAL_ACTIVITIES) {
      const key = Norm.codeClean(act.code);
      if (!map.has(key)) map.set(key, act);
    }
    return [...map.values()].sort((a, b) => a.code.localeCompare(b.code));
  }

  function getTimetableRevisions() {
    const getEffFrom = (e) => e.effectiveFrom || (e.version === 'old' ? '2026-07-01' : '2026-07-10');
    return [...new Set(cache.timetable.map(getEffFrom))].sort();
  }

  function getActiveWeeklyTimetable(dayName, dateStr) {
    const targetDate = dateStr || timetableState.effectiveDate || todayIso();
    const getEffFrom = (e) => e.effectiveFrom || (e.version === 'old' ? '2026-07-01' : '2026-07-10');
    const effDates = getTimetableRevisions();
    let list = cache.timetable;
    if (effDates.length > 0) {
      let activeEff = effDates[0];
      for (const eff of effDates) {
        if (eff <= targetDate) activeEff = eff;
      }
      list = cache.timetable.filter((e) => getEffFrom(e) === activeEff);
    }
    if (dayName) {
      list = list.filter((e) => e.day && e.day.toLowerCase() === dayName.toLowerCase());
    }
    return list;
  }

  async function ensureTimetableRevision(effectiveDate) {
    const eff = Norm.date(effectiveDate || todayIso());
    const getEffFrom = (e) => e.effectiveFrom || (e.version === 'old' ? '2026-07-01' : '2026-07-10');
    const existingRev = cache.timetable.filter((e) => getEffFrom(e) === eff);
    if (existingRev.length > 0) return existingRev;

    // Clone the timetable active as of `eff` into a new permanent revision starting `eff`
    const source = getActiveWeeklyTimetable(null, eff);
    const cloned = source.map((e) => {
      const copy = { ...e, effectiveFrom: eff, effectiveUntil: null, version: 'rev_' + eff };
      delete copy.id;
      return copy;
    });
    if (cloned.length > 0) {
      await DB.putMany('timetable', cloned);
      cache.timetable = await DB.getAll('timetable');
    }
    return cache.timetable.filter((e) => getEffFrom(e) === eff);
  }

  function getTimetableForDate(dateStr) {
    const normDate = Norm.date(dateStr);
    if (typeof Norm !== 'undefined' && Norm.getTimetableForDate) {
      return Norm.getTimetableForDate(normDate, cache.timetable);
    }
    const dayName = Render.dayNameOf(normDate);
    return cache.timetable.filter((t) => t.day === dayName).sort((a, b) => a.period - b.period);
  }

  let _hasMigratedAttendance = false;
  async function loadCache() {
    _statsCache = null;
    if (!_hasMigratedAttendance) {
      _hasMigratedAttendance = true;
      try {
        const lastMigrated = await DB.getMeta('lastMigratedVersion', null);
        if (lastMigrated !== '1.1.0') {
          await Norm.cleanupAndMigrate(DB);
          await DB.setMeta('lastMigratedVersion', '1.1.0');
        }
      } catch (e) {
        console.warn('Startup attendance migration error:', e);
      }
    }
    cache.students = (typeof Norm !== 'undefined' && Norm.sortStudents)
      ? Norm.sortStudents(await DB.getAll('students'))
      : await DB.getAll('students');
    cache.subjects = await DB.getAll('subjects');
    cache.timetable = await DB.getAll('timetable');
    cache.attendance = await DB.getAll('attendance');

    const hasInitialized = await DB.getMeta('hasInitialized', false);
    const attendanceClearedAt = await DB.getMeta('attendanceClearedAt', null);
    const hasAnyExistingData =
      cache.students.length > 0 ||
      cache.subjects.length > 0 ||
      cache.timetable.length > 0 ||
      cache.attendance.length > 0;

    // Preserve all existing user data across app updates; only seed INITIAL_DATA once on a brand-new install
    if (hasAnyExistingData) {
      if (!hasInitialized) {
        await DB.setMeta('hasInitialized', true);
      }
    } else if (!hasInitialized && !attendanceClearedAt && typeof INITIAL_DATA !== 'undefined' && INITIAL_DATA.students) {
      try {
        if (INITIAL_DATA.students && INITIAL_DATA.students.length > 0) {
          await DB.putMany('students', INITIAL_DATA.students);
          cache.students = (typeof Norm !== 'undefined' && Norm.sortStudents)
            ? Norm.sortStudents(INITIAL_DATA.students)
            : INITIAL_DATA.students;
        }
        if (INITIAL_DATA.subjects && INITIAL_DATA.subjects.length > 0) {
          await DB.putMany('subjects', INITIAL_DATA.subjects);
          cache.subjects = INITIAL_DATA.subjects;
        }
        if (INITIAL_DATA.timetable && INITIAL_DATA.timetable.length > 0) {
          await DB.putMany('timetable', INITIAL_DATA.timetable);
          cache.timetable = INITIAL_DATA.timetable;
        }
        if (INITIAL_DATA.attendance && INITIAL_DATA.attendance.length > 0) {
          await DB.putMany('attendance', INITIAL_DATA.attendance);
          cache.attendance = INITIAL_DATA.attendance;
        }
        await DB.setMeta('hasInitialized', true);
      } catch (seedErr) {
        console.warn('Initial data auto-seed error:', seedErr);
      }
    } else if (!hasInitialized) {
      await DB.setMeta('hasInitialized', true);
    }
    await DB.setMeta('appVersion', '1.1.0').catch(() => {});
    cache.threshold = await DB.getMeta('threshold', 75);
    cache.theme = await DB.getMeta('theme', 'system');
    cache.classInfo = await DB.getMeta('classInfo', {});
    cache.lastImport = await DB.getMeta('lastImport', null);
    cache.allocatedPeriods = await DB.getMeta('allocatedPeriods', {});
    cache.timetableOverrides = await DB.getMeta('timetableOverrides', {}) || {};
    cache.academicCalendar = await DB.getMeta('academicCalendar', {}) || {};
    cache.semesters = await DB.getMeta('semesters', []) || [];
    cache.activeSemesterId = await DB.getMeta('activeSemesterId', null);

    // Ensure current semester is registered in semesters list (zero data loss for existing users)
    if (!Array.isArray(cache.semesters) || cache.semesters.length === 0) {
      const initId = 'sem_' + Date.now().toString(36);
      const initName = (cache.classInfo && cache.classInfo.semester) ? String(cache.classInfo.semester).trim() : 'Semester 1';
      cache.semesters = [{
        id: initId,
        name: initName || 'Semester 1',
        startDate: '2026-07-01',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        summary: {
          subjectsCount: cache.subjects.length,
          timetableCount: cache.timetable.length,
          attendanceCount: cache.attendance.length,
        },
      }];
      cache.activeSemesterId = initId;
      await DB.setMeta('semesters', cache.semesters);
      await DB.setMeta('activeSemesterId', initId);
    } else if (!cache.activeSemesterId || !cache.semesters.some((s) => s.id === cache.activeSemesterId)) {
      cache.activeSemesterId = cache.semesters[0].id;
      await DB.setMeta('activeSemesterId', cache.activeSemesterId);
    }
    // Normalize syncConfig field names — fall back to hardcoded defaults if DB record is stale
    const sc = await DB.getMeta('syncConfig', null) || {};
    const SC_DEFAULTS = {
      enabled: false,
      syncKey: '',
      supabaseUrl: 'https://dnslnjlpkshmaiwkbjuu.supabase.co',
      supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRuc2xuamxwa3NobWFpd2tianV1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwNTAxNTUsImV4cCI6MjEwNTYyNjE1NX0.pv1x2Rqe0eFuODCeqcG2Sgbn17ZYZq2WNioGRd6MidM',
      autoSync: true
    };
    const savedKey = (sc.syncKey || sc.key || '').trim();
    cache.syncConfig = {
      enabled:         sc.enabled !== undefined ? !!sc.enabled : !!savedKey,
      syncKey:         savedKey,
      supabaseUrl:     SC_DEFAULTS.supabaseUrl,
      supabaseAnonKey: SC_DEFAULTS.supabaseAnonKey,
      autoSync:        sc.autoSync        !== undefined ? sc.autoSync
                     : sc.auto           !== undefined ? sc.auto : SC_DEFAULTS.autoSync,
      lastSync:        sc.lastSync        || null,
    };
    applyTheme();
    if (window.SyncEngine && !window.SyncEngine._hasInit) {
      window.SyncEngine._hasInit = true;
      SyncEngine.init();
      // Live status indicator — updates the dot + text in Settings without a full re-render
      SyncEngine.onStatusChange((s) => {
        const el = document.getElementById('sync-status-text');
        if (!el) return;
        const dotColor = {
          synced:       'var(--present)',
          syncing:      'var(--warn, #f59e0b)',
          offline:      '#666',
          error:        'var(--absent)',
          unconfigured: '#444',
        }[s.status] || '#444';
        const label = {
          syncing:      'Syncing…',
          synced:       s.lastSync
            ? 'Last synced: ' + new Date(s.lastSync).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
            : 'Synced',
          offline:      'Offline — changes saved locally',
          error:        'Sync error — tap Sync Now to retry',
          unconfigured: 'Not configured — enter a Room Key above',
        }[s.status] || 'Unknown';
        el.innerHTML = `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${dotColor};flex-shrink:0"></span> ${label}`;
      });

      // Automatically refresh cache and active view when background or remote sync pulls updates
      window.addEventListener('app:data-synced', async (e) => {
        await loadCache();
        const currentRoute = (window.location.hash.slice(1).split('?')[0]) || 'dashboard';
        navigate(currentRoute);
        if (e.detail && e.detail.count > 0) {
          showToast(`Synced ${e.detail.count} update(s) automatically.`, 'info', 2200);
        }
      });
    }
  }

  function applyTheme() {
    const root = document.documentElement;
    let effective = cache.theme;
    if (effective === 'system') {
      effective = (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
    }
    if (effective === 'light') root.setAttribute('data-theme', 'light');
    else root.removeAttribute('data-theme');
  }

  function setActiveNav(key) { nav().innerHTML = Render.bottomNav(key); }

  // ------------------------------------------------------------------
  // Routes
  // ------------------------------------------------------------------
  const routes = [
    [/^#\/students\/new$/, () => viewStudentForm(null)],
    [/^#\/students\/([^/]+)\/edit$/, (m) => viewStudentForm(m[1])],
    [/^#\/students\/([^/]+)\/(absentees|monthly|subjects)$/, (m) => viewStudentDetail(m[1], m[2])],
    [/^#\/students\/([^/]+)$/, (m) => viewStudentDetail(m[1])],
    [/^#\/students$/, viewStudents],
    [/^#\/mark\/period\/([^/]+)\/(\d+)\/([^/]+)$/, (m) => viewMarkPeriod(m[1], parseInt(m[2], 10), decodeURIComponent(m[3]))],
    [/^#\/mark\/session\/([^/]+)\/(morning|afternoon)$/, (m) => viewMarkSession(m[1], m[2])],
    [/^#\/mark$/, viewMarkHome],
    [/^#\/subjects\/new$/, () => viewSubjectForm(null)],
    [/^#\/subjects\/([^/]+)\/edit$/, (m) => viewSubjectForm(decodeURIComponent(m[1]))],
    [/^#\/subjects\/([^/]+)$/, (m) => viewSubjectDetail(decodeURIComponent(m[1]))],
    [/^#\/subjects$/, viewSubjects],
    [/^#\/timetable$/, viewTimetable],
    [/^#\/ai-scan-timetable$/, viewAITimetableScan],
    [/^#\/semesters$/, viewSemesters],
    [/^#\/low-attendance$/, viewLowAttendance],
    [/^#\/calendar\/([^/]+)$/, (m) => viewCalendarDay(m[1])],
    [/^#\/calendar$/, viewCalendarHome],
    [/^#\/monthly$/, viewMonthlyStats],
    [/^#\/reports$/, viewReports],
    [/^#\/import$/, viewImport],
    [/^#\/backup$/, viewBackup],
    [/^#\/settings$/, viewSettings],
    [/^#\/more$/, viewMore],
    [/^#\/dashboard$/, viewDashboard],
  ];

  function navKeyForHash(hash) {
    if (hash.startsWith('#/students')) return 'students';
    if (hash.startsWith('#/mark')) return 'mark';
    if (hash.startsWith('#/subjects')) return 'subjects';
    if (hash.startsWith('#/dashboard') || hash === '' || hash === '#') return 'dashboard';
    return 'more';
  }

  const navHistory = [];
  let _isNavigatingBack = false;

  function fallbackParentHash(hash) {
    if (hash.startsWith('#/students/')) return '#/students';
    if (hash.startsWith('#/subjects/')) return '#/subjects';
    if (hash.startsWith('#/mark/')) return '#/mark';
    if (hash.startsWith('#/calendar/')) return '#/calendar';
    if (hash === '#/ai-scan-timetable') return '#/timetable';
    if (hash === '#/timetable' || hash === '#/semesters' || hash === '#/monthly' ||
        hash === '#/reports' || hash === '#/calendar' || hash === '#/low-attendance' ||
        hash === '#/import' || hash === '#/backup' || hash === '#/settings') return '#/more';
    return '#/dashboard';
  }

  function goBack() {
    if (document.getElementById('active-modal-container')) {
      closeModal();
      return;
    }
    const current = location.hash || '#/dashboard';
    if (navHistory.length > 1) {
      navHistory.pop();
      const prev = navHistory[navHistory.length - 1];
      if (prev && prev !== current) {
        _isNavigatingBack = true;
        location.hash = prev;
        return;
      }
    }
    const parent = fallbackParentHash(current);
    if (current !== '#/dashboard' && parent !== current) {
      _isNavigatingBack = true;
      location.hash = parent;
    }
  }

  async function dispatch() {
    const hash = location.hash || '#/dashboard';
    if (_isNavigatingBack) {
      _isNavigatingBack = false;
    } else if (navHistory[navHistory.length - 1] !== hash) {
      navHistory.push(hash);
      if (navHistory.length > 30) navHistory.shift();
    }
    await loadCache();
    setActiveNav(navKeyForHash(hash));
    for (const [re, handler] of routes) {
      const m = hash.match(re);
      if (m) { await handler(m); window.scrollTo(0, 0); return; }
    }
    await viewDashboard();
  }

  // ------------------------------------------------------------------
  // Views
  // ------------------------------------------------------------------
  async function viewDashboard() {
    const stats = getStats();
    const overall = Calc.classOverall(stats);
    const today = todayIso();
    const dayName = Render.dayNameOf(today);
    const todayEvent = (cache.academicCalendar && cache.academicCalendar[today]) || null;
    const todayRecs = cache.attendance.filter((a) => Norm.date(a.date) === today);
    const todaysTT = getTimetableForDate(today);
    const todayClasses = todaysTT.map((t) => {
      const subject = matchSubjectByNormCode(t.code);
      const code = subject ? subject.code : t.code;
      const recs = todayRecs.filter((a) =>
        Norm.period(a.period) === t.period &&
        Norm.isSameSubject(a.subjectCode, t.code, cache.subjects, cache.timetable)
      );
      return {
        period: t.period, time: t.time, code,
        subjectName: subject ? subject.name : t.subject,
        done: recs.length > 0,
        present: recs.filter((r) => r.status === 'P').length,
        absent: recs.filter((r) => r.status === 'A').length,
      };
    });
    const activeStudents = cache.students.filter((s) => s.active !== false);
    const totalStudents = activeStudents.length || cache.students.length;

    let presentTodayStr = '0/0';
    let absentTodayCount = 0;

    if (totalStudents > 0) {
      if (todayRecs.length > 0) {
        const absentStudents = activeStudents.filter((s) => todayRecs.some((r) => r.studentId === s.id && r.status === 'A'));
        const presentStudents = activeStudents.filter((s) => {
          const recs = todayRecs.filter((r) => r.studentId === s.id);
          return recs.length > 0 && recs.every((r) => r.status === 'P');
        });
        presentTodayStr = `${presentStudents.length}/${totalStudents}`;
        absentTodayCount = absentStudents.length;
      } else {
        presentTodayStr = `0/${totalStudents}`;
        absentTodayCount = 0;
      }
    }

    const now = new Date();
    const curMonthStats = Calc.monthly(cache.attendance, now.getFullYear(), now.getMonth() + 1, cache.academicCalendar);

    const activeSem = (cache.semesters || []).find((s) => s.id === cache.activeSemesterId);
    const data = {
      overallPct: overall.pct,
      currentMonthPct: curMonthStats.pct,
      currentMonthShort: curMonthStats.shortLabel,
      activeSemesterName: activeSem ? activeSem.name : ((cache.classInfo && cache.classInfo.semester) || 'Semester 1'),
      totalStudents,
      presentToday: presentTodayStr,
      absentToday: absentTodayCount,
      todayDayName: dayName,
      todayIso: today,
      todayEvent,
      todayClasses,
      threshold: cache.threshold,
      lowCount: Calc.lowAttendance(stats, cache.threshold).length,
      lastImport: cache.lastImport,
    };
    view().innerHTML = Render.dashboard(data);
  }

  function filteredSortedStudents() {
    const stats = getStats();
    let list = cache.students.map((s) => ({ ...s, pct: Calc.studentOverall(stats, s.id, cache.threshold, cache.allocatedPeriods).pct }));
    const q = studentsState.query.trim().toLowerCase();
    if (q) {
      list = list.filter((s) => (s.name || '').toLowerCase().includes(q) || (s.rollNo || '').toLowerCase().includes(q) || (s.regNo || '').toLowerCase().includes(q));
    }
    if (studentsState.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    else if (studentsState.sort === 'roll') {
      list.sort((a, b) => {
        const ra = parseInt(a.rollNo, 10);
        const rb = parseInt(b.rollNo, 10);
        if (!isNaN(ra) && !isNaN(rb)) return ra - rb;
        return (a.rollNo || '').localeCompare(b.rollNo || '');
      });
    }
    else if (studentsState.sort === 'high') list.sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
    else if (studentsState.sort === 'low') list.sort((a, b) => (a.pct ?? 101) - (b.pct ?? 101));
    return list;
  }

  async function viewStudents() {
    view().innerHTML = Render.studentsList({ students: filteredSortedStudents(), query: studentsState.query, sort: studentsState.sort, threshold: cache.threshold });
  }

  function rerenderStudentsListOnly() {
    view().innerHTML = Render.studentsList({ students: filteredSortedStudents(), query: studentsState.query, sort: studentsState.sort, threshold: cache.threshold });
    const input = document.getElementById('student-search');
    if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
  }

  let studentDetailFilter = {};
  let studentDetailTab = {};

  async function viewStudentDetail(id, tab) {
    const s = studentById(id);
    if (!s) { location.hash = '#/students'; return; }
    if (tab) studentDetailTab[s.id] = tab;
    const activeTab = studentDetailTab[s.id] || 'all';
    const sCanonId = s.id;
    const stats = getStats();
    const overall = Calc.studentOverall(stats, sCanonId, cache.threshold, cache.allocatedPeriods);
    const subjectNames = Object.fromEntries(cache.subjects.map((sub) => [sub.code, sub.name]));
    const byDate = new Map();
    cache.attendance.filter((a) => Norm.isSameStudent(a.studentId, s, cache.students) && (a.status === 'P' || a.status === 'A')).forEach((a) => {
      const d = Norm.date(a.date);
      if (!byDate.has(d)) byDate.set(d, { date: d, present: 0, absent: 0 });
      byDate.get(d)[a.status === 'P' ? 'present' : 'absent']++;
    });
    const recentDays = [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
    const monthlyStats = Calc.studentMonthlyStats(cache.attendance, sCanonId, cache.threshold, cache.academicCalendar);
    const absenceLog = Calc.studentAbsenceLog(cache.attendance, s, cache.students, cache.academicCalendar, subjectNames);
    const absenceMonthFilter = studentDetailFilter[s.id] || 'all';

    view().innerHTML = Render.studentDetail({
      student: s,
      stats: overall,
      monthlyStats,
      subjectNames,
      recentDays,
      threshold: cache.threshold,
      absenceLog,
      absenceMonthFilter,
      activeTab,
    });
  }

  async function viewStudentForm(id) {
    const s = id ? studentById(id) : null;
    view().innerHTML = Render.studentForm({ student: s });
  }

  async function viewMarkHome() {
    const date = Norm.date(markHomeState.date);
    const dayName = Render.dayNameOf(date);
    const calendarEvent = (cache.academicCalendar && cache.academicCalendar[date]) || null;
    const dateRecs = cache.attendance.filter((a) => Norm.date(a.date) === date);
    const tt = getTimetableForDate(date);
    const classes = tt.map((t) => {
      const subject = matchSubjectByNormCode(t.code);
      const code = subject ? subject.code : t.code;
      const recs = dateRecs.filter((a) =>
        Norm.period(a.period) === t.period &&
        Norm.isSameSubject(a.subjectCode, t.code, cache.subjects, cache.timetable)
      );
      return {
        period: t.period, time: t.time, code,
        subjectName: subject ? subject.name : t.subject,
        isOverride: !!t.isOverride,
        marked: recs.length > 0,
        present: recs.filter((r) => r.status === 'P').length,
        absent: recs.filter((r) => r.status === 'A').length,
      };
    });
    const hasDateOverrides = !!(cache.timetableOverrides && cache.timetableOverrides[date] && Object.keys(cache.timetableOverrides[date]).length > 0);
    view().innerHTML = Render.markHome({ date, dayName, classes, subjects: cache.subjects, today: todayIso(), calendarEvent, hasDateOverrides });
  }

  async function viewMarkPeriod(date, period, code) {
    const normDate = Norm.date(date);
    const normPeriod = Norm.period(period);
    const canonicalCode = Norm.resolveSubjectCode(code, cache.subjects, cache.timetable) || code;
    const subject = subjectByCode(canonicalCode) || { code: canonicalCode, name: canonicalCode };

    const existing = cache.attendance.filter((a) =>
      Norm.date(a.date) === normDate &&
      Norm.period(a.period) === normPeriod &&
      Norm.isSameSubject(a.subjectCode, code, cache.subjects, cache.timetable)
    );
    const existingByStudent = new Map();
    for (const r of existing) {
      existingByStudent.set(Norm.studentId(r.studentId), r);
    }
    const locked = existing.some((r) => r.locked);
    const activeStudents = (typeof Norm !== 'undefined' && Norm.sortStudents)
      ? Norm.sortStudents(cache.students.filter((s) => s.active !== false))
      : cache.students.filter((s) => s.active !== false);
    const rows = activeStudents.map((s) => {
      const rec = existingByStudent.get(Norm.studentId(s.id)) ||
                  existing.find((r) => Norm.isSameStudent(r.studentId, s, cache.students));
      return {
        studentId: s.id,
        name: s.name,
        rollNo: s.rollNo || '',
        regNo: s.regNo || '',
        status: rec ? rec.status : null,
      };
    });
    const calendarEvent = (cache.academicCalendar && cache.academicCalendar[normDate]) || null;
    markPeriodState = { date: normDate, period: normPeriod, code: canonicalCode, locked, rows, calendarEvent };
    view().innerHTML = Render.markPeriod({ date: normDate, period: normPeriod, subjectName: subject.name, locked, rows, calendarEvent });
  }

  function rerenderMarkPeriod() {
    const { date, period, code, locked, rows, calendarEvent } = markPeriodState;
    const subject = subjectByCode(code) || { code, name: code };
    view().innerHTML = Render.markPeriod({ date, period, subjectName: subject.name, locked, rows, calendarEvent });
  }

  async function viewMarkSession(date, session) {
    const normDate = Norm.date(date);
    const dayName = Render.dayNameOf(normDate);
    const isMorning = session === 'morning';
    const tt = getTimetableForDate(normDate);
    const sessionTT = tt.filter((t) => isMorning ? t.period <= 4 : t.period > 4);

    if (sessionTT.length === 0) {
      showToast(`No ${session} classes scheduled in timetable for ${dayName}.`, 'warn');
      location.hash = '#/mark';
      return;
    }

    const classes = sessionTT.map((t) => {
      const subject = matchSubjectByNormCode(t.code);
      return {
        period: t.period,
        code: subject ? subject.code : t.code,
        subjectName: subject ? subject.name : t.subject,
        time: t.time || '',
      };
    });

    const activeStudents = (typeof Norm !== 'undefined' && Norm.sortStudents)
      ? Norm.sortStudents(cache.students.filter((s) => s.active !== false))
      : cache.students.filter((s) => s.active !== false);
    const sessionPeriods = new Set(classes.map((c) => c.period));
    const existingRecs = cache.attendance.filter((a) =>
      Norm.date(a.date) === normDate &&
      sessionPeriods.has(Norm.period(a.period))
    );

    const rows = activeStudents.map((s) => {
      const stRecs = existingRecs.filter((r) => Norm.isSameStudent(r.studentId, s, cache.students));
      let status = 'P';
      if (stRecs.length > 0) {
        const aCount = stRecs.filter((r) => r.status === 'A').length;
        const pCount = stRecs.filter((r) => r.status === 'P').length;
        status = aCount > pCount ? 'A' : 'P';
      }
      return {
        studentId: s.id,
        name: s.name,
        rollNo: s.rollNo || '',
        regNo: s.regNo || '',
        status,
      };
    });

    markSessionState = { date: normDate, session, classes, rows };
    view().innerHTML = Render.markSession({ date: normDate, session, classes, rows, dayName });
  }

  function rerenderMarkSession() {
    const { date, session, classes, rows } = markSessionState;
    const dayName = Render.dayNameOf(date);
    view().innerHTML = Render.markSession({ date, session, classes, rows, dayName });
  }

  function getSubjectsWithStats() {
    const stats = getStats();
    const q = (subjectsState.query || '').trim().toLowerCase();
    let subjects = cache.subjects.map((s) => {
      const sum = Calc.subjectSummary(stats, s.code, cache.threshold, cache.allocatedPeriods);
      return {
        ...s,
        pct: sum.pct,
        conducted: sum.conducted || 0,
        allocated: cache.allocatedPeriods[s.code] || null,
      };
    });
    if (q) {
      subjects = subjects.filter((s) =>
        s.code.toLowerCase().includes(q) || (s.name || '').toLowerCase().includes(q)
      );
    }
    subjects.sort((a, b) => a.code.localeCompare(b.code));
    return subjects;
  }

  async function viewSubjects() {
    const allCount = cache.subjects.length;
    const subjects = getSubjectsWithStats();
    view().innerHTML = Render.subjectsList({
      subjects,
      totalCount: allCount,
      query: subjectsState.query,
      threshold: cache.threshold,
    });
  }

  function rerenderSubjectsListOnly() {
    const allCount = cache.subjects.length;
    const subjects = getSubjectsWithStats();
    view().innerHTML = Render.subjectsList({
      subjects,
      totalCount: allCount,
      query: subjectsState.query,
      threshold: cache.threshold,
    });
    const input = document.getElementById('subject-search');
    if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
  }

  async function viewSubjectForm(code) {
    const s = code ? subjectByCode(code) : null;
    if (code && !s) { location.hash = '#/subjects'; return; }
    const allocated = s ? (cache.allocatedPeriods[s.code] || '') : '';
    view().innerHTML = Render.subjectForm({ subject: s, allocated });
  }

  async function snapshotActiveSemester() {
    if (!cache.activeSemesterId) return;
    const list = [...(cache.semesters || [])];
    const idx = list.findIndex((s) => s.id === cache.activeSemesterId);
    if (idx === -1) return;
    const stats = getStats();
    const overall = Calc.classOverall(stats);
    list[idx] = {
      ...list[idx],
      updatedAt: new Date().toISOString(),
      summary: {
        subjectsCount: cache.subjects.length,
        timetableCount: cache.timetable.length,
        attendanceCount: cache.attendance.length,
        overallPct: overall.pct,
      },
      snapshot: {
        subjects: cache.subjects,
        timetable: cache.timetable,
        attendance: cache.attendance,
        allocatedPeriods: cache.allocatedPeriods || {},
        academicCalendar: cache.academicCalendar || {},
        lastImport: cache.lastImport || null,
        semesterLabel: list[idx].name,
      },
    };
    await DB.setMeta('semesters', list);
    cache.semesters = list;
  }

  async function switchToSemester(semId) {
    if (!semId || semId === cache.activeSemesterId) return;
    await snapshotActiveSemester();
    const target = (cache.semesters || []).find((s) => s.id === semId);
    if (!target) { showToast('Semester not found.', 'error'); return; }

    const snap = target.snapshot || {
      subjects: [], timetable: [], attendance: [],
      allocatedPeriods: {}, academicCalendar: {}, lastImport: null,
    };

    await DB.clearStore('subjects');
    await DB.clearStore('timetable');
    await DB.clearStore('attendance');
    if (snap.subjects && snap.subjects.length) await DB.putMany('subjects', snap.subjects);
    if (snap.timetable && snap.timetable.length) await DB.putMany('timetable', snap.timetable);
    if (snap.attendance && snap.attendance.length) await DB.putMany('attendance', snap.attendance);

    await DB.setMeta('allocatedPeriods', snap.allocatedPeriods || {});
    await DB.setMeta('academicCalendar', snap.academicCalendar || {});
    await DB.setMeta('lastImport', snap.lastImport || null);
    await DB.setMeta('activeSemesterId', target.id);
    const nextClassInfo = { ...(cache.classInfo || {}), semester: target.name };
    await DB.setMeta('classInfo', nextClassInfo);

    await loadCache();
    showToast(`Switched to ${target.name}.`, 'success');
    viewSemesters();
  }

  async function createNewSemester({ name, startDate, keepSubjects = false }) {
    await snapshotActiveSemester();
    const newId = 'sem_' + Date.now().toString(36);
    const effDate = Norm.date(startDate || todayIso());

    const nextSubjects = keepSubjects ? [...cache.subjects] : [];
    await DB.clearStore('subjects');
    await DB.clearStore('timetable');
    await DB.clearStore('attendance');
    if (nextSubjects.length) await DB.putMany('subjects', nextSubjects);

    await DB.setMeta('allocatedPeriods', {});
    await DB.setMeta('academicCalendar', {});
    await DB.setMeta('lastImport', null);
    await DB.setMeta('attendanceClearedAt', new Date().toISOString());
    await DB.setMeta('hasInitialized', true);

    const nextClassInfo = { ...(cache.classInfo || {}), semester: name };
    await DB.setMeta('classInfo', nextClassInfo);

    const newSem = {
      id: newId,
      name,
      startDate: effDate,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      summary: {
        subjectsCount: nextSubjects.length,
        timetableCount: 0,
        attendanceCount: 0,
        overallPct: null,
      },
      snapshot: null,
    };
    const nextSemesters = [...(cache.semesters || []), newSem];
    await DB.setMeta('semesters', nextSemesters);
    await DB.setMeta('activeSemesterId', newId);

    timetableState.effectiveDate = effDate;
    await loadCache();
    showToast(`Started ${name} with fresh attendance & timetable!`, 'success');
    viewSemesters();
  }

  async function viewSemesters() {
    const active = (cache.semesters || []).find((s) => s.id === cache.activeSemesterId);
    const stats = getStats();
    const overall = Calc.classOverall(stats);
    const semesters = (cache.semesters || []).map((s) => {
      if (s.id === cache.activeSemesterId) {
        return {
          ...s,
          isActive: true,
          summary: {
            subjectsCount: cache.subjects.length,
            timetableCount: getActiveWeeklyTimetable(null, todayIso()).filter((e) => !e.removed).length,
            attendanceCount: cache.attendance.length,
            overallPct: overall.pct,
          },
        };
      }
      return { ...s, isActive: false };
    });
    view().innerHTML = Render.semestersList({
      semesters,
      activeSemester: active,
      threshold: cache.threshold,
    });
  }

  async function viewAITimetableScan() {
    if (!ttScanState.effectiveDate) ttScanState.effectiveDate = timetableState.effectiveDate || todayIso();
    view().innerHTML = Render.aiTimetableScan(ttScanState);
  }

  async function viewTimetable() {
    const todayDay = Render.dayNameOf(todayIso());
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const day = timetableState.day && days.includes(timetableState.day)
      ? timetableState.day
      : (days.includes(todayDay) ? todayDay : 'Monday');
    timetableState.day = day;
    const effectiveDate = timetableState.effectiveDate || todayIso();
    timetableState.effectiveDate = effectiveDate;

    const entries = getActiveWeeklyTimetable(day, effectiveDate).filter((e) => !e.removed);
    const byPeriod = new Map(entries.map((e) => [e.period, e]));
    const slots = Array.from({ length: 8 }, (_, i) => {
      const p = i + 1;
      return { period: p, defaultTime: DEFAULT_PERIOD_TIMES[p], entry: byPeriod.get(p) || null };
    });
    view().innerHTML = Render.timetableManager({
      day,
      effectiveDate,
      revisions: getTimetableRevisions(),
      slots,
    });
  }

  function openTimetableSlotModal({ day = '', effectiveDate = '', period = 1, current = null, periodFixed = true, returnTo = 'timetable' }) {
    closeModal();
    const html = Render.timetableSlotModal({
      day,
      effectiveDate: effectiveDate || timetableState.effectiveDate || todayIso(),
      period,
      periodFixed,
      current,
      returnTo,
      defaultTime: DEFAULT_PERIOD_TIMES[period] || '',
      subjectOptions: getTimetableSubjectOptions(),
    });
    const div = document.createElement('div');
    div.id = 'active-modal-container';
    div.innerHTML = html;
    document.body.appendChild(div);
  }

  async function viewSubjectDetail(code, filter = 'all') {
    const subject = subjectByCode(code) || { code, name: code };
    const stats = getStats();
    const summary = Calc.subjectSummary(stats, subject.code, cache.threshold, cache.allocatedPeriods);
    let students = summary.students.map((r) => {
      const st = studentById(r.studentId) || {};
      return {
        ...r,
        name: st.name || '—',
        rollNo: st.rollNo || '',
      };
    });
    if (typeof Norm !== 'undefined' && Norm.sortStudents) {
      students = Norm.sortStudents(students);
    }
    const above = students.filter((s) => s.pct !== null && s.pct >= cache.threshold).length;
    const below = students.filter((s) => s.pct !== null && s.pct < cache.threshold).length;
    const monthlyStats = Calc.subjectMonthlyStats(cache.attendance, subject.code, cache.academicCalendar);
    view().innerHTML = Render.subjectDetail({
      code: subject.code,
      name: subject.name,
      pct: summary.pct,
      conducted: summary.conducted,
      monthlyStats,
      students,
      above,
      below,
      filter,
      threshold: cache.threshold,
      allocatedPeriods: cache.allocatedPeriods[subject.code] || cache.allocatedPeriods[code] || null,
    });
  }

  async function viewLowAttendance() {
    const threshold = lowAttThreshold ?? cache.threshold;
    const stats = getStats();
    const rows = Calc.lowAttendance(stats, threshold).map((r) => ({ ...r, name: (studentById(r.studentId) || {}).name || '—' }));
    view().innerHTML = Render.lowAttendance({ threshold, rows });
  }

  async function viewCalendarHome() {
    const declaredEvents = Object.values(cache.academicCalendar || {})
      .filter((e) => typeof Norm !== 'undefined' && Norm.isNoClassDay(e.type))
      .sort((a, b) => a.date.localeCompare(b.date));
    const dates = [...new Set(cache.attendance.map((a) => Norm.date(a.date)))].sort((a, b) => b.localeCompare(a)).slice(0, 15);
    view().innerHTML = Render.calendarHome({
      date: calendarState.date || todayIso(),
      declaredEvents,
      recentDates: dates,
    });
  }

  async function viewCalendarDay(date) {
    calendarState.date = date;
    const currentEvent = (cache.academicCalendar && cache.academicCalendar[date]) || null;
    const dayName = Render.dayNameOf(date);
    const tt = getTimetableForDate(date);

    // Extract all recorded periods for this day directly from cache.attendance
    // (so marked periods are always visible even if the day is declared as a leave or internal exam)
    const dayRecs = cache.attendance.filter((a) => Norm.date(a.date) === date && (a.status === 'P' || a.status === 'A'));
    const periodMap = new Map();
    for (const r of dayRecs) {
      const p = Norm.period(r.period);
      const sub = Norm.resolveSubjectCode(r.subjectCode, cache.subjects, cache.timetable) || r.subjectCode;
      const key = `${p}|${sub}`;
      if (!periodMap.has(key)) {
        periodMap.set(key, { period: p, subjectCode: sub, present: 0, absent: 0 });
      }
      const entry = periodMap.get(key);
      if (r.status === 'P') entry.present++;
      else if (r.status === 'A') entry.absent++;
    }
    const periods = [...periodMap.values()].sort((a, b) => a.period - b.period);

    view().innerHTML = Render.calendarDay({
      date,
      currentEvent,
      periods,
      totalRecords: dayRecs.length,
      timetable: tt,
    });
  }

  async function viewReports() {
    const stats = getStats();
    const overall = Calc.classOverall(stats);
    const subjects = cache.subjects.map((s) => {
      const sum = Calc.subjectSummary(stats, s.code, cache.threshold, cache.allocatedPeriods);
      return {
        code: s.code,
        name: s.name,
        pct: sum.pct,
        conducted: sum.conducted,
        present: sum.present,
        absent: sum.absent,
        above: sum.above,
        below: sum.below,
      };
    });
    subjects.sort((a, b) => a.code.localeCompare(b.code));

    const now = new Date();
    const currentMonth = Calc.monthly(cache.attendance, now.getFullYear(), now.getMonth() + 1, cache.academicCalendar);
    const studentsList = (typeof Norm !== 'undefined' && Norm.sortStudents)
      ? Norm.sortStudents(cache.students.filter((s) => s.active !== false))
      : cache.students.filter((s) => s.active !== false);

    view().innerHTML = Render.reports({
      classPct: overall.pct,
      subjects,
      studentsList,
      currentMonth,
      threshold: cache.threshold,
    });
  }

  async function viewMonthlyStats() {
    const monthlyList = Calc.allMonthlyStats(cache.attendance, cache.threshold, cache.allocatedPeriods, cache.academicCalendar);
    if (!monthlyState.selectedMonth) {
      monthlyState.selectedMonth = 'all';
    }
    const selectedMonth = monthlyState.selectedMonth || 'all';
    const selectedMonthData = monthlyList.find((m) => m.key === selectedMonth) || null;
    const studentMap = Object.fromEntries(cache.students.map((s) => [s.id, s]));
    const subjectNames = Object.fromEntries(cache.subjects.map((s) => [s.code, s.name]));

    view().innerHTML = Render.monthlyView({
      monthlyList,
      selectedMonth,
      selectedMonthData,
      monthlyStudentFilter: monthlyState.monthlyStudentFilter || 'all',
      studentMap,
      subjectNames,
      threshold: cache.threshold,
    });
  }

  async function viewMore() { view().innerHTML = Render.more(); }
  async function viewImport() { importState = null; view().innerHTML = Render.importHome(importUIState); }
  async function viewBackup() { view().innerHTML = Render.backup(); }
  async function viewSettings() {
    view().innerHTML = Render.settings({
      theme: cache.theme,
      classInfo: cache.classInfo,
      threshold: cache.threshold,
      syncConfig: cache.syncConfig,
      attendanceCount: cache.attendance.length,
    });
  }

  // ------------------------------------------------------------------
  // Actions
  // ------------------------------------------------------------------
  async function saveAttendanceRow(studentId, date, period, subjectCode, status, locked) {
    const s = Norm.resolveStudent(studentId, cache.students) || { id: studentId };
    const normDate = Norm.date(date);
    const normPeriod = Norm.period(period);
    const normSubj = Norm.resolveSubjectCode(subjectCode, cache.subjects, cache.timetable);
    const key = Norm.makeKey(s.id, normDate, normPeriod, normSubj);

    // Find existing record by canonical key or by student+date+period+subject matching
    const existing = cache.attendance.find((a) =>
      a.key === key ||
      (Norm.isSameStudent(a.studentId, s, cache.students) &&
       Norm.date(a.date) === normDate &&
       Norm.period(a.period) === normPeriod &&
       Norm.isSameSubject(a.subjectCode, normSubj, cache.subjects, cache.timetable))
    );

    const nowIso = new Date().toISOString();
    const record = {
      key,
      studentId: s.id,
      date: normDate,
      period: normPeriod,
      subjectCode: normSubj,
      status,
      source: 'manual',
      locked: locked !== undefined ? !!locked : (existing ? !!existing.locked : false),
      note: existing ? (existing.note || '') : '',
      importedAt: existing ? (existing.importedAt || nowIso) : nowIso,
      updatedAt: nowIso,
    };

    // Purge old key if it differed from canonical key
    if (existing && existing.key && existing.key !== key) {
      await DB.del('attendance', existing.key);
    }
    // Delete any other duplicate matching records
    const otherDups = cache.attendance.filter((a) =>
      a.key !== key &&
      Norm.isSameStudent(a.studentId, s, cache.students) &&
      Norm.date(a.date) === normDate &&
      Norm.period(a.period) === normPeriod &&
      Norm.isSameSubject(a.subjectCode, normSubj, cache.subjects, cache.timetable)
    );
    for (const d of otherDups) {
      await DB.del('attendance', d.key);
    }

    await DB.put('attendance', record);
    if (window.SyncEngine) SyncEngine.autoSync();
  }

  async function handleClick(e) {
    // Backdrop click-outside-to-close: only when the backdrop element itself
    // (not a descendant like the card, image, or a button inside it) is the
    // actual click target.
    if (e.target && e.target.id === 'app-modal-backdrop') {
      if (window.__resolveActiveModal) window.__resolveActiveModal(null);
      else closeModal();
      return;
    }
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'back') { goBack(); return; }

    // Generic confirm/prompt modal wiring (used by openConfirmModal/openPromptModal)
    if (action === 'confirm-modal-yes') { if (window.__resolveActiveModal) window.__resolveActiveModal(true); return; }
    if (action === 'confirm-modal-no') { if (window.__resolveActiveModal) window.__resolveActiveModal(false); return; }
    if (action === 'prompt-modal-ok') {
      const input = document.getElementById('prompt-modal-input');
      const val = input ? input.value : null;
      if (window.__resolveActiveModal) window.__resolveActiveModal(val);
      return;
    }
    if (action === 'prompt-modal-cancel') { if (window.__resolveActiveModal) window.__resolveActiveModal(null); return; }

    if (action === 'open-sort') {
      const modes = ['name', 'roll', 'low', 'high'];
      const nextIndex = (modes.indexOf(studentsState.sort) + 1) % modes.length;
      studentsState.sort = modes[nextIndex];
      rerenderStudentsListOnly();
      return;
    }
    if (action === 'set-student-sort') {
      studentsState.sort = btn.dataset.sort || 'name';
      rerenderStudentsListOnly();
      return;
    }

    if (action === 'set-allocated-periods') {
      // Quota is a SUBJECT property only. This action always requires a subject
      // code — there is no class-wide/default/student-level quota to set.
      const code = btn.dataset.code;
      if (!code) return;
      const cur = cache.allocatedPeriods[code] || '';
      const input = await openPromptModal({
        title: 'Semester Planned Periods',
        label: `Total periods planned for ${code} this semester`,
        value: cur,
        placeholder: 'e.g. 60',
      });
      if (input === null) return;
      const num = parseInt(String(input).trim(), 10);
      if (isNaN(num) || num <= 0) {
        showToast('Please enter a valid positive number.', 'error');
        return;
      }
      cache.allocatedPeriods[code] = num;
      await DB.setMeta('allocatedPeriods', cache.allocatedPeriods);
      if (window.SyncEngine) SyncEngine.autoSync();
      await viewSubjectDetail(code);
      showToast(`Semester planned periods for ${code} set to ${num}.`, 'success');
      return;
    }

    if (action === 'save-sync-config') {
      const syncKey  = (document.getElementById('sync-key')?.value || '').trim();
      const autoSync = !!document.getElementById('sync-auto')?.checked;
      // URL and anon key are hardcoded in SyncEngine — not read from DOM
      const enabled  = !!syncKey;
      cache.syncConfig = {
        ...cache.syncConfig,
        enabled, syncKey, autoSync,
        lastSync: cache.syncConfig?.lastSync || null,
      };
      if (window.SyncEngine) {
        await SyncEngine.saveConfig(cache.syncConfig);
        showToast('Connecting & syncing room…', 'info', 2000);
        const res = await SyncEngine.syncNow();
        await loadCache();
        showToast(res.message, res.success ? 'success' : 'error');
      } else {
        await DB.setMeta('syncConfig', cache.syncConfig);
        showToast('Sync settings saved.', 'success');
      }
      viewSettings();
      return;
    }

    if (action === 'copy-sync-key') {
      const key = (document.getElementById('sync-key')?.value || cache.syncConfig?.syncKey || '').trim();
      if (!key) { showToast('Enter a Sync Key first.', 'error'); return; }
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(key)
          .then(() => showToast('Sync key copied! 📋', 'success'))
          .catch(() => showToast('Copy manually: ' + key, 'info', 5000));
      } else {
        showToast('Your key: ' + key, 'success', 6000);
      }
      return;
    }

    if (action === 'sync-now') {
      if (!window.SyncEngine) {
        showToast('Sync engine is initializing. Please try again in a moment.', 'error');
        return;
      }
      const stEl = document.getElementById('sync-status-text');
      if (stEl) stEl.innerText = 'Status: Syncing...';
      const res = await SyncEngine.syncNow();
      await loadCache();
      showToast(res.message, res.success ? 'success' : 'error');
      const h = location.hash;
      if (h === '#/settings') viewSettings();
      else if (h === '#/dashboard' || h === '' || h === '#') viewDashboard();
      return;
    }

    if (action === 'go-mark-session') {
      location.hash = `#/mark/session/${btn.dataset.date}/${btn.dataset.session}`;
      return;
    }
    if (action === 'session-set-status') {
      const studentId = btn.dataset.student, status = btn.dataset.status;
      const row = markSessionState.rows.find((r) => r.studentId === studentId);
      if (row) {
        row.status = status;
        const wrap = btn.parentElement;
        if (wrap) {
          wrap.querySelectorAll('button').forEach((b) => {
            b.className = b.dataset.status === status ? (status === 'P' ? 'on p' : 'on a') : '';
          });
        }
        const countsEl = document.getElementById('mark-live-counts');
        if (countsEl) {
          const p = markSessionState.rows.filter(r => r.status === 'P').length;
          const a = markSessionState.rows.length - p;
          countsEl.innerHTML = `<span class="badge present">${p} P</span><span class="badge absent">${a} A</span>`;
        }
      }
      return;
    }
    if (action === 'session-mark-all') {
      const status = btn.dataset.status;
      markSessionState.rows.forEach((r) => { r.status = status; });
      rerenderMarkSession();
      return;
    }
    if (action === 'save-session') {
      const { date, session, classes, rows } = markSessionState;
      const records = [];
      const oldKeysToDelete = [];
      const nowIso = new Date().toISOString();
      const normDate = Norm.date(date);

      for (const c of classes) {
        const canonicalSubj = Norm.resolveSubjectCode(c.code, cache.subjects, cache.timetable) || c.code;
        const normPeriod = Norm.period(c.period);

        for (const r of rows) {
          if (r.status === 'P' || r.status === 'A') {
            const s = Norm.resolveStudent(r.studentId, cache.students) || { id: r.studentId };
            const key = Norm.makeKey(s.id, normDate, normPeriod, canonicalSubj);

            const existing = cache.attendance.find((a) =>
              a.key === key ||
              (Norm.isSameStudent(a.studentId, s, cache.students) &&
               Norm.date(a.date) === normDate &&
               Norm.period(a.period) === normPeriod &&
               Norm.isSameSubject(a.subjectCode, canonicalSubj, cache.subjects, cache.timetable))
            );

            if (existing && existing.key && existing.key !== key) {
              oldKeysToDelete.push(existing.key);
            }

            records.push({
              key,
              studentId: s.id,
              date: normDate,
              period: normPeriod,
              subjectCode: canonicalSubj,
              status: r.status,
              source: 'manual',
              locked: existing ? !!existing.locked : false,
              note: existing ? (existing.note || '') : '',
              importedAt: existing ? (existing.importedAt || nowIso) : nowIso,
              updatedAt: nowIso,
            });
          }
        }
      }

      for (const ok of oldKeysToDelete) {
        await DB.del('attendance', ok);
      }
      await DB.putMany('attendance', records);
      if (window.SyncEngine) SyncEngine.autoSync();
      await loadCache();
      showToast(`${session === 'morning' ? 'Morning' : 'Afternoon'} attendance saved for ${classes.length} classes!`, 'success');
      location.hash = '#/mark';
      return;
    }
    if (action === 'quick-mark-session-present') {
      const rawDate = btn.dataset.date;
      const date = Norm.date(rawDate);
      const session = btn.dataset.session;
      const dayName = Render.dayNameOf(date);
      const tt = getTimetableForDate(date);
      const isMorning = session === 'morning';
      const sessionTT = tt.filter((t) => isMorning ? t.period <= 4 : t.period > 4);
      if (sessionTT.length === 0) {
        showToast(`No ${session} classes scheduled in timetable for ${dayName}.`, 'warn');
        return;
      }
      const activeStudents = (typeof Norm !== 'undefined' && Norm.sortStudents)
        ? Norm.sortStudents(cache.students.filter((s) => s.active !== false))
        : cache.students.filter((s) => s.active !== false);
      const records = [];
      const oldKeysToDelete = [];
      const nowIso = new Date().toISOString();
      for (const t of sessionTT) {
        const canonicalCode = Norm.resolveSubjectCode(t.code, cache.subjects, cache.timetable) || t.code;
        const normPeriod = Norm.period(t.period);

        for (const s of activeStudents) {
          const key = Norm.makeKey(s.id, date, normPeriod, canonicalCode);
          const existing = cache.attendance.find((a) =>
            a.key === key ||
            (Norm.isSameStudent(a.studentId, s, cache.students) &&
             Norm.date(a.date) === date &&
             Norm.period(a.period) === normPeriod &&
             Norm.isSameSubject(a.subjectCode, canonicalCode, cache.subjects, cache.timetable))
          );
          if (existing && existing.key && existing.key !== key) {
            oldKeysToDelete.push(existing.key);
          }
          records.push({
            key,
            studentId: s.id,
            date,
            period: normPeriod,
            subjectCode: canonicalCode,
            status: 'P',
            source: 'manual',
            locked: existing ? !!existing.locked : false,
            note: existing ? (existing.note || '') : '',
            importedAt: existing ? (existing.importedAt || nowIso) : nowIso,
            updatedAt: nowIso,
          });
        }
      }
      for (const ok of oldKeysToDelete) {
        await DB.del('attendance', ok);
      }
      await DB.putMany('attendance', records);
      if (window.SyncEngine) SyncEngine.autoSync();
      await loadCache();
      showToast(`Marked all present for ${session} (${sessionTT.length} classes)!`, 'success');
      const h = location.hash;
      if (h === '#/dashboard' || h === '' || h === '#') {
        await viewDashboard();
      } else {
        await viewMarkHome();
      }
      return;
    }

    if (action === 'go-mark-period') {
      location.hash = `#/mark/period/${btn.dataset.date}/${btn.dataset.period}/${encodeURIComponent(btn.dataset.code)}`;
      return;
    }
    if (action === 'go-mark-manual') {
      const code = document.getElementById('manual-subject').value;
      const period = document.getElementById('manual-period').value;
      if (!code) { showToast('Choose a subject first.', 'error'); return; }
      location.hash = `#/mark/period/${markHomeState.date}/${period}/${encodeURIComponent(code)}`;
      return;
    }
    if (action === 'go-calendar-day') {
      const input = document.getElementById('cal-date');
      const date = (input && input.value) || btn.dataset.date || todayIso();
      location.hash = `#/calendar/${date}`;
      return;
    }

    if (action === 'set-status') {
      const studentId = btn.dataset.student, status = btn.dataset.status;
      if (markPeriodState.locked) {
        const ok = await openConfirmModal({
          title: 'Period is locked',
          message: 'This period is locked. Edit attendance anyway?',
          confirmLabel: 'Edit anyway',
        });
        if (!ok) return;
      }
      const row = markPeriodState.rows.find((r) => r.studentId === studentId);
      if (row) {
        row.status = row.status === status ? row.status : status;
        const wrap = btn.parentElement;
        if (wrap) {
          wrap.querySelectorAll('button').forEach((b) => {
            b.className = b.dataset.status === row.status ? (row.status === 'P' ? 'on p' : 'on a') : '';
          });
        }
        const countsEl = document.getElementById('mark-live-counts');
        if (countsEl) {
          const p = markPeriodState.rows.filter(r => r.status === 'P').length;
          const a = markPeriodState.rows.length - p;
          countsEl.innerHTML = `<span class="badge present">${p} P</span><span class="badge absent">${a} A</span>`;
        }
      }
      return;
    }
    if (action === 'mark-all') {
      if (markPeriodState.locked) {
        const ok = await openConfirmModal({
          title: 'Period is locked',
          message: 'This period is locked. Edit attendance anyway?',
          confirmLabel: 'Edit anyway',
        });
        if (!ok) return;
      }
      markPeriodState.rows.forEach((r) => { r.status = btn.dataset.status; });
      rerenderMarkPeriod();
      return;
    }
    if (action === 'toggle-lock') {
      markPeriodState.locked = !markPeriodState.locked;
      rerenderMarkPeriod();
      return;
    }
    if (action === 'save-period') {
      const { date, period, code, locked, rows } = markPeriodState;
      for (const r of rows) {
        if (r.status === 'P' || r.status === 'A') {
          await saveAttendanceRow(r.studentId, date, period, code, r.status, locked);
        }
      }
      await loadCache();
      showToast('Attendance saved.', 'success');
      location.hash = '#/mark';
      return;
    }

    if (action === 'open-new-semester-modal') {
      closeModal();
      const nextNum = (cache.semesters ? cache.semesters.length : 1) + 1;
      const html = Render.newSemesterModal({
        suggestedName: `Semester ${nextNum}`,
        today: todayIso(),
      });
      const div = document.createElement('div');
      div.id = 'active-modal-container';
      div.innerHTML = html;
      document.body.appendChild(div);
      return;
    }
    if (action === 'create-semester') {
      const name = (document.getElementById('new-sem-name')?.value || '').trim();
      const startDate = (document.getElementById('new-sem-date')?.value || '').trim() || todayIso();
      const keepSubjects = !!document.getElementById('new-sem-keep-subjects')?.checked;
      if (!name) { showToast('Semester name is required.', 'error'); return; }
      closeModal();
      await createNewSemester({ name, startDate, keepSubjects });
      return;
    }
    if (action === 'switch-semester') {
      const semId = btn.dataset.id;
      await switchToSemester(semId);
      return;
    }
    if (action === 'delete-semester') {
      const semId = btn.dataset.id;
      if (semId === cache.activeSemesterId) {
        showToast('Cannot delete the currently active semester.', 'error');
        return;
      }
      const target = (cache.semesters || []).find((s) => s.id === semId);
      const ok = await openConfirmModal({
        title: `Delete ${target ? target.name : 'Semester'}?`,
        message: 'Permanently delete this archived semester and its attendance/timetable records?',
        confirmLabel: 'Delete',
        danger: true,
      });
      if (!ok) return;
      const nextList = (cache.semesters || []).filter((s) => s.id !== semId);
      await DB.setMeta('semesters', nextList);
      await loadCache();
      showToast('Archived semester deleted.', 'success');
      viewSemesters();
      return;
    }

    if (action === 'trigger-tt-scan-file') {
      const inp = document.getElementById('tt-scan-file');
      if (inp) inp.click();
      return;
    }
    if (action === 'clear-tt-scan-image') {
      const textEl = document.getElementById('tt-scan-text');
      const dateEl = document.getElementById('tt-scan-effective-date');
      const keyEl = document.getElementById('tt-scan-gemini-key');
      if (textEl) ttScanState.text = textEl.value;
      if (dateEl && dateEl.value) ttScanState.effectiveDate = dateEl.value;
      if (keyEl) ttScanState.geminiKey = keyEl.value.trim();
      ttScanState.imageBase64 = '';
      ttScanState.mimeType = '';
      ttScanState.imageName = '';
      ttScanState.imagePreviewUrl = '';
      ttScanState.error = '';
      viewAITimetableScan();
      return;
    }
    if (action === 'run-ai-tt-scan') {
      if (ttScanState.loading) return;
      const textEl = document.getElementById('tt-scan-text');
      const dateEl = document.getElementById('tt-scan-effective-date');
      const keyEl = document.getElementById('tt-scan-gemini-key');
      ttScanState.text = textEl ? textEl.value : ttScanState.text;
      ttScanState.effectiveDate = (dateEl && dateEl.value) ? dateEl.value : todayIso();
      let apiKey = keyEl ? keyEl.value.trim() : '';
      if (!apiKey && typeof localStorage !== 'undefined') apiKey = (localStorage.getItem('gemini_api_key') || '').trim();
      if (!apiKey) {
        apiKey = await openPromptModal({
          title: 'Google Gemini API Key',
          label: 'Enter your Gemini API key (free at aistudio.google.com):',
          placeholder: 'AIzaSy...',
          numeric: false,
        });
        apiKey = (apiKey || '').trim();
        if (apiKey && keyEl) keyEl.value = apiKey;
      }
      if (!apiKey) { showToast('Gemini API key is required for AI scan.', 'error'); return; }
      ttScanState.geminiKey = apiKey;
      if (typeof localStorage !== 'undefined') localStorage.setItem('gemini_api_key', apiKey);
      if (!ttScanState.imageBase64 && (!ttScanState.text || !ttScanState.text.trim())) {
        showToast('Upload a timetable image or paste timetable text first.', 'error');
        return;
      }
      ttScanState.loading = true;
      ttScanState.error = '';
      viewAITimetableScan();
      try {
        const res = await Importer.scanTimetableWithAI({
          apiKey,
          imageBase64: ttScanState.imageBase64,
          mimeType: ttScanState.mimeType,
          text: ttScanState.text,
          existingSubjects: cache.subjects,
        });
        res.subjects = res.subjects.map((s) => ({
          ...s,
          selected: true,
          exists: cache.subjects.some((ex) => Norm.isSameSubject(ex.code, s.code, cache.subjects, [])),
        }));
        ttScanState.result = res;
        ttScanState.error = '';
        showToast(`Detected ${res.subjects.length} subjects & ${res.timetable.length} timetable slots!`, 'success');
      } catch (err) {
        ttScanState.error = err.message || 'Unknown error during Gemini scan';
        showToast('AI scan error: ' + ttScanState.error, 'error', 4500);
      } finally {
        ttScanState.loading = false;
        viewAITimetableScan();
      }
      return;
    }
    if (action === 'run-offline-tt-parse') {
      const textEl = document.getElementById('tt-scan-text');
      const dateEl = document.getElementById('tt-scan-effective-date');
      ttScanState.text = textEl ? textEl.value : ttScanState.text;
      ttScanState.effectiveDate = (dateEl && dateEl.value) ? dateEl.value : todayIso();
      if (!ttScanState.text || !ttScanState.text.trim()) {
        showToast('Paste timetable text first (e.g. Mon: P1 AMED, P2 QCD).', 'error');
        return;
      }
      const res = Importer.parseTimetableTextOffline(ttScanState.text, cache.subjects);
      res.subjects = res.subjects.map((s) => ({
        ...s,
        selected: true,
        exists: cache.subjects.some((ex) => Norm.isSameSubject(ex.code, s.code, cache.subjects, [])),
      }));
      ttScanState.result = res;
      viewAITimetableScan();
      showToast(`Parsed ${res.subjects.length} subjects & ${res.timetable.length} timetable slots.`, 'success');
      return;
    }
    if (action === 'commit-ai-tt-scan') {
      const res = ttScanState.result;
      if (!res) return;
      const effDate = Norm.date((document.getElementById('tt-scan-effective-date')?.value) || ttScanState.effectiveDate || todayIso());
      const selectedSubjects = res.subjects.filter((s) => s.selected !== false);
      let addedSubjects = 0;
      for (const s of selectedSubjects) {
        if (!cache.subjects.some((ex) => Norm.isSameSubject(ex.code, s.code, cache.subjects, []))) {
          await DB.put('subjects', { code: s.code, name: s.name });
          addedSubjects++;
        }
      }
      if (res.timetable && res.timetable.length > 0) {
        const revEntries = await ensureTimetableRevision(effDate);
        for (const slot of res.timetable) {
          const existing = revEntries.find((e) => e.day && e.day.toLowerCase() === slot.day.toLowerCase() && e.period === slot.period);
          const entry = existing
            ? { ...existing, code: slot.code, subject: slot.subject, time: slot.time || DEFAULT_PERIOD_TIMES[slot.period] || '', removed: false }
            : { day: slot.day, period: slot.period, time: slot.time || DEFAULT_PERIOD_TIMES[slot.period] || '', code: slot.code, subject: slot.subject, version: 'rev_' + effDate, effectiveFrom: effDate, effectiveUntil: null };
          await DB.put('timetable', entry);
        }
      }
      timetableState.effectiveDate = effDate;
      ttScanState = { imageBase64: '', mimeType: '', imageName: '', imagePreviewUrl: '', text: '', effectiveDate: effDate, result: null };
      await loadCache();
      if (window.SyncEngine && cache.syncConfig?.enabled) SyncEngine.autoSync();
      showToast(`Saved ${addedSubjects} new subject(s) & ${res.timetable.length} timetable slot(s)!`, 'success');
      location.hash = '#/timetable';
      return;
    }

    if (action === 'select-timetable-day') {
      timetableState.day = btn.dataset.day || 'Monday';
      viewTimetable();
      return;
    }
    if (action === 'select-timetable-revision') {
      timetableState.effectiveDate = btn.dataset.date || todayIso();
      viewTimetable();
      return;
    }
    if (action === 'edit-timetable-slot') {
      const day = btn.dataset.day || timetableState.day || 'Monday';
      const effDate = timetableState.effectiveDate || todayIso();
      const period = parseInt(btn.dataset.period, 10);
      const existing = getActiveWeeklyTimetable(day, effDate).find((e) => e.period === period && !e.removed) || null;
      openTimetableSlotModal({ day, effectiveDate: effDate, period, current: existing, periodFixed: true, returnTo: 'timetable' });
      return;
    }
    if (action === 'swap-date-period') {
      const date = Norm.date(btn.dataset.date || markHomeState.date);
      const day = Render.dayNameOf(date);
      const period = parseInt(btn.dataset.period, 10);
      const current = getTimetableForDate(date).find((t) => t.period === period) || null;
      openTimetableSlotModal({ day, effectiveDate: date, period, current, periodFixed: true, returnTo: 'mark' });
      return;
    }
    if (action === 'add-date-period') {
      const date = Norm.date(btn.dataset.date || markHomeState.date);
      const day = Render.dayNameOf(date);
      const existing = getTimetableForDate(date);
      const used = new Set(existing.map((e) => e.period));
      let freeP = 1;
      for (let i = 1; i <= 8; i++) { if (!used.has(i)) { freeP = i; break; } }
      openTimetableSlotModal({ day, effectiveDate: date, period: freeP, current: null, periodFixed: false, returnTo: 'mark' });
      return;
    }
    if (action === 'save-timetable-slot') {
      const effDate = Norm.date(btn.dataset.date || timetableState.effectiveDate || todayIso());
      const day = btn.dataset.day || Render.dayNameOf(effDate);
      const returnTo = btn.dataset.return || 'timetable';
      const codeEl = document.getElementById('tt-slot-subject');
      const periodEl = document.getElementById('tt-slot-period');
      const timeEl = document.getElementById('tt-slot-time');
      const code = codeEl ? codeEl.value.trim() : '';
      const period = periodEl ? parseInt(periodEl.value, 10) : 1;
      const time = (timeEl ? timeEl.value.trim() : '') || DEFAULT_PERIOD_TIMES[period] || '';
      if (!code) { showToast('Please select a subject or activity.', 'error'); return; }

      const opt = getTimetableSubjectOptions().find((o) => o.code === code) || subjectByCode(code) || { code, name: code };
      if (!cache.subjects.some((s) => Norm.isSameSubject(s.code, opt.code, cache.subjects, []))) {
        await DB.put('subjects', { code: opt.code, name: opt.name });
      }

      const revEntries = await ensureTimetableRevision(effDate);
      const existing = revEntries.find((e) => e.day && e.day.toLowerCase() === day.toLowerCase() && e.period === period);
      const entry = existing
        ? { ...existing, code: opt.code, subject: opt.name, time, removed: false }
        : { day, period, time, code: opt.code, subject: opt.name, version: 'rev_' + effDate, effectiveFrom: effDate, effectiveUntil: null };
      await DB.put('timetable', entry);
      await loadCache();
      closeModal();
      if (window.SyncEngine && cache.syncConfig?.enabled) SyncEngine.autoSync();
      showToast(`Saved ${day} P${period} (${opt.code}) from ${Render.fmtDateShort(effDate)} onwards.`, 'success');
      if (returnTo === 'mark') viewMarkHome();
      else viewTimetable();
      return;
    }
    if (action === 'clear-timetable-slot') {
      const effDate = Norm.date(btn.dataset.date || timetableState.effectiveDate || todayIso());
      const day = btn.dataset.day || Render.dayNameOf(effDate);
      const returnTo = btn.dataset.return || 'timetable';
      const period = parseInt(btn.dataset.period, 10);

      const revEntries = await ensureTimetableRevision(effDate);
      const existing = revEntries.find((e) => e.day && e.day.toLowerCase() === day.toLowerCase() && e.period === period);
      if (existing && existing.id !== undefined) {
        await DB.put('timetable', { ...existing, removed: true });
      }
      await loadCache();
      closeModal();
      if (window.SyncEngine && cache.syncConfig?.enabled) SyncEngine.autoSync();
      showToast(`Removed ${day} P${period} from ${Render.fmtDateShort(effDate)} onwards.`, 'success');
      if (returnTo === 'mark') viewMarkHome();
      else viewTimetable();
      return;
    }

    if (action === 'add-subject') { location.hash = '#/subjects/new'; return; }
    if (action === 'edit-subject') { location.hash = `#/subjects/${encodeURIComponent(btn.dataset.code)}/edit`; return; }
    if (action === 'save-subject') {
      const origCode = btn.dataset.code || '';
      const rawCode = document.getElementById('sf-code').value.trim().toUpperCase();
      const name = document.getElementById('sf-name').value.trim();
      const allocRaw = document.getElementById('sf-allocated').value.trim();
      if (!rawCode) { showToast('Subject code is required.', 'error'); return; }
      if (!name) { showToast('Subject name is required.', 'error'); return; }

      const code = origCode || rawCode;
      if (!origCode) {
        const dup = cache.subjects.find((s) => Norm.codeClean(s.code) === Norm.codeClean(code));
        if (dup) {
          showToast(`Subject "${dup.code}" already exists.`, 'error');
          return;
        }
      }

      await DB.put('subjects', { code, name });

      const allocNum = parseInt(allocRaw, 10);
      const nextAlloc = { ...(cache.allocatedPeriods || {}) };
      if (!isNaN(allocNum) && allocNum > 0) {
        nextAlloc[code] = allocNum;
      } else if (origCode && allocRaw === '') {
        delete nextAlloc[code];
      }
      await DB.setMeta('allocatedPeriods', nextAlloc);

      await loadCache();
      if (window.SyncEngine && cache.syncConfig?.enabled) {
        SyncEngine.autoSync();
      }
      showToast(origCode ? `Updated ${code}.` : `Added subject ${code}.`, 'success');
      location.hash = origCode ? `#/subjects/${encodeURIComponent(code)}` : '#/subjects';
      return;
    }
    if (action === 'delete-subject') {
      const code = btn.dataset.code;
      const ok = await openConfirmModal({
        title: `Remove ${code}?`,
        message: 'Remove this subject from the list? Any existing attendance history will be preserved.',
        confirmLabel: 'Remove',
        danger: true,
      });
      if (!ok) return;
      await DB.del('subjects', code);
      const nextAlloc = { ...(cache.allocatedPeriods || {}) };
      delete nextAlloc[code];
      await DB.setMeta('allocatedPeriods', nextAlloc);
      await loadCache();
      if (window.SyncEngine && cache.syncConfig?.enabled) {
        SyncEngine.autoSync();
      }
      showToast(`Removed subject ${code}.`, 'success');
      location.hash = '#/subjects';
      return;
    }

    if (action === 'add-student') { location.hash = '#/students/new'; return; }
    if (action === 'edit-student') { location.hash = `#/students/${btn.dataset.id}/edit`; return; }
    if (action === 'save-student') {
      const name = document.getElementById('f-name').value.trim();
      if (!name) { showToast('Name is required.', 'error'); return; }
      const regNo = document.getElementById('f-regno').value.trim();
      const rollNo = document.getElementById('f-rollno').value.trim();
      const id = btn.dataset.id;
      const nameKey = Importer.nameKey(name);
      if (id) {
        const existing = studentById(id);
        await DB.put('students', { ...existing, name, regNo, rollNo, nameKey });
      } else {
        await DB.put('students', { id: 'stu_' + Date.now().toString(36), name, regNo, rollNo, nameKey, active: true });
      }
      await loadCache();
      location.hash = '#/students';
      return;
    }
    if (action === 'delete-student') {
      const ok = await openConfirmModal({
        title: 'Remove student',
        message: 'Remove this student? Their recorded attendance history will be kept but no longer shown against a name.',
        confirmLabel: 'Remove',
        danger: true,
      });
      if (!ok) return;
      const studentId = btn.dataset.id;
      await DB.del('students', studentId);
      cache.students = cache.students.filter((s) => s.id !== studentId);
      if (window.SyncEngine && cache.syncConfig?.enabled) {
        await SyncEngine.pushNow().catch(() => {});
      }
      await loadCache();
      showToast('Student removed.', 'success');
      location.hash = '#/students';
      return;
    }

    if (action === 'set-threshold') {
      lowAttThreshold = parseInt(btn.dataset.value, 10);
      viewLowAttendance();
      return;
    }
    if (action === 'set-threshold-default') {
      await DB.setMeta('threshold', parseInt(btn.dataset.value, 10));
      await loadCache();
      viewSettings();
      return;
    }
    if (action === 'set-theme') {
      await DB.setMeta('theme', btn.dataset.value);
      await loadCache();
      viewSettings();
      return;
    }
    if (action === 'save-class-info') {
      const info = {
        className: document.getElementById('s-classname').value.trim(),
        department: document.getElementById('s-dept').value.trim(),
        section: document.getElementById('s-section').value.trim(),
        semester: document.getElementById('s-semester').value.trim(),
        academicYear: document.getElementById('s-year').value.trim(),
      };
      await DB.setMeta('classInfo', info);
      showToast('Class setup saved.', 'success');
      return;
    }

    if (action === 'prompt-clear-attendance') {
      const count = cache.attendance.length;
      const ok = await openConfirmModal({
        title: 'Clear Attendance Data?',
        message: `Current attendance records:
${count.toLocaleString()}

This action will permanently remove:
${count.toLocaleString()} attendance records

Students, subjects, timetable, quota settings, and settings will NOT be deleted.

You can import a fresh Excel attendance file afterwards.`,
        confirmLabel: 'Clear Attendance Data',
        danger: true,
      });
      if (!ok) return;

      // 1. Clear local IndexedDB attendance store and reset import metadata
      await DB.clearStore('attendance');
      await DB.setMeta('lastImport', null);
      const nowIso = new Date().toISOString();
      await DB.setMeta('attendanceClearedAt', nowIso);
      await DB.setMeta('hasInitialized', true);

      // 2. Clear in-memory attendance cache
      cache.attendance = [];
      cache.lastImport = null;

      // 3. Push cleared state directly to Supabase cloud sync if configured
      if (window.SyncEngine) {
        if (typeof SyncEngine.pushClearedAttendance === 'function') {
          await SyncEngine.pushClearedAttendance().catch((err) => console.warn('Sync push cleared attendance error:', err));
        } else if (cache.syncConfig?.enabled) {
          await SyncEngine.pushNow().catch((err) => console.warn('Sync push error:', err));
        }
      }

      await loadCache();
      showToast('Attendance data cleared successfully (0 records).');
      viewSettings();
      return;
    }

    if (action === 'restore-initial-data') {
      if (typeof INITIAL_DATA === 'undefined' || !INITIAL_DATA.students) {
        showToast('Up-to-date dataset not available.', 'error');
        return;
      }
      try {
        await DB.clearStore('students');
        await DB.clearStore('subjects');
        await DB.clearStore('timetable');
        await DB.clearStore('attendance');
        await DB.putMany('students', INITIAL_DATA.students);
        await DB.putMany('subjects', INITIAL_DATA.subjects);
        await DB.putMany('timetable', INITIAL_DATA.timetable);
        await DB.putMany('attendance', INITIAL_DATA.attendance);
        await loadCache();
        showToast(`Loaded all 11 students and ${INITIAL_DATA.attendance.length} records up to 15/10/2026!`, 'success');
        location.hash = '#/dashboard';
      } catch (err) {
        showToast('Failed to load data: ' + err.message, 'error');
      }
      return;
    }

    if (action === 'prompt-factory-reset') {
      const ok = await openConfirmModal({
        title: 'Factory Reset?',
        message: `This will permanently erase ALL application data:
• All attendance records
• All students
• All subjects
• Timetable
• Class settings and quotas
• Academic calendar
• Cloud synchronization data

This cannot be undone.`,
        confirmLabel: 'Erase Everything',
        danger: true,
      });
      if (!ok) return;

      // 1. Wipe remote database in Supabase and cancel background sync polling
      if (window.SyncEngine && typeof SyncEngine.factoryReset === 'function') {
        try {
          await SyncEngine.factoryReset();
        } catch (e) {
          console.warn('SyncEngine factoryReset error:', e);
        }
      }

      // 2. Clear all local IndexedDB object stores
      try {
        await DB.clearAll();
      } catch (e) {
        console.warn('DB clearAll error:', e);
        for (const store of ['attendance', 'students', 'subjects', 'timetable', 'meta', 'imports']) {
          await DB.clearStore(store).catch(() => {});
        }
      }

      // 3. Delete and recreate the IndexedDB database to guarantee a completely fresh state
      try {
        await DB.deleteDatabase();
        await DB.open();
        await DB.setMeta('hasInitialized', true);
        await DB.setMeta('appVersion', '1.1.0');
      } catch (e) {
        console.warn('DB deleteDatabase error:', e);
      }

      // 4. Wipe browser web storage
      try {
        if (typeof localStorage !== 'undefined') localStorage.clear();
        if (typeof sessionStorage !== 'undefined') sessionStorage.clear();
      } catch (e) {}

      // 5. Reset all in-memory application cache to clean initial defaults
      _hasMigratedAttendance = false;
      cache = {
        students: [],
        subjects: [],
        timetable: [],
        attendance: [],
        threshold: 75,
        theme: 'system',
        classInfo: {},
        lastImport: null,
        allocatedPeriods: {},
        academicCalendar: {},
        syncConfig: {
          enabled: false,
          syncKey: '',
          supabaseUrl: 'https://dnslnjlpkshmaiwkbjuu.supabase.co',
          supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRuc2xuamxwa3NobWFpd2tianV1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwNTAxNTUsImV4cCI6MjEwNTYyNjE1NX0.pv1x2Rqe0eFuODCeqcG2Sgbn17ZYZq2WNioGRd6MidM',
          autoSync: true,
        },
      };

      studentsState.query = '';
      studentsState.sort = 'name';
      markHomeState.date = todayIso();
      calendarState.date = todayIso();
      monthlyState.selectedMonth = null;
      monthlyState.monthlyStudentFilter = 'all';
      lowAttThreshold = null;
      markPeriodState = null;
      markSessionState = null;
      importState = null;
      backupPending = false;

      applyTheme();
      showToast('Application and database reset to factory state.');
      location.hash = '#/dashboard';
      dispatch();
      return;
    }

    if (action === 'save-calendar-status') {
      const dt = btn.dataset.date || calendarState.date;
      const sel = document.getElementById('cal-status-select');
      const inp = document.getElementById('cal-reason-input');
      const type = sel ? sel.value : 'NORMAL';
      const reason = inp ? inp.value.trim() : '';

      if (!cache.academicCalendar) cache.academicCalendar = {};
      if (type === 'NORMAL') {
        delete cache.academicCalendar[dt];
      } else {
        cache.academicCalendar[dt] = {
          date: dt,
          type,
          reason: reason || Norm.getCalendarTypeMeta(type).label,
          updatedAt: new Date().toISOString(),
        };
      }
      await DB.setMeta('academicCalendar', cache.academicCalendar);
      await loadCache();
      if (window.SyncEngine && cache.syncConfig?.enabled) {
        SyncEngine.sync({ force: true }).catch(() => {});
      }
      showToast(`Calendar status saved for ${Render.fmtDate(dt)}.`);
      viewCalendarDay(dt);
      return;
    }

    if (action === 'remove-calendar-status') {
      const dt = btn.dataset.date || calendarState.date;
      if (cache.academicCalendar && cache.academicCalendar[dt]) {
        delete cache.academicCalendar[dt];
        await DB.setMeta('academicCalendar', cache.academicCalendar);
        await loadCache();
        if (window.SyncEngine && cache.syncConfig?.enabled) {
          SyncEngine.sync({ force: true }).catch(() => {});
        }
        showToast(`Restored ${Render.fmtDate(dt)} as normal working day.`);
        viewCalendarDay(dt);
      }
      return;
    }

    if (action === 'clear-day-attendance') {
      const dt = btn.dataset.date || calendarState.date;
      const count = cache.attendance.filter((a) => Norm.date(a.date) === dt).length;
      const ok = await openConfirmModal({
        title: 'Delete Marked Records?',
        message: `Delete all ${count} attendance record(s) marked for ${Render.fmtDate(dt)}?\n\nThis permanently removes them from the database.`,
        confirmLabel: 'Delete Records',
        danger: true,
      });
      if (!ok) return;
      await DB.deleteAttendanceByDate(dt);
      cache.attendance = cache.attendance.filter((a) => Norm.date(a.date) !== dt);
      if (window.SyncEngine && cache.syncConfig?.enabled) {
        await SyncEngine.pushNow().catch(() => {});
      }
      await loadCache();
      showToast(`Deleted ${count} attendance record(s) for ${Render.fmtDate(dt)}.`);
      viewCalendarDay(dt);
      return;
    }

    if (action === 'cancel-import') { importState = null; viewImport(); return; }
    if (action === 'commit-import') {
      if (!importState) return;
      const skipHolidaysInput = document.getElementById('import-skip-holidays');
      const skipHolidays = skipHolidaysInput ? skipHolidaysInput.checked : true;
      const addLeavesInput = document.getElementById('import-add-detected-leaves');
      const addDetectedLeaves = addLeavesInput ? addLeavesInput.checked : false;
      const result = await Importer.commitImport(importState.analysis, importState.planResult, {}, { skipHolidays, addDetectedLeaves });
      await loadCache();
      if (window.SyncEngine) SyncEngine.autoSync();
      const resultBox = document.getElementById('import-result');
      if (resultBox) resultBox.innerHTML = Render.importSuccess(result);
      showToast(`Import complete — ${result.written} record(s) written.`, 'success');
      return;
    }
    if (action === 'import-done') { location.hash = '#/dashboard'; return; }

    if (action === 'switch-import-tab') {
      importUIState.tab = btn.dataset.tab || 'excel';
      viewImport();
      return;
    }

    if (action === 'ai-paste-sample') {
      const ta = document.getElementById('ai-raw-text');
      if (ta) {
        ta.value = `Attendance for 15/10/2026\nForenoon Absentees:\nKarthick S\nAfternoon Absentees:\nKarthick S, Nithish Kumar R\nEveryone else present`;
        importUIState.aiText = ta.value;
      }
      return;
    }

    if (action === 'ai-parse-smart') {
      const dtInput = document.getElementById('ai-target-date');
      const ta = document.getElementById('ai-raw-text');
      const targetDate = dtInput ? dtInput.value : importUIState.targetDate;
      const text = ta ? ta.value : importUIState.aiText;
      if (!text || !text.trim()) {
        showToast('Please paste attendance text first', 'error');
        return;
      }
      importUIState.targetDate = targetDate;
      importUIState.aiText = text;
      const parsed = Importer.parseAIAttendanceText(text, { targetDate }, { students: cache.students, timetable: cache.timetable, subjects: cache.subjects });
      importUIState.aiParsedStudents = parsed;
      const resEl = document.getElementById('ai-parse-result');
      if (resEl) {
        resEl.innerHTML = Render.renderAIParsedPreview(parsed, targetDate);
      }
      showToast(`Parsed attendance for ${parsed.length} students.`, 'success');
      return;
    }

    if (action === 'ai-parse-gemini') {
      const dtInput = document.getElementById('ai-target-date');
      const ta = document.getElementById('ai-raw-text');
      const keyInput = document.getElementById('ai-gemini-key');
      const targetDate = dtInput ? dtInput.value : importUIState.targetDate;
      const text = ta ? ta.value : importUIState.aiText;
      let apiKey = keyInput ? keyInput.value.trim() : '';
      if (!apiKey && typeof localStorage !== 'undefined') {
        apiKey = localStorage.getItem('gemini_api_key') || '';
      }
      if (!apiKey) {
        apiKey = await openPromptModal({
          title: 'Google Gemini API Key',
          label: 'Enter your Gemini API key (free at aistudio.google.com):',
          placeholder: 'AIzaSy...',
          numeric: false,
        });
        if (apiKey && keyInput) keyInput.value = apiKey;
      }
      if (!apiKey) {
        showToast('Gemini API key is required. (Or use Instant Smart Parse!)', 'error');
        return;
      }
      if (typeof localStorage !== 'undefined') localStorage.setItem('gemini_api_key', apiKey);
      if (!text || !text.trim()) {
        showToast('Please paste attendance text first', 'error');
        return;
      }
      if (btn.disabled) return;
      const origHtml = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner"></span> Scanning with Gemini...';
      try {
        const rawJson = await Importer.callGeminiAI(apiKey, text, cache.students, targetDate);
        const parsedMap = new Map();
        cache.students.forEach(s => {
          parsedMap.set(s.id, { student: s, fnStatus: 'P', anStatus: 'P', notes: '' });
        });
        for (const item of rawJson) {
          const match = Norm.resolveStudent(item, cache.students) || Norm.resolveStudent(item.rollNo, cache.students);
          if (match && parsedMap.has(match.id)) {
            const entry = parsedMap.get(match.id);
            if (item.fn) entry.fnStatus = item.fn.toUpperCase() === 'A' ? 'A' : 'P';
            if (item.an) entry.anStatus = item.an.toUpperCase() === 'A' ? 'A' : 'P';
          }
        }
        importUIState.aiParsedStudents = [...parsedMap.values()];
        importUIState.targetDate = targetDate;
        importUIState.aiText = text;
        const resEl = document.getElementById('ai-parse-result');
        if (resEl) {
          resEl.innerHTML = Render.renderAIParsedPreview(importUIState.aiParsedStudents, targetDate);
        }
        showToast(`Gemini AI parsed ${importUIState.aiParsedStudents.length} students!`, 'success');
      } catch (err) {
        showToast('Gemini AI error: ' + err.message, 'error', 4500);
      } finally {
        btn.disabled = false;
        btn.innerHTML = origHtml;
      }
      return;
    }

    if (action === 'toggle-ai-session') {
      const idx = parseInt(btn.dataset.idx, 10);
      const session = btn.dataset.session;
      if (importUIState.aiParsedStudents && importUIState.aiParsedStudents[idx]) {
        const item = importUIState.aiParsedStudents[idx];
        if (session === 'FN') {
          item.fnStatus = item.fnStatus === 'P' ? 'A' : 'P';
        } else {
          item.anStatus = item.anStatus === 'P' ? 'A' : 'P';
        }
        const resEl = document.getElementById('ai-parse-result');
        if (resEl) {
          resEl.innerHTML = Render.renderAIParsedPreview(importUIState.aiParsedStudents, importUIState.targetDate);
        }
      }
      return;
    }

    if (action === 'clear-ai-parse') {
      importUIState.aiParsedStudents = null;
      const resEl = document.getElementById('ai-parse-result');
      if (resEl) resEl.innerHTML = '';
      return;
    }

    if (action === 'commit-ai-records') {
      if (!importUIState.aiParsedStudents || !importUIState.aiParsedStudents.length) return;
      const records = Importer.convertAIToAttendanceRecords(
        importUIState.aiParsedStudents,
        importUIState.targetDate,
        cache.timetable,
        cache.subjects
      );
      if (records.length === 0) {
        showToast('No records to save.', 'error');
        return;
      }
      await DB.putMany('attendance', records);
      await Norm.cleanupAndMigrate(DB);
      await loadCache();
      if (window.SyncEngine) SyncEngine.autoSync();
      showToast(`Saved ${records.length} attendance records for ${Render.fmtDate(importUIState.targetDate)}!`, 'success');
      importUIState.aiParsedStudents = null;
      location.hash = '#/dashboard';
      return;
    }

    if (action === 'export') { await exportAttendance(btn.dataset.format); return; }
    if (action === 'export-monthly') {
      const mKey = btn.dataset.month;
      await exportAttendance(btn.dataset.format || 'xlsx', mKey);
      return;
    }
    if (action === 'select-monthly-month' || action === 'select-report-month') {
      monthlyState.selectedMonth = btn.dataset.month;
      monthlyState.monthlyStudentFilter = 'all';
      viewMonthlyStats();
      return;
    }
    if (action === 'filter-monthly-students') {
      monthlyState.monthlyStudentFilter = btn.dataset.filter || 'all';
      viewMonthlyStats();
      return;
    }
    if (action === 'backup-export') { await exportBackup(); return; }
    if (action === 'backup-import-trigger') { document.getElementById('backup-file').click(); return; }

    // Image Export & Modal actions
    if (action === 'close-modal') { closeModal(); return; }
    if (action === 'modal-download') {
      if (!activeModalCanvas) { showToast('Nothing to download — please regenerate the image.', 'error'); return; }
      const res = await ImageExport.downloadCanvas(activeModalCanvas, btn.dataset.filename);
      if (res && res.success) {
        showToast(`Saved to ${res.path || btn.dataset.filename}!`, 'success');
      } else {
        showToast('Could not save the image. Please try again.', 'error');
      }
      return;
    }
    if (action === 'modal-share') {
      if (!activeModalCanvas) { showToast('Nothing to share — please regenerate the image.', 'error'); return; }
      const result = await ImageExport.shareCanvas(activeModalCanvas, btn.dataset.title, btn.dataset.filename);
      if (result === 'cancelled') return; // user dismissed the native share sheet — no message needed
      showToast(result ? 'Shared successfully.' : 'Sharing is not available on this device/browser.', result ? 'success' : 'error');
      return;
    }

    if (action === 'export-student-card') {
      const sId = btn.dataset.id;
      const student = studentById(sId);
      if (!student) return;
      const stats = Calc.buildStats(cache.attendance);
      const stOverall = Calc.studentOverall(stats, student.id, cache.threshold, cache.allocatedPeriods);
      const subjectNames = Object.fromEntries(cache.subjects.map((s) => [s.code, s.name]));
      const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
      const canvas = ImageExport.generateStudentCard(student, stOverall, subjectNames, cache.classInfo, isDark, cache.threshold);
      showImageModal(canvas, `${student.name} — Report Card`, `Attendance_${student.name.replace(/\s+/g, '_')}.png`);
      return;
    }

    if (action === 'switch-student-tab') {
      const tab = btn.dataset.tab || 'all';
      const sId = btn.dataset.id;
      if (sId) {
        studentDetailTab[sId] = tab;
        viewStudentDetail(sId, tab);
      }
      return;
    }

    if (action === 'filter-student-absence-month') {
      const month = btn.dataset.month || 'all';
      const m = location.hash.match(/^#\/students\/([^/]+)/);
      if (m && m[1]) {
        studentDetailFilter[m[1]] = month;
        viewStudentDetail(m[1]);
      }
      return;
    }

    if (action === 'copy-student-absence-notice') {
      const sId = btn.dataset.id;
      const student = studentById(sId);
      if (!student) return;
      const stats = getStats();
      const overall = Calc.studentOverall(stats, student.id, cache.threshold, cache.allocatedPeriods);
      const subjectNames = Object.fromEntries(cache.subjects.map((sub) => [sub.code, sub.name]));
      const absenceLog = Calc.studentAbsenceLog(cache.attendance, student, cache.students, cache.academicCalendar, subjectNames);

      const rollStr = student.rollNo ? ` (Roll No: ${student.rollNo})` : '';
      const className = cache.classInfo?.className || 'Engineering Design';
      let lines = [
        `📌 ATTENDANCE & ABSENTEE REPORT`,
        `Student: ${student.name}${rollStr}`,
        `Class: ${className}`,
        `Overall Attendance: ${Render.pctStr(overall.pct)} (${overall.margin?.text || ''})`,
        `Classes Attended: ${overall.present} / ${overall.total}`,
        `Total Missed: ${overall.absent} classes across ${absenceLog.totalAbsentDays} days`,
        ``,
      ];

      if (absenceLog.absentDates.length === 0) {
        lines.push(`🌟 Perfect Attendance! No classes missed.`);
      } else {
        lines.push(`🗓️ ABSENT DATES & CLASSES MISSED:`);
        absenceLog.absentDates.forEach((day, i) => {
          const periodsList = day.periods.map(p => `P${p.period} (${p.subjectCode})`).join(', ');
          lines.push(`${i + 1}. ${Render.fmtDate(day.date)} (${day.dayName}) — ${day.sessionLabel}`);
          lines.push(`   Periods: ${periodsList}`);
        });
      }

      if (absenceLog.bySubject && absenceLog.bySubject.length > 0) {
        lines.push(``);
        lines.push(`📚 Missed Classes by Subject:`);
        absenceLog.bySubject.forEach(s => {
          lines.push(`• ${s.name} (${s.code}): ${s.count} missed`);
        });
      }

      lines.push(``);
      lines.push(`Notice generated on ${Render.fmtDate(new Date().toISOString().slice(0, 10))}`);

      const noticeText = lines.join('\n');
      let copied = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(noticeText);
          copied = true;
        }
      } catch (e) {}

      if (!copied) {
        const ta = document.createElement('textarea');
        ta.value = noticeText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        ta.remove();
      }

      if (copied) {
        showToast(`Copied absentee notice for ${student.name}!`, 'success');
      } else {
        await openConfirmModal({
          title: `Absentee Notice: ${student.name}`,
          message: noticeText,
          confirmLabel: 'Close',
          danger: false,
        });
      }
      return;
    }

    if (action === 'export-subject-card') {
      const code = btn.dataset.code;
      const subject = subjectByCode(code) || { code, name: code };
      const stats = Calc.buildStats(cache.attendance);
      const summary = Calc.subjectSummary(stats, code, cache.threshold, cache.allocatedPeriods);
      const students = summary.students.map((r) => ({ ...r, name: (studentById(r.studentId) || {}).name || '—' }));
      const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
      const canvas = ImageExport.generateSubjectCard(subject, { ...summary, students }, cache.classInfo, isDark, cache.threshold);
      showImageModal(canvas, `${subject.code} — Subject Stats`, `Subject_${subject.code}_Attendance.png`);
      return;
    }

    if (action === 'export-defaulters-notice-img') {
      const stats = Calc.buildStats(cache.attendance);
      const rows = Calc.lowAttendance(stats, cache.threshold).map((r) => {
        const st = studentById(r.studentId) || {};
        return { ...r, name: st.name || '—', rollNo: st.rollNo || '' };
      });
      const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
      const canvas = ImageExport.generateDefaultersNotice(rows, cache.threshold, cache.classInfo, isDark, cache.threshold);
      showImageModal(canvas, `Attendance Shortage Notice (<${cache.threshold}%)`, `Defaulters_Notice_${cache.threshold}pct.png`);
      return;
    }

    if (action === 'export-class-summary-img') {
      const stats = Calc.buildStats(cache.attendance);
      const overall = Calc.classOverall(stats);
      const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
      const subject = { code: 'OVERVIEW', name: `${cache.classInfo.className || 'Class'} Attendance Summary` };
      const allStudents = cache.students.filter(s => s.active !== false).map(s => {
        const so = Calc.studentOverall(stats, s.id, cache.threshold, cache.allocatedPeriods);
        return { studentId: s.id, name: s.name, total: so.total, present: so.present, absent: so.absent, pct: so.pct };
      }).sort((a,b) => (b.pct ?? -1) - (a.pct ?? -1));
      const summary = {
        conducted: new Set(cache.attendance.map(a => `${a.date}|${a.period}`)).size,
        pct: overall.pct,
        above: allStudents.filter(s => s.pct !== null && s.pct >= cache.threshold).length,
        below: allStudents.filter(s => s.pct !== null && s.pct < cache.threshold).length,
        students: allStudents,
      };
      const canvas = ImageExport.generateSubjectCard(subject, summary, cache.classInfo, isDark, cache.threshold);
      showImageModal(canvas, 'Class Attendance Performance', 'Class_Attendance_Overview.png');
      return;
    }

    if (action === 'export-quick-student-card') {
      const sel = document.getElementById('quick-student-export');
      const sId = sel ? sel.value : null;
      if (!sId) { showToast('Please select a student from the dropdown first.', 'error'); return; }
      const student = studentById(sId);
      if (!student) return;
      const stats = Calc.buildStats(cache.attendance);
      const stOverall = Calc.studentOverall(stats, student.id, cache.threshold, cache.allocatedPeriods);
      const subjectNames = Object.fromEntries(cache.subjects.map((s) => [s.code, s.name]));
      const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
      const canvas = ImageExport.generateStudentCard(student, stOverall, subjectNames, cache.classInfo, isDark, cache.threshold);
      showImageModal(canvas, `${student.name} — Report Card`, `Attendance_${student.name.replace(/\s+/g, '_')}.png`);
      return;
    }

    if (action === 'export-monthly-summary-img') {
      const mKey = btn.dataset.month;
      const monthlyList = Calc.allMonthlyStats(cache.attendance, cache.threshold, cache.allocatedPeriods);
      const monthData = monthlyList.find((m) => m.key === mKey);
      if (!monthData) { showToast('No month data found to export.', 'error'); return; }
      const studentMap = Object.fromEntries(cache.students.map((s) => [s.id, s]));
      const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
      const canvas = ImageExport.generateMonthlyCard(monthData, studentMap, cache.classInfo, isDark, cache.threshold);
      showImageModal(canvas, `${monthData.label} — Monthly Report Card`, `Monthly_Attendance_${monthData.key}.png`);
      return;
    }

    if (action === 'filter-subject-students') {
      const filter = btn.dataset.filter;
      const code = btn.dataset.code;
      await viewSubjectDetail(code, filter);
      return;
    }
  }

  async function handleChange(e) {
    if (e.target.id === 'mark-date') {
      markHomeState.date = e.target.value;
      viewMarkHome();
      return;
    }
    if (e.target.id === 'tt-effective-date') {
      timetableState.effectiveDate = e.target.value || todayIso();
      viewTimetable();
      return;
    }
    if (e.target.id === 'tt-scan-file') {
      const file = e.target.files[0];
      if (!file) return;
      // Preserve form inputs before re-rendering
      const textEl = document.getElementById('tt-scan-text');
      const dateEl = document.getElementById('tt-scan-effective-date');
      const keyEl = document.getElementById('tt-scan-gemini-key');
      if (textEl) ttScanState.text = textEl.value;
      if (dateEl && dateEl.value) ttScanState.effectiveDate = dateEl.value;
      if (keyEl) ttScanState.geminiKey = keyEl.value.trim();

      const inferMime = (name, type) => {
        if (type && type.startsWith('image/') && type !== 'image/heic' && type !== 'image/heif') return type;
        const lower = String(name || '').toLowerCase();
        if (lower.endsWith('.png')) return 'image/png';
        if (lower.endsWith('.webp')) return 'image/webp';
        return 'image/jpeg';
      };

      const reader = new FileReader();
      reader.onload = () => {
        const rawDataUrl = String(reader.result || '');
        const fallbackMime = inferMime(file.name, file.type);
        const img = new Image();
        img.onload = () => {
          const MAX_DIM = 1600;
          let { width, height } = img;
          let finalDataUrl = rawDataUrl;
          let finalMime = fallbackMime;
          if (width > MAX_DIM || height > MAX_DIM || file.size > 1500000) {
            const scale = Math.min(1, MAX_DIM / Math.max(width, height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(width * scale);
            canvas.height = Math.round(height * scale);
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            finalDataUrl = canvas.toDataURL('image/jpeg', 0.85);
            finalMime = 'image/jpeg';
          }
          const commaIdx = finalDataUrl.indexOf(',');
          ttScanState.imageBase64 = commaIdx >= 0 ? finalDataUrl.slice(commaIdx + 1) : '';
          ttScanState.mimeType = finalMime;
          ttScanState.imageName = file.name;
          ttScanState.imagePreviewUrl = finalDataUrl;
          ttScanState.error = '';
          viewAITimetableScan();
        };
        img.onerror = () => {
          const commaIdx = rawDataUrl.indexOf(',');
          ttScanState.imageBase64 = commaIdx >= 0 ? rawDataUrl.slice(commaIdx + 1) : '';
          ttScanState.mimeType = fallbackMime;
          ttScanState.imageName = file.name;
          ttScanState.imagePreviewUrl = rawDataUrl;
          ttScanState.error = '';
          viewAITimetableScan();
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
      return;
    }
    if (e.target.classList && e.target.classList.contains('tt-scan-subj-chk')) {
      const idx = parseInt(e.target.dataset.idx, 10);
      if (ttScanState.result && ttScanState.result.subjects[idx]) {
        ttScanState.result.subjects[idx].selected = e.target.checked;
      }
      return;
    }
    if (e.target.id === 'cal-date') { calendarState.date = e.target.value; return; }
    if (e.target.id === 'import-file') {
      const file = e.target.files[0];
      if (!file) return;
      const resultBox = document.getElementById('import-result');
      resultBox.innerHTML = '<div class="card"><div class="empty small">Reading workbook…</div></div>';
      try {
        const wb = await Importer.readWorkbookFromFile(file);
        const analysis = Importer.analyze(wb);
        const planResult = await Importer.buildImportPlan(analysis);
        importState = { analysis, planResult };
        resultBox.innerHTML = Render.importPreview(planResult);
      } catch (err) {
        resultBox.innerHTML = `<div class="card"><div class="small" style="color:var(--absent)">Could not read this file: ${Render.esc(err.message)}</div></div>`;
      }
      return;
    }
    if (e.target.id === 'backup-file') {
      const file = e.target.files[0];
      if (!file) return;
      const ok = await openConfirmModal({
        title: 'Restore backup',
        message: 'Restoring a backup replaces all current data on this device. Continue?',
        confirmLabel: 'Restore',
        danger: true,
      });
      if (!ok) { e.target.value = ''; return; }
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        for (const store of ['students', 'subjects', 'timetable', 'attendance']) {
          await DB.clearStore(store);
          if (data[store]) await DB.putMany(store, data[store]);
        }
        if (data.meta) for (const [k, v] of Object.entries(data.meta)) await DB.setMeta(k, v);
        await loadCache();
        showToast('Backup restored.', 'success');
        location.hash = '#/dashboard';
      } catch (err) {
        showToast('Could not restore this backup file: ' + err.message, 'error');
      }
      return;
    }
  }

  function handleInput(e) {
    if (e.target.id === 'student-search') {
      studentsState.query = e.target.value;
      rerenderStudentsListOnly();
    } else if (e.target.id === 'subject-search') {
      subjectsState.query = e.target.value;
      rerenderSubjectsListOnly();
    }
  }

  // ---- Export helpers -------------------------------------------------
  function strToBase64(str) {
    try {
      const bytes = new TextEncoder().encode(str);
      let binary = '';
      const len = bytes.byteLength;
      for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      return btoa(binary);
    } catch (e) {
      return btoa(unescape(encodeURIComponent(str)));
    }
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function exportFile({ filename, mimeType, base64Data, blobData, textData, title }) {
    if (!base64Data) {
      if (textData) {
        base64Data = strToBase64(textData);
      } else if (blobData) {
        base64Data = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            const res = reader.result || '';
            const b64 = String(res).split(',')[1] || '';
            resolve(b64);
          };
          reader.onerror = () => resolve('');
          reader.readAsDataURL(blobData);
        });
      }
    }

    if (!blobData) {
      if (textData) {
        blobData = new Blob([textData], { type: mimeType || 'text/plain' });
      } else if (base64Data) {
        try {
          const byteChars = atob(base64Data);
          const byteNums = new Array(byteChars.length);
          for (let i = 0; i < byteChars.length; i++) {
            byteNums[i] = byteChars.charCodeAt(i);
          }
          blobData = new Blob([new Uint8Array(byteNums)], { type: mimeType || 'application/octet-stream' });
        } catch (e) {
          // ignore
        }
      }
    }

    // 1. Android Native Platform (Capacitor APK)
    if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) {
      let savedPath = null;

      // Save directly to Downloads/Attendance via MediaSaver native plugin
      if (window.Capacitor.Plugins && window.Capacitor.Plugins.MediaSaver && window.Capacitor.Plugins.MediaSaver.saveFile) {
        try {
          const res = await window.Capacitor.Plugins.MediaSaver.saveFile({
            base64: base64Data,
            filename: filename,
            mimeType: mimeType || 'application/octet-stream',
          });
          if (res && res.success) {
            savedPath = res.path || `Downloads/Attendance/${filename}`;
          }
        } catch (err) {
          console.warn('MediaSaver.saveFile error:', err);
        }
      }

      // Also trigger Android Native Share sheet (allows opening directly in Excel/Sheets/WhatsApp/Drive)
      let shareInvoked = false;
      if (window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem) {
        try {
          const writeRes = await window.Capacitor.Plugins.Filesystem.writeFile({
            path: filename,
            data: base64Data,
            directory: 'CACHE',
          });
          if (window.Capacitor.Plugins.Share) {
            await window.Capacitor.Plugins.Share.share({
              title: title || filename,
              url: writeRes.uri,
            });
            shareInvoked = true;
          }
        } catch (shareErr) {
          if (shareErr && (shareErr.message || '').toLowerCase().includes('cancel')) {
            shareInvoked = true; // User dismissed share sheet
          } else {
            console.warn('Capacitor Share error:', shareErr);
          }
        }
      }

      if (savedPath) {
        showToast(`Saved to ${savedPath}!`, 'success', 3500);
        return { success: true, path: savedPath };
      } else if (shareInvoked) {
        showToast(`Exported ${filename}`, 'success');
        return { success: true, path: filename };
      } else {
        showToast(`Failed to save export to device.`, 'error');
        return { success: false };
      }
    }

    // 2. Web browser: standard blob download & feedback toast
    if (blobData) {
      try {
        downloadBlob(blobData, filename);
        showToast(`Exported ${filename}`, 'success');
        return { success: true, path: filename };
      } catch (err) {
        console.error('Download error:', err);
        showToast('Download error: ' + err.message, 'error');
        return { success: false };
      }
    }

    showToast('Failed to generate export file.', 'error');
    return { success: false };
  }

  async function exportAttendance(format, monthFilter = null) {
    let validRows = cache.attendance
      .filter((a) => a.status === 'P' || a.status === 'A');

    if (monthFilter) {
      validRows = validRows.filter((a) => a.date.startsWith(monthFilter));
    }
    validRows.sort((a, b) => a.date.localeCompare(b.date) || a.period - b.period);

    if (validRows.length === 0) {
      showToast(monthFilter ? `No attendance records found for ${monthFilter}.` : 'No attendance records found to export. Mark attendance first.', 'error');
      return;
    }

    const rows = validRows.map((a) => ({
      Date: a.date,
      Period: a.period,
      Subject: a.subjectCode,
      RegisterNo: (studentById(a.studentId) || {}).regNo || '',
      RollNo: (studentById(a.studentId) || {}).rollNo || '',
      Name: (studentById(a.studentId) || {}).name || '',
      Status: a.status === 'P' ? 'Present' : 'Absent',
    }));

    const dateStr = monthFilter ? monthFilter : todayIso();
    const filename = monthFilter ? `attendance_${monthFilter}.${format}` : `attendance_export_${dateStr}.${format}`;
    const exportTitle = monthFilter ? `Attendance ${monthFilter} Export` : 'Attendance Export';

    if (format === 'csv') {
      const headers = ['Date', 'Period', 'Subject', 'RegisterNo', 'RollNo', 'Name', 'Status'];
      const csv = '\uFEFF' + [headers.join(',')].concat(
        rows.map((r) => headers.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(','))
      ).join('\r\n');

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      await exportFile({
        filename,
        mimeType: 'text/csv',
        textData: csv,
        blobData: blob,
        title: exportTitle,
      });
    } else {
      if (typeof XLSX === 'undefined') {
        showToast('Excel exporter not available. Exporting as CSV instead…', 'info');
        return exportAttendance('csv', monthFilter);
      }
      try {
        const headers = ['Date', 'Period', 'Subject', 'RegisterNo', 'RollNo', 'Name', 'Status'];
        const ws = XLSX.utils.json_to_sheet(rows, { header: headers });
        ws['!cols'] = headers.map(h => ({
          wch: Math.max(h.length, ...rows.map(r => String(r[h] ?? '').length)) + 3
        }));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, monthFilter ? `Attendance_${monthFilter}` : 'Attendance');
        const base64Data = XLSX.write(wb, { bookType: 'xlsx', type: 'base64' });
        const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

        await exportFile({
          filename,
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          base64Data,
          blobData: blob,
          title: exportTitle,
        });
      } catch (err) {
        console.error('Excel generation error:', err);
        showToast('Excel generation failed: ' + err.message, 'error');
      }
    }
  }

  async function exportBackup() {
    const data = {
      students: await DB.getAll('students'),
      subjects: await DB.getAll('subjects'),
      timetable: await DB.getAll('timetable'),
      attendance: await DB.getAll('attendance'),
      meta: {
        threshold: cache.threshold,
        theme: cache.theme,
        classInfo: cache.classInfo,
        lastImport: cache.lastImport,
        allocatedPeriods: cache.allocatedPeriods,
        syncConfig: cache.syncConfig,
      },
    };
    const jsonStr = JSON.stringify(data, null, 2);
    const filename = `attendance_backup_${todayIso()}.json`;
    const blob = new Blob([jsonStr], { type: 'application/json' });
    await exportFile({
      filename,
      mimeType: 'application/json',
      textData: jsonStr,
      blobData: blob,
      title: 'Attendance Backup',
    });
  }

  // ------------------------------------------------------------------
  document.addEventListener('click', (e) => handleClick(e));
  document.addEventListener('change', (e) => handleChange(e));
  document.addEventListener('input', (e) => handleInput(e));
  window.addEventListener('hashchange', dispatch);
  window.addEventListener('DOMContentLoaded', () => {
    if (!location.hash) location.hash = '#/dashboard';
    dispatch();
    try {
      const capApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
      if (capApp && typeof capApp.addListener === 'function') {
        capApp.addListener('backButton', () => {
          if (document.getElementById('active-modal-container')) {
            closeModal();
            return;
          }
          const current = location.hash || '#/dashboard';
          if (navHistory.length > 1 || current !== '#/dashboard') {
            goBack();
          } else if (typeof capApp.exitApp === 'function') {
            capApp.exitApp();
          }
        });
      }
    } catch (e) {}
  });
})();
