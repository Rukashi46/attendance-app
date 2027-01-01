# CR Attendance — Class Representative Attendance Management App

An offline-first attendance app for a Class Representative, packaged as an
Android app with Capacitor. It imports your existing Excel workbook, keeps
attendance per student/date/period, and lets you mark, edit, review and
export attendance from your phone.

## Features

- Period-wise and morning/afternoon marking (everyone starts present; tap absentees)
- Semesters, each with its own subjects, timetable and attendance
- Students, subjects, academic calendar, planned periods and margins
- Excel import, reports, PNG/Excel/CSV export, JSON backup
- Works offline; syncs a class through a shared Room Key

## Class sync

1. On the device with the correct data: **Settings > Class sync > Create class**.
2. Everyone else opens the app and enters the same Room Key under **Join class**.
   Joining replaces the data on that device.
3. Changes sync on save, when the app is reopened and every 25 seconds.

All devices must run version 1.2.0 or later. Older versions sync to a separate
row, so their changes do not reach the class.

**Security:** there are no user accounts. Anyone with the Room Key can read and
change the class data. Use a long, hard-to-guess key and restrict the
`sync_data` table with Supabase Row Level Security.

## Setup

You'll need Node.js, Android Studio, and a JDK installed on your own
machine (this project can't be built or run inside this chat).

```bash
cd attendance-app
npm install          # also vendors the xlsx library into www/lib for offline use
npx cap add android
npx cap sync android
npx cap open android   # opens Android Studio — press Run
```

Re-run `npx cap sync android` any time you change files under `www/`.

## Importing your workbook

1. Open the app → **More → Import / Re-sync Excel**.
2. Pick your `.xlsx` file (works fully offline — nothing is uploaded).
3. Review the preview (students/subjects/dates detected, new vs. existing
   vs. conflicting records), then tap **Import**.
4. To bring in a newer version of the workbook later, repeat the same
   steps — it adds new dates and updates changed cells without duplicating
   anything already stored.

## Project layout

```
www/js/db.js            IndexedDB layer
www/js/merge.js         Pure merge rules for class data
www/js/sync.js          Join / create / sync with Supabase
www/js/importer.js      Excel import
www/js/calc.js          Percentages and margins
www/js/render.js        Screen templates
www/js/app.js           Router and actions
www/js/image-export.js  PNG cards
```
