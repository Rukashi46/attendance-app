/* ---------------------------------------------------------------------
 * Pure merge of two "class documents". No IndexedDB, no network.
 *
 * {
 *   version: 3,
 *   students: [], studentsDeleted: { id: iso },
 *   semesters: [{ id, name, startDate, updatedAt, deleted, subjects, timetable,
 *                 attendance, allocatedPeriods, allocUpdatedAt, calendar, tomb }],
 *   current: { id, updatedAt },          // the semester the class is in now
 *   classInfo, threshold, settingsUpdatedAt
 * }
 *
 * Newest updatedAt wins. On a tie the second argument (cloud) wins.
 * Deletions are remembered as timestamps so they are not re-added by
 * another device.
 * ------------------------------------------------------------------- */
const SyncMerge = (() => {
  const stamp = (x) => (x && (x.updatedAt || x.importedAt)) || '';

  // { key: iso } maps: keep the latest time for each key
  function latest(a = {}, b = {}) {
    const out = { ...a };
    for (const [k, v] of Object.entries(b)) if (!out[k] || v > out[k]) out[k] = v;
    return out;
  }

  function mergeList(a = [], b = [], keyOf, deleted = {}) {
    const map = new Map();
    for (const item of a) map.set(keyOf(item), item);
    for (const item of b) {
      const k = keyOf(item);
      const cur = map.get(k);
      if (!cur || stamp(item) >= stamp(cur)) map.set(k, item);
    }
    return [...map.entries()]
      .filter(([k, v]) => !(deleted[k] && stamp(v) <= deleted[k]))
      .map(([, v]) => v)
      .sort((x, y) => String(keyOf(x)).localeCompare(String(keyOf(y))));
  }

  const slotKey = (t) =>
    `${t.effectiveFrom || (t.version === 'old' ? '2026-07-01' : '2026-07-10')}|${t.day}|${t.period}`;

  function mergeSemester(a, b) {
    if (!a) return b;
    if (!b) return a;
    const newer = stamp(b) >= stamp(a) ? b : a;
    const ta = a.tomb || {}, tb = b.tomb || {};
    const tomb = {
      subjects: latest(ta.subjects, tb.subjects),
      days: latest(ta.days, tb.days),
      calendar: latest(ta.calendar, tb.calendar),
      all: [ta.all || '', tb.all || ''].sort().pop(),
    };
    const base = {
      id: a.id,
      name: newer.name,
      startDate: newer.startDate,
      createdAt: a.createdAt || b.createdAt,
      updatedAt: stamp(newer),
      deleted: !!(a.deleted || b.deleted),
      tomb,
    };
    if (base.deleted) {
      return { ...base, subjects: [], timetable: [], attendance: [], allocatedPeriods: {}, allocUpdatedAt: '', calendar: {} };
    }
    const attendance = mergeList(a.attendance, b.attendance, (r) => r.key).filter((r) => {
      const t = stamp(r);
      if (tomb.all && t <= tomb.all) return false;
      return !(tomb.days[r.date] && t <= tomb.days[r.date]);
    });
    const alloc = (b.allocUpdatedAt || '') >= (a.allocUpdatedAt || '') ? b : a;
    const calendar = {};
    for (const e of mergeList(Object.values(a.calendar || {}), Object.values(b.calendar || {}), (x) => x.date, tomb.calendar)) {
      calendar[e.date] = e;
    }
    return {
      ...base,
      subjects: mergeList(a.subjects, b.subjects, (s) => s.code, tomb.subjects),
      timetable: mergeList(a.timetable, b.timetable, slotKey),
      attendance,
      allocatedPeriods: alloc.allocatedPeriods || {},
      allocUpdatedAt: alloc.allocUpdatedAt || '',
      calendar,
    };
  }

  function merge(local, cloud) {
    const ids = [...new Set([...local.semesters, ...cloud.semesters].map((s) => s.id))].sort();
    const find = (doc, id) => doc.semesters.find((s) => s.id === id);
    const studentsDeleted = latest(local.studentsDeleted, cloud.studentsDeleted);
    const settings = (cloud.settingsUpdatedAt || '') >= (local.settingsUpdatedAt || '') ? cloud : local;
    const cur = (cloud.current?.updatedAt || '') >= (local.current?.updatedAt || '') ? cloud.current : local.current;
    return {
      version: 3,
      students: mergeList(local.students, cloud.students, (s) => s.id, studentsDeleted),
      studentsDeleted,
      semesters: ids.map((id) => {
        const a = find(local, id), b = find(cloud, id);
        // normalise one-sided semesters through the same path
        return mergeSemester(a || b, b || a);
      }),
      current: cur,
      classInfo: settings.classInfo || {},
      threshold: settings.threshold ?? 75,
      settingsUpdatedAt: settings.settingsUpdatedAt || '',
    };
  }

  // What a classmate (no CR PIN) may contribute: marks only. Everything else
  // comes from the cloud, and locked marks stay as they are.
  function mergeMarks(local, cloud) {
    const base = merge(cloud, cloud);
    return {
      ...base,
      semesters: base.semesters.map((c) => {
        const mine = local.semesters.find((s) => s.id === c.id);
        if (!mine || c.deleted) return c;
        const locked = new Map(c.attendance.filter((r) => r.locked).map((r) => [r.key, r]));
        const merged = mergeSemester({ ...c, attendance: mine.attendance }, c);
        return { ...c, attendance: merged.attendance.map((r) => locked.get(r.key) || r) };
      }),
    };
  }

  // Order-independent JSON, used to tell whether anything really changed
  function canonical(v) {
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    if (v && typeof v === 'object') {
      return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort()
        .map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
    }
    return JSON.stringify(v ?? null);
  }

  return { merge, mergeMarks, canonical };
})();

if (typeof window !== 'undefined') window.SyncMerge = SyncMerge;
if (typeof module !== 'undefined') module.exports = SyncMerge;
