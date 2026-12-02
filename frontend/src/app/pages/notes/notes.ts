import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { NoteService, SubjectService } from '../../core/api';
import { Note, NoteColor, Subject, errorText, youtubeId } from '../../core/models';
import { ToastService } from '../../core/toast.service';

@Component({
  selector: 'app-notes',
  imports: [FormsModule, DatePipe, NgTemplateOutlet],
  templateUrl: './notes.html',
  styleUrl: './notes.css',
})
export class NotesComponent {
  private api = inject(NoteService);
  private subjectsApi = inject(SubjectService);
  private toast = inject(ToastService);
  private sanitizer = inject(DomSanitizer);
  private router = inject(Router);

  /** Query params: ?open=<id> opens a note, ?title=&link= starts a new one (used by Courses). */
  open = input<string>();
  title = input<string>();
  link = input<string>();

  notes = signal<Note[]>([]);
  subjects = signal<Subject[]>([]);
  loading = signal(true);
  loadError = signal('');
  search = signal('');
  subjectFilter = signal<number | null>(null);

  editing = signal<Note | 'new' | null>(null);
  form: Partial<Note> = {};
  saving = signal(false);

  colors: NoteColor[] = ['violet', 'blue', 'green', 'yellow', 'pink', 'gray'];

  visible = computed(() => {
    const q = this.search().trim().toLowerCase();
    const sid = this.subjectFilter();
    return this.notes().filter(n =>
      (sid === null || n.subject === sid) &&
      (!q || n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)));
  });
  pinned = computed(() => this.visible().filter(n => n.pinned));
  others = computed(() => this.visible().filter(n => !n.pinned));

  constructor() {
    this.load();
    this.subjectsApi.list().subscribe({ next: s => this.subjects.set(s) });

    effect(() => {
      const id = Number(this.open());
      const list = this.notes();
      if (id && list.length) {
        const n = list.find(x => x.id === id);
        if (n) this.edit(n);
      }
    });
    effect(() => {
      const t = this.title();
      if (t !== undefined) this.create({ title: t, link: this.link() ?? '' });
    });
  }

  load() {
    this.api.list().subscribe({
      next: n => { this.notes.set(n); this.loading.set(false); this.loadError.set(''); },
      error: e => { this.loading.set(false); this.loadError.set(errorText(e)); },
    });
  }

  create(prefill: Partial<Note> = {}) {
    this.form = { title: '', content: '', color: 'violet', pinned: false, link: '', subject: this.subjectFilter(), ...prefill };
    this.editing.set('new');
  }

  edit(n: Note) {
    this.form = { ...n };
    this.editing.set(n);
  }

  close() {
    this.editing.set(null);
    if (this.open() || this.title() !== undefined) this.router.navigate(['/notes'], { replaceUrl: true });
  }

  save() {
    const title = this.form.title?.trim();
    if (!title) { this.toast.error('Give the note a title.'); return; }
    const payload: Partial<Note> = {
      title, content: this.form.content ?? '', color: this.form.color, pinned: !!this.form.pinned,
      link: (this.form.link ?? '').trim(), subject: this.form.subject ?? null,
    };
    if (payload.link && !/^https?:\/\//.test(payload.link)) payload.link = 'https://' + payload.link;
    const current = this.editing();
    this.saving.set(true);
    const req = current === 'new' ? this.api.create(payload) : this.api.update((current as Note).id, payload);
    req.subscribe({
      next: saved => {
        this.saving.set(false);
        this.notes.update(list => current === 'new' ? [saved, ...list] : list.map(n => n.id === saved.id ? saved : n));
        this.sortNotes();
        this.toast.show(current === 'new' ? 'Note created.' : 'Note saved.');
        this.close();
      },
      error: e => { this.saving.set(false); this.toast.error(errorText(e)); },
    });
  }

  togglePin(n: Note, ev?: Event) {
    ev?.stopPropagation();
    this.api.update(n.id, { pinned: !n.pinned }).subscribe({
      next: saved => { this.notes.update(list => list.map(x => x.id === saved.id ? saved : x)); this.sortNotes(); },
      error: e => this.toast.error(errorText(e)),
    });
  }

  remove(n: Note) {
    this.api.remove(n.id).subscribe({
      next: () => {
        this.notes.update(list => list.filter(x => x.id !== n.id));
        this.close();
        this.toast.show(`Deleted “${n.title}”.`, 'ok', {
          label: 'Undo',
          run: () => this.api.create({ title: n.title, content: n.content, color: n.color, pinned: n.pinned, link: n.link, subject: n.subject })
            .subscribe(r => { this.notes.update(l => [r, ...l]); this.sortNotes(); }),
        });
      },
      error: e => this.toast.error(errorText(e)),
    });
  }

  onKey(ev: KeyboardEvent) {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === 's') { ev.preventDefault(); this.save(); }
  }

  /** Same object for the same video, so the player is never reloaded while typing. */
  private embeds = new Map<string, SafeResourceUrl>();
  embed(link: string | null | undefined): SafeResourceUrl | null {
    const id = youtubeId(link);
    if (!id) return null;
    if (!this.embeds.has(id)) {
      this.embeds.set(id, this.sanitizer.bypassSecurityTrustResourceUrl(`https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1`));
    }
    return this.embeds.get(id)!;
  }

  /** Video + notes layout: big player on top, wide writing area below. */
  studyMode = signal(localStorage.getItem('notes.studyMode') !== '0');
  toggleStudyMode() {
    this.studyMode.update(v => !v);
    localStorage.setItem('notes.studyMode', this.studyMode() ? '1' : '0');
  }

  host(link: string) {
    try { return new URL(link).hostname.replace(/^www\./, ''); } catch { return link; }
  }

  private sortNotes() {
    this.notes.update(list => [...list].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated.localeCompare(a.updated)));
  }
}
