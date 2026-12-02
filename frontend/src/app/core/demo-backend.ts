/**
 * Demo mode: the whole Smart Study API, answered inside the browser.
 *
 * When `environment.demoMode` is true, this interceptor catches every request to
 * the API and answers it from data kept in localStorage - so the site works on a
 * static host (Vercel) with no Django server. It mirrors the real backend's
 * endpoints, validation and responses, so the rest of the app doesn't know the
 * difference. Each browser has its own separate data.
 */
import { HttpErrorResponse, HttpInterceptorFn, HttpRequest, HttpResponse } from '@angular/common/http';
import { Observable, delay, of, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { SUBJECT_COLORS, isoDate } from './models';

const KEY = 'smartstudy.demo.db';

interface DUser { id: number; username: string; email: string; pw: string; date_joined: string; last_login: string | null; }
interface DProfile { user: number; display_name: string; theme: string; background: string; palette: string; daily_goal_minutes: number; }
interface DSubject { id: number; user: number; name: string; color: string; created_at: string; }
interface DTask { id: number; user: number; subject: number | null; title: string; description: string; priority: string; due_date: string | null; completed: boolean; completed_at: string | null; created_at: string; }
interface DNote { id: number; user: number; subject: number | null; title: string; content: string; color: string; pinned: boolean; link: string; created: string; updated: string; }
interface DEvent { id: number; user: number; title: string; date: string; start_time: string | null; end_time: string | null; kind: string; description: string; created_at: string; }
interface DSession { id: number; user: number; subject: number | null; task: number | null; minutes: number; created_at: string; }
interface Db {
  seq: number;
  users: DUser[]; profiles: DProfile[]; tokens: Record<string, number>;
  subjects: DSubject[]; tasks: DTask[]; notes: DNote[]; events: DEvent[]; sessions: DSession[];
}

class Fail { constructor(public status: number, public body: unknown) {} }
const bad = (body: unknown) => new Fail(400, body);

// ------------------------------------------------------------------ storage

function emptyDb(): Db {
  return { seq: 1, users: [], profiles: [], tokens: {}, subjects: [], tasks: [], notes: [], events: [], sessions: [] };
}
function load(): Db {
  try { return { ...emptyDb(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return emptyDb(); }
}
function save(db: Db) { localStorage.setItem(KEY, JSON.stringify(db)); }
const nextId = (db: Db) => db.seq++;
const now = () => new Date().toISOString();
const localDay = (iso: string) => isoDate(new Date(iso));
const addDays = (day: string, n: number) => { const d = new Date(day + 'T00:00:00'); d.setDate(d.getDate() + n); return isoDate(d); };

/** Not real security - the demo keeps everything in this browser anyway. */
function hash(pw: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (const ch of 'smart-study:' + pw) {
    const c = ch.charCodeAt(0);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
  }
  return ((h2 >>> 0).toString(16) + (h1 >>> 0).toString(16));
}
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), b => b.toString(16).padStart(2, '0')).join('');

// ------------------------------------------------------------------ serializers

function profileOut(db: Db, u: DUser) {
  const p = db.profiles.find(x => x.user === u.id)!;
  return { username: u.username, email: u.email, display_name: p.display_name, theme: p.theme, background: p.background,
    palette: p.palette, daily_goal_minutes: p.daily_goal_minutes, date_joined: u.date_joined };
}
const subj = (db: Db, id: number | null) => (id ? db.subjects.find(s => s.id === id) ?? null : null);
function taskOut(db: Db, t: DTask) {
  const s = subj(db, t.subject);
  const { user, ...rest } = t;
  return { ...rest, subject_name: s?.name ?? null, subject_color: s?.color ?? null };
}
function noteOut(db: Db, n: DNote) {
  const { user, ...rest } = n;
  return { ...rest, subject_name: subj(db, n.subject)?.name ?? null };
}
function eventOut(e: DEvent) { const { user, ...rest } = e; return rest; }
function sessionOut(db: Db, s: DSession) {
  const { user, ...rest } = s;
  return { ...rest, subject_name: subj(db, s.subject)?.name ?? null, task_title: db.tasks.find(t => t.id === s.task)?.title ?? null };
}
const authPayload = (db: Db, u: DUser) => {
  const t = token();
  db.tokens[t] = u.id;
  return { token: t, profile: profileOut(db, u) };
};

// ------------------------------------------------------------------ validation helpers

const COMMON = ['password', 'password1', '12345678', '123456789', 'qwertyui', 'qwerty123', 'iloveyou', 'secret123', '11111111', 'abc12345'];
function passwordErrors(pw: string, username = ''): string[] | null {
  const errs: string[] = [];
  if (!pw || pw.length < 8) errs.push('This password is too short. It must contain at least 8 characters.');
  if (COMMON.includes((pw || '').toLowerCase())) errs.push('This password is too common.');
  if (/^\d+$/.test(pw || '')) errs.push('This password is entirely numeric.');
  if (username && pw && pw.toLowerCase().includes(username.toLowerCase())) errs.push('The password is too similar to the username.');
  return errs.length ? errs : null;
}
const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s || '');
function ownSubject(db: Db, user: number, id: unknown) {
  if (id === null || id === undefined || id === '') return null;
  const s = db.subjects.find(x => x.id === Number(id) && x.user === user);
  if (!s) throw bad({ subject: ['Unknown subject.'] });
  return s.id;
}
function need<T>(v: T | undefined): T { if (v === undefined) throw new Fail(404, { detail: 'Not found.' }); return v; }

// ------------------------------------------------------------------ demo data

function seedDemo(db: Db): DUser {
  const u: DUser = { id: nextId(db), username: 'demo', email: 'demo@smartstudy.local', pw: hash('demo12345'), date_joined: now(), last_login: null };
  db.users.push(u);
  db.profiles.push({ user: u.id, display_name: 'Demo Student', theme: 'dark', background: 'aurora', palette: 'mocha', daily_goal_minutes: 120 });
  const today = isoDate();
  const S: Record<string, number> = {};
  [['Web Development', SUBJECT_COLORS[0]], ['Machine Learning', SUBJECT_COLORS[1]], ['Calculus', SUBJECT_COLORS[2]], ['Databases', SUBJECT_COLORS[3]]]
    .forEach(([name, color]) => { const id = nextId(db); S[name] = id; db.subjects.push({ id, user: u.id, name, color, created_at: now() }); });
  const tasks: [string, string, string, number | null, boolean][] = [
    ['Finish Angular routing for Smart Study', 'Web Development', 'high', 0, false],
    ['Write DRF serializers + tests', 'Web Development', 'medium', 2, false],
    ['Read chapter 4: Logistic regression', 'Machine Learning', 'medium', 1, false],
    ['Quiz 4 preparation', 'Machine Learning', 'high', 3, false],
    ['Integrals problem set #7', 'Calculus', 'low', 5, false],
    ['Normalize schema to 3NF', 'Databases', 'medium', -1, false],
    ['Install PostgreSQL locally', 'Databases', 'low', null, true],
    ['Watch lecture on JWT vs Token auth', 'Web Development', 'low', null, true],
  ];
  const taskIds: number[] = [];
  for (const [title, s, priority, due, done] of tasks) {
    const id = nextId(db); taskIds.push(id);
    db.tasks.push({ id, user: u.id, subject: S[s], title, description: '', priority, due_date: due === null ? null : addDays(today, due),
      completed: done, completed_at: done ? now() : null, created_at: now() });
  }
  const note = (title: string, content: string, color: string, subject: number | null, pinned = false, link = '') =>
    db.notes.push({ id: nextId(db), user: u.id, subject, title, content, color, pinned, link, created: now(), updated: now() });
  note('Bias vs variance', 'High bias → underfitting (model too simple).\nHigh variance → overfitting (model too complex).\nFix: regularization, more data, cross-validation.', 'blue', S['Machine Learning'], true);
  note('Angular signals cheat-sheet', 'signal(0) · computed(() => …) · effect(() => …)\nZoneless apps re-render when a signal changes.', 'violet', S['Web Development']);
  note('Normal forms', '1NF: atomic values\n2NF: no partial dependency\n3NF: no transitive dependency', 'green', S['Databases']);
  note('Exam week plan', 'Mon - ML\nWed - Calculus\nFri - Web Dev defense', 'yellow', null, false, 'https://www.youtube.com/watch?v=oUmVFHlwZsI');
  const ev = (title: string, d: number, s: string, e: string, kind: string) =>
    db.events.push({ id: nextId(db), user: u.id, title, date: addDays(today, d), start_time: s, end_time: e, kind, description: '', created_at: now() });
  ev('ML lecture', 0, '10:00:00', '11:50:00', 'class');
  ev('Group project sync', 1, '18:00:00', '19:00:00', 'study');
  ev('ML Quiz 4', 3, '09:00:00', '10:00:00', 'exam');
  ev('Web Dev project defense', 6, '14:00:00', '15:00:00', 'deadline');
  ev('Gym', 2, '20:00:00', '21:00:00', 'personal');
  let r = 42;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const subs = Object.values(S);
  for (let off = 0; off < 9; off++) {
    const n = 1 + Math.floor(rnd() * 4);
    for (let i = 0; i < n; i++) {
      const d = new Date(); d.setDate(d.getDate() - off); d.setHours(Math.max(8, d.getHours() - Math.floor(rnd() * 4)));
      db.sessions.push({ id: nextId(db), user: u.id, subject: subs[Math.floor(rnd() * subs.length)], task: taskIds[Math.floor(rnd() * 6)],
        minutes: [25, 25, 50, 30][Math.floor(rnd() * 4)], created_at: d.toISOString() });
    }
  }
  return u;
}

// ------------------------------------------------------------------ stats & analytics

function stats(db: Db, u: DUser) {
  const today = isoDate();
  const goal = db.profiles.find(p => p.user === u.id)!.daily_goal_minutes;
  const sessions = db.sessions.filter(s => s.user === u.id);
  const minutesOn = (day: string) => sessions.filter(s => localDay(s.created_at) === day).reduce((a, s) => a + s.minutes, 0);
  const week = Array.from({ length: 7 }, (_, i) => { const d = addDays(today, i - 6); return { date: d, minutes: minutesOn(d) }; });
  const days = new Set(sessions.map(s => localDay(s.created_at)));
  let streak = 0, cur = days.has(today) ? today : addDays(today, -1);
  while (days.has(cur)) { streak++; cur = addDays(cur, -1); }
  const tasks = db.tasks.filter(t => t.user === u.id);
  const events = db.events.filter(e => e.user === u.id && e.date >= today)
    .sort((a, b) => (a.date + (a.start_time ?? '')).localeCompare(b.date + (b.start_time ?? '')));
  const weekStart = addDays(today, -6);
  const by: Record<string, { name: string; color: string; minutes: number }> = {};
  for (const s of sessions.filter(s => localDay(s.created_at) >= weekStart)) {
    const sb = subj(db, s.subject), k = String(s.subject ?? 0);
    by[k] ??= { name: sb?.name ?? 'No subject', color: sb?.color ?? '#9a7860', minutes: 0 };
    by[k].minutes += s.minutes;
  }
  const exam = events.find(e => e.kind === 'exam' || e.kind === 'deadline');
  return {
    today_minutes: week[6].minutes, daily_goal_minutes: goal,
    total_minutes: sessions.reduce((a, s) => a + s.minutes, 0),
    sessions_today: sessions.filter(s => localDay(s.created_at) === today).length,
    streak, week,
    tasks: {
      total: tasks.length, active: tasks.filter(t => !t.completed).length, done: tasks.filter(t => t.completed).length,
      done_today: tasks.filter(t => t.completed_at && localDay(t.completed_at) === today).length,
      overdue: tasks.filter(t => !t.completed && t.due_date && t.due_date < today).length,
    },
    notes_count: db.notes.filter(n => n.user === u.id).length,
    due_soon: tasks.filter(t => !t.completed && t.due_date && t.due_date <= addDays(today, 3))
      .sort((a, b) => a.due_date!.localeCompare(b.due_date!)).slice(0, 5)
      .map(t => ({ id: t.id, title: t.title, due_date: t.due_date, priority: t.priority })),
    upcoming_events: events.slice(0, 5).map(eventOut),
    by_subject: Object.values(by).sort((a, b) => b.minutes - a.minutes),
    next_exam: exam ? eventOut(exam) : null,
  };
}

function analytics(db: Db, u: DUser, q: URLSearchParams) {
  const range = ['day', 'week', 'month', 'year', 'all'].includes(q.get('range') ?? '') ? q.get('range')! : 'week';
  const subject = q.get('subject');
  const matchSubject = (id: number | null) => !subject ? true : subject === 'none' ? id === null : id === Number(subject);
  const all = db.sessions.filter(s => s.user === u.id);
  const sessions = all.filter(s => matchSubject(s.subject));
  const tasks = db.tasks.filter(t => t.user === u.id && matchSubject(t.subject));
  const today = isoDate();
  const monthKey = (day: string) => day.slice(0, 7);

  let labels: string[] = [], start: string, endExcl = addDays(today, 1);
  let keyOf: (iso: string) => string;
  if (range === 'day') {
    start = today;
    labels = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`);
    keyOf = iso => `${String(new Date(iso).getHours()).padStart(2, '0')}:00`;
  } else if (range === 'week' || range === 'month') {
    const n = range === 'week' ? 7 : 30;
    start = addDays(today, -(n - 1));
    labels = Array.from({ length: n }, (_, i) => addDays(start, i));
    keyOf = iso => localDay(iso);
  } else {
    const endM = new Date(today.slice(0, 7) + '-01T00:00:00');
    let m = new Date(endM);
    if (range === 'year') m.setMonth(m.getMonth() - 11);
    else {
      const first = all.map(s => localDay(s.created_at)).sort()[0] ?? today;
      m = new Date(first.slice(0, 7) + '-01T00:00:00');
    }
    start = isoDate(m);
    while (m <= endM) { labels.push(isoDate(m)); m.setMonth(m.getMonth() + 1); }
    keyOf = iso => monthKey(localDay(iso)) + '-01';
  }
  const inRange = sessions.filter(s => { const d = localDay(s.created_at); return d >= start && d < endExcl; });
  const totals: Record<string, number> = Object.fromEntries(labels.map(l => [l, 0]));
  for (const s of inRange) { const k = keyOf(s.created_at); if (k in totals) totals[k] += s.minutes; }
  const series = labels.map(label => ({ label, minutes: totals[label] }));
  const total = series.reduce((a, p) => a + p.minutes, 0);
  const daysIn = Math.max(1, Math.round((new Date(endExcl).getTime() - new Date(start).getTime()) / 86400000));
  const best = total ? series.reduce((a, b) => (b.minutes > a.minutes ? b : a)) : null;
  let previous_total: number | null = null;
  if (range !== 'all') {
    const pStart = addDays(start, -daysIn);
    previous_total = sessions.filter(s => { const d = localDay(s.created_at); return d >= pStart && d < start; }).reduce((a, s) => a + s.minutes, 0);
  }
  const goal = db.profiles.find(p => p.user === u.id)!.daily_goal_minutes;
  const perDay: Record<string, number> = {};
  for (const s of inRange) { const d = localDay(s.created_at); perDay[d] = (perDay[d] ?? 0) + s.minutes; }
  const breakdown: Record<string, { id: number | null; name: string; color: string; minutes: number }> = {};
  for (const s of all.filter(s => { const d = localDay(s.created_at); return d >= start && d < endExcl; })) {
    const sb = subj(db, s.subject), k = String(s.subject ?? 0);
    breakdown[k] ??= { id: s.subject, name: sb?.name ?? 'No subject', color: sb?.color ?? '#9a7860', minutes: 0 };
    breakdown[k].minutes += s.minutes;
  }
  return {
    range, subject: subject || null, start, end: addDays(endExcl, -1), series,
    total_minutes: total, sessions: inRange.length, avg_minutes_per_day: Math.round((total / daysIn) * 10) / 10,
    active_days: Object.keys(perDay).length, best, previous_total, goal_minutes: goal,
    goal_days: Object.values(perDay).filter(v => v >= goal).length,
    tasks_done: tasks.filter(t => t.completed && t.completed_at && localDay(t.completed_at) >= start && localDay(t.completed_at) < endExcl).length,
    tasks_total: tasks.length, tasks_completed_all_time: tasks.filter(t => t.completed).length,
    all_time_minutes: sessions.reduce((a, s) => a + s.minutes, 0),
    by_subject: Object.values(breakdown).sort((a, b) => b.minutes - a.minutes),
  };
}

// ------------------------------------------------------------------ router

function handle(req: HttpRequest<any>): { status: number; body: unknown } {
  const url = new URL(req.urlWithParams, location.origin);
  const path = url.pathname.replace(/^.*?\/api\//, '').replace(/\/$/, '');
  const q = url.searchParams;
  const m = req.method;
  const b: any = req.body ?? {};
  const db = load();
  const ok = (body: unknown, status = 200) => { save(db); return { status, body }; };

  // ---- public auth endpoints
  if (path === 'auth/register' && m === 'POST') {
    const errs: Record<string, string[]> = {};
    const username = String(b.username ?? '').trim(), email = String(b.email ?? '').trim().toLowerCase();
    if (username.length < 3) errs['username'] = ['Ensure this field has at least 3 characters.'];
    else if (db.users.some(x => x.username.toLowerCase() === username.toLowerCase())) errs['username'] = ['This username is already taken.'];
    if (!isEmail(email)) errs['email'] = ['Enter a valid email address.'];
    else if (db.users.some(x => x.email.toLowerCase() === email)) errs['email'] = ['An account with this email already exists.'];
    const pw = passwordErrors(b.password, username);
    if (pw) errs['password'] = pw;
    if (Object.keys(errs).length) throw bad(errs);
    const u: DUser = { id: nextId(db), username, email, pw: hash(b.password), date_joined: now(), last_login: now() };
    db.users.push(u);
    db.profiles.push({ user: u.id, display_name: '', theme: 'dark', background: 'aurora', palette: 'mocha', daily_goal_minutes: 120 });
    return ok(authPayload(db, u), 201);
  }
  if (path === 'auth/login' && m === 'POST') {
    let name = String(b.username ?? '').trim();
    if (name === 'demo' && !db.users.some(x => x.username === 'demo')) seedDemo(db);
    if (name.includes('@')) name = db.users.find(x => x.email.toLowerCase() === name.toLowerCase())?.username ?? name;
    const u = db.users.find(x => x.username === name);
    if (!u || u.pw !== hash(String(b.password ?? ''))) { save(db); throw bad({ detail: 'Wrong username or password.' }); }
    u.last_login = now();
    return ok(authPayload(db, u));
  }
  if (path === 'auth/password-reset' && m === 'POST') {
    throw bad({ detail: 'Password reset by email isn’t available in the demo version, because it needs the server. Create a new account instead, or ask whoever runs this site.' });
  }
  if (path === 'auth/password-reset/confirm' && m === 'POST') {
    throw bad({ detail: 'This reset link is invalid or has expired. Ask for a new one.' });
  }

  // ---- everything else needs a token
  const auth = req.headers.get('Authorization') ?? '';
  const uid = db.tokens[auth.replace(/^Token\s+/, '')];
  const u = db.users.find(x => x.id === uid);
  if (!u) throw new Fail(401, { detail: 'Authentication credentials were not provided.' });
  const mine = <T extends { user: number }>(list: T[]) => list.filter(x => x.user === u.id);
  const profile = db.profiles.find(p => p.user === u.id)!;

  if (path === 'auth/logout' && m === 'POST') {
    for (const [t, id] of Object.entries(db.tokens)) if (id === u.id) delete db.tokens[t];
    return ok({ detail: 'Logged out.' });
  }
  if (path === 'auth/me') {
    if (m === 'PATCH') {
      if ('email' in b) {
        const email = String(b.email ?? '').trim().toLowerCase();
        if (email && !isEmail(email)) throw bad({ email: ['Enter a valid email address.'] });
        if (email && db.users.some(x => x.id !== u.id && x.email.toLowerCase() === email)) throw bad({ email: ['An account with this email already exists.'] });
        u.email = email;
      }
      for (const k of ['display_name', 'theme', 'background', 'palette'] as const) if (k in b) (profile as any)[k] = String(b[k]);
      if ('daily_goal_minutes' in b) profile.daily_goal_minutes = Math.max(1, Number(b.daily_goal_minutes) || 120);
    }
    return ok(profileOut(db, u));
  }
  if (path === 'auth/password' && m === 'POST') {
    if (u.pw !== hash(String(b.old_password ?? ''))) throw bad({ old_password: ['Current password is incorrect.'] });
    const pw = passwordErrors(b.new_password, u.username);
    if (pw) throw bad({ new_password: pw });
    u.pw = hash(b.new_password);
    for (const [t, id] of Object.entries(db.tokens)) if (id === u.id) delete db.tokens[t];
    const t = token(); db.tokens[t] = u.id;
    return ok({ token: t });
  }
  if (path === 'auth/me/export' && m === 'GET') {
    return ok({
      exported_at: now(), account: { username: u.username, email: u.email, date_joined: u.date_joined, last_login: u.last_login },
      profile: profileOut(db, u), subjects: mine(db.subjects), tasks: mine(db.tasks), notes: mine(db.notes),
      events: mine(db.events), study_sessions: mine(db.sessions),
    });
  }
  if (path === 'auth/me/delete' && m === 'POST') {
    if (u.pw !== hash(String(b.password ?? ''))) throw bad({ password: ['Password is incorrect.'] });
    db.users = db.users.filter(x => x.id !== u.id);
    db.profiles = db.profiles.filter(x => x.user !== u.id);
    for (const k of ['subjects', 'tasks', 'notes', 'events', 'sessions'] as const) (db as any)[k] = (db as any)[k].filter((x: any) => x.user !== u.id);
    for (const [t, id] of Object.entries(db.tokens)) if (id === u.id) delete db.tokens[t];
    return ok(null, 204);
  }

  // ---- subjects
  if (path === 'subjects') {
    if (m === 'POST') {
      const name = String(b.name ?? '').trim();
      if (!name) throw bad({ name: ['This field may not be blank.'] });
      if (mine(db.subjects).some(s => s.name.toLowerCase() === name.toLowerCase())) throw bad({ name: ['You already have a subject with this name.'] });
      const s: DSubject = { id: nextId(db), user: u.id, name, color: b.color || SUBJECT_COLORS[0], created_at: now() };
      db.subjects.push(s);
      return ok({ ...s, task_count: 0 }, 201);
    }
    return ok(mine(db.subjects).sort((a, c) => a.name.localeCompare(c.name))
      .map(s => ({ id: s.id, name: s.name, color: s.color, created_at: s.created_at, task_count: db.tasks.filter(t => t.subject === s.id && !t.completed).length })));
  }
  let mm = path.match(/^subjects\/(\d+)$/);
  if (mm) {
    const s = need(mine(db.subjects).find(x => x.id === +mm![1]));
    if (m === 'DELETE') {
      db.subjects = db.subjects.filter(x => x.id !== s.id);
      for (const list of [db.tasks, db.notes, db.sessions] as { subject: number | null }[][]) list.forEach(x => { if (x.subject === s.id) x.subject = null; });
      return ok(null, 204);
    }
    if ('name' in b) {
      const name = String(b.name).trim();
      if (mine(db.subjects).some(x => x.id !== s.id && x.name.toLowerCase() === name.toLowerCase())) throw bad({ name: ['You already have a subject with this name.'] });
      s.name = name;
    }
    if ('color' in b) s.color = b.color;
    return ok({ ...s, user: undefined, task_count: db.tasks.filter(t => t.subject === s.id && !t.completed).length });
  }

  // ---- tasks
  if (path === 'tasks') {
    if (m === 'POST') {
      const title = String(b.title ?? '').trim();
      if (!title) throw bad({ title: ['This field may not be blank.'] });
      const t: DTask = { id: nextId(db), user: u.id, subject: ownSubject(db, u.id, b.subject), title, description: b.description ?? '',
        priority: b.priority ?? 'medium', due_date: b.due_date || null, completed: !!b.completed, completed_at: b.completed ? now() : null, created_at: now() };
      db.tasks.push(t);
      return ok(taskOut(db, t), 201);
    }
    let list = mine(db.tasks);
    if (q.get('status') === 'active') list = list.filter(t => !t.completed);
    if (q.get('status') === 'done') list = list.filter(t => t.completed);
    if (q.get('subject')) list = list.filter(t => t.subject === Number(q.get('subject')));
    const s = (q.get('search') ?? '').toLowerCase();
    if (s) list = list.filter(t => t.title.toLowerCase().includes(s) || t.description.toLowerCase().includes(s));
    list.sort((a, c) => Number(a.completed) - Number(c.completed) || (a.due_date ?? '9').localeCompare(c.due_date ?? '9') || c.created_at.localeCompare(a.created_at));
    return ok(list.map(t => taskOut(db, t)));
  }
  mm = path.match(/^tasks\/(\d+)$/);
  if (mm) {
    const t = need(mine(db.tasks).find(x => x.id === +mm![1]));
    if (m === 'DELETE') {
      db.tasks = db.tasks.filter(x => x.id !== t.id);
      db.sessions.forEach(s => { if (s.task === t.id) s.task = null; });
      return ok(null, 204);
    }
    if (m === 'PATCH' || m === 'PUT') {
      if ('title' in b) { const title = String(b.title).trim(); if (!title) throw bad({ title: ['This field may not be blank.'] }); t.title = title; }
      if ('subject' in b) t.subject = ownSubject(db, u.id, b.subject);
      for (const k of ['description', 'priority'] as const) if (k in b) (t as any)[k] = b[k];
      if ('due_date' in b) t.due_date = b.due_date || null;
      if ('completed' in b) {
        const c = !!b.completed;
        if (c && !t.completed) t.completed_at = now();
        if (!c && t.completed) t.completed_at = null;
        t.completed = c;
      }
    }
    return ok(taskOut(db, t));
  }

  // ---- notes
  if (path === 'notes') {
    if (m === 'POST') {
      const title = String(b.title ?? '').trim();
      if (!title) throw bad({ title: ['This field may not be blank.'] });
      const n: DNote = { id: nextId(db), user: u.id, subject: ownSubject(db, u.id, b.subject), title, content: b.content ?? '',
        color: b.color ?? 'violet', pinned: !!b.pinned, link: b.link ?? '', created: now(), updated: now() };
      db.notes.push(n);
      return ok(noteOut(db, n), 201);
    }
    let list = mine(db.notes);
    const s = (q.get('search') ?? '').toLowerCase();
    if (s) list = list.filter(n => n.title.toLowerCase().includes(s) || n.content.toLowerCase().includes(s));
    if (q.get('subject')) list = list.filter(n => n.subject === Number(q.get('subject')));
    list.sort((a, c) => Number(c.pinned) - Number(a.pinned) || c.updated.localeCompare(a.updated));
    return ok(list.map(n => noteOut(db, n)));
  }
  mm = path.match(/^notes\/(\d+)$/);
  if (mm) {
    const n = need(mine(db.notes).find(x => x.id === +mm![1]));
    if (m === 'DELETE') { db.notes = db.notes.filter(x => x.id !== n.id); return ok(null, 204); }
    if (m === 'PATCH' || m === 'PUT') {
      if ('title' in b) { const title = String(b.title).trim(); if (!title) throw bad({ title: ['This field may not be blank.'] }); n.title = title; }
      if ('subject' in b) n.subject = ownSubject(db, u.id, b.subject);
      for (const k of ['content', 'color', 'link'] as const) if (k in b) (n as any)[k] = b[k] ?? '';
      if ('pinned' in b) n.pinned = !!b.pinned;
      n.updated = now();
    }
    return ok(noteOut(db, n));
  }

  // ---- events
  const checkTimes = (s: string | null, e: string | null) => {
    if (s && e && e <= s) throw bad({ end_time: ['End time must be after start time.'] });
  };
  const time = (v: unknown) => (v ? String(v).slice(0, 5) + ':00' : null);
  if (path === 'events') {
    if (m === 'POST') {
      const title = String(b.title ?? '').trim();
      if (!title) throw bad({ title: ['This field may not be blank.'] });
      if (!b.date) throw bad({ date: ['This field is required.'] });
      const e: DEvent = { id: nextId(db), user: u.id, title, date: b.date, start_time: time(b.start_time), end_time: time(b.end_time),
        kind: b.kind ?? 'study', description: b.description ?? '', created_at: now() };
      checkTimes(e.start_time, e.end_time);
      db.events.push(e);
      return ok(eventOut(e), 201);
    }
    let list = mine(db.events);
    if (q.get('start')) list = list.filter(e => e.date >= q.get('start')!.slice(0, 10));
    if (q.get('end')) list = list.filter(e => e.date <= q.get('end')!.slice(0, 10));
    return ok(list.sort((a, c) => (a.date + (a.start_time ?? '')).localeCompare(c.date + (c.start_time ?? ''))).map(eventOut));
  }
  mm = path.match(/^events\/(\d+)$/);
  if (mm) {
    const e = need(mine(db.events).find(x => x.id === +mm![1]));
    if (m === 'DELETE') { db.events = db.events.filter(x => x.id !== e.id); return ok(null, 204); }
    if (m === 'PATCH' || m === 'PUT') {
      const next = { ...e };
      for (const k of ['title', 'date', 'kind', 'description'] as const) if (k in b) (next as any)[k] = b[k];
      if ('start_time' in b) next.start_time = time(b.start_time);
      if ('end_time' in b) next.end_time = time(b.end_time);
      checkTimes(next.start_time, next.end_time);
      Object.assign(e, next);
    }
    return ok(eventOut(e));
  }

  // ---- focus sessions, stats, analytics
  if (path === 'sessions') {
    if (m === 'POST') {
      const minutes = Math.round(Number(b.minutes));
      if (!(minutes >= 1 && minutes <= 240)) throw bad({ minutes: ['Session must be between 1 and 240 minutes.'] });
      const task = b.task ? need(mine(db.tasks).find(t => t.id === Number(b.task))).id : null;
      const s: DSession = { id: nextId(db), user: u.id, subject: ownSubject(db, u.id, b.subject), task, minutes, created_at: now() };
      db.sessions.push(s);
      return ok(sessionOut(db, s), 201);
    }
    let list = mine(db.sessions);
    const days = Number(q.get('days'));
    if (days > 0) { const since = addDays(isoDate(), -(days - 1)); list = list.filter(s => localDay(s.created_at) >= since); }
    return ok(list.sort((a, c) => c.created_at.localeCompare(a.created_at)).map(s => sessionOut(db, s)));
  }
  if (path === 'stats') return ok(stats(db, u));
  if (path === 'analytics') return ok(analytics(db, u, q));

  throw new Fail(404, { detail: 'Not found.' });
}

export const demoInterceptor: HttpInterceptorFn = (req, next) => {
  if (!environment.demoMode || !req.url.includes('/api/')) return next(req);
  let out: Observable<any>;
  try {
    const { status, body } = handle(req);
    out = of(new HttpResponse({ status, body, url: req.url }));
  } catch (e) {
    const f = e instanceof Fail ? e : new Fail(500, { detail: 'Something went wrong in the demo. Try again.' });
    if (!(e instanceof Fail)) console.error(e);
    out = throwError(() => new HttpErrorResponse({ status: f.status, error: f.body, url: req.url }));
  }
  return out.pipe(delay(90));
};
