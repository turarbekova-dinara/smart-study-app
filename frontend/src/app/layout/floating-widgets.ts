import { Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { PomodoroService } from '../core/pomodoro.service';
import { SOUNDS, SoundService } from '../core/sound.service';
import { ToastService } from '../core/toast.service';

type WidgetId = 'timer' | 'music';
interface Pos { x: number; y: number; }

/**
 * Floating focus timer + music player that stay on screen on every page.
 * Both can be dragged by their top strip and hidden with ✕
 * (hiding never stops the timer or the music).
 * Also renders the letter-style notices in the bottom-right corner.
 */
@Component({
  selector: 'app-floating-widgets',
  imports: [RouterLink],
  template: `
    @if (showTimer()) {
      <section class="fw timer" [class.brk]="t.mode() !== 'focus'" [style.left.px]="pos().timer.x" [style.top.px]="pos().timer.y"
               role="region" aria-label="Focus timer">
        <header class="grip" (pointerdown)="dragStart($event, 'timer')">
          <span class="label"><i [class]="t.mode() === 'focus' ? 'fa-solid fa-brain' : 'fa-solid fa-mug-hot'"></i>
            {{ t.mode() === 'focus' ? 'Focus' : t.mode() === 'short' ? 'Short break' : 'Long break' }}</span>
          <a class="hd-btn" routerLink="/focus" title="Open the focus page" aria-label="Open the focus page"><i class="fa-solid fa-up-right-and-down-left-from-center"></i></a>
          <button class="hd-btn" (click)="hideTimer()" title="Hide (the timer keeps running)" aria-label="Hide timer"><i class="fa-solid fa-xmark"></i></button>
        </header>
        <div class="tm-body">
          <svg viewBox="0 0 64 64" class="mini-ring" aria-hidden="true">
            <circle cx="32" cy="32" r="27" class="trk" />
            <circle cx="32" cy="32" r="27" class="fil" [attr.stroke-dasharray]="ringC" [style.stroke-dashoffset]="ringC * (1 - t.progress())" />
          </svg>
          <div class="tm-text">
            <span class="time">{{ t.display() }}</span>
            <span class="what">{{ t.mode() === 'focus' ? (t.taskTitle() || 'No task chosen') : 'Rest your eyes' }}</span>
          </div>
        </div>
        <div class="ctrls">
          <button class="c-btn" (click)="t.reset()" title="Restart this block" aria-label="Restart"><i class="fa-solid fa-rotate-left"></i></button>
          <button class="c-btn main" (click)="t.toggle()" [attr.aria-label]="t.running() ? 'Pause' : 'Resume'"><i [class]="t.running() ? 'fa-solid fa-pause' : 'fa-solid fa-play'"></i></button>
          <button class="c-btn" (click)="t.skip()" title="Skip to the next block" aria-label="Skip"><i class="fa-solid fa-forward-step"></i></button>
        </div>
      </section>
    }

    @if (showMusic()) {
      <section class="fw music" [style.left.px]="pos().music.x" [style.top.px]="pos().music.y" role="region" aria-label="Music player">
        <header class="grip" (pointerdown)="dragStart($event, 'music')">
          <span class="label"><span class="eq" [class.paused]="!anyPlaying()"><i></i><i></i><i></i></span> Now playing</span>
          <a class="hd-btn" routerLink="/sounds" title="Open sounds" aria-label="Open sounds"><i class="fa-solid fa-up-right-and-down-left-from-center"></i></a>
          <button class="hd-btn" (click)="hideMusic()" title="Hide (the music keeps playing)" aria-label="Hide player"><i class="fa-solid fa-xmark"></i></button>
        </header>
        <div class="mu-body">
          <img src="study-girl.jpg" alt="" class="art">
          <div class="mu-text">
            <strong>{{ nowPlaying() }}</strong>
            <span>{{ nowSub() }}</span>
          </div>
        </div>
        <div class="ctrls">
          @if (hasTrack()) {
            <button class="c-btn" (click)="s.prevTrack()" aria-label="Previous track"><i class="fa-solid fa-backward-step"></i></button>
          }
          <button class="c-btn main" (click)="togglePlay()" [attr.aria-label]="anyPlaying() ? 'Pause' : 'Play'"><i [class]="anyPlaying() ? 'fa-solid fa-pause' : 'fa-solid fa-play'"></i></button>
          @if (hasTrack()) {
            <button class="c-btn" (click)="s.nextTrack()" aria-label="Next track"><i class="fa-solid fa-forward-step"></i></button>
          }
          <label class="vol" title="Volume"><i class="fa-solid fa-volume-low"></i>
            <input type="range" min="0" max="1" step="0.01" [value]="s.master()" (input)="s.setMaster(+$any($event.target).value)" aria-label="Volume">
          </label>
        </div>
      </section>
    }

    <div class="notices" aria-live="assertive">
      @for (n of toast.notices(); track n.id) {
        <article class="notice" [attr.data-tone]="n.tone" role="alert">
          <span class="n-ico"><i [class]="n.icon"></i></span>
          <div class="n-text">
            <strong>{{ n.title }}</strong>
            <span>{{ n.body }}</span>
            <div class="n-actions">
              @for (a of n.actions; track a.label) {
                <button class="btn sm" [class.primary]="a.primary" (click)="a.run(); toast.dismissNotice(n.id)">{{ a.label }}</button>
              }
            </div>
          </div>
          <button class="n-x" (click)="toast.dismissNotice(n.id)" aria-label="Dismiss"><i class="fa-solid fa-xmark"></i></button>
        </article>
      }
    </div>
  `,
  styles: `
    .fw { position: fixed; z-index: 120; width: 260px; border-radius: 20px; overflow: hidden; touch-action: none;
      background: color-mix(in srgb, var(--panel-solid) 88%, transparent); border: 1px solid var(--line-2);
      backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); box-shadow: 0 24px 50px -20px rgba(0,0,0,.6);
      animation: pop-in .3s var(--ease); }
    .fw.timer { border-top: 3px solid var(--lamp); }
    .fw.timer.brk { border-top-color: var(--mint); }
    .grip { display: flex; align-items: center; gap: 4px; padding: 8px 8px 4px 14px; cursor: grab; user-select: none; }
    .grip:active { cursor: grabbing; }
    .label { flex: 1; display: flex; align-items: center; gap: 8px; font-size: var(--fs-xs); font-weight: 700; color: var(--text-2); }
    .label i { color: var(--lamp); }
    .brk .label i { color: var(--mint); }
    .hd-btn { width: 26px; height: 26px; display: grid; place-items: center; border-radius: 8px; border: 0; background: none; color: var(--text-3); cursor: pointer; font-size: 12px; text-decoration: none; }
    .hd-btn:hover { background: var(--panel-2); color: var(--text); }

    .tm-body { display: flex; align-items: center; gap: 12px; padding: 4px 14px 8px; }
    .mini-ring { width: 52px; height: 52px; transform: rotate(-90deg); flex: none; }
    .mini-ring circle { fill: none; stroke-width: 6; }
    .trk { stroke: var(--line); }
    .fil { stroke: var(--lamp); stroke-linecap: round; transition: stroke-dashoffset .4s linear; }
    .brk .fil { stroke: var(--mint); }
    .tm-text { display: flex; flex-direction: column; min-width: 0; }
    .time { font-family: var(--font-display); font-size: 34px; font-weight: 700; line-height: 1; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
    .what { font-size: var(--fs-xs); color: var(--text-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 3px; }

    .mu-body { display: flex; align-items: center; gap: 12px; padding: 4px 14px 8px; }
    .art { width: 48px; height: 48px; border-radius: 12px; object-fit: cover; flex: none; }
    .mu-text { display: flex; flex-direction: column; min-width: 0; }
    .mu-text strong { font-size: var(--fs-sm); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .mu-text span { font-size: var(--fs-xs); color: var(--text-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    .ctrls { display: flex; align-items: center; justify-content: center; gap: 8px; padding: 6px 12px 12px; }
    .c-btn { width: 34px; height: 34px; border-radius: 50%; border: 1px solid var(--line-2); background: none; color: var(--text-2); cursor: pointer; }
    .c-btn:hover { color: var(--text); border-color: var(--text-3); }
    .c-btn.main { width: 42px; height: 42px; border: 0; background: var(--lamp); color: var(--on-lamp); }
    .brk .c-btn.main { background: var(--mint); }
    .vol { display: flex; align-items: center; gap: 6px; color: var(--text-3); margin-left: 6px; }
    .vol input { width: 80px; accent-color: var(--lamp); }

    .eq { display: inline-flex; gap: 2px; align-items: flex-end; height: 12px; }
    .eq i { width: 3px; background: var(--lamp); border-radius: 2px; animation: eq 1s ease-in-out infinite; }
    .eq i:nth-child(2) { animation-delay: -.3s; }
    .eq i:nth-child(3) { animation-delay: -.6s; }
    .eq.paused i { animation: none; height: 4px; }
    @keyframes eq { 0%, 100% { height: 3px; } 50% { height: 12px; } }

    .notices { position: fixed; right: 20px; bottom: 20px; z-index: 260; display: flex; flex-direction: column; gap: 10px; width: min(360px, calc(100vw - 24px)); }
    .notice { position: relative; display: flex; gap: 14px; padding: 16px 16px 16px 16px; border-radius: 18px;
      background: var(--panel-solid); border: 1px solid var(--line-2); border-left: 4px solid var(--lamp);
      box-shadow: 0 26px 60px -22px rgba(0,0,0,.75); animation: slide-in .45s var(--ease); }
    .notice[data-tone='break'] { border-left-color: var(--mint); }
    .n-ico { width: 42px; height: 42px; border-radius: 12px; flex: none; display: grid; place-items: center; font-size: 18px;
      background: color-mix(in srgb, var(--lamp) 18%, transparent); color: var(--lamp); animation: ring 1s var(--ease) 2; }
    .notice[data-tone='break'] .n-ico { background: color-mix(in srgb, var(--mint) 18%, transparent); color: var(--mint); }
    .n-text { flex: 1; display: flex; flex-direction: column; gap: 3px; padding-right: 18px; }
    .n-text strong { font-size: var(--fs-md); }
    .n-text span { font-size: var(--fs-sm); color: var(--text-2); }
    .n-actions { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
    .n-x { position: absolute; top: 8px; right: 8px; width: 26px; height: 26px; border-radius: 8px; border: 0; background: none; color: var(--text-3); cursor: pointer; }
    .n-x:hover { background: var(--panel-2); color: var(--text); }
    @keyframes slide-in { from { opacity: 0; transform: translate(40px, 10px) rotate(2deg); } }
    @keyframes ring { 25% { transform: rotate(-12deg); } 75% { transform: rotate(12deg); } }
    @keyframes pop-in { from { opacity: 0; transform: scale(.94); } }
    @media (max-width: 900px) { .fw { width: 230px; } .notices { bottom: 84px; } }
  `,
})
export class FloatingWidgetsComponent {
  t = inject(PomodoroService);
  s = inject(SoundService);
  toast = inject(ToastService);
  private router = inject(Router);

  readonly ringC = 2 * Math.PI * 27;

  private url = toSignal(this.router.events.pipe(
    filter(e => e instanceof NavigationEnd), map(e => (e as NavigationEnd).urlAfterRedirects)),
    { initialValue: this.router.url });

  /** hidden until the next block starts (key = mode + round) */
  private timerHiddenFor = signal<string | null>(null);
  private musicHidden = signal(false);
  private blockKey = computed(() => `${this.t.mode()}-${this.t.round()}`);

  anyPlaying = computed(() => this.s.playing() || this.s.trackPlaying());
  hasTrack = computed(() => this.s.trackIndex() >= 0);

  showTimer = computed(() => this.t.active() && !this.url().startsWith('/focus') && this.timerHiddenFor() !== this.blockKey());
  showMusic = computed(() => (this.anyPlaying() || (this.hasTrack() && this.s.trackTime() > 0)) &&
    !this.url().startsWith('/sounds') && !this.musicHidden());

  nowPlaying = computed(() => {
    if (this.s.trackPlaying() && this.hasTrack()) return this.s.tracks()[this.s.trackIndex()]?.name ?? 'Your music';
    const on = SOUNDS.filter(x => (this.s.mix()[x.id] ?? 0) > 0).map(x => x.name);
    return on.length ? on.join(' + ') : 'Study sounds';
  });
  nowSub = computed(() => this.s.trackPlaying() ? 'Your music' : this.s.playing() ? 'Ambient mix' : 'Paused');

  pos = signal<Record<WidgetId, Pos>>(this.loadPos());
  private drag: { id: WidgetId; dx: number; dy: number } | null = null;

  constructor() {
    window.addEventListener('pointermove', e => this.dragMove(e));
    window.addEventListener('pointerup', () => this.dragEnd());
    window.addEventListener('resize', () => this.pos.update(p => ({ timer: this.clamp(p.timer), music: this.clamp(p.music) })));
  }

  hideTimer() {
    this.timerHiddenFor.set(this.blockKey());
    this.toast.show('Timer hidden. It keeps running on the Focus page.', 'info', { label: 'Show', run: () => this.timerHiddenFor.set(null) });
  }

  hideMusic() {
    this.musicHidden.set(true);
    this.toast.show('Player hidden. The music keeps playing.', 'info', { label: 'Show', run: () => this.musicHidden.set(false) });
  }

  togglePlay() {
    if (this.s.trackPlaying() || (this.hasTrack() && !this.s.playing())) this.s.toggleTrack();
    else this.s.togglePlay();
    this.musicHidden.set(false);
  }

  dragStart(e: PointerEvent, id: WidgetId) {
    if ((e.target as HTMLElement).closest('button, a')) return;
    const p = this.pos()[id];
    this.drag = { id, dx: e.clientX - p.x, dy: e.clientY - p.y };
    e.preventDefault();
  }

  private dragMove(e: PointerEvent) {
    if (!this.drag) return;
    const { id, dx, dy } = this.drag;
    this.pos.update(p => ({ ...p, [id]: this.clamp({ x: e.clientX - dx, y: e.clientY - dy }) }));
  }

  private dragEnd() {
    if (!this.drag) return;
    this.drag = null;
    localStorage.setItem('widgets.pos', JSON.stringify(this.pos()));
  }

  private clamp(p: Pos): Pos {
    return { x: Math.min(Math.max(8, p.x), innerWidth - 268), y: Math.min(Math.max(8, p.y), innerHeight - 190) };
  }

  private loadPos(): Record<WidgetId, Pos> {
    const left = innerWidth > 900 ? 268 : 12;
    const fallback = { timer: { x: left, y: innerHeight - 210 }, music: { x: left + 276, y: innerHeight - 190 } };
    try {
      const saved = JSON.parse(localStorage.getItem('widgets.pos') || 'null');
      if (saved?.timer && saved?.music) return { timer: this.clamp(saved.timer), music: this.clamp(saved.music) };
    } catch { /* ignore */ }
    return { timer: this.clamp(fallback.timer), music: this.clamp(fallback.music) };
  }
}
