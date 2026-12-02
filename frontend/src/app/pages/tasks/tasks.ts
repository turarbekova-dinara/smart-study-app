import { Component, ElementRef, ViewChild, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { SubjectService, TaskService } from '../../core/api';
import { Priority, SUBJECT_COLORS, Subject, Task, errorText, isoDate } from '../../core/models';
import { PomodoroService } from '../../core/pomodoro.service';
import { ToastService } from '../../core/toast.service';

type View = 'active' | 'today' | 'overdue' | 'done' | 'all';

interface Group { key: string; label: string; tasks: Task[]; }

@Component({
  selector: 'app-tasks',
  imports: [FormsModule, DatePipe],
  templateUrl: './tasks.html',
  styleUrl: './tasks.css',
})
export class TasksComponent {
  private api = inject(TaskService);
  private subjectsApi = inject(SubjectService);
  private toast = inject(ToastService);
  private timer = inject(PomodoroService);
  private router = inject(Router);

  @ViewChild('titleInput') titleInput?: ElementRef<HTMLInputElement>;
  titleError = signal(false);

  tasks = signal<Task[]>([]);
  subjects = signal<Subject[]>([]);
  loading = signal(true);
  loadError = signal('');

  view = signal<View>('active');
  subjectFilter = signal<number | null>(null);
  search = signal('');

  // new-task form
  draft = { title: '', subject: null as number | null, priority: 'medium' as Priority, due_date: '' };
  // edit modal
  editing = signal<Task | null>(null);
  form: Partial<Task> = {};
  // new subject
  addingSubject = signal(false);
  newSubject = '';

  priorities: { id: Priority; label: string }[] = [
    { id: 'high', label: 'High' }, { id: 'medium', label: 'Medium' }, { id: 'low', label: 'Low' },
  ];
  views: { id: View; label: string }[] = [
    { id: 'active', label: 'To do' }, { id: 'today', label: 'Today' }, { id: 'overdue', label: 'Overdue' },
    { id: 'done', label: 'Completed' }, { id: 'all', label: 'All' },
  ];

  today = isoDate();
  private tomorrow = isoDate(new Date(Date.now() + 86400000));
  private weekEnd = isoDate(new Date(Date.now() + 7 * 86400000));

  counts = computed(() => {
    const t = this.tasks();
    return {
      active: t.filter(x => !x.completed).length,
      today: t.filter(x => !x.completed && x.due_date === this.today).length,
      overdue: t.filter(x => !x.completed && !!x.due_date && x.due_date < this.today).length,
      done: t.filter(x => x.completed).length,
      all: t.length,
    } as Record<View, number>;
  });

  filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const sid = this.subjectFilter();
    return this.tasks().filter(t => {
      if (sid !== null && t.subject !== sid) return false;
      if (q && !(t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q))) return false;
      switch (this.view()) {
        case 'active': return !t.completed;
        case 'today': return !t.completed && t.due_date === this.today;
        case 'overdue': return !t.completed && !!t.due_date && t.due_date < this.today;
        case 'done': return t.completed;
        default: return true;
      }
    });
  });

  groups = computed<Group[]>(() => {
    const list = this.filtered();
    if (this.view() === 'done') {
      return [{ key: 'done', label: 'Completed', tasks: [...list].sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? '')) }];
    }
    const prio = { high: 0, medium: 1, low: 2 };
    const sort = (a: Task, b: Task) => (a.due_date ?? '9').localeCompare(b.due_date ?? '9') || prio[a.priority] - prio[b.priority];
    const open = list.filter(t => !t.completed).sort(sort);
    const buckets: Group[] = [
      { key: 'overdue', label: 'Overdue', tasks: open.filter(t => t.due_date && t.due_date < this.today) },
      { key: 'today', label: 'Today', tasks: open.filter(t => t.due_date === this.today) },
      { key: 'tomorrow', label: 'Tomorrow', tasks: open.filter(t => t.due_date === this.tomorrow) },
      { key: 'week', label: 'Next 7 days', tasks: open.filter(t => t.due_date && t.due_date > this.tomorrow && t.due_date <= this.weekEnd) },
      { key: 'later', label: 'Later', tasks: open.filter(t => t.due_date && t.due_date > this.weekEnd) },
      { key: 'none', label: 'No due date', tasks: open.filter(t => !t.due_date) },
    ];
    if (this.view() === 'all') buckets.push({ key: 'done', label: 'Completed', tasks: list.filter(t => t.completed) });
    return buckets.filter(g => g.tasks.length);
  });

  constructor() {
    this.load();
    this.loadSubjects();
  }

  load() {
    this.api.list().subscribe({
      next: t => { this.tasks.set(t); this.loading.set(false); this.loadError.set(''); },
      error: e => { this.loading.set(false); this.loadError.set(errorText(e)); },
    });
  }

  loadSubjects() {
    this.subjectsApi.list().subscribe({ next: s => this.subjects.set(s) });
  }

  add() {
    const title = this.draft.title.trim();
    if (!title) {
      this.titleError.set(true);
      this.titleInput?.nativeElement.focus();
      return;
    }
    this.api.create({ ...this.draft, title, due_date: this.draft.due_date || null }).subscribe({
      next: t => {
        this.tasks.update(list => [t, ...list]);
        this.draft.title = '';
        this.titleInput?.nativeElement.focus();
        this.toast.show(`Added “${t.title}”.`);
        this.loadSubjects();
      },
      error: e => this.toast.error(errorText(e)),
    });
  }

  toggle(t: Task) {
    const completed = !t.completed;
    this.patchLocal(t.id, { completed });
    this.api.update(t.id, { completed }).subscribe({
      next: saved => {
        this.patchLocal(t.id, saved);
        if (completed) this.toast.show(`Completed “${t.title}”.`, 'ok', { label: 'Undo', run: () => this.toggle(saved) });
      },
      error: e => { this.patchLocal(t.id, { completed: !completed }); this.toast.error(errorText(e)); },
    });
  }

  remove(t: Task) {
    this.tasks.update(list => list.filter(x => x.id !== t.id));
    this.api.remove(t.id).subscribe({
      next: () => this.toast.show(`Deleted “${t.title}”.`, 'ok', {
        label: 'Undo',
        run: () => this.api.create({ title: t.title, description: t.description, priority: t.priority, due_date: t.due_date, subject: t.subject })
          .subscribe(n => this.tasks.update(list => [n, ...list])),
      }),
      error: e => { this.load(); this.toast.error(errorText(e)); },
    });
  }

  openEdit(t: Task) {
    this.form = { title: t.title, description: t.description, subject: t.subject, priority: t.priority, due_date: t.due_date ?? '', completed: t.completed };
    this.editing.set(t);
  }

  saveEdit() {
    const t = this.editing();
    if (!t || !this.form.title?.trim()) return;
    this.api.update(t.id, { ...this.form, title: this.form.title.trim(), due_date: this.form.due_date || null }).subscribe({
      next: saved => { this.patchLocal(t.id, saved); this.editing.set(null); this.toast.show('Task saved.'); },
      error: e => this.toast.error(errorText(e)),
    });
  }

  focusOn(t: Task) {
    this.timer.setTask(t.id, t.title, t.subject);
    this.router.navigate(['/focus']);
  }

  createSubject() {
    const name = this.newSubject.trim();
    if (!name) { this.addingSubject.set(false); return; }
    const color = SUBJECT_COLORS[this.subjects().length % SUBJECT_COLORS.length];
    this.subjectsApi.create({ name, color }).subscribe({
      next: s => {
        this.subjects.update(list => [...list, s].sort((a, b) => a.name.localeCompare(b.name)));
        this.newSubject = '';
        this.addingSubject.set(false);
        this.draft.subject = s.id;
        this.toast.show(`Subject “${s.name}” created.`);
      },
      error: e => this.toast.error(errorText(e)),
    });
  }

  dueLabel(t: Task): string {
    if (!t.due_date) return '';
    if (t.due_date === this.today) return 'Today';
    if (t.due_date === this.tomorrow) return 'Tomorrow';
    const d = new Date(t.due_date + 'T00:00:00');
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  }

  emptyText(): string {
    if (this.search() || this.subjectFilter() !== null) return 'No tasks match these filters.';
    switch (this.view()) {
      case 'today': return 'Nothing due today.';
      case 'overdue': return 'Nothing overdue. You’re on track.';
      case 'done': return 'No completed tasks yet.';
      default: return 'No tasks yet. Add your first one above.';
    }
  }

  private patchLocal(id: number, patch: Partial<Task>) {
    this.tasks.update(list => list.map(x => (x.id === id ? { ...x, ...patch } : x)));
  }
}
