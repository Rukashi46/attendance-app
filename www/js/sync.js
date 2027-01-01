/* ---------------------------------------------------------------------
 * Cloud sync (Supabase REST, table `sync_data`).
 *
 * A device is "linked" to a class in one of two explicit ways:
 *   createClass(key) - publish this device's data as the class data
 *   joinClass(key)   - replace this device's data with the class data
 * Only a linked device syncs. Each sync is pull -> merge -> write back,
 * and the write only succeeds if nobody else wrote in between.
 * ------------------------------------------------------------------- */
const SyncEngine = (() => {
  const URL_BASE = 'https://dnslnjlpkshmaiwkbjuu.supabase.co';
  const ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRuc2xuamxwa3NobWFpd2tianV1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwNTAxNTUsImV4cCI6MjEwNTYyNjE1NX0.pv1x2Rqe0eFuODCeqcG2Sgbn17ZYZq2WNioGRd6MidM';
  // A separate row per format, so devices still on the old app cannot overwrite it
  const rowKey = (key) => key + '::v3';

  let config = { syncKey: '', linked: false, autoSync: true, lastSync: null };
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
    };
  }
  function setStatus(s) { status = s; listeners.forEach((fn) => fn(getStatus())); }

  async function loadConfig() {
    const saved = (await DB.getMeta('syncConfig', null)) || {};
    config = {
      syncKey: (saved.syncKey || '').trim(),
      linked: !!saved.linked,
      autoSync: saved.autoSync !== false,
      lastSync: saved.lastSync || null,
    };
    setStatus(config.linked ? 'synced' : 'unconfigured');
    return config;
  }
  async function saveConfig(patch) {
    config = { ...config, ...patch };
    await DB.setMeta('syncConfig', config);
    setStatus(config.linked ? status : 'unconfigured');
  }

  // ---- Supabase --------------------------------------------------------
  function headers(prefer) {
    return {
      'Content-Type': 'application/json',
      apikey: ANON_KEY,
      Authorization: 'Bearer ' + ANON_KEY,
      Prefer: prefer || 'return=minimal',
    };
  }
  const rowUrl = (key) => `${URL_BASE}/rest/v1/sync_data?sync_key=eq.${encodeURIComponent(rowKey(key))}`;

  async function pull(key) {
    const res = await fetch(rowUrl(key) + '&select=payload,updated_at', { headers: headers(), cache: 'no-store' });
    if (!res.ok) throw new Error('Could not read class data (' + res.status + ')');
    const rows = await res.json();
    return rows[0] ? { doc: rows[0].payload, rev: rows[0].updated_at } : null;
  }

  // Returns false if another device wrote first
  async function push(key, doc, rev) {
    const now = new Date().toISOString();
    if (rev === null) {
      const res = await fetch(`${URL_BASE}/rest/v1/sync_data`, {
        method: 'POST', headers: headers(),
        body: JSON.stringify({ sync_key: rowKey(key), payload: doc, updated_at: now }),
      });
      if (res.status === 409) return false;
      if (!res.ok) throw new Error('Could not save class data (' + res.status + ')');
      return true;
    }
    const res = await fetch(rowUrl(key) + '&updated_at=eq.' + encodeURIComponent(rev), {
      method: 'PATCH', headers: headers('return=representation'),
      body: JSON.stringify({ payload: doc, updated_at: now }),
    });
    if (!res.ok) throw new Error('Could not save class data (' + res.status + ')');
    return (await res.json()).length > 0;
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
          if (!remote) throw new Error('Class data is missing in the cloud. Create the class again.');
          const local = await gather();
          const merged = SyncMerge.merge(local, remote.doc);
          if (SyncMerge.canonical(merged) !== SyncMerge.canonical(remote.doc)) {
            if (!(await push(config.syncKey, merged, remote.rev))) continue;
          }
          // Re-read so that anything saved while we were on the network is kept
          const latestLocal = await gather();
          const result = SyncMerge.merge(latestLocal, merged);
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

  async function checkRoom(key) {
    return !!(await pull(key.trim()));
  }

  function createClass(key) {
    return exclusive(async () => {
      try {
        const doc = await gather();
        if (!doc.current?.updatedAt) doc.current = { id: await DB.getMeta('activeSemesterId', null), updatedAt: new Date().toISOString() };
        if (!(await push(key.trim(), doc, null))) return { success: false, message: 'That Room Key already has a class. Join it, or pick another key.' };
        await DB.setMeta('currentSemester', doc.current);
        await saveConfig({ syncKey: key.trim(), linked: true, lastSync: new Date().toISOString() });
        setStatus('synced');
        return { success: true, message: 'Class created. Share the Room Key with your classmates.' };
      } catch (err) {
        return { success: false, message: friendly(err) };
      }
    });
  }

  function joinClass(key) {
    return exclusive(async () => {
      try {
        const remote = await pull(key.trim());
        if (!remote) return { success: false, message: 'No class found for that Room Key. Check the spelling.' };
        // Keep a copy of what was on this device, in case joining was a mistake
        await DB.setMeta('beforeJoinBackup', await gather());
        await apply(remote.doc, remote.doc.current?.id);
        await saveConfig({ syncKey: key.trim(), linked: true, lastSync: new Date().toISOString() });
        setStatus('synced');
        return { success: true, message: 'Joined your class.' };
      } catch (err) {
        return { success: false, message: friendly(err) };
      }
    });
  }

  // Unlinks this device only. It never deletes the class data in the cloud.
  async function leaveClass() {
    await saveConfig({ syncKey: '', linked: false, lastSync: null });
  }

  function autoSync() {
    if (config.linked && config.autoSync && navigator.onLine) syncNow();
  }

  async function init() {
    window.addEventListener('online', autoSync);
    window.addEventListener('offline', () => setStatus('offline'));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoSync(); });
    pollInterval = setInterval(() => { if (document.visibilityState === 'visible') autoSync(); }, 25000);
    await loadConfig();
    autoSync();
  }

  function reset() {
    config = { syncKey: '', linked: false, autoSync: true, lastSync: null };
    setStatus('unconfigured');
  }

  return { init, getStatus, loadConfig, saveConfig, syncNow, autoSync, checkRoom, createClass, joinClass, leaveClass, reset, exclusive, onStatusChange };
})();

window.SyncEngine = SyncEngine;
