import { Component, ViewChild, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { FullCalendarComponent, FullCalendarModule } from '@fullcalendar/angular';
import { CalendarOptions, EventClickArg, EventDropArg, EventInput } from '@fullcalendar/core';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin, { DateClickArg } from '@fullcalendar/interaction';
import { forkJoin, of } from 'rxjs';
import { EventService, TaskService } from '../../core/api';
import { EVENT_KINDS, EventKind, StudyEvent, Task, errorText, isoDate } from '../../core/models';
import { ToastService } from '../../core/toast.service';

interface EventForm {
  title: string; date: string; start_time: string; end_time: string; kind: EventKind; description: string;
}

@Component({
  selector: 'app-calendar',
  imports: [FullCalendarModule, FormsModule],
  templateUrl: './calendar.html',
  styleUrl: './calendar.css',
})
export class CalendarComponent {
  @ViewChild(FullCalendarComponent) cal?: FullCalendarComponent;

  private api = inject(EventService);
  private tasksApi = inject(TaskService);
  private toast = inject(ToastService);
  private router = inject(Router);

  kinds = EVENT_KINDS;
  hidden = signal<Set<string>>(new Set());
  showTasks = signal(true);

  editing = signal<StudyEvent | 'new' | null>(null);
  form: EventForm = this.blank(isoDate());

  calendarOptions: CalendarOptions = {
    plugins: [dayGridPlugin, timeGridPlugin, interactionPlugin],
    initialView: window.innerWidth < 700 ? 'timeGridDay' : 'dayGridMonth',
    headerToolbar: { left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,timeGridDay' },
    buttonText: { today: 'Today', month: 'Month', week: 'Week', day: 'Day' },
    firstDay: 1,
    height: 'auto',
    nowIndicator: true,
    editable: true,
    dayMaxEvents: 3,
    slotMinTime: '07:00:00',
    slotMaxTime: '23:00:00',
    eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
    slotLabelFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
    events: (info, success, failure) => this.fetch(info.startStr, info.endStr, success, failure),
    dateClick: (arg: DateClickArg) => this.newAt(arg),
    eventClick: (arg: EventClickArg) => this.onEventClick(arg),
    eventDrop: (arg: EventDropArg) => this.onDrop(arg),
  };

  private fetch(start: string, end: string, success: (e: EventInput[]) => void, failure: (e: Error) => void) {
    forkJoin({
      events: this.api.list({ start: start.slice(0, 10), end: end.slice(0, 10) }),
      tasks: this.showTasks() ? this.tasksApi.list({ status: 'active' }) : of([] as Task[]),
    }).subscribe({
      next: ({ events, tasks }) => {
        const hidden = this.hidden();
        const evs: EventInput[] = events.filter(e => !hidden.has(e.kind)).map(e => {
          const color = this.kindColor(e.kind);
          return {
            id: String(e.id), title: e.title,
            start: e.start_time ? `${e.date}T${e.start_time}` : e.date,
            end: e.start_time && e.end_time ? `${e.date}T${e.end_time}` : undefined,
            allDay: !e.start_time, backgroundColor: color, borderColor: color,
            extendedProps: { type: 'event', data: e },
          };
        });
        const tks: EventInput[] = tasks.filter(t => t.due_date).map(t => ({
          id: `task-${t.id}`, title: t.title, start: t.due_date!, allDay: true, editable: true,
          classNames: ['task-ev', `p-${t.priority}`], extendedProps: { type: 'task', data: t },
        }));
        success([...evs, ...tks]);
      },
      error: e => { this.toast.error(errorText(e)); failure(e); },
    });
  }

  refetch() { this.cal?.getApi().refetchEvents(); }

  toggleKind(kind: string) {
    this.hidden.update(s => { const n = new Set(s); n.has(kind) ? n.delete(kind) : n.add(kind); return n; });
    this.refetch();
  }

  toggleTasks() { this.showTasks.update(v => !v); this.refetch(); }

  kindColor(kind: string) { return EVENT_KINDS.find(k => k.id === kind)?.color ?? '#a78bfa'; }

  openNew(date = isoDate(), time = '') {
    this.form = this.blank(date);
    if (time) {
      this.form.start_time = time;
      const [h, m] = time.split(':').map(Number);
      this.form.end_time = `${String(Math.min(h + 1, 23)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
    this.editing.set('new');
  }

  private newAt(arg: DateClickArg) {
    const date = arg.dateStr.slice(0, 10);
    this.openNew(date, arg.allDay ? '' : arg.dateStr.slice(11, 16));
  }

  private onEventClick(arg: EventClickArg) {
    const { type, data } = arg.event.extendedProps as { type: string; data: any };
    if (type === 'task') { this.router.navigate(['/tasks']); return; }
    const e = data as StudyEvent;
    this.form = {
      title: e.title, date: e.date, start_time: e.start_time?.slice(0, 5) ?? '', end_time: e.end_time?.slice(0, 5) ?? '',
      kind: e.kind, description: e.description,
    };
    this.editing.set(e);
  }

  private onDrop(arg: EventDropArg) {
    const { type, data } = arg.event.extendedProps as { type: string; data: any };
    const start = arg.event.start!;
    const date = isoDate(start);
    if (type === 'task') {
      this.tasksApi.update(data.id, { due_date: date }).subscribe({
        next: () => this.toast.show(`Moved “${data.title}” to ${date}.`),
        error: e => { arg.revert(); this.toast.error(errorText(e)); },
      });
      return;
    }
    const patch: Partial<StudyEvent> = { date };
    if (!arg.event.allDay) {
      const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      patch.start_time = hhmm(start);
      patch.end_time = arg.event.end ? hhmm(arg.event.end) : null;
    } else {
      patch.start_time = null;
      patch.end_time = null;
    }
    this.api.update(data.id, patch).subscribe({
      next: () => this.toast.show(`Moved “${data.title}”.`),
      error: e => { arg.revert(); this.toast.error(errorText(e)); },
    });
  }

  save() {
    if (!this.form.title.trim()) { this.toast.error('Give the event a name.'); return; }
    if (this.form.end_time && !this.form.start_time) { this.toast.error('Add a start time, or clear the end time.'); return; }
    const payload: Partial<StudyEvent> = {
      title: this.form.title.trim(), date: this.form.date, kind: this.form.kind, description: this.form.description,
      start_time: this.form.start_time || null, end_time: this.form.end_time || null,
    };
    const cur = this.editing();
    const req = cur === 'new' ? this.api.create(payload) : this.api.update((cur as StudyEvent).id, payload);
    req.subscribe({
      next: () => { this.editing.set(null); this.refetch(); this.toast.show(cur === 'new' ? 'Event added.' : 'Event saved.'); },
      error: e => this.toast.error(errorText(e)),
    });
  }

  remove() {
    const cur = this.editing();
    if (!cur || cur === 'new') return;
    this.api.remove(cur.id).subscribe({
      next: () => {
        this.editing.set(null);
        this.refetch();
        this.toast.show(`Deleted “${cur.title}”.`, 'ok', {
          label: 'Undo',
          run: () => this.api.create({ title: cur.title, date: cur.date, start_time: cur.start_time, end_time: cur.end_time, kind: cur.kind, description: cur.description })
            .subscribe(() => this.refetch()),
        });
      },
      error: e => this.toast.error(errorText(e)),
    });
  }

  private blank(date: string): EventForm {
    return { title: '', date, start_time: '', end_time: '', kind: 'study', description: '' };
  }
}
