import { Component, HostListener, computed, effect, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { FocusService, SubjectService, TaskService } from '../../core/api';
import { StudySession, Subject, Task } from '../../core/models';
import { PomodoroService, TimerMode, TimerSettings } from '../../core/pomodoro.service';
import { SOUNDS, SoundService } from '../../core/sound.service';

@Component({
  selector: 'app-pomodoro',
  imports: [FormsModule, DatePipe, RouterLink],
  templateUrl: './pomodoro.component.html',
  styleUrl: './pomodoro.component.css',
})
export class PomodoroComponent {
  t = inject(PomodoroService);
  sound = inject(SoundService);
  private focusApi = inject(FocusService);
  private tasksApi = inject(TaskService);
  private subjectsApi = inject(SubjectService);

  tasks = signal<Task[]>([]);
  subjects = signal<Subject[]>([]);
  today = signal<StudySession[]>([]);
  showSettings = signal(false);
  quickSounds = SOUNDS.filter(s => ['rain', 'lofi', 'fire', 'brown'].includes(s.id));

  modes: { id: TimerMode; label: string }[] = [
    { id: 'focus', label: 'Focus' }, { id: 'short', label: 'Short break' }, { id: 'long', label: 'Long break' },
  ];

  readonly R = 140;
  readonly C = 2 * Math.PI * this.R;
  offset = computed(() => this.C * (1 - this.t.progress()));
  todayMinutes = computed(() => this.today().reduce((s, x) => s + x.minutes, 0));
  roundDots = computed(() => Array.from({ length: this.t.settings().longEvery }, (_, i) => i < this.t.round()));
  selectedTask = computed(() => this.t.taskId());

  constructor() {
    this.tasksApi.list({ status: 'active' }).subscribe({ next: t => this.tasks.set(t) });
    this.subjectsApi.list().subscribe({ next: s => this.subjects.set(s) });
    effect(() => { this.t.sessionsSaved(); this.loadToday(); });
  }

  loadToday() {
    this.focusApi.sessions(1).subscribe({ next: s => this.today.set(s) });
  }

  pickTask(id: number | null) {
    const task = this.tasks().find(x => x.id === id) ?? null;
    this.t.setTask(task?.id ?? null, task?.title ?? null, task?.subject ?? this.t.subjectId());
  }

  pickSubject(id: number | null) { this.t.setTask(this.t.taskId(), this.t.taskTitle(), id); }

  setLen(key: keyof TimerSettings, delta: number) {
    const s = this.t.settings();
    const limits: Record<string, [number, number]> = { focus: [5, 120], short: [1, 30], long: [5, 60], longEvery: [2, 8] };
    const [min, max] = limits[key as string];
    this.t.updateSettings({ [key]: Math.min(max, Math.max(min, (s[key] as number) + delta)) });
  }

  soundOn(id: string) { return this.sound.playing() && (this.sound.mix()[id] ?? 0) > 0; }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
    if (e.code === 'Space') { e.preventDefault(); this.t.toggle(); }
  }
}
