import { Component, ElementRef, HostListener, Injectable, ViewChild, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { forkJoin } from 'rxjs';
import { NoteService, TaskService } from '../core/api';
import { AuthService } from '../core/auth.service';
import { Note, Task, errorText, isoDate } from '../core/models';
import { PomodoroService } from '../core/pomodoro.service';
import { SoundService } from '../core/sound.service';
import { PALETTES, ThemeService } from '../core/theme.service';
import { ToastService } from '../core/toast.service';

@Injectable({ providedIn: 'root' })
export class CommandPaletteService {
  readonly open = signal(false);
  toggle() { this.open.update(v => !v); }
}

interface Item {
  group: string;
  label: string;
  hint?: string;
  icon: string;
  run: () => void;
}

/** Ctrl/⌘ + K: jump anywhere, search tasks & notes, run quick actions. */
@Component({
  selector: 'app-command-palette',
  imports: [FormsModule],
  template: `
    @if (svc.open()) {
      <div class="veil" (click)="close()">
        <div class="box" role="dialog" aria-label="Command palette" (click)="$event.stopPropagation()">
          <label class="search">
            <i class="fa-solid fa-magnifying-glass"></i>
            <input #q [ngModel]="query()" (ngModelChange)="query.set($event); active.set(0)" (keydown)="onKey($event)"
                   placeholder="Search tasks and notes, or type a command…" aria-label="Command">
            <kbd>Esc</kbd>
          </label>
          <div class="list" role="listbox">
            @for (it of items(); track $index; let i = $index) {
              @if (i === 0 || items()[i - 1].group !== it.group) { <p class="group">{{ it.group }}</p> }
              <button class="item" role="option" [class.on]="i === active()" [attr.aria-selected]="i === active()"
                      (mouseenter)="active.set(i)" (click)="pick(it)">
                <i [class]="it.icon"></i>
                <span class="label">{{ it.label }}</span>
                @if (it.hint) { <span class="hint">{{ it.hint }}</span> }
              </button>
            } @empty {
              <p class="none">Nothing found. Press Enter to add “{{ query() }}” as a task.</p>
            }
          </div>
          <footer><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Ctrl</kbd><kbd>K</kbd> toggle</span></footer>
        </div>
      </div>
    }
  `,
  styles: `
    .veil { position: fixed; inset: 0; z-index: 250; background: rgba(10, 6, 4, .5); backdrop-filter: blur(6px);
      display: flex; justify-content: center; align-items: flex-start; padding: 12vh 16px 16px; animation: fade .15s; }
    .box { width: min(620px, 100%); background: var(--panel-solid); border: 1px solid var(--line-2); border-radius: 20px;
      box-shadow: 0 40px 90px -30px rgba(0,0,0,.7); overflow: hidden; animation: drop .22s var(--ease); }
    .search { display: flex; align-items: center; gap: 12px; padding: 0 18px; height: 60px; border-bottom: 1px solid var(--line); color: var(--text-3); }
    .search input { flex: 1; background: none; border: 0; outline: none; font-size: var(--fs-lg); color: var(--text); }
    .list { max-height: 52vh; overflow: auto; padding: 8px; }
    .group { font-size: 11.5px; font-weight: 700; color: var(--text-3); padding: 10px 12px 6px; }
    .item { width: 100%; display: flex; align-items: center; gap: 14px; height: 44px; padding: 0 12px; border: 0; border-radius: 10px;
      background: none; cursor: pointer; text-align: left; color: var(--text-2); }
    .item i { width: 18px; text-align: center; color: var(--text-3); }
    .item.on { background: color-mix(in srgb, var(--lamp) 14%, transparent); color: var(--text); }
    .item.on i { color: var(--lamp-ink); }
    .label { flex: 1; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .hint { font-size: var(--fs-xs); color: var(--text-3); }
    .none { padding: 18px 12px; color: var(--text-3); font-size: var(--fs-sm); }
    footer { display: flex; gap: 18px; padding: 10px 18px; border-top: 1px solid var(--line); font-size: var(--fs-xs); color: var(--text-3); }
    kbd { font: 600 11px var(--font-body); padding: 2px 6px; border-radius: 6px; border: 1px solid var(--line-2); background: var(--panel-2); margin-right: 3px; color: var(--text-2); }
    @keyframes fade { from { opacity: 0; } }
    @keyframes drop { from { opacity: 0; transform: translateY(-10px) scale(.98); } }
    @media (max-width: 600px) { footer { display: none; } }
  `,
})
export class CommandPaletteComponent {
  @ViewChild('q') input?: ElementRef<HTMLInputElement>;

  svc = inject(CommandPaletteService);
  private router = inject(Router);
  private auth = inject(AuthService);
  private tasksApi = inject(TaskService);
  private notesApi = inject(NoteService);
  private timer = inject(PomodoroService);
  private sound = inject(SoundService);
  private theme = inject(ThemeService);
  private toast = inject(ToastService);

  query = signal('');
  active = signal(0);
  private tasks = signal<Task[]>([]);
  private notes = signal<Note[]>([]);

  private pages: Item[] = [
    { label: 'Today', path: '/', icon: 'fa-solid fa-sun' },
    { label: 'Tasks', path: '/tasks', icon: 'fa-solid fa-list-check' },
    { label: 'Notes', path: '/notes', icon: 'fa-solid fa-note-sticky' },
    { label: 'Calendar', path: '/calendar', icon: 'fa-regular fa-calendar' },
    { label: 'Focus timer', path: '/focus', icon: 'fa-solid fa-stopwatch' },
    { label: 'Sounds', path: '/sounds', icon: 'fa-solid fa-headphones' },
    { label: 'Courses', path: '/courses', icon: 'fa-solid fa-graduation-cap' },
    { label: 'Settings', path: '/settings', icon: 'fa-solid fa-gear' },
  ].map(p => ({ group: 'Go to', label: p.label, icon: p.icon, run: () => this.router.navigate([p.path]) }));

  private actions = computed<Item[]>(() => [
    { group: 'Actions', label: this.timer.running() ? 'Pause the focus timer' : 'Start a focus block', icon: 'fa-solid fa-play', hint: this.timer.display(),
      run: () => this.timer.toggle() },
    { group: 'Actions', label: 'New note', icon: 'fa-regular fa-note-sticky', run: () => this.router.navigate(['/notes'], { queryParams: { title: '' } }) },
    { group: 'Actions', label: 'New calendar event', icon: 'fa-regular fa-calendar-plus', run: () => this.router.navigate(['/calendar']) },
    { group: 'Actions', label: this.sound.playing() ? 'Stop sounds' : 'Play study sounds', icon: 'fa-solid fa-headphones', run: () => this.sound.togglePlay() },
    { group: 'Actions', label: this.theme.theme() === 'dark' ? 'Switch to light mode' : 'Switch to dark mode', icon: 'fa-solid fa-circle-half-stroke', run: () => this.theme.toggleTheme() },
    ...PALETTES.filter(p => p.id !== this.theme.palette()).map(p => ({
      group: 'Colours', label: `Switch to ${p.label} colours`, icon: 'fa-solid fa-palette', run: () => this.theme.setPalette(p.id),
    })),
    { group: 'Actions', label: 'Open analytics', icon: 'fa-solid fa-chart-line', run: () => this.router.navigate(['/analytics']) },
  ]);

  items = computed<Item[]>(() => {
    const q = this.query().trim().toLowerCase();
    const match = (s: string) => s.toLowerCase().includes(q);
    if (!q) return [...this.actions(), ...this.pages];

    const tasks: Item[] = this.tasks().filter(t => match(t.title)).slice(0, 6).map(t => ({
      group: 'Tasks', label: t.title, icon: t.completed ? 'fa-solid fa-circle-check' : 'fa-regular fa-circle',
      hint: t.due_date ?? undefined, run: () => this.router.navigate(['/tasks']),
    }));
    const notes: Item[] = this.notes().filter(n => match(n.title) || match(n.content)).slice(0, 6).map(n => ({
      group: 'Notes', label: n.title, icon: 'fa-regular fa-note-sticky', hint: n.subject_name ?? undefined,
      run: () => this.router.navigate(['/notes'], { queryParams: { open: n.id } }),
    }));
    const add: Item = { group: 'Create', label: `Add task “${this.query().trim()}” for today`, icon: 'fa-solid fa-plus', run: () => this.addTask() };
    return [...tasks, ...notes, ...this.actions().filter(a => match(a.label)), ...this.pages.filter(p => match(p.label)), add];
  });

  constructor() {
    effect(() => {
      if (this.svc.open()) {
        this.query.set('');
        this.active.set(0);
        setTimeout(() => this.input?.nativeElement.focus());
        if (this.auth.isLoggedIn()) {
          forkJoin({ t: this.tasksApi.list(), n: this.notesApi.list() }).subscribe({
            next: ({ t, n }) => { this.tasks.set(t); this.notes.set(n); },
            error: () => {},
          });
        }
      }
    });
  }

  @HostListener('document:keydown', ['$event'])
  onGlobalKey(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      if (!this.auth.isLoggedIn()) return;
      e.preventDefault();
      this.svc.toggle();
    }
  }

  onKey(e: KeyboardEvent) {
    const n = this.items().length;
    if (e.key === 'ArrowDown') { e.preventDefault(); this.active.set((this.active() + 1) % Math.max(1, n)); this.scroll(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); this.active.set((this.active() - 1 + n) % Math.max(1, n)); this.scroll(); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const it = this.items()[this.active()];
      if (it) this.pick(it); else if (this.query().trim()) this.addTask();
    } else if (e.key === 'Escape') this.close();
  }

  pick(it: Item) { this.close(); it.run(); }
  close() { this.svc.open.set(false); }

  private addTask() {
    const title = this.query().trim();
    if (!title) return;
    this.close();
    this.tasksApi.create({ title, due_date: isoDate() }).subscribe({
      next: () => this.toast.show(`Added “${title}” for today.`, 'ok', { label: 'Open tasks', run: () => this.router.navigate(['/tasks']) }),
      error: e => this.toast.error(errorText(e)),
    });
  }

  private scroll() {
    setTimeout(() => document.querySelector('.box .item.on')?.scrollIntoView({ block: 'nearest' }));
  }
}
