import { Component, computed, effect, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { FocusService, TaskService } from '../../core/api';
import { AuthService } from '../../core/auth.service';
import { EVENT_KINDS, Stats, errorText, isoDate } from '../../core/models';
import { PomodoroService } from '../../core/pomodoro.service';
import { ToastService } from '../../core/toast.service';

@Component({
  selector: 'app-home',
  imports: [DatePipe, FormsModule, RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class HomeComponent {
  auth = inject(AuthService);
  timer = inject(PomodoroService);
  private focus = inject(FocusService);
  private tasks = inject(TaskService);
  private toast = inject(ToastService);
  private router = inject(Router);

  stats = signal<Stats | null>(null);
  loadError = signal('');
  quickTitle = '';
  today = new Date();
  todayIso = isoDate();

  greeting = (() => {
    const h = new Date().getHours();
    return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  })();

  goalPct = computed(() => {
    const s = this.stats();
    return s ? Math.min(1, s.today_minutes / Math.max(1, s.daily_goal_minutes)) : 0;
  });
  ringOffset = computed(() => 2 * Math.PI * 88 * (1 - this.goalPct()));
  weekMax = computed(() => Math.max(60, ...(this.stats()?.week.map(d => d.minutes) ?? [0])));
  subjectTotal = computed(() => (this.stats()?.by_subject ?? []).reduce((a, b) => a + b.minutes, 0));
  examIn = computed(() => {
    const e = this.stats()?.next_exam;
    if (!e) return null;
    const days = Math.round((new Date(e.date + 'T00:00:00').getTime() - new Date(this.todayIso + 'T00:00:00').getTime()) / 86400000);
    return { e, days, label: days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days` };
  });
  goalOpen = signal(false);
  goals = [30, 60, 90, 120, 180, 240, 300];

  goalLabel(m: number) {
    if (m < 60) return `${m} min`;
    const h = m / 60;
    return `${Number.isInteger(h) ? h : h.toFixed(1)} ${h === 1 ? 'hour' : 'hours'}`;
  }

  setGoal(minutes: number) {
    this.goalOpen.set(false);
    this.auth.updateProfile({ daily_goal_minutes: minutes }).subscribe({
      next: () => { this.toast.show(`Daily goal set to ${this.goalLabel(minutes)}.`); this.load(); },
      error: e => this.toast.error(errorText(e)),
    });
  }

  onboardingHidden = signal(localStorage.getItem('onboarding.hidden') === '1');
  steps = computed(() => {
    const s = this.stats();
    if (!s) return [];
    return [
      { done: s.tasks.total > 0, label: 'Add your first task', hint: 'Use the box under “Due soon”, or press Ctrl+K and type it.', link: '/tasks', cta: 'Open tasks' },
      { done: s.upcoming_events.length > 0, label: 'Put a class or exam on the calendar', hint: 'Exams show up here as a countdown.', link: '/calendar', cta: 'Open calendar' },
      { done: s.total_minutes > 0, label: 'Finish one focus block', hint: '25 minutes of focus, then a short break.', link: '/focus', cta: 'Start the timer' },
      { done: s.notes_count > 0, label: 'Write a note', hint: 'A formula, a definition or a lecture link.', link: '/notes', cta: 'Open notes' },
    ];
  });
  stepsDone = computed(() => this.steps().filter(x => x.done).length);
  showOnboarding = computed(() => !this.onboardingHidden() && this.steps().length > 0 && this.stepsDone() < this.steps().length);

  hideOnboarding() {
    localStorage.setItem('onboarding.hidden', '1');
    this.onboardingHidden.set(true);
  }

  totalHours = computed(() => ((this.stats()?.total_minutes ?? 0) / 60).toFixed(1));

  constructor() {
    // reload when a focus block is saved while this page is open
    effect(() => { this.timer.sessionsSaved(); this.load(); });
  }

  load() {
    this.focus.stats().subscribe({
      next: s => { this.stats.set(s); this.loadError.set(''); },
      error: e => this.loadError.set(errorText(e)),
    });
  }

  kindColor(kind: string) { return EVENT_KINDS.find(k => k.id === kind)?.color ?? 'var(--violet)'; }

  dayLabel(iso: string) {
    if (iso === this.todayIso) return 'Today';
    const d = new Date(iso + 'T00:00:00');
    return d.toLocaleDateString('en-GB', { weekday: 'short' }).slice(0, 2);
  }

  dueText(iso: string) {
    const diff = Math.round((new Date(iso + 'T00:00:00').getTime() - new Date(this.todayIso + 'T00:00:00').getTime()) / 86400000);
    if (diff < 0) return `${-diff} day${diff === -1 ? '' : 's'} late`;
    if (diff === 0) return 'Due today';
    if (diff === 1) return 'Tomorrow';
    return `In ${diff} days`;
  }

  quickAdd() {
    const title = this.quickTitle.trim();
    if (!title) return;
    this.tasks.create({ title, due_date: this.todayIso }).subscribe({
      next: () => { this.quickTitle = ''; this.toast.show('Task added for today.'); this.load(); },
      error: e => this.toast.error(errorText(e)),
    });
  }

  complete(id: number) {
    this.tasks.update(id, { completed: true }).subscribe({
      next: () => {
        this.load();
        this.toast.show('Task done. Nice work.', 'ok', {
          label: 'Undo', run: () => this.tasks.update(id, { completed: false }).subscribe(() => this.load()),
        });
      },
      error: e => this.toast.error(errorText(e)),
    });
  }

  focusOn(t: { id: number; title: string }) {
    this.timer.setTask(t.id, t.title, null);
    this.router.navigate(['/focus']);
  }
}
