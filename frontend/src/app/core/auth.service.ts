import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { API_URL } from './api';
import { AuthResponse, Profile } from './models';

const TOKEN_KEY = 'token';
const PROFILE_KEY = 'profile';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);

  readonly token = signal<string | null>(localStorage.getItem(TOKEN_KEY));
  readonly profile = signal<Profile | null>(this.readCachedProfile());
  readonly isLoggedIn = computed(() => !!this.token());
  readonly name = computed(() => {
    const p = this.profile();
    return p?.display_name || p?.username || 'student';
  });

  login(username: string, password: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${API_URL}/auth/login/`, { username, password })
      .pipe(tap(res => this.store(res)));
  }

  register(username: string, password: string, email: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${API_URL}/auth/register/`, { username, password, email })
      .pipe(tap(res => this.store(res)));
  }

  loadMe() {
    return this.http.get<Profile>(`${API_URL}/auth/me/`).pipe(tap(p => this.setProfile(p)));
  }

  updateProfile(patch: Partial<Profile>) {
    return this.http.patch<Profile>(`${API_URL}/auth/me/`, patch).pipe(tap(p => this.setProfile(p)));
  }

  changePassword(old_password: string, new_password: string) {
    return this.http.post<{ token: string }>(`${API_URL}/auth/password/`, { old_password, new_password })
      .pipe(tap(r => { this.token.set(r.token); localStorage.setItem(TOKEN_KEY, r.token); }));
  }

  requestPasswordReset(email: string) {
    return this.http.post<{ detail: string }>(`${API_URL}/auth/password-reset/`, { email });
  }

  confirmPasswordReset(uid: string, token: string, new_password: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${API_URL}/auth/password-reset/confirm/`, { uid, token, new_password })
      .pipe(tap(res => this.store(res)));
  }

  exportData() {
    return this.http.get<unknown>(`${API_URL}/auth/me/export/`);
  }

  deleteAccount(password: string) {
    return this.http.post(`${API_URL}/auth/me/delete/`, { password }).pipe(tap(() => this.clear()));
  }

  logout() {
    if (this.token()) this.http.post(`${API_URL}/auth/logout/`, {}).subscribe({ error: () => {} });
    this.clear();
  }

  /** Drops local credentials (used on logout and when the server answers 401). */
  clear() {
    this.token.set(null);
    this.profile.set(null);
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(PROFILE_KEY);
    this.router.navigate(['/login']);
  }

  private store(res: AuthResponse) {
    this.token.set(res.token);
    localStorage.setItem(TOKEN_KEY, res.token);
    this.setProfile(res.profile);
  }

  private setProfile(p: Profile) {
    this.profile.set(p);
    localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  }

  private readCachedProfile(): Profile | null {
    try { return JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null'); } catch { return null; }
  }
}
