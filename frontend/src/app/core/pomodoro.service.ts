import { Injectable, computed, inject, signal } from '@angular/core';
import { FocusService } from './api';
import { AuthService } from './auth.service';
import { ToastService } from './toast.service';

export type TimerMode = 'focus' | 'short' | 'long';

export interface TimerSettings {
  focus: number;
  short: number;
  long: number;
  longEvery: number;
  autoStart: boolean;
}

const SETTINGS_KEY = 'pomodoro.settings';
const STATE_KEY = 'pomodoro.state';
const DEFAULTS: TimerSettings = { focus: 25, short: 5, long: 15, longEvery: 4, autoStart: false };

interface SavedState {
  mode: TimerMode; endAt: number | null; remaining: number; round: number;
  taskId: number | null; taskTitle: string | null; subjectId: number | null;
}

/**
 * App-wide Pomodoro timer. Lives in a root service so it keeps running while
 * you move between pages; the shell shows a mini timer when it is active.
 * Uses an end timestamp so the time stays correct after a page refresh.
 */
@Injectable({ providedIn: 'root' })
export class PomodoroService {
  private focusApi = inject(FocusService);
  private toast = inject(ToastService);
  private auth = inject(AuthService);

  readonly settings = signal<TimerSettings>({ ...DEFAULTS, ...this.read(SETTINGS_KEY, {}) });
  readonly mode = signal<TimerMode>('focus');
  readonly remaining = signal(this.settings().focus * 60);
  readonly running = signal(false);
  /** Finished focus blocks in the current cycle (resets after a long break). */
  readonly round = signal(0);
  readonly taskId = signal<number | null>(null);
  readonly taskTitle = signal<string | null>(null);
  readonly subjectId = signal<number | null>(null);
  /** Bumps every time a focus block is saved, so pages can refresh stats. */
  readonly sessionsSaved = signal(0);

  private endAt: number | null = null;
  private tick: ReturnType<typeof setInterval> | null = null;

  readonly total = computed(() => this.lengthOf(this.mode()) * 60);
  readonly progress = computed(() => 1 - this.remaining() / this.total());
  readonly display = computed(() => {
    const s = Math.max(0, this.remaining());
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  });
  /** True when the timer is running or has been started and paused mid-block. */
  readonly active = computed(() => this.running() || this.remaining() !== this.total());

  constructor() {
    const s = this.read<SavedState | null>(STATE_KEY, null);
    if (s) {
      this.mode.set(s.mode);
      this.round.set(s.round);
      this.taskId.set(s.taskId);
      this.taskTitle.set(s.taskTitle);
      this.subjectId.set(s.subjectId);
      if (s.endAt && s.endAt > Date.now()) {
        this.endAt = s.endAt;
        this.remaining.set(Math.round((s.endAt - Date.now()) / 1000));
        this.startTicking();
      } else {
        this.remaining.set(s.endAt ? this.lengthOf(s.mode) * 60 : s.remaining);
      }
    }
  }

  toggle() { this.running() ? this.pause() : this.start(); }

  start() {
    if (this.running()) return;
    this.endAt = Date.now() + this.remaining() * 1000;
    this.startTicking();
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  }

  pause() {
    this.stopTicking();
    this.endAt = null;
    this.save();
  }

  reset() {
    this.pause();
    this.remaining.set(this.total());
    this.save();
  }

  switchMode(mode: TimerMode) {
    this.pause();
    this.mode.set(mode);
    this.remaining.set(this.lengthOf(mode) * 60);
    this.save();
  }

  /** Jump to the next block without logging the current one. */
  skip() { this.switchMode(this.nextMode()); }

  setTask(id: number | null, title: string | null, subjectId: number | null) {
    this.taskId.set(id);
    this.taskTitle.set(title);
    this.subjectId.set(subjectId);
    this.save();
  }

  updateSettings(patch: Partial<TimerSettings>) {
    this.settings.update(s => ({ ...s, ...patch }));
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings()));
    if (!this.running()) this.remaining.set(this.total());
    this.save();
  }

  private lengthOf(mode: TimerMode) { return this.settings()[mode]; }

  private nextMode(): TimerMode {
    if (this.mode() !== 'focus') return 'focus';
    return (this.round() + 1) % this.settings().longEvery === 0 ? 'long' : 'short';
  }

  private startTicking() {
    this.running.set(true);
    this.stopTicking(false);
    this.tick = setInterval(() => this.onTick(), 250);
    this.save();
  }

  private stopTicking(markStopped = true) {
    if (this.tick) clearInterval(this.tick);
    this.tick = null;
    if (markStopped) this.running.set(false);
  }

  private onTick() {
    if (!this.endAt) return;
    const left = Math.round((this.endAt - Date.now()) / 1000);
    this.remaining.set(Math.max(0, left));
    document.title = `${this.display()} · ${this.mode() === 'focus' ? 'Focus' : 'Break'} - Smart Study`;
    if (left <= 0) this.finishBlock();
  }

  private finishBlock() {
    const finished = this.mode();
    this.stopTicking();
    this.endAt = null;
    document.title = 'Smart Study';
    this.chime(finished === 'focus');

    if (finished === 'focus') {
      const minutes = Math.max(1, Math.round(this.settings().focus));
      if (this.auth.isLoggedIn()) {
        this.focusApi.log(minutes, this.subjectId(), this.taskId()).subscribe({
          next: () => this.sessionsSaved.update(n => n + 1),
          error: () => this.toast.error('The focus session finished but couldn’t be saved.'),
        });
      }
      this.notify('Focus block done', `${minutes} minutes saved to your stats. Time for a break.`, 'break');
    } else {
      this.notify('Break is over', 'Ready for the next focus block?', 'focus');
    }

    const next = this.nextMode();
    if (finished === 'focus') this.round.update(r => r + 1);
    if (finished === 'long') this.round.set(0);
    this.mode.set(next);
    this.remaining.set(this.lengthOf(next) * 60);
    this.save();
    if (this.settings().autoStart) this.start();
  }

  private notify(title: string, body: string, next: 'focus' | 'break') {
    this.toast.notice({
      title, body,
      icon: next === 'break' ? 'fa-solid fa-mug-hot' : 'fa-solid fa-brain',
      tone: next,
      actions: next === 'break'
        ? [{ label: 'Start break', primary: true, run: () => this.start() }, { label: 'Skip break', run: () => this.switchMode('focus') }]
        : [{ label: 'Start focusing', primary: true, run: () => this.start() }],
    });
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
      new Notification(title, { body, icon: 'favicon.ico' });
    }
  }

  private chime(high: boolean) {
    try {
      const ctx = new AudioContext();
      const notes = high ? [784, 988, 1175] : [659, 523];
      notes.forEach((f, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t = ctx.currentTime + i * 0.18;
        osc.type = 'sine';
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 1.3);
      });
      setTimeout(() => ctx.close(), 2000);
    } catch { /* audio not available */ }
  }

  private save() {
    const s: SavedState = {
      mode: this.mode(), endAt: this.running() ? this.endAt : null, remaining: this.remaining(),
      round: this.round(), taskId: this.taskId(), taskTitle: this.taskTitle(), subjectId: this.subjectId(),
    };
    localStorage.setItem(STATE_KEY, JSON.stringify(s));
  }

  private read<T>(key: string, fallback: T): T {
    try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; }
  }
}
