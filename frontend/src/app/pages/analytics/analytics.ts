import { AfterViewInit, Component, DestroyRef, ElementRef, ViewChild, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FocusService, SubjectService } from '../../core/api';
import { Analytics, AnalyticsRange, Subject, errorText, fmtMinutes } from '../../core/models';
import { PomodoroService } from '../../core/pomodoro.service';

const H = 250, PAD = { l: 46, r: 14, t: 16, b: 28 };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface Bar { x: number; y: number; w: number; h: number; path: string; minutes: number; tick: string; full: string; current: boolean; }

@Component({
  selector: 'app-analytics',
  imports: [RouterLink],
  templateUrl: './analytics.html',
  styleUrl: './analytics.css',
})
export class AnalyticsComponent implements AfterViewInit {
  private api = inject(FocusService);
  private subjectsApi = inject(SubjectService);
  private timer = inject(PomodoroService);

  readonly H = H; readonly PAD = PAD;
  /** real pixel widths of the two plots, so text is drawn at 1:1 size */
  barW = signal(760);
  lineW = signal(520);
  private destroyRef = inject(DestroyRef);
  private ro?: ResizeObserver;
  private barEl?: HTMLElement;
  private lineEl?: HTMLElement;
  @ViewChild('barPlot') set barPlot(el: ElementRef<HTMLElement> | undefined) { this.observe(el?.nativeElement, 'bar'); }
  @ViewChild('linePlot') set linePlot(el: ElementRef<HTMLElement> | undefined) { this.observe(el?.nativeElement, 'line'); }
  ranges: { id: AnalyticsRange; label: string }[] = [
    { id: 'day', label: 'Today' }, { id: 'week', label: '7 days' }, { id: 'month', label: '30 days' },
    { id: 'year', label: '12 months' }, { id: 'all', label: 'All time' },
  ];

  range = signal<AnalyticsRange>((localStorage.getItem('analytics.range') as AnalyticsRange) || 'week');
  subject = signal<string | null>(null);
  subjects = signal<Subject[]>([]);
  data = signal<Analytics | null>(null);
  loading = signal(false);
  error = signal('');
  showTable = signal(false);
  hoverBar = signal<number | null>(null);
  hoverLine = signal<number | null>(null);

  fmt = fmtMinutes;
  Math = Math;

  selectedSubject = computed(() => this.subjects().find(s => String(s.id) === this.subject()) ?? null);
  seriesColor = computed(() => this.selectedSubject()?.color ?? 'var(--violet)');
  rangeLabel = computed(() => ({ day: 'today', week: 'the last 7 days', month: 'the last 30 days', year: 'the last 12 months', all: 'all time' }[this.range()]));
  prevLabel = computed(() => ({ day: 'yesterday', week: 'the 7 days before', month: 'the 30 days before', year: 'the 12 months before', all: '' }[this.range()]));

  /** y-axis: a clean step so there are at most 4 gridlines */
  scale = computed(() => {
    const d = this.data();
    const max = Math.max(1, ...(d?.series.map(p => p.minutes) ?? [0]), this.showGoalLine() ? d!.goal_minutes : 0);
    const steps = [5, 10, 15, 30, 60, 120, 180, 240, 300, 600, 1200, 1800, 3000, 6000, 12000, 30000];
    const step = steps.find(s => max / s <= 4) ?? 60000;
    const top = Math.ceil(max / step) * step;
    const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
    return { top, ticks };
  });

  y = (m: number) => PAD.t + (H - PAD.t - PAD.b) * (1 - m / this.scale().top);

  showGoalLine = computed(() => ['week', 'month'].includes(this.range()) && !this.subject());

  bars = computed<Bar[]>(() => {
    const d = this.data();
    const W = this.barW();
    if (!d) return [];
    const n = d.series.length;
    const slot = (W - PAD.l - PAD.r) / n;
    const w = Math.max(3, Math.min(24, slot - 2, slot * 0.62));
    const base = H - PAD.b;
    const every = n <= 12 ? 1 : n <= 24 ? 3 : 5;
    return d.series.map((p, i) => {
      const x = PAD.l + slot * i + (slot - w) / 2;
      const y = this.y(p.minutes);
      const h = base - y;
      const r = Math.min(4, w / 2, h);
      const path = h <= 0 ? '' :
        `M${x},${base} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${base} Z`;
      return {
        x, y, w, h, path, minutes: p.minutes,
        tick: (i % every === 0 || i === n - 1) ? this.tickLabel(p.label, i) : '',
        full: this.fullLabel(p.label), current: i === n - 1,
      };
    });
  });

  /** running total: how the focus time built up over the period */
  line = computed(() => {
    const d = this.data();
    const W = this.lineW();
    if (!d || !d.series.length) return null;
    let acc = 0;
    const cum = d.series.map(p => (acc += p.minutes));
    const steps = [5, 10, 15, 30, 60, 120, 180, 240, 300, 600, 1200, 1800, 3000, 6000, 12000, 30000];
    const step = steps.find(st => Math.max(1, acc) / st <= 3) ?? 60000;
    const max = Math.ceil(Math.max(1, acc) / step) * step;
    const n = cum.length;
    const x = (i: number) => PAD.l + (n === 1 ? (W - PAD.l - PAD.r) / 2 : (W - PAD.l - PAD.r) * i / (n - 1));
    const y = (v: number) => PAD.t + (H - PAD.t - PAD.b) * (1 - v / max);
    const pts = cum.map((v, i) => [x(i), y(v)] as const);
    const path = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ');
    const area = `${path} L${pts[n - 1][0].toFixed(1)},${H - PAD.b} L${pts[0][0].toFixed(1)},${H - PAD.b} Z`;
    const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => ({ v: i * step, y: y(i * step) }));
    return { cum, pts, path, area, ticks, end: pts[n - 1], total: acc };
  });

  delta = computed(() => {
    const d = this.data();
    if (!d || d.previous_total === null) return null;
    if (d.previous_total === 0) return d.total_minutes > 0 ? { pct: null, up: true } : null;
    const pct = Math.round((d.total_minutes - d.previous_total) / d.previous_total * 100);
    return { pct, up: pct >= 0 };
  });

  subjectTotal = computed(() => (this.data()?.by_subject ?? []).reduce((a, b) => a + b.minutes, 0));

  constructor() {
    this.subjectsApi.list().subscribe({ next: s => this.subjects.set(s) });
    effect(() => {
      const r = this.range(), s = this.subject();
      this.timer.sessionsSaved();
      localStorage.setItem('analytics.range', r);
      this.load(r, s);
    });
  }

  load(r = this.range(), s = this.subject()) {
    this.loading.set(true);
    this.api.analytics(r, s).subscribe({
      next: d => { this.data.set(d); this.loading.set(false); this.error.set(''); },
      error: e => { this.loading.set(false); this.error.set(errorText(e)); },
    });
  }

  axisLabel(m: number) {
    if (m === 0) return '0';
    if (m < 60) return `${m}m`;
    const h = m / 60;
    return `${Number.isInteger(h) ? h : h.toFixed(1)}h`;
  }

  barTipX(b: Bar) { return ((b.x + b.w / 2) / this.barW()) * 100; }
  lineTipX(i: number) { return (this.line()!.pts[i][0] / this.lineW()) * 100; }

  ngAfterViewInit() {
    this.destroyRef.onDestroy(() => this.ro?.disconnect());
  }

  private observe(el: HTMLElement | undefined, which: 'bar' | 'line') {
    if (!el) return;
    if (!this.ro) {
      this.ro = new ResizeObserver(entries => {
        for (const e of entries) {
          const w = Math.max(280, Math.round(e.contentRect.width));
          if (e.target === this.barEl) this.barW.set(w);
          if (e.target === this.lineEl) this.lineW.set(w);
        }
      });
    }
    const prev = which === 'bar' ? this.barEl : this.lineEl;
    if (prev === el) return;
    if (prev) this.ro.unobserve(prev);
    if (which === 'bar') this.barEl = el; else this.lineEl = el;
    this.ro.observe(el);
  }

  onLineMove(ev: PointerEvent) {
    const l = this.line();
    if (!l) return;
    const rect = (ev.currentTarget as SVGElement).getBoundingClientRect();
    const px = ((ev.clientX - rect.left) / rect.width) * this.lineW();
    let best = 0;
    l.pts.forEach(([x], i) => { if (Math.abs(x - px) < Math.abs(l.pts[best][0] - px)) best = i; });
    this.hoverLine.set(best);
  }

  pickSubject(id: number | null | 'none') {
    const v = id === null ? null : String(id);
    this.subject.set(this.subject() === v ? null : v);
  }

  tickLabel(label: string, i: number): string {
    const r = this.range();
    if (r === 'day') return label.slice(0, 2);
    const d = new Date(label + 'T00:00:00');
    if (r === 'week') return DAYS[d.getDay()];
    if (r === 'month') return String(d.getDate());
    const m = MONTHS[d.getMonth()];
    return d.getMonth() === 0 || i === 0 ? `${m} ’${String(d.getFullYear()).slice(2)}` : m;
  }

  fullLabel(label: string): string {
    const r = this.range();
    if (r === 'day') return `${label}–${String((+label.slice(0, 2) + 1) % 24).padStart(2, '0')}:00`;
    const d = new Date(label + 'T00:00:00');
    if (r === 'week' || r === 'month') return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
    return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }
}
