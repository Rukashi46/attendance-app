/* ---------------------------------------------------------------------
 * Excel importer.
 *
 * The workbook is NOT read by fixed row/column numbers. Every sheet is
 * scanned for recognizable structure:
 *   - A "timetable" sheet: header row containing Day / Period / Time /
 *     Code / Subject (any order, case-insensitive).
 *   - A "subject attendance" sheet: a header row with "S.No" + "Name" in
 *     the first two columns, immediately followed by a row whose cells
 *     (from column 3 onward) are period markers like "P1", "P2"... and
 *     whose column headers (the row above) are real Excel dates. Blank
 *     date cells mean "same date as the previous non-blank cell to the
 *     left" (a second period taught on the same day).
 *
 * Anything that does not match these patterns is left alone and listed
 * under `unrecognized` so the CR can see it rather than have it silently
 * mis-imported.
 * ------------------------------------------------------------------- */
const Importer = (() => {

  function norm(s) {
    return (s === null || s === undefined) ? '' : String(s).trim();
  }
  function normUp(s) {
    return norm(s).toUpperCase();
  }
  function normCode(s) {
    return normUp(s).replace(/[^A-Z0-9]/g, '');
  }
  function normName(s) {
    return norm(s).replace(/\s+/g, ' ');
  }
  function nameKey(s) {
    return normName(s).toUpperCase();
  }

  function isCellMerged(ws, r, c) {
    if (!ws || !ws['!merges']) return null;
    const r0 = r - 1, c0 = c - 1;
    for (const m of ws['!merges']) {
      if (r0 >= m.s.r && r0 <= m.e.r && c0 >= m.s.c && c0 <= m.e.c) {
        return m;
      }
    }
    return null;
  }

  function cellMeta(ws, r, c) {
    const addr = XLSX.utils.encode_cell({ r: r - 1, c: c - 1 });
    const cellObj = ws[addr];
    if (cellObj !== undefined && (cellObj.v !== undefined || cellObj.w !== undefined)) return cellObj;
    if (ws && ws['!merges']) {
      const r0 = r - 1, c0 = c - 1;
      for (const m of ws['!merges']) {
        if (r0 >= m.s.r && r0 <= m.e.r && c0 >= m.s.c && c0 <= m.e.c) {
          const originAddr = XLSX.utils.encode_cell({ r: m.s.r, c: m.s.c });
          const originObj = ws[originAddr];
          return originObj || undefined;
        }
      }
    }
    return undefined;
  }

  function cell(ws, r, c) {
    const cm = cellMeta(ws, r, c);
    return cm ? cm.v : undefined;
  }

  function sheetRange(ws) {
    const ref = ws['!ref'];
    if (!ref) return { r1: 1, r2: 0, c1: 1, c2: 0 };
    const rng = XLSX.utils.decode_range(ref);
    return { r1: rng.s.r + 1, r2: rng.e.r + 1, c1: rng.s.c + 1, c2: rng.e.c + 1 };
  }

  function isDate(v) {
    return v instanceof Date && !isNaN(v.getTime());
  }

  function parseDateVal(v, meta) {
    if (!v && meta && meta.v !== undefined) v = meta.v;
    if (!v && meta && meta.w !== undefined) v = meta.w;
    if (!v && v !== 0) return null;

    // 1. Numeric Excel date serial (e.g. 46204 -> 2026-07-01)
    if (typeof v === 'number' && v > 20000 && v < 60000) {
      if (typeof XLSX !== 'undefined' && XLSX.SSF && XLSX.SSF.parse_date_code) {
        const p = XLSX.SSF.parse_date_code(v);
        if (p && p.y && p.m && p.d) {
          return new Date(p.y, p.m - 1, p.d);
        }
      }
      const dt = new Date((v - 25569) * 86400 * 1000);
      return new Date(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
    }

    // 2. Formatted date text (e.g. cell.w: "1-Jul", "7/1/26", "22-Sep-2026")
    if (meta && typeof meta.w === 'string' && meta.w.trim()) {
      const normW = (typeof Norm !== 'undefined' && Norm.date) ? Norm.date(meta.w) : meta.w;
      if (/^\d{4}-\d{2}-\d{2}$/.test(normW)) {
        const [y, m, d] = normW.split('-').map(Number);
        return new Date(y, m - 1, d);
      }
    }

    // 3. Date object (with drift buffer to prevent 23:59:50 falling into previous day)
    if (isDate(v)) {
      const adjusted = new Date(v.getTime() + 60000);
      return new Date(adjusted.getFullYear(), adjusted.getMonth(), adjusted.getDate());
    }

    // 4. String date
    if (typeof v === 'string' && v.trim()) {
      const s = v.trim();
      const normD = (typeof Norm !== 'undefined' && Norm.date) ? Norm.date(s) : s;
      if (/^\d{4}-\d{2}-\d{2}$/.test(normD)) {
        const [y, m, d] = normD.split('-').map(Number);
        return new Date(y, m - 1, d);
      }
    }
    return null;
  }

  function isoDate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  const PERIOD_RE = /^P\s*0*(\d{1,2})$/i;

  // ---- Timetable detection --------------------------------------------
  function findTimetableSheets(wb) {
    const timetableSheets = [];
    for (const name of wb.SheetNames) {
      const ws = wb.Sheets[name];
      if (!ws) continue;
      const { r1, r2, c1, c2 } = sheetRange(ws);
      for (let r = r1; r <= Math.min(r2, r1 + 5); r++) {
        const headers = [];
        for (let c = c1; c <= c2; c++) headers.push(normUp(cell(ws, r, c)));
        const has = (label) => headers.some((h) => h === label || h.startsWith(label));
        if (has('DAY') && has('PERIOD') && (has('CODE') || has('SUBJECT'))) {
          const parsed = parseTimetableSheet(name, ws, r, headers, c1, c2);
          timetableSheets.push(parsed);
          break;
        }
      }
    }

    if (timetableSheets.length === 0) {
      return {
        sheetNames: [],
        sheetName: null,
        oldEntries: [],
        newEntries: [],
        entries: [],
        allEntries: [],
        getForDate: () => [],
      };
    }

    let oldSheet = null;
    let newSheet = null;

    if (timetableSheets.length === 1) {
      newSheet = timetableSheets[0];
    } else {
      newSheet = timetableSheets.find((s) => /new/i.test(s.sheetName));
      oldSheet = timetableSheets.find((s) => !/new/i.test(s.sheetName));
      if (!newSheet && timetableSheets.length > 0) newSheet = timetableSheets[0];
      if (!oldSheet && timetableSheets.length > 1) oldSheet = timetableSheets[1];
    }

    const oldEntries = (oldSheet ? oldSheet.entries : []).map((e) => ({
      ...e,
      version: 'old',
      effectiveFrom: '2026-07-01',
      effectiveUntil: '2026-07-09',
    }));

    const newEntries = (newSheet ? newSheet.entries : []).map((e) => ({
      ...e,
      version: 'new',
      effectiveFrom: oldSheet ? '2026-07-10' : null,
      effectiveUntil: null,
    }));

    const allEntries = [...oldEntries, ...newEntries];

    return {
      sheetNames: timetableSheets.map((s) => s.sheetName),
      sheetName: (newSheet || oldSheet).sheetName,
      oldEntries,
      newEntries,
      entries: newEntries.length > 0 ? newEntries : oldEntries,
      allEntries,
      getForDate(isoDate) {
        if (oldEntries.length > 0 && isoDate && isoDate < '2026-07-10') {
          return oldEntries;
        }
        return newEntries.length > 0 ? newEntries : oldEntries;
      },
    };
  }

  function parseTimetableSheet(sheetName, ws, headerRow, headers, c1, c2) {
    const col = {};
    headers.forEach((h, i) => {
      const c = c1 + i;
      if (h === 'DAY') col.day = c;
      else if (h === 'PERIOD') col.period = c;
      else if (h.startsWith('TIME')) col.time = c;
      else if (h === 'CODE') col.code = c;
      else if (h.startsWith('SUBJECT')) col.subject = c;
    });
    const { r2 } = sheetRange(ws);
    const entries = [];
    for (let r = headerRow + 1; r <= r2; r++) {
      const day = norm(cell(ws, r, col.day || 0));
      const period = cell(ws, r, col.period || 0);
      if (!day || !period) continue;
      entries.push({
        day,
        period: parseInt(period, 10),
        time: norm(cell(ws, r, col.time || 0)),
        code: normCode(cell(ws, r, col.code || 0)),
        subject: norm(cell(ws, r, col.subject || 0)) || norm(cell(ws, r, col.code || 0)),
      });
    }
    return { sheetName, entries };
  }

  // ---- Subject sheet detection -----------------------------------------
  function detectSubjectSheet(ws) {
    const { r1, r2, c1, c2 } = sheetRange(ws);
    for (let r = r1; r <= Math.min(r2 - 1, r1 + 6); r++) {
      const a = normUp(cell(ws, r, c1));
      const b = normUp(cell(ws, r, c1 + 1));
      const looksHeader = (a === 'S.NO' || a === 'SNO' || a === 'S.NO.' || a === 'SL.NO') && (b === 'NAME');
      if (!looksHeader) continue;
      const periodRow = r + 1;
      let periodHits = 0;
      for (let c = c1 + 2; c <= c2; c++) {
        if (PERIOD_RE.test(normUp(cell(ws, periodRow, c)))) periodHits++;
      }
      if (periodHits >= 1) {
        return { headerRow: r, periodRow, studentStartRow: r + 2 };
      }
    }
    return null;
  }

  function parseSubjectSheet(sheetName, ws, meta) {
    const { r2, c1, c2 } = sheetRange(ws);
    const { headerRow, periodRow, studentStartRow } = meta;

    // Helper to check if any columns further right have valid data
    function hasDataAhead(startCol) {
      for (let c = startCol; c <= c2; c++) {
        if (parseDateVal(cell(ws, headerRow, c), cellMeta(ws, headerRow, c))) return true;
        const pRaw = normUp(cell(ws, periodRow, c));
        if (PERIOD_RE.test(pRaw)) return true;
        for (let r = studentStartRow; r <= Math.min(r2, studentStartRow + 5); r++) {
          const v = cell(ws, r, c);
          if (v !== undefined && v !== null && String(v).trim() !== '') return true;
        }
      }
      return false;
    }

    // Build column definitions with forward-filled dates.
    const columns = [];
    const detectedSheetLeaves = new Map(); // iso -> reason
    let lastDate = null;
    let blankStreak = 0;

    for (let c = c1 + 2; c <= c2; c++) {
      const hMeta = cellMeta(ws, headerRow, c);
      const dateVal = parseDateVal(cell(ws, headerRow, c), hMeta);
      const periodVal = normUp(cell(ws, periodRow, c));
      if (dateVal) { lastDate = dateVal; }

      const m = periodVal.match(PERIOD_RE);
      if (!lastDate || !m) {
        blankStreak++;
        if (lastDate) {
          const rawPeriod = norm(cell(ws, periodRow, c));
          const isLeaveText = /LEAVE|HOLIDAY|OFF|CL|OD|EXAM|TEST|NO\s*CLASS\b/i.test(rawPeriod);
          // Only explicit non-empty text matching leave keywords is noted — NEVER blank merged cells
          if (isLeaveText && rawPeriod) {
            const iso = isoDate(lastDate);
            if (!detectedSheetLeaves.has(iso)) {
              detectedSheetLeaves.set(iso, rawPeriod);
            }
          }
        }
        // Only stop if blank streak occurs AND no data ahead in subsequent columns
        if (blankStreak > 4 && !hasDataAhead(c + 1)) {
          break;
        }
        continue;
      }
      blankStreak = 0;
      columns.push({ col: c, date: lastDate, period: parseInt(m[1], 10) });
    }

    // Students
    const students = [];
    let emptyStreak = 0;
    for (let r = studentStartRow; r <= r2; r++) {
      const name = norm(cell(ws, r, c1 + 1));
      const rollNo = cell(ws, r, c1);
      if (!name) {
        emptyStreak++;
        if (emptyStreak > 5) break;
        continue;
      }
      emptyStreak = 0;
      students.push({ row: r, name: normName(name), rollNo: rollNo !== undefined ? String(rollNo) : '' });
    }

    const records = [];
    const datesSeen = new Set();
    const dateStudentAttendance = new Map(); // iso -> count of valid P/A
    for (const colDef of columns) {
      const iso = isoDate(colDef.date);
      if (!dateStudentAttendance.has(iso)) dateStudentAttendance.set(iso, 0);
    }

    for (const stu of students) {
      for (const colDef of columns) {
        const raw = normUp(cell(ws, stu.row, colDef.col));
        const iso = isoDate(colDef.date);
        let status = null;
        if (raw === 'P') status = 'P';
        else if (raw === 'A') status = 'A';
        else {
          // Cell is blank or merged: if explicit leave text is written (e.g. "OD", "CL", "EXAM"), record it
          const rawCell = norm(cell(ws, stu.row, colDef.col));
          const isLeaveText = /LEAVE|HOLIDAY|OFF|CL|OD|EXAM|NO\s*CLASS\b/i.test(rawCell);
          if (isLeaveText && rawCell && !detectedSheetLeaves.has(iso)) {
            detectedSheetLeaves.set(iso, rawCell);
          }
          // Blank / merged cells without P or A simply mean attendance was not recorded for this student/period.
          // NEVER counted as Absent or Present, and NEVER misread as whole-class leaves.
          continue;
        }

        dateStudentAttendance.set(iso, (dateStudentAttendance.get(iso) || 0) + 1);
        datesSeen.add(iso);
        records.push({
          nameKey: nameKey(stu.name),
          displayName: stu.name,
          rollNo: stu.rollNo,
          date: iso,
          period: colDef.period,
          subjectCode: sheetName.trim(),
          status,
        });
      }
    }

    return { records, students, dates: datesSeen, detectedLeaves: detectedSheetLeaves };
  }

  const RESERVED_SHEET_RE = /^(timetable|timetable_new|sheet2|attendance\s*%|sheet11)$/i;
  const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  function detectMasterSheet(ws, sheetName) {
    if (!ws) return null;
    const nameIsMaster = !!(sheetName && /master\s*attendance|consolidated\s*attendance/i.test(sheetName.trim()));
    const { r1, r2, c1, c2 } = sheetRange(ws);
    for (let r = r1; r <= Math.min(r2 - 1, r1 + 6); r++) {
      let hasSno = false, hasName = false;
      for (let c = c1; c <= Math.min(c2, c1 + 5); c++) {
        const v = normUp(cell(ws, r, c));
        if (/^S\.?NO\.?$/i.test(v) || v === 'SL.NO') hasSno = true;
        if (v === 'NAME' || v === 'STUDENT NAME') hasName = true;
      }
      let fnAnCount = 0;
      for (let c = c1 + 2; c <= c2; c++) {
        const v = normUp(cell(ws, r + 1, c));
        if (v === 'FN' || v === 'AN') fnAnCount++;
      }
      if ((hasSno || hasName) && (nameIsMaster ? fnAnCount >= 2 : fnAnCount >= 4)) {
        return { headerRow: r, sessionRow: r + 1, studentStartRow: r + 2, c1, c2 };
      }
    }
    return null;
  }

  function parseMasterSheet(sheetName, ws, meta, timetableProvider = []) {
    const { r2, c1, c2 } = sheetRange(ws);
    const { headerRow, sessionRow, studentStartRow } = meta;

    const getTTForDate = (iso) => {
      if (typeof timetableProvider === 'function') return timetableProvider(iso);
      if (timetableProvider && typeof timetableProvider.getForDate === 'function') return timetableProvider.getForDate(iso);
      if (Array.isArray(timetableProvider)) return timetableProvider;
      return [];
    };

    // Detect session columns (date in headerRow, session FN/AN in sessionRow)
    const columns = [];
    let lastDate = null;
    for (let c = c1 + 2; c <= c2; c++) {
      const hMeta = cellMeta(ws, headerRow, c);
      const dVal = parseDateVal(cell(ws, headerRow, c), hMeta);
      if (dVal) lastDate = dVal;

      const sessionRaw = normUp(cell(ws, sessionRow, c));
      if (sessionRaw === 'FN' || sessionRaw === 'AN') {
        if (lastDate) {
          columns.push({ col: c, date: lastDate, session: sessionRaw });
        }
      }
    }

    // Students
    const students = [];
    let emptyStreak = 0;
    for (let r = studentStartRow; r <= r2; r++) {
      const name = norm(cell(ws, r, c1 + 1));
      const rollNo = cell(ws, r, c1);
      if (!name) {
        emptyStreak++;
        if (emptyStreak > 5) break;
        continue;
      }
      emptyStreak = 0;
      students.push({ row: r, name: normName(name), rollNo: rollNo !== undefined ? String(rollNo) : '' });
    }

    const records = [];
    const datesSeen = new Set();
    const detectedLeaves = new Map();

    for (const colDef of columns) {
      const iso = isoDate(colDef.date);
      const dayName = DAYS_OF_WEEK[colDef.date.getDay()];
      const dayTimetable = getTTForDate(iso);

      // Applicable timetable entries for this session
      const applicableEntries = dayTimetable.filter(e => {
        if (!e.day || e.day.toLowerCase() !== dayName.toLowerCase()) return false;
        if (colDef.session === 'FN' && e.period <= 4) return true;
        if (colDef.session === 'AN' && e.period >= 5) return true;
        return false;
      });

      // Filter: only process column if at least one student has valid attendance 'P' or 'A'
      // This automatically ignores future empty columns and blank holiday/weekend columns
      let hasMarks = false;
      for (const stu of students) {
        const raw = normUp(cell(ws, stu.row, colDef.col));
        if (raw === 'P' || raw === 'A') {
          hasMarks = true;
          break;
        } else {
          const rawCell = norm(cell(ws, stu.row, colDef.col));
          if (/LEAVE|HOLIDAY|OFF|CL|OD|EXAM|NO\s*CLASS\b/i.test(rawCell)) {
            if (!detectedLeaves.has(iso)) detectedLeaves.set(iso, rawCell);
          }
        }
      }
      if (!hasMarks) continue;

      datesSeen.add(iso);

      for (const stu of students) {
        const raw = normUp(cell(ws, stu.row, colDef.col));
        if (raw !== 'P' && raw !== 'A') continue;

        if (applicableEntries.length > 0) {
          for (const tt of applicableEntries) {
            records.push({
              nameKey: nameKey(stu.name),
              displayName: stu.name,
              rollNo: stu.rollNo,
              date: iso,
              period: tt.period,
              subjectCode: tt.code || 'CLASS',
              status: raw,
              fromMaster: true,
            });
          }
        } else {
          // If no timetable entry found for this day/period, create session record
          records.push({
            nameKey: nameKey(stu.name),
            displayName: stu.name,
            rollNo: stu.rollNo,
            date: iso,
            period: colDef.session === 'FN' ? 1 : 5,
            subjectCode: 'CLASS',
            status: raw,
            fromMaster: true,
          });
        }
      }
    }

    return { records, students, dates: datesSeen, detectedLeaves };
  }

  function analyze(wb) {
    const timetable = findTimetableSheets(wb);
    const subjectSheets = [];
    const unrecognized = [];
    const allDetectedLeaves = new Map(); // iso -> { date, reason, type }
    let masterData = null;

    for (const name of wb.SheetNames) {
      if (RESERVED_SHEET_RE.test(name.trim())) continue;
      if (timetable.sheetNames && timetable.sheetNames.includes(name)) continue;
      if (timetable.sheetName === name) continue;
      const ws = wb.Sheets[name];

      // Check for Master Attendance sheet
      const masterMeta = detectMasterSheet(ws, name);
      if (masterMeta) {
        masterData = parseMasterSheet(name, ws, masterMeta, timetable);
        if (masterData.detectedLeaves) {
          for (const [dt, reason] of masterData.detectedLeaves.entries()) {
            const isGovt = /GOVT|GOVERNMENT/i.test(reason);
            const isCollege = /COLLEGE/i.test(reason);
            const isExam = /EXAM|TEST/i.test(reason);
            const type = isGovt ? 'GOVERNMENT_HOLIDAY' : isCollege ? 'COLLEGE_HOLIDAY' : isExam ? 'INTERNAL_EXAM' : 'CLASS_LEAVE';
            if (!allDetectedLeaves.has(dt)) {
              allDetectedLeaves.set(dt, { date: dt, reason, type });
            }
          }
        }
        continue;
      }

      const meta = detectSubjectSheet(ws);
      if (!meta) { unrecognized.push(name); continue; }
      const parsed = parseSubjectSheet(name, ws, meta);
      if (parsed.detectedLeaves) {
        for (const [dt, reason] of parsed.detectedLeaves.entries()) {
          const isGovt = /GOVT|GOVERNMENT/i.test(reason);
          const isCollege = /COLLEGE/i.test(reason);
          const isExam = /EXAM|TEST/i.test(reason);
          const type = isGovt ? 'GOVERNMENT_HOLIDAY' : isCollege ? 'COLLEGE_HOLIDAY' : isExam ? 'INTERNAL_EXAM' : 'CLASS_LEAVE';
          if (!allDetectedLeaves.has(dt)) {
            allDetectedLeaves.set(dt, { date: dt, reason, type });
          }
        }
      }
      if (parsed.records.length === 0 && (!parsed.detectedLeaves || parsed.detectedLeaves.size === 0)) {
        unrecognized.push(name);
        continue;
      }
      subjectSheets.push({ sheetName: name, code: name.trim(), ...parsed });
    }

    // Merge Master Attendance data if present
    if (masterData && masterData.records.length > 0) {
      const allTT = timetable.allEntries || timetable.entries || [];
      if (subjectSheets.length > 0) {
        // Map of existing subject records: key -> true
        const existingSubjectKeys = new Set();
        for (const sheet of subjectSheets) {
          for (const rec of sheet.records) {
            const canonSubj = (typeof Norm !== 'undefined' && Norm.resolveSubjectCode)
              ? Norm.resolveSubjectCode(rec.subjectCode, [], allTT)
              : normCode(rec.subjectCode);
            const k = `${rec.nameKey}|${rec.date}|${rec.period}|${canonSubj}`;
            existingSubjectKeys.add(k);
          }
        }

        // Add any master record that wasn't marked in subject sheets (e.g. today 2026-10-15!)
        const targetSheetMap = new Map();
        for (const sheet of subjectSheets) {
          const canonSubj = (typeof Norm !== 'undefined' && Norm.resolveSubjectCode)
            ? Norm.resolveSubjectCode(sheet.code, [], allTT)
            : normCode(sheet.code);
          targetSheetMap.set(canonSubj, sheet);
        }

        for (const mRec of masterData.records) {
          // Verify mRec belongs to the timetable in effect on that date
          if (timetable && typeof timetable.getForDate === 'function') {
            const activeTT = timetable.getForDate(mRec.date);
            const [y, m, d] = mRec.date.split('-').map(Number);
            const dName = DAYS_OF_WEEK[new Date(y, m - 1, d).getDay()];
            const inActiveTT = activeTT.some(e =>
              e.day && e.day.toLowerCase() === dName.toLowerCase() &&
              e.period === mRec.period &&
              Norm.isSameSubject(e.code, mRec.subjectCode, [], activeTT)
            );
            if (!inActiveTT) continue;
          }

          const canonSubj = (typeof Norm !== 'undefined' && Norm.resolveSubjectCode)
            ? Norm.resolveSubjectCode(mRec.subjectCode, [], allTT)
            : normCode(mRec.subjectCode);
          const k = `${mRec.nameKey}|${mRec.date}|${mRec.period}|${canonSubj}`;
          if (!existingSubjectKeys.has(k)) {
            existingSubjectKeys.add(k);
            let targetSheet = targetSheetMap.get(canonSubj);
            if (!targetSheet) {
              targetSheet = {
                sheetName: canonSubj,
                code: canonSubj,
                records: [],
                students: masterData.students,
                dates: new Set(),
              };
              targetSheetMap.set(canonSubj, targetSheet);
              subjectSheets.push(targetSheet);
            }
            targetSheet.records.push(mRec);
            targetSheet.dates.add(mRec.date);
          }
        }
      } else {
        // Only Master Attendance was present! Partition by subjectCode
        const bySubject = new Map();
        for (const mRec of masterData.records) {
          const code = mRec.subjectCode || 'CLASS';
          if (!bySubject.has(code)) {
            bySubject.set(code, {
              sheetName: code,
              code: code,
              records: [],
              students: masterData.students,
              dates: new Set(),
            });
          }
          const s = bySubject.get(code);
          s.records.push(mRec);
          s.dates.add(mRec.date);
        }
        for (const s of bySubject.values()) {
          subjectSheets.push(s);
        }
      }
    }

    return { timetable, subjectSheets, unrecognized, detectedLeaves: [...allDetectedLeaves.values()], hasMasterSheet: !!masterData };
  }

  // ---- Merge plan against existing DB -----------------------------------
  // ---- Merge plan against existing DB -----------------------------------
  async function buildImportPlan(analysis) {
    const [existingAttendance, existingStudents, existingSubjects, existingTimetable, academicCalendar] = await Promise.all([
      DB.getAll('attendance'),
      DB.getAll('students'),
      DB.getAll('subjects'),
      DB.getAll('timetable'),
      DB.getMeta('academicCalendar', {}),
    ]);

    const timetableEntries = (analysis.timetable && ((analysis.timetable.allEntries && analysis.timetable.allEntries.length > 0) || (analysis.timetable.entries && analysis.timetable.entries.length > 0)))
      ? (analysis.timetable.allEntries || analysis.timetable.entries)
      : existingTimetable;

    // Resolve each sheet name to canonical subject code
    const canonicalSubjBySheet = new Map();
    const uniqueCanonicalSubjects = new Set();
    for (const sheet of analysis.subjectSheets) {
      const canonicalCode = Norm.resolveSubjectCode(sheet.code, existingSubjects, timetableEntries);
      canonicalSubjBySheet.set(sheet.code, canonicalCode);
      uniqueCanonicalSubjects.add(canonicalCode);
    }

    // Match or create canonical student records
    const studentRegistry = [...existingStudents];
    const studentInfoByRef = new Map();

    for (const sheet of analysis.subjectSheets) {
      for (const stu of sheet.students) {
        const existing = Norm.resolveStudent(stu, studentRegistry);
        if (existing) {
          studentInfoByRef.set(Norm.nameKey(stu.name), existing);
          if (stu.rollNo && !existing.rollNo) existing.rollNo = String(stu.rollNo);
        } else {
          // Check if already created during this import pass
          let batchCreated = studentRegistry.find(s => Norm.isSameStudent(s, stu, studentRegistry));
          if (!batchCreated) {
            const rollClean = Norm.rollNo(stu.rollNo);
            const padRoll = rollClean && !isNaN(parseInt(rollClean, 10))
              ? String(parseInt(rollClean, 10)).padStart(2, '0')
              : rollClean;
            const stableId = 'stu_' + (padRoll ? padRoll : Norm.studentName(stu.name).replace(/[^A-Z0-9]/g, '_').toLowerCase());
            batchCreated = {
              id: stableId,
              nameKey: Norm.nameKey(stu.name),
              name: stu.name,
              regNo: '',
              rollNo: stu.rollNo !== undefined ? String(stu.rollNo) : '',
              active: true,
            };
            studentRegistry.push(batchCreated);
          }
          studentInfoByRef.set(Norm.nameKey(stu.name), batchCreated);
        }
      }
    }

    // Keep studentRegistry strictly in PDF attendance order (1, 2, ..., 11)
    if (typeof Norm !== 'undefined' && Norm.sortStudents) {
      studentRegistry.sort((a, b) => {
        const ra = parseInt(a.rollNo, 10), rb = parseInt(b.rollNo, 10);
        if (!isNaN(ra) && !isNaN(rb) && ra !== rb) return ra - rb;
        return (a.name || '').localeCompare(b.name || '');
      });
    }

    // Index existing attendance records by canonical key AND legacy keys
    const existingMap = new Map();
    for (const a of existingAttendance) {
      if (!a) continue;
      const matchedSt = Norm.resolveStudent(a.studentId, studentRegistry);
      const sId = matchedSt ? matchedSt.id : Norm.studentId(a.studentId);
      const d = Norm.date(a.date);
      const p = Norm.period(a.period);
      const sub = Norm.resolveSubjectCode(a.subjectCode, existingSubjects, timetableEntries);
      const cKey = Norm.makeKey(sId, d, p, sub);

      if (a.key) existingMap.set(a.key, a);
      existingMap.set(cKey, a);
    }

    let totalRecords = 0;
    let holidaySkippedCount = 0;
    const holidayDatesSet = new Set();
    const uniqueDates = new Set();
    const plan = { toInsert: [], toAutoUpdate: [], conflicts: [], duplicates: 0 };

    for (const sheet of analysis.subjectSheets) {
      for (const rec of sheet.records) {
        totalRecords++;
        const stObj = studentInfoByRef.get(rec.nameKey) || Norm.resolveStudent(rec, studentRegistry);
        const canonStudentId = stObj ? stObj.id : Norm.studentId(rec.displayName);
        const canonDate = Norm.date(rec.date);
        const canonPeriod = Norm.period(rec.period);
        uniqueDates.add(canonDate);

        // Check if date is declared holiday / exam in academic calendar
        const isHolidayDate = !!(academicCalendar && academicCalendar[canonDate] && Norm.isNoClassDay(academicCalendar[canonDate].type));
        if (isHolidayDate) {
          holidaySkippedCount++;
          holidayDatesSet.add(canonDate);
        }

        // Resolve canonical subject code for this specific record
        const rawSubj = rec.subjectCode || sheet.code;
        const canonicalSubj = Norm.resolveSubjectCode(rawSubj, existingSubjects, timetableEntries);
        uniqueCanonicalSubjects.add(canonicalSubj);

        const canonKey = Norm.makeKey(canonStudentId, canonDate, canonPeriod, canonicalSubj);
        const existing = existingMap.get(canonKey);

        const incomingItem = {
          key: canonKey,
          studentId: canonStudentId,
          date: canonDate,
          period: canonPeriod,
          subjectCode: canonicalSubj,
          status: rec.status,
          displayName: rec.displayName,
          rollNo: rec.rollNo,
          isHoliday: isHolidayDate,
        };

        if (!existing) {
          plan.toInsert.push(incomingItem);
          existingMap.set(canonKey, incomingItem); // prevent duplicate in same batch
        } else if (existing.status === rec.status) {
          plan.duplicates++;
        } else if (existing.source === 'manual' && existing.locked) {
          plan.conflicts.push({ key: canonKey, existing, incoming: incomingItem });
        } else if (existing.source === 'manual') {
          plan.conflicts.push({ key: canonKey, existing, incoming: incomingItem });
        } else {
          plan.toAutoUpdate.push({ ...incomingItem, existingKey: existing.key });
          existingMap.set(canonKey, incomingItem);
        }
      }
    }

    return {
      plan,
      studentsDetected: studentRegistry.length,
      studentRegistry,
      subjectsDetected: uniqueCanonicalSubjects.size,
      subjectCodes: [...uniqueCanonicalSubjects],
      datesDetected: uniqueDates.size,
      recordsDetected: totalRecords,
      existingMatched: totalRecords - plan.toInsert.length,
      newRecords: plan.toInsert.length,
      updatedRecords: plan.toAutoUpdate.length,
      duplicatesPrevented: plan.duplicates,
      potentialConflicts: plan.conflicts.length,
      holidaySkippedCount,
      holidayDatesList: [...holidayDatesSet].sort().slice(0, 5).join(', ') + (holidayDatesSet.size > 5 ? '...' : ''),
      detectedLeaves: analysis.detectedLeaves || [],
      unrecognized: analysis.unrecognized,
      timetableFound: (analysis.timetable && ((analysis.timetable.allEntries && analysis.timetable.allEntries.length > 0) || (analysis.timetable.entries && analysis.timetable.entries.length > 0))),
      timetableVersions: (analysis.timetable && analysis.timetable.oldEntries && analysis.timetable.oldEntries.length > 0 && analysis.timetable.newEntries && analysis.timetable.newEntries.length > 0)
        ? 'Old (until Jul 9) & New (from Jul 10)'
        : (analysis.timetable && analysis.timetable.entries && analysis.timetable.entries.length > 0 ? 'Standard schedule' : null),
    };
  }

  async function commitImport(analysis, importPlanResult, conflictResolutions = {}, options = {}) {
    const { plan, studentRegistry, subjectCodes, detectedLeaves } = importPlanResult;
    const now = new Date().toISOString();
    const skipHolidays = options.skipHolidays !== false;
    const addDetectedLeaves = options.addDetectedLeaves !== false;
    const filterHolidays = (list) => skipHolidays ? list.filter((r) => !r.isHoliday) : list;

    // 0. Auto-register recognized leaves in academic calendar (only explicit text leaves, never blank merged cells)
    if (addDetectedLeaves && detectedLeaves && detectedLeaves.length > 0) {
      const cal = (await DB.getMeta('academicCalendar', {})) || {};
      let calChanged = false;
      for (const l of detectedLeaves) {
        if (!cal[l.date] && l.reason && !/blank merged cells/i.test(l.reason)) {
          cal[l.date] = {
            date: l.date,
            type: l.type || 'CLASS_LEAVE',
            reason: l.reason,
            updatedAt: now,
          };
          calChanged = true;
        }
      }
      if (calChanged) {
        await DB.setMeta('academicCalendar', cal);
      }
    }

    // 1. Students: upsert student registry
    if (studentRegistry && studentRegistry.length > 0) {
      await DB.putMany('students', studentRegistry);
    }

    // 2. Subjects registry
    const existingSubjects = await DB.getAll('subjects');
    const subjByCode = new Map(existingSubjects.map((s) => [s.code, s]));
    const timetableByCode = new Map();
    const allTT = (analysis.timetable && (analysis.timetable.allEntries || analysis.timetable.entries)) || [];
    for (const e of allTT) {
      timetableByCode.set(Norm.subjectCode(e.code), e.subject);
    }
    const subjRecords = subjectCodes.map((code) => {
      const existing = subjByCode.get(code);
      const fullName = (existing && existing.name) || timetableByCode.get(Norm.subjectCode(code)) || code;
      return { code, name: fullName };
    });
    await DB.putMany('subjects', subjRecords.map((x) => ({ ...x, updatedAt: new Date().toISOString() })));

    // 3. Timetable
    const ttEntriesToSave = (analysis.timetable && (analysis.timetable.allEntries || analysis.timetable.entries)) || [];
    if (ttEntriesToSave.length > 0) {
      await DB.clearStore('timetable');
      await DB.putMany('timetable', ttEntriesToSave.map((e) => ({ ...e, updatedAt: new Date().toISOString() })));
    }

    // 4. Attendance: canonical writes
    const toWrite = [];
    const finalize = (rec) => ({
      key: rec.key,
      studentId: rec.studentId,
      date: rec.date,
      period: rec.period,
      subjectCode: rec.subjectCode,
      status: rec.status,
      source: 'import',
      locked: false,
      note: '',
      importedAt: now,
      updatedAt: now,
    });

    const activeInserts = filterHolidays(plan.toInsert);
    const activeUpdates = filterHolidays(plan.toAutoUpdate);

    activeInserts.forEach((r) => toWrite.push(finalize(r)));
    for (const r of activeUpdates) {
      toWrite.push(finalize(r));
      if (r.existingKey && r.existingKey !== r.key) {
        await DB.del('attendance', r.existingKey);
      }
    }

    let resolvedCount = 0;
    for (const c of plan.conflicts) {
      if (skipHolidays && c.incoming.isHoliday) continue;
      const resolution = conflictResolutions[c.key]; // 'keep' | 'use-new'
      if (resolution === 'use-new') {
        toWrite.push(finalize(c.incoming));
        if (c.existing && c.existing.key && c.existing.key !== c.key) {
          await DB.del('attendance', c.existing.key);
        }
        resolvedCount++;
      }
    }

    if (toWrite.length > 0) {
      await DB.putMany('attendance', toWrite);
    }

    // 5. Automatic cleanup & deduplication pass
    const cleanupResult = await Norm.cleanupAndMigrate(DB);

    await DB.setMeta('lastImport', {
      at: now,
      inserted: activeInserts.length,
      updated: activeUpdates.length + resolvedCount,
      duplicates: plan.duplicates,
      conflictsResolved: resolvedCount,
      conflictsRemaining: plan.conflicts.length - resolvedCount,
    });

    return {
      studentsDetected: importPlanResult.studentsDetected,
      subjectsDetected: importPlanResult.subjectsDetected,
      datesDetected: importPlanResult.datesDetected,
      recordsDetected: importPlanResult.recordsDetected,
      newRecords: plan.toInsert.length,
      updatedRecords: plan.toAutoUpdate.length,
      duplicatesPrevented: plan.duplicates,
      conflictsResolved: resolvedCount,
      conflictsRemaining: plan.conflicts.length - resolvedCount,
      written: toWrite.length,
      cleanedDuplicates: cleanupResult.duplicatesRemoved || 0,
    };
  }

  async function readWorkbookFromFile(file) {
    const buf = await file.arrayBuffer();
    return XLSX.read(buf, { type: 'array', cellDates: false });
  }

  // ---- AI / Smart Text Attendance Parsing --------------------------------
  function matchStudentForAI(str, studentList) {
    if (!str || !studentList || !studentList.length) return null;
    const clean = String(str).trim().toUpperCase();
    if (clean.length === 0) return null;

    // 1. Exact rollNo match
    const byRoll = studentList.find(s => s.rollNo && String(s.rollNo).trim() === clean);
    if (byRoll) return byRoll;

    if (clean.length < 2) return null;

    // 2. Exact name match
    const byName = studentList.find(s => s.name && s.name.toUpperCase().trim() === clean);
    if (byName) return byName;

    // 3. Name without spaces / special chars
    const cleanKey = clean.replace(/[^A-Z0-9]/g, '');
    const byCleanKey = studentList.find(s => s.name && s.name.toUpperCase().replace(/[^A-Z0-9]/g, '') === cleanKey);
    if (byCleanKey) return byCleanKey;

    // 4. Significant words match (words of length >= 3)
    const queryWords = clean.split(/[^A-Z0-9]+/).filter(w => w.length >= 3);
    if (queryWords.length > 0) {
      let bestMatch = null;
      let maxHits = 0;
      for (const stu of studentList) {
        if (!stu.name) continue;
        const sWords = stu.name.toUpperCase().split(/[^A-Z0-9]+/).filter(w => w.length >= 3);
        const hits = queryWords.filter(qw => sWords.some(sw => sw === qw || sw.startsWith(qw) || qw.startsWith(sw))).length;
        if (hits > maxHits) {
          maxHits = hits;
          bestMatch = stu;
        }
      }
      if (bestMatch && maxHits >= 1) {
        return bestMatch;
      }
    }
    return null;
  }

  function parseAIAttendanceText(text, options = {}, context = {}) {
    const studentList = context.students || [];
    const lines = (text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);

    const parsedStudents = new Map(); // studentId -> { student, fnStatus, anStatus, notes }
    studentList.forEach(s => {
      parsedStudents.set(s.id, { student: s, fnStatus: 'P', anStatus: 'P', notes: '' });
    });

    let currentScope = 'ALL'; // 'FN' | 'AN' | 'ALL'
    let isAbsentList = false;
    let isPresentList = false;

    for (const line of lines) {
      const up = line.toUpperCase();

      if (/FORENOON|\bFN\b|MORNING/i.test(up) && !/\b(P|A)\b/.test(up.slice(0, 3))) {
        currentScope = 'FN';
      } else if (/AFTERNOON|\bAN\b|EVENING/i.test(up) && !/\b(P|A)\b/.test(up.slice(0, 3))) {
        currentScope = 'AN';
      } else if (/FULL\s*DAY|WHOLE\s*DAY/i.test(up)) {
        currentScope = 'ALL';
      }

      if (/ABSENT|ABSENTEES|OD|LEAVE/i.test(up)) {
        isAbsentList = true;
        isPresentList = false;
      } else if (/PRESENT|ATTENDED/i.test(up)) {
        isPresentList = true;
        isAbsentList = false;
      }

      // Check tabular format (tab, pipe, comma)
      const parts = line.split(/[\t,|]+/).map(p => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        let matched = null;
        const statusTokens = [];
        for (const p of parts) {
          const m = matchStudentForAI(p, studentList);
          if (m && !matched) {
            matched = m;
          } else if (/^[PA]$/i.test(p) || /PRESENT|ABSENT/i.test(p)) {
            statusTokens.push(/P/i.test(p) ? 'P' : 'A');
          }
        }
        if (matched) {
          const item = parsedStudents.get(matched.id);
          if (item) {
            if (statusTokens.length >= 2) {
              item.fnStatus = statusTokens[0];
              item.anStatus = statusTokens[1];
            } else if (statusTokens.length === 1) {
              if (currentScope === 'FN') item.fnStatus = statusTokens[0];
              else if (currentScope === 'AN') item.anStatus = statusTokens[0];
              else { item.fnStatus = statusTokens[0]; item.anStatus = statusTokens[0]; }
            }
          }
          continue;
        }
      }

      // Check list format (e.g. "Absentees: Karthick S, Nithish Kumar (AN)")
      const cleanTokens = line.replace(/^(ABSENT(EES)?|PRESENT|LEAVE|OD):?/i, '').split(/[,;&]+/).map(t => t.trim()).filter(Boolean);
      for (const token of cleanTokens) {
        let tokScope = currentScope;
        if (/\(FN\)|\bFN\b/i.test(token)) tokScope = 'FN';
        if (/\(AN\)|\bAN\b/i.test(token)) tokScope = 'AN';

        const stripped = token.replace(/\(FN\)|\(AN\)|\bFN\b|\bAN\b/gi, '').trim();
        const matched = matchStudentForAI(stripped, studentList);
        if (matched) {
          const item = parsedStudents.get(matched.id);
          if (item) {
            const status = isAbsentList ? 'A' : (isPresentList ? 'P' : 'A');
            if (tokScope === 'FN') item.fnStatus = status;
            else if (tokScope === 'AN') item.anStatus = status;
            else { item.fnStatus = status; item.anStatus = status; }
          }
        }
      }
    }

    return [...parsedStudents.values()];
  }

  function extractJsonPayload(rawText, expectedStart) {
    const cleaned = String(rawText || '').replace(/```json\s*|```/gi, '').trim();
    try {
      return JSON.parse(cleaned);
    } catch (_) {
      const openChar = expectedStart || (cleaned.includes('{') ? '{' : '[');
      const closeChar = openChar === '{' ? '}' : ']';
      const start = cleaned.indexOf(openChar);
      const end = cleaned.lastIndexOf(closeChar);
      if (start !== -1 && end > start) {
        return JSON.parse(cleaned.slice(start, end + 1));
      }
      throw new Error('Gemini returned an invalid JSON format. Please try again.');
    }
  }

  function parseGeminiErrorMessage(status, errBody) {
    try {
      const parsed = JSON.parse(errBody);
      if (parsed && parsed.error && parsed.error.message) {
        return `Gemini API (${status}): ${parsed.error.message}`;
      }
    } catch (_) {}
    return `Gemini API error (${status}): ${errBody || 'Request failed'}`;
  }

  async function discoverGeminiModels(cleanKey) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cleanKey)}`);
      if (!res.ok) return [];
      const data = await res.json();
      const list = Array.isArray(data.models) ? data.models : [];
      return list
        .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map(m => String(m.name || '').replace(/^models\//, ''))
        .filter(Boolean)
        .sort((a, b) => {
          const score = (id) => (id.includes('flash') ? 0 : id.includes('pro') ? 1 : 2);
          return score(a) - score(b);
        });
    } catch (_) {
      return [];
    }
  }

  async function requestGeminiContent(apiKey, parts, { temperature = 0.1, responseMimeType = 'application/json' } = {}) {
    const cleanKey = String(apiKey || '').trim();
    if (!cleanKey) throw new Error('Gemini API key is required');

    const preferredModels = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-flash-latest'];
    const tried = new Set();
    let lastErr = null;

    async function tryModels(modelList) {
      for (const model of modelList) {
        if (!model || tried.has(model)) continue;
        tried.add(model);
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cleanKey)}`;
        let res;
        try {
          res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig: { temperature, responseMimeType },
            }),
          });
        } catch (netErr) {
          throw new Error('Network error reaching Gemini API. Check your internet connection.');
        }

        if (!res.ok) {
          const errBody = await res.text();
          lastErr = new Error(parseGeminiErrorMessage(res.status, errBody));
          const lower = errBody.toLowerCase();
          const isModelMissing = res.status === 404 || (res.status === 400 && (lower.includes('not found') || lower.includes('not supported') || lower.includes('deprecated')));
          if (isModelMissing) continue;
          throw lastErr;
        }

        const data = await res.json();
        const replyText = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!replyText) {
          const blockReason = data.candidates?.[0]?.finishReason || data.promptFeedback?.blockReason;
          throw new Error(blockReason ? `Gemini returned no content (${blockReason})` : 'Gemini returned an empty response');
        }
        return replyText;
      }
      return null;
    }

    const firstAttempt = await tryModels(preferredModels);
    if (firstAttempt !== null) return firstAttempt;

    // Fallback: query available models for this API key in case model IDs changed
    const discovered = await discoverGeminiModels(cleanKey);
    const secondAttempt = await tryModels(discovered);
    if (secondAttempt !== null) return secondAttempt;

    throw lastErr || new Error('No compatible Gemini model was found for this API key.');
  }

  async function callGeminiAI(apiKey, text, studentsList, targetDate) {
    if (!apiKey || !String(apiKey).trim()) throw new Error('Gemini API key is required');
    const roster = studentsList.map(s => `${s.rollNo || ''} - ${s.name}`).join('\n');
    const prompt = `You are an accurate attendance assistant.
Target Date: ${targetDate}.
Class Roster:
${roster}

The user provided the following raw attendance text or notice:
"""
${text}
"""

Instructions:
Determine the attendance status for each student in the class for Forenoon (FN) and Afternoon (AN).
Assume present (P) unless stated as absent (A), on leave, OD, or missing.
Respond ONLY with a JSON array in this exact schema, no markdown wrapping, no explanation:
[
  { "rollNo": "1", "name": "ANCY P", "fn": "P", "an": "P" }
]`;

    const replyText = await requestGeminiContent(apiKey, [{ text: prompt }], { temperature: 0.1, responseMimeType: 'application/json' });
    return extractJsonPayload(replyText, '[');
  }

  function convertAIToAttendanceRecords(aiParsedStudents, targetDate, timetableEntries = [], existingSubjects = []) {
    const normDate = (typeof Norm !== 'undefined' && Norm.date) ? Norm.date(targetDate) : targetDate;
    const [y, m, d] = normDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const dayName = DAYS_OF_WEEK[dt.getDay()];

    const dayEntries = (typeof Norm !== 'undefined' && Norm.getTimetableForDate)
      ? Norm.getTimetableForDate(normDate, timetableEntries)
      : timetableEntries.filter(e => e.day && e.day.toLowerCase() === dayName.toLowerCase());
    const records = [];

    for (const item of aiParsedStudents) {
      const stu = item.student;
      const sId = stu.id || ((typeof Norm !== 'undefined' && Norm.studentId) ? Norm.studentId(stu.name) : stu.name);

      if (dayEntries.length > 0) {
        for (const entry of dayEntries) {
          const status = entry.period <= 4 ? (item.fnStatus || 'P') : (item.anStatus || 'P');
          const subCode = (typeof Norm !== 'undefined' && Norm.resolveSubjectCode)
            ? Norm.resolveSubjectCode(entry.code, existingSubjects, timetableEntries)
            : entry.code;
          const period = (typeof Norm !== 'undefined' && Norm.period) ? Norm.period(entry.period) : entry.period;
          const key = (typeof Norm !== 'undefined' && Norm.makeKey)
            ? Norm.makeKey(sId, normDate, period, subCode)
            : `${sId}_${normDate}_${period}_${subCode}`;

          records.push({
            key,
            studentId: sId,
            date: normDate,
            period,
            subjectCode: subCode,
            status,
            source: 'manual',
            locked: true,
            note: 'Imported via AI Smart Paste',
            updatedAt: new Date().toISOString(),
          });
        }
      } else {
        for (const [period, status] of [[1, item.fnStatus || 'P'], [5, item.anStatus || 'P']]) {
          const key = (typeof Norm !== 'undefined' && Norm.makeKey)
            ? Norm.makeKey(sId, normDate, period, 'CLASS')
            : `${sId}_${normDate}_${period}_CLASS`;
          records.push({
            key,
            studentId: sId,
            date: normDate,
            period,
            subjectCode: 'CLASS',
            status,
            source: 'manual',
            locked: true,
            note: 'Imported via AI Smart Paste',
            updatedAt: new Date().toISOString(),
          });
        }
      }
    }
    return records;
  }

  async function scanTimetableWithAI({ apiKey, imageBase64 = '', mimeType = 'image/jpeg', text = '', existingSubjects = [] }) {
    if (!apiKey) throw new Error('Gemini API key is required');
    if (!imageBase64 && (!text || !text.trim())) {
      throw new Error('Please upload a timetable image or paste timetable text');
    }

    const existingList = (existingSubjects || []).map(s => `${s.code}: ${s.name}`).join('\n');
    const prompt = `You are an expert college timetable parser.
Extract ALL subjects and ALL weekly timetable slots from the provided timetable image and/or text.

Existing subjects in the app (reuse these codes/names if they match):
${existingList || '(none yet)'}

${text && text.trim() ? `Additional user text:\n"""\n${text.trim()}\n"""\n` : ''}
Instructions:
1. Identify every unique subject/activity (including Seminar as SEMINAR, Library as LIBRARY, Placement Training as PLACEMENT, Labs, Electives, etc.).
2. For each subject, provide a short uppercase "code" (2 to 10 chars, e.g., "AMED", "QCD", "SEMINAR", "LIBRARY") and full "name".
3. For each class slot in the timetable, provide:
   - "day": one of "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"
   - "period": integer 1 to 8
   - "time": string like "09.00-09.50" (use "" if not visible)
   - "code": matching uppercase subject code from the subjects array
   - "subject": full subject name
4. Respond ONLY with valid JSON in this exact schema (no markdown fences, no commentary):
{
  "subjects": [
    { "code": "AMED", "name": "Applied Mathematics for Engineering Design" }
  ],
  "timetable": [
    { "day": "Monday", "period": 1, "time": "09.00-09.50", "code": "AMED", "subject": "Applied Mathematics for Engineering Design" }
  ]
}`;

    const parts = [{ text: prompt }];
    if (imageBase64) {
      parts.push({ inlineData: { mimeType: mimeType || 'image/jpeg', data: imageBase64 } });
    }

    const replyText = await requestGeminiContent(apiKey, parts, { temperature: 0.1, responseMimeType: 'application/json' });
    const parsed = extractJsonPayload(replyText, '{');
    const validDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const subjects = Array.isArray(parsed.subjects) ? parsed.subjects
      .filter(s => s && s.code)
      .map(s => ({ code: String(s.code).trim().toUpperCase(), name: String(s.name || s.code).trim() })) : [];
    const subjMap = new Map(subjects.map(s => [s.code, s.name]));
    const timetable = Array.isArray(parsed.timetable) ? parsed.timetable
      .filter(t => t && validDays.includes(t.day) && Number(t.period) >= 1 && Number(t.period) <= 8 && t.code)
      .map(t => {
        const code = String(t.code).trim().toUpperCase();
        const name = String(t.subject || subjMap.get(code) || code).trim();
        if (!subjMap.has(code)) {
          subjMap.set(code, name);
          subjects.push({ code, name });
        }
        return {
          day: t.day,
          period: parseInt(t.period, 10),
          time: String(t.time || '').trim(),
          code,
          subject: name,
        };
      }) : [];
    return { subjects, timetable };
  }

  function parseTimetableTextOffline(text, existingSubjects = []) {
    const dayAliases = {
      mon: 'Monday', monday: 'Monday',
      tue: 'Tuesday', tues: 'Tuesday', tuesday: 'Tuesday',
      wed: 'Wednesday', wednesday: 'Wednesday',
      thu: 'Thursday', thur: 'Thursday', thurs: 'Thursday', thursday: 'Thursday',
      fri: 'Friday', friday: 'Friday',
      sat: 'Saturday', saturday: 'Saturday',
    };
    const defaultTimes = {
      1: '09.00-09.50', 2: '09.50-10.40', 3: '10.50-11.40', 4: '11.40-12.30',
      5: '01.30-02.20', 6: '02.20-03.10', 7: '03.10-04.00', 8: '04.00-04.40',
    };
    const existingMap = new Map((existingSubjects || []).map(s => [String(s.code).toUpperCase(), s.name]));
    const subjMap = new Map();
    const timetable = [];
    const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);

    for (const line of lines) {
      const m = line.match(/^([a-zA-Z]+)\s*[:|\-–]\s*(.+)$/);
      if (!m) continue;
      const day = dayAliases[m[1].toLowerCase()];
      if (!day) continue;
      const tokens = m[2].split(/[,;|]+/).map(t => t.trim()).filter(Boolean);
      let nextP = 1;
      for (const tok of tokens) {
        let period = nextP;
        let label = tok;
        const pm = tok.match(/^P?(\d)\s*[:\-–\s]\s*(.+)$/i);
        if (pm) {
          period = parseInt(pm[1], 10);
          label = pm[2].trim();
        }
        if (period < 1 || period > 8 || !label) continue;
        nextP = period + 1;
        const code = label.toUpperCase().replace(/[^A-Z0-9&]/g, '').slice(0, 10) || label.toUpperCase();
        const name = existingMap.get(code) || label;
        if (!subjMap.has(code)) subjMap.set(code, name);
        timetable.push({ day, period, time: defaultTimes[period] || '', code, subject: name });
      }
    }
    const subjects = [...subjMap.entries()].map(([code, name]) => ({ code, name }));
    return { subjects, timetable };
  }

  return {
    analyze,
    buildImportPlan,
    commitImport,
    readWorkbookFromFile,
    nameKey,
    normCode,
    detectMasterSheet,
    parseMasterSheet,
    findTimetableSheets,
    findTimetableSheet: findTimetableSheets, // backward-compat alias
    parseAIAttendanceText,
    callGeminiAI,
    convertAIToAttendanceRecords,
    scanTimetableWithAI,
    parseTimetableTextOffline,
  };
})();

if (typeof window !== 'undefined') window.Importer = Importer;
if (typeof globalThis !== 'undefined') globalThis.Importer = Importer;


