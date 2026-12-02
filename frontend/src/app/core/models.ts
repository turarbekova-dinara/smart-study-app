export type Priority = 'low' | 'medium' | 'high';
export type Theme = 'dark' | 'light';
export type NoteColor = 'violet' | 'blue' | 'green' | 'yellow' | 'pink' | 'gray';
export type EventKind = 'class' | 'exam' | 'deadline' | 'study' | 'personal';

export interface Profile {
  username: string;
  email: string;
  display_name: string;
  theme: Theme;
  background: string;
  palette: string;
  daily_goal_minutes: number;
  date_joined: string;
}

export interface AuthResponse {
  token: string;
  profile: Profile;
}

export interface Subject {
  id: number;
  name: string;
  color: string;
  task_count: number;
}

export interface Task {
  id: number;
  title: string;
  description: string;
  priority: Priority;
  due_date: string | null;
  completed: boolean;
  completed_at: string | null;
  created_at: string;
  subject: number | null;
  subject_name: string | null;
  subject_color: string | null;
}

export interface Note {
  id: number;
  title: string;
  content: string;
  color: NoteColor;
  pinned: boolean;
  link: string;
  subject: number | null;
  subject_name: string | null;
  created: string;
  updated: string;
}

export interface StudyEvent {
  id: number;
  title: string;
  date: string;
  start_time: string | null;
  end_time: string | null;
  kind: EventKind;
  description: string;
}

export interface StudySession {
  id: number;
  minutes: number;
  subject: number | null;
  subject_name: string | null;
  task: number | null;
  task_title: string | null;
  created_at: string;
}

export interface Stats {
  today_minutes: number;
  daily_goal_minutes: number;
  total_minutes: number;
  sessions_today: number;
  streak: number;
  week: { date: string; minutes: number }[];
  tasks: { total: number; active: number; done: number; done_today: number; overdue: number };
  notes_count: number;
  due_soon: { id: number; title: string; due_date: string; priority: Priority }[];
  upcoming_events: StudyEvent[];
  by_subject: { name: string; color: string; minutes: number }[];
  next_exam: StudyEvent | null;
}

export const EVENT_KINDS: { id: EventKind; label: string; color: string }[] = [
  { id: 'class', label: 'Class', color: '#7fa7c9' },
  { id: 'exam', label: 'Exam', color: '#e5806e' },
  { id: 'deadline', label: 'Deadline', color: '#e9b872' },
  { id: 'study', label: 'Study', color: '#c08457' },
  { id: 'personal', label: 'Personal', color: '#8cc49a' },
];

/** Validated categorical order (colour-blind safe on the dark and light surfaces). Assigned in order, never cycled by rank. */
export const SUBJECT_COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];

/** Local date as YYYY-MM-DD (not UTC). */
export function isoDate(d: Date = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Turns DRF validation errors into one readable sentence. */
export function errorText(err: any, fallback = 'Something went wrong. Try again.'): string {
  if (err?.status === 0) return 'Can’t reach the server. Is the Django backend running on port 8000?';
  const body = err?.error;
  if (!body || typeof body !== 'object') return fallback;
  if (body.detail) return body.detail;
  const first = Object.entries(body)[0];
  if (!first) return fallback;
  const [field, msgs] = first as [string, any];
  const msg = Array.isArray(msgs) ? msgs[0] : String(msgs);
  return field === 'non_field_errors' ? msg : `${field.replace(/_/g, ' ')}: ${msg}`;
}

/** Extracts a YouTube video id from any common YouTube URL (or returns null). */
export function youtubeId(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/);
  return m ? m[1] : null;
}

export type AnalyticsRange = 'day' | 'week' | 'month' | 'year' | 'all';

export interface Analytics {
  range: AnalyticsRange;
  subject: string | null;
  start: string;
  end: string;
  series: { label: string; minutes: number }[];
  total_minutes: number;
  sessions: number;
  avg_minutes_per_day: number;
  active_days: number;
  best: { label: string; minutes: number } | null;
  previous_total: number | null;
  goal_minutes: number;
  goal_days: number;
  tasks_done: number;
  tasks_total: number;
  tasks_completed_all_time: number;
  all_time_minutes: number;
  by_subject: { id: number | null; name: string; color: string; minutes: number }[];
}

/** 95 -> "1 h 35 min", 40 -> "40 min" */
export function fmtMinutes(m: number): string {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}
