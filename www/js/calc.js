/* ---------------------------------------------------------------------
 * Attendance calculations. Only 'P' and 'A' statuses are ever counted.
 * Blank / holiday / cancelled periods never enter the denominator.
 * ------------------------------------------------------------------- */
const Calc = (() => {

  function pct(present, absent) {
    const total = present + absent;
    return total === 0 ? null : (present / total) * 100;
  }

  // Calculate attendance margin against a target percentage (e.g. 75%).
  // Returns:
  // - type: 'safe' -> student is above target and can miss `count` consecutive periods without falling below target.
  // - type: 'need' -> student is below target and must attend `count` consecutive periods to reach target.
  // - type: 'none' -> no classes recorded yet.
  function margin(present, absent, target = 75) {
    const total = present + absent;
    if (total === 0) return { type: 'none', count: 0, text: 'No classes' };
    const targetRatio = (target || 75) / 100;
    const currentRatio = present / total;

    if (currentRatio >= targetRatio) {
      const canMiss = Math.floor((present - targetRatio * total) / targetRatio);
      return {
        type: 'safe',
        count: Math.max(0, canMiss),
        text: canMiss > 0 ? `Can miss ${canMiss}` : 'On edge (0)',
      };
    } else {
      const need = Math.ceil((targetRatio * total - present) / (1 - targetRatio));
      return {
        type: 'need',
        count: Math.max(1, need),
        text: `Need ${Math.max(1, need)} to reach ${target}%`,
      };
    }
  }

  // Full-semester bunk & attendance margin based on Total Allocated / Planned Periods.
  // E.g. Total Allocated: 45 classes. Conducted so far: 20. Attended so far: 18.
  // Minimum required across 45 classes at 75% = ceil(45 * 0.75) = 34.
  // Remaining classes in semester = 45 - 20 = 25.
  // Classes still needed from remaining = max(0, 34 - 18) = 16.
  // Bunk margin = 25 - 16 = 9 classes can safely be skipped out of 25!
  function semesterMargin(attended, conducted, totalAllocated, target = 75) {
    const alloc = parseInt(totalAllocated, 10);
    if (!alloc || alloc <= 0) return null;
    const targetRatio = (target || 75) / 100;
    const requiredTotal = Math.ceil(alloc * targetRatio);
    const cond = Math.min(alloc, conducted);
    const remaining = Math.max(0, alloc - cond);
    const need = Math.max(0, requiredTotal - attended);

    if (need > remaining) {
      const maxPossible = Math.round(((attended + remaining) / alloc) * 100);
      return {
        possible: false,
        allocated: alloc,
        conducted: cond,
        remaining,
        need,
        canMiss: 0,
        maxPossible,
        text: `Shortage! Cannot reach ${target}% (Max: ${maxPossible}%)`,
      };
    }

    const canMiss = remaining - need;
    return {
      possible: true,
      allocated: alloc,
      conducted: cond,
      remaining,
      need,
      canMiss,
      text: canMiss > 0 ? `Can miss ${canMiss} of ${remaining} remaining` : `Must attend all remaining ${remaining}`,
    };
  }

  // Defensively deduplicate records by Student + Date + Period + Subject.
  // Ensures that duplicate database rows NEVER inflate Total Held, Present, or Absent.
  function deduplicateRecords(records) {
    if (!records || records.length === 0) return [];
    const map = new Map();
    for (const r of records) {
      if (!r || (r.status !== 'P' && r.status !== 'A')) continue;
      const key = (typeof Norm !== 'undefined' && Norm.makeKey)
        ? Norm.makeKey(r.studentId, r.date, r.period, r.subjectCode)
        : `${(r.studentId || '').toLowerCase()}|${r.date}|${r.period}|${(r.subjectCode || '').toUpperCase().replace(/[^A-Z0-9&]/g, '')}`;

      const existing = map.get(key);
      if (!existing) {
        map.set(key, r);
      } else {
        const winner = (typeof Norm !== 'undefined' && Norm.resolveWinningRecord)
          ? Norm.resolveWinningRecord([existing, r])
          : ((r.locked && !existing.locked) ? r : (r.source === 'manual' && existing.source !== 'manual') ? r : existing);
        map.set(key, winner);
      }
    }
    return [...map.values()];
  }

  // Build a full stats object from the raw attendance record list.
  // records: [{studentId, date, period, subjectCode, status}]
  function buildStats(records, academicCalendar = {}) {
    const deduped = deduplicateRecords(records);
    const byStudent = new Map(); // studentId -> { subjects: Map(code -> {p,a}), p, a }
    const bySubject = new Map(); // code -> { p, a, byStudent: Map(id -> {p,a}), periods: Set(date|period) }
    const byDate = new Map();    // date -> { p, a, periods: Map(period -> {p,a,subjectCode}) }
    const conductedBySubject = new Map(); // code -> Set(date|period)

    for (const r of deduped) {
      if (r.status !== 'P' && r.status !== 'A') continue;

      // Exclude dates declared as holidays, leaves, or internal exam days
      const d = (typeof Norm !== 'undefined' && Norm.date) ? Norm.date(r.date) : r.date;
      const calEvent = academicCalendar[d];
      if (calEvent && typeof Norm !== 'undefined' && Norm.isNoClassDay(calEvent)) {
        continue;
      }

      const inc = r.status === 'P' ? 'p' : 'a';

      // Normalize studentId and subjectCode for uniform grouping
      const sId = (typeof Norm !== 'undefined' && Norm.studentId) ? Norm.studentId(r.studentId) : r.studentId;
      let subCode = (typeof Norm !== 'undefined' && Norm.subjectCode) ? Norm.subjectCode(r.subjectCode) : r.subjectCode;
      if (subCode === 'GDT') subCode = 'GD&T';
      else if (subCode === 'RMIPR') subCode = 'RM&IPR';

      if (!byStudent.has(sId)) byStudent.set(sId, { p: 0, a: 0, subjects: new Map() });
      const st = byStudent.get(sId);
      st[inc]++;
      if (!st.subjects.has(subCode)) st.subjects.set(subCode, { p: 0, a: 0 });
      st.subjects.get(subCode)[inc]++;

      if (!bySubject.has(subCode)) {
        bySubject.set(subCode, { p: 0, a: 0, byStudent: new Map(), periods: new Set() });
      }
      const su = bySubject.get(subCode);
      su[inc]++;
      if (!su.byStudent.has(sId)) su.byStudent.set(sId, { p: 0, a: 0 });
      su.byStudent.get(sId)[inc]++;
      su.periods.add(`${r.date}|${r.period}`);

      if (!conductedBySubject.has(subCode)) conductedBySubject.set(subCode, new Set());
      conductedBySubject.get(subCode).add(`${r.date}|${r.period}`);

      if (!byDate.has(r.date)) byDate.set(r.date, { p: 0, a: 0, periods: new Map() });
      const dt = byDate.get(r.date);
      dt[inc]++;
      if (!dt.periods.has(r.period)) dt.periods.set(r.period, { p: 0, a: 0, subjectCode: subCode });
      dt.periods.get(r.period)[inc]++;
    }

    return { byStudent, bySubject, byDate, conductedBySubject };
  }

  // NOTE: allocatedPeriods is keyed ONLY by subject code (e.g. { AMED: 60 }).
  // There is deliberately no student-level or class-wide default quota here —
  // quota is a property of a subject, never of a student or the class overall.
  function studentOverall(stats, studentId, target = 75, allocatedPeriods = {}) {
    const st = stats.byStudent.get(studentId);
    if (!st) {
      return {
        present: 0, absent: 0, total: 0, pct: null,
        margin: { type: 'none', count: 0, text: 'No classes' },
        semesterMargin: null,
        subjects: {},
      };
    }
    const subjects = {};
    for (const [code, v] of st.subjects.entries()) {
      const subTotal = v.p + v.a;
      const subPct = pct(v.p, v.a);
      const conducted = stats.conductedBySubject?.get(code)?.size || subTotal;
      const subAlloc = allocatedPeriods[code] || 0;
      subjects[code] = {
        code,
        present: v.p,
        absent: v.a,
        total: subTotal,
        conducted,
        allocated: subAlloc || null,
        pct: subPct,
        margin: margin(v.p, v.a, target),
        semesterMargin: subAlloc ? semesterMargin(v.p, conducted, subAlloc, target) : null,
      };
    }
    const total = st.p + st.a;
    const overallPct = pct(st.p, st.a);
    return {
      present: st.p,
      absent: st.a,
      total,
      pct: overallPct,
      margin: margin(st.p, st.a, target),
      subjects,
    };
  }

  function classOverall(stats) {
    let p = 0, a = 0;
    for (const st of stats.byStudent.values()) { p += st.p; a += st.a; }
    return { present: p, absent: a, total: p + a, pct: pct(p, a) };
  }

  function subjectSummary(stats, code, target = 75, allocatedPeriods = {}) {
    const normCode = (typeof Norm !== 'undefined' && Norm.subjectCode) ? Norm.subjectCode(code) : code;
    const alphaCode = (typeof Norm !== 'undefined' && Norm.codeAlpha) ? Norm.codeAlpha(code) : String(code || '').replace(/[^A-Z0-9]/g, '');
    let su = stats.bySubject.get(code) || stats.bySubject.get(normCode) || stats.bySubject.get(alphaCode);
    if (!su && (code === 'GDT' || code === 'GD&T')) su = stats.bySubject.get('GD&T') || stats.bySubject.get('GDT');
    if (!su && (code === 'RMIPR' || code === 'RM&IPR')) su = stats.bySubject.get('RM&IPR') || stats.bySubject.get('RMIPR');

    let conducted = stats.conductedBySubject?.get(code)?.size ||
                    stats.conductedBySubject?.get(normCode)?.size ||
                    stats.conductedBySubject?.get(alphaCode)?.size || 0;
    if (!conducted && (code === 'GDT' || code === 'GD&T')) conducted = stats.conductedBySubject?.get('GD&T')?.size || stats.conductedBySubject?.get('GDT')?.size || 0;
    if (!conducted && (code === 'RMIPR' || code === 'RM&IPR')) conducted = stats.conductedBySubject?.get('RM&IPR')?.size || stats.conductedBySubject?.get('RMIPR')?.size || 0;

    // Quota is a per-subject property only — check all code variants
    const allocated = allocatedPeriods[code] || allocatedPeriods[normCode] || allocatedPeriods[alphaCode] ||
                     (code === 'GDT' || code === 'GD&T' ? (allocatedPeriods['GD&T'] || allocatedPeriods['GDT']) : 0) ||
                     (code === 'RMIPR' || code === 'RM&IPR' ? (allocatedPeriods['RM&IPR'] || allocatedPeriods['RMIPR']) : 0) || 0;
    if (!su) {
      return {
        code,
        present: 0, absent: 0, total: 0, pct: null,
        conducted: 0, allocated, above: 0, below: 0, students: [],
      };
    }
    let above = 0, below = 0;
    const students = [];
    for (const [id, v] of su.byStudent.entries()) {
      const p = pct(v.p, v.a);
      const m = margin(v.p, v.a, target);
      const sm = allocated ? semesterMargin(v.p, conducted, allocated, target) : null;
      if (p !== null) {
        if (p >= target) above++;
        else below++;
      }
      students.push({
        studentId: id,
        present: v.p,
        absent: v.a,
        total: v.p + v.a,
        pct: p,
        margin: m,
        semesterMargin: sm,
      });
    }
    const total = su.p + su.a;
    return {
      code,
      present: su.p,
      absent: su.a,
      total,
      pct: pct(su.p, su.a),
      conducted,
      allocated,
      above,
      below,
      students: students.sort((x, y) => (y.pct ?? -1) - (x.pct ?? -1)),
    };
  }

  function lowAttendance(stats, threshold = 75) {
    const rows = [];
    for (const [id, st] of stats.byStudent.entries()) {
      const p = pct(st.p, st.a);
      if (p !== null && p < threshold) {
        const m = margin(st.p, st.a, threshold);
        rows.push({
          studentId: id,
          pct: p,
          present: st.p,
          absent: st.a,
          total: st.p + st.a,
          margin: m,
        });
      }
    }
    return rows.sort((a, b) => a.pct - b.pct);
  }

  function dateBreakdown(stats, date) {
    const dt = stats.byDate.get(date);
    if (!dt) return null;
    const periods = [...dt.periods.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([period, v]) => ({ period, present: v.p, absent: v.a, subjectCode: v.subjectCode }));
    return { present: dt.p, absent: dt.a, periods };
  }

  const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const MONTH_NAMES_SHORT = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
  ];

  function monthly(records, year, month /* 1-12 */, academicCalendar = {}) {
    const prefix = `${year}-${String(month).padStart(2, '0')}`;
    const filtered = records.filter((r) => r.date.startsWith(prefix) && (r.status === 'P' || r.status === 'A'));
    const stats = buildStats(filtered, academicCalendar);
    const overall = classOverall(stats);
    const subjects = {};
    for (const code of stats.bySubject.keys()) subjects[code] = subjectSummary(stats, code);
    return {
      key: prefix,
      year,
      month,
      label: `${MONTH_NAMES[month - 1] || month} ${year}`,
      shortLabel: `${MONTH_NAMES_SHORT[month - 1] || month} ${year}`,
      present: overall.present,
      absent: overall.absent,
      total: overall.total,
      pct: overall.pct,
      subjects,
      workingPeriods: new Set(filtered.filter(r => {
        const d = (typeof Norm !== 'undefined' && Norm.date) ? Norm.date(r.date) : r.date;
        const ev = academicCalendar[d];
        return !(ev && typeof Norm !== 'undefined' && Norm.isNoClassDay(ev));
      }).map((r) => `${r.date}|${r.period}`)).size,
    };
  }

  function allMonthlyStats(records, target = 75, allocatedPeriods = {}, academicCalendar = {}) {
    const monthKeys = new Set();
    for (const r of records) {
      if ((r.status === 'P' || r.status === 'A') && r.date && r.date.length >= 7) {
        monthKeys.add(r.date.slice(0, 7));
      }
    }
    const sortedKeys = [...monthKeys].sort((a, b) => a.localeCompare(b)); // chronological: July, August, etc.
    return sortedKeys.map((key) => {
      const [yStr, mStr] = key.split('-');
      const year = parseInt(yStr, 10);
      const month = parseInt(mStr, 10);
      const filtered = records.filter((r) => r.date.startsWith(key) && (r.status === 'P' || r.status === 'A'));
      const stats = buildStats(filtered, academicCalendar);
      const overall = classOverall(stats);
      const workingPeriods = new Set(filtered.filter(r => {
        const d = (typeof Norm !== 'undefined' && Norm.date) ? Norm.date(r.date) : r.date;
        const ev = academicCalendar[d];
        return !(ev && typeof Norm !== 'undefined' && Norm.isNoClassDay(ev));
      }).map((r) => `${r.date}|${r.period}`)).size;
      const uniqueDates = new Set(filtered.map((r) => r.date)).size;

      // Subject breakdown for this month
      const subjects = [];
      for (const code of stats.bySubject.keys()) {
        const sum = subjectSummary(stats, code, target, allocatedPeriods);
        subjects.push({
          code,
          conducted: sum.conducted,
          present: sum.present,
          absent: sum.absent,
          total: sum.total,
          pct: sum.pct,
          above: sum.above,
          below: sum.below,
          students: sum.students,
        });
      }
      subjects.sort((a, b) => a.code.localeCompare(b.code));

      // Student breakdown for this month
      const students = [];
      let aboveCount = 0;
      let belowCount = 0;
      for (const [stId, st] of stats.byStudent.entries()) {
        const studentPct = pct(st.p, st.a);
        const m = margin(st.p, st.a, target);
        if (studentPct !== null) {
          if (studentPct >= target) aboveCount++;
          else belowCount++;
        }
        students.push({
          studentId: stId,
          present: st.p,
          absent: st.a,
          total: st.p + st.a,
          pct: studentPct,
          margin: m,
        });
      }
      students.sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));

      const label = `${MONTH_NAMES[month - 1] || mStr} ${year}`;
      const shortLabel = `${MONTH_NAMES_SHORT[month - 1] || mStr} ${year}`;

      return {
        key,
        year,
        month,
        label,
        shortLabel,
        workingPeriods,
        uniqueDates,
        present: overall.present,
        absent: overall.absent,
        total: overall.total,
        pct: overall.pct,
        aboveCount,
        belowCount,
        subjects,
        students,
      };
    });
  }

  function studentMonthlyStats(records, studentId, target = 75, academicCalendar = {}) {
    const studentRecords = records.filter((r) => {
      const d = (typeof Norm !== 'undefined' && Norm.date) ? Norm.date(r.date) : r.date;
      const ev = academicCalendar[d];
      if (ev && typeof Norm !== 'undefined' && Norm.isNoClassDay(ev)) return false;
      const isMatch = (typeof Norm !== 'undefined' && Norm.isSameStudent)
        ? Norm.isSameStudent(r.studentId, studentId)
        : (r.studentId === studentId);
      return isMatch && (r.status === 'P' || r.status === 'A');
    });
    const monthMap = new Map();
    for (const r of studentRecords) {
      const key = r.date.slice(0, 7);
      if (!monthMap.has(key)) monthMap.set(key, { p: 0, a: 0, subjects: new Map() });
      const mData = monthMap.get(key);
      if (r.status === 'P') mData.p++;
      else mData.a++;

      if (!mData.subjects.has(r.subjectCode)) mData.subjects.set(r.subjectCode, { p: 0, a: 0 });
      const sub = mData.subjects.get(r.subjectCode);
      if (r.status === 'P') sub.p++;
      else sub.a++;
    }

    const sortedKeys = [...monthMap.keys()].sort((a, b) => a.localeCompare(b));
    return sortedKeys.map((key) => {
      const [yStr, mStr] = key.split('-');
      const year = parseInt(yStr, 10);
      const month = parseInt(mStr, 10);
      const data = monthMap.get(key);
      const total = data.p + data.a;
      const monthlyPct = pct(data.p, data.a);
      const m = margin(data.p, data.a, target);

      const subjects = [];
      for (const [code, sv] of data.subjects.entries()) {
        subjects.push({
          code,
          present: sv.p,
          absent: sv.a,
          total: sv.p + sv.a,
          pct: pct(sv.p, sv.a),
        });
      }
      subjects.sort((a, b) => a.code.localeCompare(b.code));

      return {
        key,
        year,
        month,
        label: `${MONTH_NAMES[month - 1] || mStr} ${year}`,
        shortLabel: `${MONTH_NAMES_SHORT[month - 1] || mStr} ${year}`,
        present: data.p,
        absent: data.a,
        total,
        pct: monthlyPct,
        margin: m,
        subjects,
      };
    });
  }

  function subjectMonthlyStats(records, subjectCode, academicCalendar = {}) {
    const norm = (s) => (s || '').trim().toUpperCase();
    const targetNorm = norm(subjectCode);
    const subRecords = records.filter((r) => {
      const d = (typeof Norm !== 'undefined' && Norm.date) ? Norm.date(r.date) : r.date;
      const ev = academicCalendar[d];
      if (ev && typeof Norm !== 'undefined' && Norm.isNoClassDay(ev)) return false;
      return norm(r.subjectCode) === targetNorm && (r.status === 'P' || r.status === 'A');
    });
    const monthMap = new Map();
    for (const r of subRecords) {
      const key = r.date.slice(0, 7);
      if (!monthMap.has(key)) monthMap.set(key, { p: 0, a: 0, periods: new Set() });
      const mData = monthMap.get(key);
      if (r.status === 'P') mData.p++;
      else mData.a++;
      mData.periods.add(`${r.date}|${r.period}`);
    }

    const sortedKeys = [...monthMap.keys()].sort((a, b) => a.localeCompare(b));
    return sortedKeys.map((key) => {
      const [yStr, mStr] = key.split('-');
      const year = parseInt(yStr, 10);
      const month = parseInt(mStr, 10);
      const data = monthMap.get(key);
      const total = data.p + data.a;
      return {
        key,
        year,
        month,
        label: `${MONTH_NAMES[month - 1] || mStr} ${year}`,
        shortLabel: `${MONTH_NAMES_SHORT[month - 1] || mStr} ${year}`,
        conducted: data.periods.size,
        present: data.p,
        absent: data.a,
        total,
        pct: pct(data.p, data.a),
      };
    });
  }

  // ---- Individual Student Absence Log & Detailed Breakdown --------------
  function studentAbsenceLog(records, studentId, studentList = [], academicCalendar = {}, subjectsMap = {}) {
    const deduped = deduplicateRecords(records || []);
    const studentRecords = deduped.filter((r) => {
      const d = (typeof Norm !== 'undefined' && Norm.date) ? Norm.date(r.date) : r.date;
      const ev = academicCalendar && academicCalendar[d];
      if (ev && typeof Norm !== 'undefined' && Norm.isNoClassDay(ev.type || ev)) return false;
      return (typeof Norm !== 'undefined' && Norm.isSameStudent)
        ? Norm.isSameStudent(r.studentId, studentId, studentList)
        : (r.studentId === studentId);
    });

    const byDate = new Map();
    for (const r of studentRecords) {
      const d = (typeof Norm !== 'undefined' && Norm.date) ? Norm.date(r.date) : r.date;
      if (!byDate.has(d)) byDate.set(d, { present: [], absent: [] });
      if (r.status === 'P') byDate.get(d).present.push(r);
      else if (r.status === 'A') byDate.get(d).absent.push(r);
    }

    const absentDates = [];
    const subjectAbsenceMap = new Map();
    const monthAbsenceMap = new Map();

    for (const [dt, dayData] of byDate.entries()) {
      if (dayData.absent.length === 0) continue;

      const dayAbsents = dayData.absent.sort((a, b) => {
        const pa = (typeof Norm !== 'undefined' && Norm.period) ? Norm.period(a.period) : (parseInt(a.period, 10) || 0);
        const pb = (typeof Norm !== 'undefined' && Norm.period) ? Norm.period(b.period) : (parseInt(b.period, 10) || 0);
        return pa - pb;
      });

      const totalConductedOnDay = dayData.present.length + dayData.absent.length;
      const isFullDay = dayData.present.length === 0 && totalConductedOnDay > 0;
      const isFN = dayAbsents.every(r => {
        const p = (typeof Norm !== 'undefined' && Norm.period) ? Norm.period(r.period) : parseInt(r.period, 10);
        return p <= 4;
      });
      const isAN = dayAbsents.every(r => {
        const p = (typeof Norm !== 'undefined' && Norm.period) ? Norm.period(r.period) : parseInt(r.period, 10);
        return p >= 5;
      });

      let sessionType = isFullDay ? 'FULL_DAY' : isFN ? 'FORENOON' : isAN ? 'AFTERNOON' : 'PARTIAL';
      let sessionLabel = isFullDay ? 'Full Day' : isFN ? 'Forenoon (FN)' : isAN ? 'Afternoon (AN)' : 'Partial Day';

      const periods = dayAbsents.map(r => {
        const p = (typeof Norm !== 'undefined' && Norm.period) ? Norm.period(r.period) : parseInt(r.period, 10);
        const subCode = (typeof Norm !== 'undefined' && Norm.subjectCode) ? Norm.subjectCode(r.subjectCode) : r.subjectCode;
        const subName = subjectsMap[subCode] || subjectsMap[r.subjectCode] || subCode;
        subjectAbsenceMap.set(subCode, (subjectAbsenceMap.get(subCode) || 0) + 1);
        return {
          period: p,
          subjectCode: subCode,
          subjectName: subName,
          key: r.key,
          note: r.note || '',
        };
      });

      const mKey = dt.slice(0, 7);
      if (!monthAbsenceMap.has(mKey)) monthAbsenceMap.set(mKey, { periods: 0, days: 0 });
      const mEntry = monthAbsenceMap.get(mKey);
      mEntry.periods += periods.length;
      mEntry.days += 1;

      let dayName = '';
      try {
        const [y, m, dNum] = dt.split('-').map(Number);
        const D_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        dayName = D_NAMES[new Date(y, m - 1, dNum).getDay()] || '';
      } catch (e) {}

      absentDates.push({
        date: dt,
        dayName,
        monthKey: mKey,
        sessionType,
        sessionLabel,
        isFullDay,
        totalConducted: totalConductedOnDay,
        absentCount: periods.length,
        periods,
      });
    }

    absentDates.sort((a, b) => b.date.localeCompare(a.date));

    const totalAbsentPeriods = absentDates.reduce((acc, d) => acc + d.absentCount, 0);
    const totalAbsentDays = absentDates.length;
    const fullDaysCount = absentDates.filter(d => d.isFullDay).length;
    const halfDaysCount = absentDates.filter(d => d.sessionType === 'FORENOON' || d.sessionType === 'AFTERNOON').length;
    const partialDaysCount = absentDates.filter(d => d.sessionType === 'PARTIAL').length;

    const bySubject = [...subjectAbsenceMap.entries()].map(([code, count]) => ({
      code,
      name: subjectsMap[code] || code,
      count,
    })).sort((a, b) => b.count - a.count);

    const byMonth = [...monthAbsenceMap.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([mKey, v]) => {
      const [y, m] = mKey.split('-').map(Number);
      const label = `${MONTH_NAMES[m - 1] || mKey} ${y}`;
      return {
        key: mKey,
        label,
        periods: v.periods,
        days: v.days,
      };
    });

    return {
      totalAbsentPeriods,
      totalAbsentDays,
      fullDaysCount,
      halfDaysCount,
      partialDaysCount,
      absentDates,
      bySubject,
      byMonth,
    };
  }

  return {
    buildStats,
    studentOverall,
    classOverall,
    subjectSummary,
    lowAttendance,
    dateBreakdown,
    monthly,
    allMonthlyStats,
    studentMonthlyStats,
    subjectMonthlyStats,
    studentAbsenceLog,
    MONTH_NAMES,
    MONTH_NAMES_SHORT,
    pct,
    margin,
    semesterMargin,
    deduplicateRecords,
  };
})();

if (typeof window !== 'undefined') window.Calc = Calc;
if (typeof globalThis !== 'undefined') globalThis.Calc = Calc;
