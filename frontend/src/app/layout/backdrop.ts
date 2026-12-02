import { AfterViewInit, Component, DestroyRef, ElementRef, ViewChild, computed, effect, inject } from '@angular/core';
import { ThemeService } from '../core/theme.service';

interface Mote { x: number; y: number; r: number; vx: number; vy: number; a: number; phase: number; }

/**
 * Living background:
 *  - slow drifting glows that lean towards the cursor (parallax),
 *  - a soft light that follows the pointer,
 *  - dust motes floating in the "lamp light" (canvas),
 *  - film grain on top.
 * Everything pauses when the tab is hidden and is off with prefers-reduced-motion.
 */
@Component({
  selector: 'app-backdrop',
  template: `
    <div class="bd" aria-hidden="true">
      @if (image(); as img) {
        <div class="par p-photo"><div class="photo" [style.background-image]="'url(' + img + ')'"></div></div>
      }
      <div class="par p1"><div class="glow g1"></div></div>
      <div class="par p2"><div class="glow g2"></div></div>
      <div class="par p3"><div class="glow g3"></div></div>
      <div class="veil" [class.with-photo]="image()"></div>
      <div class="spot"></div>
      <canvas #dust></canvas>
      <div class="grain"></div>
    </div>
  `,
  styles: `
    :host { --px: 0; --py: 0; --mx: 50vw; --my: 30vh; }
    .bd { position: fixed; inset: 0; z-index: -1; overflow: hidden; background: var(--ink); transition: background .6s; }
    .par { position: absolute; inset: 0; will-change: transform; }
    .p-photo { inset: -3%; transform: translate(calc(var(--px) * -14px), calc(var(--py) * -10px)); }
    .p1 { transform: translate(calc(var(--px) * 46px), calc(var(--py) * 34px)); }
    .p2 { transform: translate(calc(var(--px) * -38px), calc(var(--py) * -28px)); }
    .p3 { transform: translate(calc(var(--px) * 24px), calc(var(--py) * -40px)); }
    .photo { position: absolute; inset: 0; background-size: cover; background-position: center; animation: drift 60s ease-in-out infinite alternate; }
    .glow { position: absolute; border-radius: 50%; filter: blur(100px); will-change: transform; transition: background .8s; }
    .g1 { width: 54vw; height: 54vw; left: -14vw; top: -20vw; background: var(--glow-1); opacity: .6; animation: a 34s ease-in-out infinite alternate; }
    .g2 { width: 42vw; height: 42vw; right: -12vw; top: 16vh; background: var(--glow-2); opacity: .42; animation: b 41s ease-in-out infinite alternate; }
    .g3 { width: 32vw; height: 32vw; left: 34vw; bottom: -18vw; background: var(--glow-3); opacity: .2; animation: c 47s ease-in-out infinite alternate; }
    :host-context([data-theme='light']) .glow { opacity: .55; }
    .veil { position: absolute; inset: 0; background: radial-gradient(130% 100% at 50% 0%, transparent 35%, color-mix(in srgb, var(--ink) 85%, transparent) 100%); }
    .veil.with-photo { background: var(--veil); }
    .spot { position: absolute; inset: 0; pointer-events: none;
      background: radial-gradient(520px circle at var(--mx) var(--my), color-mix(in srgb, var(--glow-3) 13%, transparent), transparent 65%); }
    :host-context([data-theme='light']) .spot { background: radial-gradient(520px circle at var(--mx) var(--my), rgba(255,255,255,.45), transparent 65%); }
    canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
    .grain { position: absolute; inset: -50%; opacity: .07; pointer-events: none; mix-blend-mode: overlay;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
      animation: grain 1.2s steps(6) infinite; }
    @keyframes a { to { transform: translate(18vw, 14vh) scale(1.15); } }
    @keyframes b { to { transform: translate(-22vw, 20vh) scale(.9); } }
    @keyframes c { to { transform: translate(-16vw, -24vh) scale(1.2); } }
    @keyframes drift { to { transform: scale(1.06) translate(-1%, 1%); } }
    @keyframes grain { 0% { transform: translate(0, 0); } 20% { transform: translate(-3%, 2%); } 40% { transform: translate(2%, -3%); }
      60% { transform: translate(-2%, -1%); } 80% { transform: translate(3%, 3%); } 100% { transform: translate(0, 0); } }
    @media (prefers-reduced-motion: reduce) { .grain, .photo, .glow { animation: none; } canvas { display: none; } }
  `,
})
export class BackdropComponent implements AfterViewInit {
  @ViewChild('dust') canvasRef!: ElementRef<HTMLCanvasElement>;

  private theme = inject(ThemeService);
  private host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
  private destroyRef = inject(DestroyRef);

  image = computed(() => { this.theme.backdrop(); return this.theme.backdropImage(); });

  private motes: Mote[] = [];
  private color = '233, 184, 114';
  private target = { x: 0.5, y: 0.3 };
  private cur = { x: 0.5, y: 0.3 };
  private raf = 0;

  constructor() {
    // re-read the mote colour whenever the palette or theme changes
    effect(() => {
      this.theme.palette(); this.theme.theme();
      requestAnimationFrame(() => this.readColor());
    });
  }

  ngAfterViewInit() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = this.canvasRef.nativeElement;
    const ctx = canvas.getContext('2d')!;
    const dpr = Math.min(2, devicePixelRatio || 1);

    const resize = () => {
      canvas.width = innerWidth * dpr;
      canvas.height = innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(70, (innerWidth * innerHeight) / 26000));
      this.motes = Array.from({ length: count }, () => this.spawn(true));
    };
    const onMove = (e: PointerEvent) => { this.target = { x: e.clientX / innerWidth, y: e.clientY / innerHeight }; };

    resize();
    addEventListener('resize', resize);
    addEventListener('pointermove', onMove, { passive: true });

    let last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      const dt = Math.min(50, now - last) / 16.7;
      last = now;

      // ease the pointer so everything glides
      this.cur.x += (this.target.x - this.cur.x) * 0.06 * dt;
      this.cur.y += (this.target.y - this.cur.y) * 0.06 * dt;
      const s = this.host.style;
      s.setProperty('--px', ((this.cur.x - 0.5) * 2).toFixed(3));
      s.setProperty('--py', ((this.cur.y - 0.5) * 2).toFixed(3));
      s.setProperty('--mx', `${(this.cur.x * 100).toFixed(2)}vw`);
      s.setProperty('--my', `${(this.cur.y * 100).toFixed(2)}vh`);

      ctx.clearRect(0, 0, innerWidth, innerHeight);
      const mx = this.cur.x * innerWidth, my = this.cur.y * innerHeight;
      for (const m of this.motes) {
        m.phase += 0.02 * dt;
        // gentle push away from the cursor
        const dx = m.x - mx, dy = m.y - my, d2 = dx * dx + dy * dy;
        if (d2 < 22000) { const f = (1 - d2 / 22000) * 0.25; m.x += dx * f * 0.02 * dt; m.y += dy * f * 0.02 * dt; }
        m.x += (m.vx + Math.sin(m.phase) * 0.12) * dt;
        m.y += m.vy * dt;
        if (m.y < -10 || m.x < -10 || m.x > innerWidth + 10) Object.assign(m, this.spawn(false));
        const alpha = m.a * (0.55 + 0.45 * Math.sin(m.phase * 1.7));
        ctx.beginPath();
        ctx.fillStyle = `rgba(${this.color}, ${alpha.toFixed(3)})`;
        ctx.shadowColor = `rgba(${this.color}, ${alpha.toFixed(3)})`;
        ctx.shadowBlur = m.r * 4;
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    this.raf = requestAnimationFrame(loop);

    this.destroyRef.onDestroy(() => {
      cancelAnimationFrame(this.raf);
      removeEventListener('resize', resize);
      removeEventListener('pointermove', onMove);
    });
  }

  private spawn(anywhere: boolean): Mote {
    return {
      x: Math.random() * innerWidth,
      y: anywhere ? Math.random() * innerHeight : innerHeight + 10,
      r: 0.6 + Math.random() * 1.8,
      vx: (Math.random() - 0.5) * 0.15,
      vy: -(0.12 + Math.random() * 0.35),
      a: 0.15 + Math.random() * 0.45,
      phase: Math.random() * Math.PI * 2,
    };
  }

  private readColor() {
    const v = getComputedStyle(document.documentElement).getPropertyValue('--lamp').trim();
    const m = v.match(/^#([0-9a-f]{6})$/i);
    if (m) {
      const n = parseInt(m[1], 16);
      this.color = `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
    }
  }
}
