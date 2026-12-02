import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { youtubeId } from '../../core/models';
import { ToastService } from '../../core/toast.service';

type Status = 'new' | 'watching' | 'done';

interface Course { id: string; title: string; category: string; custom?: boolean; }

const BUILT_IN: Course[] = [
  { id: 'yubzJw0uiE4', title: 'Blockchain Technology', category: 'Blockchain' },
  { id: 'taEH6N2p4OM', title: 'Calculus II: Integrals', category: 'Mathematics' },
  { id: 'oUmVFHlwZsI', title: 'Web Development', category: 'Web' },
  { id: 'qiQR5rTSshw', title: 'Computer Networking Course', category: 'Networking' },
];

@Component({
  selector: 'app-courses',
  imports: [FormsModule],
  templateUrl: './courses.component.html',
  styleUrl: './courses.component.css',
})
export class CoursesComponent {
  private sanitizer = inject(DomSanitizer);
  private router = inject(Router);
  private toast = inject(ToastService);
  private auth = inject(AuthService);

  private key = `courses.${this.auth.profile()?.username ?? 'me'}`;
  custom = signal<Course[]>(this.read('custom', []));
  status = signal<Record<string, Status>>(this.read('status', {}));
  category = signal('All');
  watching = signal<Course | null>(null);
  adding = signal(false);
  draft = { url: '', title: '', category: '' };
  draftError = signal('');

  all = computed(() => [...this.custom(), ...BUILT_IN]);
  categories = computed(() => ['All', ...new Set(this.all().map(c => c.category))]);
  visible = computed(() => this.category() === 'All' ? this.all() : this.all().filter(c => c.category === this.category()));
  doneCount = computed(() => this.all().filter(c => this.status()[c.id] === 'done').length);

  thumb(c: Course) { return `https://img.youtube.com/vi/${c.id}/hqdefault.jpg`; }
  embed(c: Course): SafeResourceUrl {
    return this.sanitizer.bypassSecurityTrustResourceUrl(`https://www.youtube-nocookie.com/embed/${c.id}?autoplay=1&rel=0`);
  }
  statusOf(c: Course): Status { return this.status()[c.id] ?? 'new'; }
  statusLabel(s: Status) { return s === 'done' ? 'Finished' : s === 'watching' ? 'In progress' : 'Not started'; }

  watch(c: Course) {
    if (this.statusOf(c) === 'new') this.setStatus(c, 'watching');
    this.watching.set(c);
  }

  setStatus(c: Course, s: Status) {
    this.status.update(m => ({ ...m, [c.id]: s }));
    this.write('status', this.status());
  }

  finish(c: Course) {
    this.setStatus(c, this.statusOf(c) === 'done' ? 'watching' : 'done');
    if (this.statusOf(c) === 'done') this.toast.show(`Marked “${c.title}” as finished.`);
  }

  takeNotes(c: Course) {
    this.router.navigate(['/notes'], { queryParams: { title: `Notes: ${c.title}`, link: `https://www.youtube.com/watch?v=${c.id}` } });
  }

  add() {
    const id = youtubeId(this.draft.url);
    if (!id) { this.draftError.set('Paste a YouTube video link, e.g. https://www.youtube.com/watch?v=…'); return; }
    if (this.all().some(c => c.id === id)) { this.draftError.set('This video is already in your courses.'); return; }
    if (!this.draft.title.trim()) { this.draftError.set('Give the course a title.'); return; }
    const c: Course = { id, title: this.draft.title.trim(), category: this.draft.category.trim() || 'Other', custom: true };
    this.custom.update(list => [c, ...list]);
    this.write('custom', this.custom());
    this.draft = { url: '', title: '', category: '' };
    this.draftError.set('');
    this.adding.set(false);
    this.toast.show(`Added “${c.title}”.`);
  }

  remove(c: Course) {
    this.custom.update(list => list.filter(x => x.id !== c.id));
    this.write('custom', this.custom());
    this.toast.show(`Removed “${c.title}”.`);
  }

  private read<T>(k: string, fallback: T): T {
    try { return JSON.parse(localStorage.getItem(`${this.key}.${k}`) || 'null') ?? fallback; } catch { return fallback; }
  }
  private write(k: string, v: unknown) { localStorage.setItem(`${this.key}.${k}`, JSON.stringify(v)); }
}
