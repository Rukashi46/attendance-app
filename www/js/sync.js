/* ---------------------------------------------------------------------
 * Class sync through Supabase database functions (see supabase/setup.sql).
 *
 * A device is "linked" to a class by creating it (CR) or joining it.
 * Devices holding the CR PIN may change anything; others may only mark.
 * Each sync is pull -> merge -> push, and a push is refused if someone
 * else saved in between.
 * ------------------------------------------------------------------- */
const SyncEngine = (() => {
  const URL_BASE = 'https://dnslnjlpkshmaiwkbjuu.supabase.co';
  const ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRuc2xuamxwa3NobWFpd2tianV1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwNTAxNTUsImV4cCI6MjEwNTYyNjE1NX0.pv1x2Rqe0eFuODCeqcG2Sgbn17ZYZq2WNioGRd6MidM';

  const blank = () => ({ syncKey: '', pin: '', linked: false, autoSync: true, lastSync: null });
  let config = blank();
  let lastRemote = null;   // { key, rev, doc } so unchanged data is not downloaded again
  let status = 'unconfigured';
  let listeners = [];
  let pollInterval = null;
  let queue = Promise.resolve();

  // Runs tasks one at a time so a sync never overlaps a semester switch
  function exclusive(task) {
    const run = queue.then(task, task);
    queue = run.catch(() => {});
    return run;
  }

  function onStatusChange(fn) { listeners.push(fn); }
  function getStatus() {
    return {
      status: !config.linked ? 'unconfigured' : !navigator.onLine ? 'offline' : status,
      linked: config.linked,
      lastSync: config.lastSync,
      syncKey: config.syncKey,
      isCR: !config.linked || !!config.pin,
    };
  }
  function setStatus(s) { status = s; listeners.forEach((fn) => fn(getStatus())); }

  async function loadConfig() {
    const saved = (await DB.getMeta('syncConfig', null)) || {};
    config = {
      ...blank(),
      syncKey: (saved.syncKey || '').trim(),
      pin: saved.pin || '',
      linked: !!saved.linked && !!saved.v4,
      autoSync: saved.autoSync !== false,
      lastSync: saved.lastSync || null,
    };
    setStatus(config.linked ? 'synced' : 'unconfigured');
    return config;
  }
  async function saveConfig(patch) {
    config = { ...config, ...patch };
    await DB.setMeta('syncConfig', { ...config, v4: true });
    setStatus(config.linked ? status : 'unconfigured');
  }

  // ---- Supabase --------------------------------------------------------
  async function rpc(name, args) {
    const res = await fetch(`${URL_BASE}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: ANON_KEY, Authorization: 'Bearer ' + ANON_KEY },
      body: JSON.stringify(args),
      cache: 'no-store',
    });
    if (res.status === 404) throw new Error('Cloud sync is not set up yet. Run supabase/setup.sql in Supabase.');
    if (!res.ok) throw new Error('Cloud request failed (' + res.status + ')');
    return res.json();
  }

  async function pull(key) {
    const cached = lastRemote && lastRemote.key === key ? lastRemote : null;
    const out = await rpc('cr_pull', { p_key: key, p_rev: cached ? cached.rev : 0 });
    if (!out) return null;
    lastRemote = { key, rev: out.rev, doc: out.doc || cached.doc };
    return lastRemote;
  }

  // ---- IndexedDB <-> class document -----------------------------------
  async function gather() {
    const semesters = await DB.getMeta('semesters', []);
    const activeId = await DB.getMeta('activeSemesterId', null);
    const out = [];
    for (const s of semesters) {
      const live = s.id === activeId;
      const snap = s.snapshot || {};
      out.push({
        id: s.id, name: s.name, startDate: s.startDate, createdAt: s.createdAt,
        updatedAt: s.nameUpdatedAt || s.createdAt || '',
        deleted: !!s.deleted,
        tomb: { subjects: {}, days: {}, calendar: {}, all: '', ...(s.tomb || {}) },
        subjects: live ? await DB.getAll('subjects') : (snap.subjects || []),
        timetable: (live ? await DB.getAll('timetable') : (snap.timetable || [])).map(({ id, ...t }) => t),
        attendance: live ? await DB.getAll('attendance') : (snap.attendance || []),
        allocatedPeriods: live ? await DB.getMeta('allocatedPeriods', {}) : (snap.allocatedPeriods || {}),
        allocUpdatedAt: s.allocUpdatedAt || '',
        calendar: live ? await DB.getMeta('academicCalendar', {}) : (snap.academicCalendar || {}),
      });
    }
    return {
      version: 3,
      students: await DB.getAll('students'),
      studentsDeleted: await DB.getMeta('studentsDeleted', {}),
      semesters: out,
      current: await DB.getMeta('currentSemester', { id: activeId, updatedAt: '' }),
      classInfo: await DB.getMeta('classInfo', {}),
      threshold: await DB.getMeta('threshold', 75),
      settingsUpdatedAt: await DB.getMeta('settingsUpdatedAt', ''),
    };
  }

  async function apply(doc, viewId) {
    const old = await DB.getMeta('semesters', []);
    const live = doc.semesters.find((s) => s.id === viewId && !s.deleted)
      || doc.semesters.find((s) => s.id === doc.current?.id && !s.deleted)
      || doc.semesters.find((s) => !s.deleted);
    const semesters = doc.semesters.map((s) => {
      const prev = old.find((o) => o.id === s.id) || {};
      return {
        id: s.id, name: s.name, startDate: s.startDate, createdAt: s.createdAt,
        nameUpdatedAt: s.updatedAt, deleted: s.deleted, tomb: s.tomb,
        allocUpdatedAt: s.allocUpdatedAt,
        summary: {
          ...(prev.summary || {}),
          subjectsCount: s.subjects.length,
          attendanceCount: s.attendance.length,
        },
        snapshot: {
          subjects: s.subjects, timetable: s.timetable, attendance: s.attendance,
          allocatedPeriods: s.allocatedPeriods, academicCalendar: s.calendar,
          lastImport: prev.snapshot?.lastImport || null,
        },
      };
    });

    await DB.replaceAll('students', doc.students);
    await DB.replaceAll('subjects', live ? live.subjects : []);
    await DB.replaceAll('timetable', live ? live.timetable : []);
    await DB.replaceAll('attendance', live ? live.attendance : []);
    await DB.setMeta('allocatedPeriods', live ? live.allocatedPeriods : {});
    await DB.setMeta('academicCalendar', live ? live.calendar : {});
    await DB.setMeta('semesters', semesters);
    await DB.setMeta('activeSemesterId', live ? live.id : null);
    await DB.setMeta('currentSemester', doc.current);
    await DB.setMeta('studentsDeleted', doc.studentsDeleted);
    await DB.setMeta('classInfo', doc.classInfo);
    await DB.setMeta('threshold', doc.threshold);
    await DB.setMeta('settingsUpdatedAt', doc.settingsUpdatedAt);
    await DB.setMeta('hasInitialized', true);
  }

  // ---- Public actions --------------------------------------------------
  function friendly(err) {
    const msg = String(err && err.message || err);
    return /Failed to fetch|NetworkError/i.test(msg) ? 'No connection. Your changes are safe on this device.' : msg;
  }

  function syncNow() {
    return exclusive(async () => {
      if (!config.linked) return { success: false, message: 'Join or create a class first (Settings).' };
      if (!navigator.onLine) { setStatus('offline'); return { success: false, message: 'Offline. Changes are saved on this device.' }; }
      setStatus('syncing');
      try {
        for (let attempt = 0; attempt < 4; attempt++) {
          const remote = await pull(config.syncKey);   // if this fails, nothing is pushed
          if (!remote) throw new Error('Class not found in the cloud.');
          const combine = config.pin ? SyncMerge.merge : SyncMerge.mergeMarks;
          const local = await gather();
          const merged = combine(local, remote.doc);
          if (SyncMerge.canonical(merged) !== SyncMerge.canonical(remote.doc)) {
            const res = await rpc('cr_push', { p_key: config.syncKey, p_rev: remote.rev, p_doc: merged, p_pin: config.pin || null });
            if (res.conflict) continue;
            if (res.error) throw new Error(res.error);
            lastRemote = { key: config.syncKey, rev: res.rev, doc: merged };
          }
          // Re-read so that anything saved while we were on the network is kept
          const latestLocal = await gather();
          const result = combine(latestLocal, merged);
          const changed = SyncMerge.canonical(result) !== SyncMerge.canonical(latestLocal);
          if (changed) {
            let viewId = await DB.getMeta('activeSemesterId', null);
            // Follow the class into a new semester unless this device is browsing an old one
            if (viewId === latestLocal.current?.id) viewId = result.current?.id;
            await apply(result, viewId);
          }
          await saveConfig({ lastSync: new Date().toISOString() });
          setStatus('synced');
          if (changed) window.dispatchEvent(new CustomEvent('app:data-synced'));
          return { success: true, message: changed ? 'Synced. New changes downloaded.' : 'Synced. Up to date.' };
        }
        throw new Error('Others are saving right now. Try again in a moment.');
      } catch (err) {
        console.warn('Sync failed:', err);
        setStatus('error');
        return { success: false, message: friendly(err) };
      }
    });
  }

  function createClass(key, pin) {
    return exclusive(async () => {
      try {
        const doc = await gather();
        if (!doc.current?.updatedAt) doc.current = { id: await DB.getMeta('activeSemesterId', null), updatedAt: new Date().toISOString() };
        const clean = SyncMerge.merge(doc, doc);
        const res = await rpc('cr_create', { p_key: key.trim(), p_pin: pin, p_doc: clean });
        if (res.error) return { success: false, message: res.error };
        await apply(clean, clean.current.id);
        await saveConfig({ syncKey: key.trim(), pin, linked: true, lastSync: new Date().toISOString() });
        setStatus('synced');
        return { success: true, message: 'Class created. Share the Room Key, keep the CR PIN to yourself.' };
      } catch (err) {
        return { success: false, message: friendly(err) };
      }
    });
  }

  async function unlockCR(pin) {
    try {
      if (!(await rpc('cr_pin_ok', { p_key: config.syncKey, p_pin: pin }))) {
        return { success: false, message: 'Wrong PIN. After 5 wrong tries, wait 15 minutes.' };
      }
      await saveConfig({ pin });
      return { success: true, message: 'CR access unlocked on this device.' };
    } catch (err) {
      return { success: false, message: friendly(err) };
    }
  }

  function joinClass(key) {
    return exclusive(async () => {
      try {
        const remote = await pull(key.trim());
        if (!remote) return { success: false, message: 'No class found for that Room Key. Check the spelling.' };
        // Keep a copy of what was on this device, in case joining was a mistake
        await DB.setMeta('beforeJoinBackup', await gather());
        await apply(remote.doc, remote.doc.current?.id);
        await saveConfig({ syncKey: key.trim(), pin: '', linked: true, lastSync: new Date().toISOString() });
        setStatus('synced');
        return { success: true, message: 'Joined your class.' };
      } catch (err) {
        return { success: false, message: friendly(err) };
      }
    });
  }

  // Unlinks this device only. It never deletes the class data in the cloud.
  async function leaveClass() {
    await saveConfig({ syncKey: '', pin: '', linked: false, lastSync: null });
    lastRemote = null;
  }

  function autoSync() {
    if (config.linked && config.autoSync && navigator.onLine) syncNow();
  }

  async function init() {
    window.addEventListener('online', autoSync);
    window.addEventListener('offline', () => setStatus('offline'));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoSync(); });
    pollInterval = setInterval(() => { if (document.visibilityState === 'visible') autoSync(); }, 10000);
    await loadConfig();
    autoSync();
  }

  function reset() {
    config = blank();
    lastRemote = null;
    setStatus('unconfigured');
  }

  return { init, getStatus, loadConfig, saveConfig, syncNow, autoSync, unlockCR, createClass, joinClass, leaveClass, reset, exclusive, onStatusChange };
})();

window.SyncEngine = SyncEngine;
