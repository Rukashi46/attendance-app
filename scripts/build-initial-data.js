const fs = require('fs');
const XLSX = require('xlsx');
globalThis.XLSX = XLSX;
require('../www/js/norm.js');
require('../www/js/importer.js');

const wb = XLSX.readFile('C:/Users/Varun/Downloads/Attendance_Engg_Design updated.xlsx');
const analysis = Importer.analyze(wb);

const students = [
  { id: 'stu_01', rollNo: '1', name: 'ANCY P', nameKey: 'ANCY P', regNo: '', active: true },
  { id: 'stu_02', rollNo: '2', name: 'DINESH', nameKey: 'DINESH', regNo: '', active: true },
  { id: 'stu_03', rollNo: '3', name: 'IMAYAVARANBHAN K S', nameKey: 'IMAYAVARANBHAN K S', regNo: '', active: true },
  { id: 'stu_04', rollNo: '4', name: 'JITESH V', nameKey: 'JITESH V', regNo: '', active: true },
  { id: 'stu_05', rollNo: '5', name: 'KARTHICK S', nameKey: 'KARTHICK S', regNo: '', active: true },
  { id: 'stu_06', rollNo: '6', name: 'KAVIYARASAN G', nameKey: 'KAVIYARASAN G', regNo: '', active: true },
  { id: 'stu_07', rollNo: '7', name: 'MOHAMED SHAFEEQ A', nameKey: 'MOHAMED SHAFEEQ A', regNo: '', active: true },
  { id: 'stu_08', rollNo: '8', name: 'NITHISH KUMAR R', nameKey: 'NITHISH KUMAR R', regNo: '', active: true },
  { id: 'stu_09', rollNo: '9', name: 'SOWMIYA DEVI S', nameKey: 'SOWMIYA DEVI S', regNo: '', active: true },
  { id: 'stu_10', rollNo: '10', name: 'VARUN RAJ S', nameKey: 'VARUN RAJ S', regNo: '', active: true },
  { id: 'stu_11', rollNo: '11', name: 'YUVAGANESH R', nameKey: 'YUVAGANESH R', regNo: '', active: true },
];

const studentByRoll = {
  '1': 'stu_01', '2': 'stu_02', '3': 'stu_03', '4': 'stu_04', '5': 'stu_05',
  '6': 'stu_06', '7': 'stu_07', '8': 'stu_08', '9': 'stu_09', '10': 'stu_10', '11': 'stu_11'
};
const studentByName = {
  'ANCY P': 'stu_01', 'DINESH': 'stu_02', 'IMAYAVARANBHAN K S': 'stu_03',
  'JITESH V': 'stu_04', 'KARTHICK S': 'stu_05', 'KARTHICK  S': 'stu_05',
  'KAVIYARASAN G': 'stu_06', 'MOHAMED SHAFEEQ A': 'stu_07', 'NITHISH KUMAR R': 'stu_08',
  'SOWMIYA DEVI S': 'stu_09', 'VARUN RAJ S': 'stu_10', 'YUVAGANESH R': 'stu_11'
};

const subjects = [
  { code: 'AMED', name: 'Applied Mathematics for Engineering Design' },
  { code: 'AMMV', name: 'Applied Mechanics of Material' },
  { code: 'DM', name: 'Disaster Management' },
  { code: 'GD&T', name: 'Geometric Dimensioning and Tolerancing' },
  { code: 'QCD', name: 'Quality Concepts in Design' },
  { code: 'RM&IPR', name: 'Research Methodology and IPR' },
  { code: 'VAC', name: 'Vibration Analysis and Control' },
  { code: 'VL', name: 'Vibration Lab' },
  { code: 'SEMINAR', name: 'Seminar' },
  { code: 'LIBRARY', name: 'Library' },
  { code: 'PLACEMENT', name: 'Placement Training' },
];

const timetable = analysis.timetable.allEntries.map((e, idx) => ({
  id: idx + 1,
  day: e.day,
  period: e.period,
  time: e.time,
  code: e.code,
  subject: e.subject,
  version: e.version,
  effectiveFrom: e.effectiveFrom,
  effectiveUntil: e.effectiveUntil,
}));

const attMap = new Map();
const nowIso = new Date().toISOString();

for (const sheet of analysis.subjectSheets) {
  for (const r of sheet.records) {
    const sId = studentByRoll[r.rollNo] || studentByName[Norm.studentName(r.displayName)];
    const d = Norm.date(r.date);
    const p = Norm.period(r.period);
    const sub = Norm.resolveSubjectCode(r.subjectCode, subjects, timetable);
    const k = Norm.makeKey(sId, d, p, sub);
    if (!attMap.has(k)) {
      attMap.set(k, {
        key: k,
        studentId: sId,
        date: d,
        period: p,
        subjectCode: sub,
        status: r.status === 'P' ? 'P' : 'A',
        source: 'import',
        locked: false,
        note: '',
        importedAt: nowIso,
        updatedAt: nowIso,
      });
    }
  }
}

const attendance = [...attMap.values()];
console.log('Built attendance records:', attendance.length);

const outContent = '// Up-to-date attendance dataset (01-07-2026 to 15-10-2026)\n' +
  'window.INITIAL_DATA = ' + JSON.stringify({ students, subjects, timetable, attendance }) + ';\n' +
  'if (typeof globalThis !== "undefined") globalThis.INITIAL_DATA = window.INITIAL_DATA;\n';

fs.writeFileSync('./www/js/initial-data.js', outContent, 'utf8');
console.log('Successfully wrote www/js/initial-data.js, size:', (outContent.length / 1024).toFixed(1), 'KB');
