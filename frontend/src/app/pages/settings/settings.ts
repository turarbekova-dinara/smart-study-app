import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SubjectService } from '../../core/api';
import { AuthService } from '../../core/auth.service';
import { SUBJECT_COLORS, Subject, errorText } from '../../core/models';
import { PomodoroService } from '../../core/pomodoro.service';
import { SoundService } from '../../core/sound.service';
import { BACKDROPS, PALETTES, ThemeService } from '../../core/theme.service';
import { ToastService } from '../../core/toast.service';
import { AppearancePickerComponent } from '../../layout/appearance-picker';

@Component({
  selector: 'app-settings',
  imports: [FormsModule, DatePipe, AppearancePickerComponent],
  templateUrl: './settings.html',
  styleUrl: './settings.css',
})
export class SettingsComponent {
  auth = inject(AuthService);
  theme = inject(ThemeService);
  private subjectsApi = inject(SubjectService);
  private toast = inject(ToastService);
  private timer = inject(PomodoroService);
  private sound = inject(SoundService);

  backdrops = BACKDROPS;
  palettes = PALETTES;
  colors = SUBJECT_COLORS;
  goals = [30, 60, 90, 120, 180, 240];

  profile = {
    display_name: this.auth.profile()?.display_name ?? '',
    email: this.auth.profile()?.email ?? '',
    daily_goal_minutes: this.auth.profile()?.daily_goal_minutes ?? 120,
  };
  savingProfile = signal(false);

  subjects = signal<Subject[]>([]);
  newSubject = '';
  colorFor = signal<number | null>(null);

  pw = { old: '', next: '', repeat: '' };
  deleting = signal(false);
  deletePassword = '';
  deleteError = signal('');
  pwError = signal('');

  constructor() {
    this.subjectsApi.list().subscribe({ next: s => this.subjects.set(s) });
  }

  saveProfile() {
    this.savingProfile.set(true);
    this.auth.updateProfile({ ...this.profile, display_name: this.profile.display_name.trim() }).subscribe({
      next: () => { this.savingProfile.set(false); this.toast.show('Profile saved.'); },
      error: e => { this.savingProfile.set(false); this.toast.error(errorText(e)); },
    });
  }

  addSubject() {
    const name = this.newSubject.trim();
    if (!name) return;
    const color = this.colors[this.subjects().length % this.colors.length];
    this.subjectsApi.create({ name, color }).subscribe({
      next: s => { this.subjects.update(l => [...l, s].sort((a, b) => a.name.localeCompare(b.name))); this.newSubject = ''; },
      error: e => this.toast.error(errorText(e)),
    });
  }

  rename(s: Subject, name: string) {
    name = name.trim();
    if (!name || name === s.name) return;
    this.subjectsApi.update(s.id, { name }).subscribe({
      next: saved => { this.subjects.update(l => l.map(x => x.id === s.id ? saved : x)); this.toast.show('Subject renamed.'); },
      error: e => { this.toast.error(errorText(e)); this.subjects.update(l => [...l]); },
    });
  }

  recolor(s: Subject, color: string) {
    this.colorFor.set(null);
    this.subjectsApi.update(s.id, { color }).subscribe({
      next: saved => this.subjects.update(l => l.map(x => x.id === s.id ? saved : x)),
      error: e => this.toast.error(errorText(e)),
    });
  }

  removeSubject(s: Subject) {
    if (!confirm(`Delete the subject “${s.name}”? Its tasks and notes stay, just without a subject.`)) return;
    this.subjectsApi.remove(s.id).subscribe({
      next: () => { this.subjects.update(l => l.filter(x => x.id !== s.id)); this.toast.show(`Deleted “${s.name}”.`); },
      error: e => this.toast.error(errorText(e)),
    });
  }

  changePassword() {
    this.pwError.set('');
    if (this.pw.next.length < 8) { this.pwError.set('The new password needs at least 8 characters.'); return; }
    if (this.pw.next !== this.pw.repeat) { this.pwError.set('The new passwords don’t match.'); return; }
    this.auth.changePassword(this.pw.old, this.pw.next).subscribe({
      next: () => { this.pw = { old: '', next: '', repeat: '' }; this.toast.show('Password changed.'); },
      error: e => this.pwError.set(errorText(e)),
    });
  }

  exportData() {
    this.auth.exportData().subscribe({
      next: data => {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `smart-study-${this.auth.profile()?.username ?? 'data'}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        this.toast.show('Your data was downloaded.');
      },
      error: e => this.toast.error(errorText(e)),
    });
  }

  deleteAccount() {
    this.deleteError.set('');
    if (!this.deletePassword) { this.deleteError.set('Enter your password to confirm.'); return; }
    this.timer.pause();
    this.sound.stop();
    this.auth.deleteAccount(this.deletePassword).subscribe({
      next: () => this.toast.show('Your account and all its data were deleted.'),
      error: e => this.deleteError.set(errorText(e)),
    });
  }

  logout() {
    this.timer.pause();
    this.sound.stop();
    this.auth.logout();
  }
}
