#!/usr/bin/env node
// Adds (or removes) sample subjects and tasks so the UI has something to show.
// Close Vega first; the running app would overwrite the file with what it has in memory.
//
//   node scripts/seed-sample-data.mjs            add sample data (backs up the file first)
//   node scripts/seed-sample-data.mjs --remove   remove only the sample data
//   VEGA_DATA=/path/to/vega.json node scripts/seed-sample-data.mjs
import { copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const file =
  process.env.VEGA_DATA ??
  (process.platform === 'darwin'
    ? join(homedir(), 'Library/Application Support/app.vega.desktop/vega.json')
    : process.platform === 'win32'
      ? join(process.env.APPDATA ?? '', 'app.vega.desktop/vega.json')
      : join(process.env.XDG_DATA_HOME ?? join(homedir(), '.local/share'), 'app.vega.desktop/vega.json'));

const VERSION = 4;
const PREFIX = 'sample-';
const data = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { version: VERSION, subjects: [], tasks: [], notes: [] };
if (data.version !== VERSION) {
  console.error(`Data file is version ${data.version}, this script expects ${VERSION}. Launch Vega once to upgrade it.`);
  process.exit(1);
}

const isSample = (x) => x.id.startsWith(PREFIX);
if (process.argv.includes('--remove')) {
  data.tasks = data.tasks.filter((t) => !isSample(t));
  data.subjects = data.subjects.filter((s) => !isSample(s));
} else {
  const day = (offset) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const now = Date.now();

  // Reuse a subject you already have with the same name; otherwise add a sample one.
  const subjectIds = {};
  const want = [
    ['Math', '#8ab4ff'],
    ['Physics', '#c79bff'],
    ['History', '#ffb86b'],
    ['Chemistry', '#7be0a6'],
    ['Personal', '#ff8fb1']
  ];
  for (const [name, color] of want) {
    const existing = data.subjects.find((s) => s.name.toLowerCase() === name.toLowerCase());
    if (existing) subjectIds[name] = existing.id;
    else {
      const id = `${PREFIX}subject-${name.toLowerCase()}`;
      subjectIds[name] = id;
      if (!data.subjects.some((s) => s.id === id)) data.subjects.push({ id, name, color, created: now });
    }
  }

  // The next date (today or later) falling on one of these weekdays (0 = Sunday).
  const nextWeekday = (days) => {
    for (let i = 0; i < 7; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      if (days.includes(d.getDay())) return i;
    }
    return 0;
  };

  const dayOfMonth = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.getDate(); };

  // [title, subject, due offset in days (null = none), done, description, repeat rule (optional)]
  const tasks = [
    ['Physics lecture notes review', 'Physics', nextWeekday([1, 3]), false, 'Review after each Monday and Wednesday lecture.', { unit: 'week', every: 1, days: [1, 3] }],
    ['Math study group', 'Math', nextWeekday([4]), false, 'Library, room 2B.', { unit: 'week', every: 1, days: [4] }],
    ['Pay rent', 'Personal', 5, false, 'Transfer before noon.', { unit: 'month', every: 1, days: [dayOfMonth(5)] }],
    ['Problem set 7: integration by parts', 'Math', -2, false, 'Questions 1–12, show all working. Office hours Thursday if stuck.'],
    ['Review limits and continuity notes', 'Math', 0, false, ''],
    ['Midterm 2 study guide', 'Math', 4, false, 'Chapters 5–8. Make flashcards for the theorems.'],
    ['Linear algebra quiz', 'Math', 9, false, ''],
    ['Submit homework 6', 'Math', -5, true, 'Submitted online.'],
    ['Lab report: pendulum experiment', 'Physics', -1, false, 'Include error analysis and the graph of period vs. length.'],
    ['Read chapter 7: Lagrangian mechanics', 'Physics', 1, false, 'Focus on the worked examples.'],
    ['Prepare questions for TA session', 'Physics', 2, false, ''],
    ['Quantum mechanics problem set', 'Physics', 6, false, 'Harmonic oscillator and the particle in a box.'],
    ['Pick lab partner for unit 4', 'Physics', null, true, ''],
    ['Essay draft: causes of the First World War', 'History', 3, false, 'Aim for 1,500 words. Thesis due first, outline by Friday.'],
    ['Read primary sources packet', 'History', 5, false, ''],
    ['Annotated bibliography', 'History', 12, false, 'At least 8 sources, three of them primary.'],
    ['Museum visit reflection', 'History', -8, true, 'Wrote 2 pages.'],
    ['Balance redox equations worksheet', 'Chemistry', 0, false, ''],
    ['Titration lab prep', 'Chemistry', 2, false, 'Bring goggles and lab coat. Read the safety sheet.'],
    ['Organic chemistry reaction map', 'Chemistry', 10, false, ''],
    ['Book dentist appointment', 'Personal', 1, false, ''],
    ['Call mom', 'Personal', 0, false, 'Ask about the weekend plans.'],
    ['Renew library books', 'Personal', 3, false, ''],
    ['Plan weekend trip', 'Personal', 14, false, 'Check train times and book somewhere cheap.'],
    ['Buy groceries', 'Personal', null, false, 'Eggs, rice, oat milk, bananas.'],
    ['Clean desk', 'Personal', null, true, ''],
    ['Look into summer research internships', null, null, false, 'Check department board and email two professors.'],
    ['Reply to advisor about next semester schedule', null, 2, false, ''],
    ['A deliberately long task title to see how overflowing text is handled in the list and in the popup window', null, 7, false, 'Long description text so the subtitle line gets cut off with an ellipsis instead of wrapping onto a second line and pushing everything down.']
  ];

  data.tasks = data.tasks.filter((t) => !isSample(t)); // re-running replaces the previous sample tasks
  tasks.forEach(([title, subject, due, done, description, repeat], i) => {
    data.tasks.push({
      id: `${PREFIX}task-${i}`,
      title,
      due: due === null ? null : day(due),
      done,
      created: now - (tasks.length - i) * 3_600_000, // staggered so "Date added" sorting is visible
      subjectId: subject ? subjectIds[subject] : null,
      description,
      repeat: repeat ?? null
    });
  });
}

if (existsSync(file)) copyFileSync(file, `${file}.bak`);
const tmp = `${file}.tmp`;
writeFileSync(tmp, JSON.stringify(data));
renameSync(tmp, file);
console.log(`${process.argv.includes('--remove') ? 'Removed sample data from' : 'Wrote sample data to'} ${file} (backup: ${file}.bak)`);
