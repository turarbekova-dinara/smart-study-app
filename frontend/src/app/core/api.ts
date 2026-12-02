import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Analytics, AnalyticsRange, Note, Stats, StudyEvent, StudySession, Subject, Task } from './models';

import { environment } from '../../environments/environment';

export const API_URL = environment.apiUrl;

type Query = Record<string, string | number | null | undefined>;

function params(q: Query = {}): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of Object.entries(q)) if (v !== null && v !== undefined && v !== '') p = p.set(k, v);
  return p;
}

@Injectable({ providedIn: 'root' })
export class TaskService {
  private http = inject(HttpClient);
  private url = `${API_URL}/tasks/`;

  list(q: Query = {}) { return this.http.get<Task[]>(this.url, { params: params(q) }); }
  create(task: Partial<Task>) { return this.http.post<Task>(this.url, task); }
  update(id: number, patch: Partial<Task>) { return this.http.patch<Task>(`${this.url}${id}/`, patch); }
  remove(id: number) { return this.http.delete(`${this.url}${id}/`); }
}

@Injectable({ providedIn: 'root' })
export class SubjectService {
  private http = inject(HttpClient);
  private url = `${API_URL}/subjects/`;

  list() { return this.http.get<Subject[]>(this.url); }
  create(s: Partial<Subject>) { return this.http.post<Subject>(this.url, s); }
  update(id: number, s: Partial<Subject>) { return this.http.patch<Subject>(`${this.url}${id}/`, s); }
  remove(id: number) { return this.http.delete(`${this.url}${id}/`); }
}

@Injectable({ providedIn: 'root' })
export class NoteService {
  private http = inject(HttpClient);
  private url = `${API_URL}/notes/`;

  list(q: Query = {}) { return this.http.get<Note[]>(this.url, { params: params(q) }); }
  create(n: Partial<Note>) { return this.http.post<Note>(this.url, n); }
  update(id: number, n: Partial<Note>) { return this.http.patch<Note>(`${this.url}${id}/`, n); }
  remove(id: number) { return this.http.delete(`${this.url}${id}/`); }
}

@Injectable({ providedIn: 'root' })
export class EventService {
  private http = inject(HttpClient);
  private url = `${API_URL}/events/`;

  list(q: Query = {}) { return this.http.get<StudyEvent[]>(this.url, { params: params(q) }); }
  create(e: Partial<StudyEvent>) { return this.http.post<StudyEvent>(this.url, e); }
  update(id: number, e: Partial<StudyEvent>) { return this.http.patch<StudyEvent>(`${this.url}${id}/`, e); }
  remove(id: number) { return this.http.delete(`${this.url}${id}/`); }
}

@Injectable({ providedIn: 'root' })
export class FocusService {
  private http = inject(HttpClient);

  stats() { return this.http.get<Stats>(`${API_URL}/stats/`); }
  analytics(range: AnalyticsRange, subject: string | null) {
    return this.http.get<Analytics>(`${API_URL}/analytics/`, { params: params({ range, subject }) });
  }
  sessions(days = 7) { return this.http.get<StudySession[]>(`${API_URL}/sessions/`, { params: params({ days }) }); }
  log(minutes: number, subject: number | null, task: number | null) {
    return this.http.post<StudySession>(`${API_URL}/sessions/`, { minutes, subject, task });
  }
}
