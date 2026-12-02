/**
 * Small global "alive" effects, wired once at startup:
 *  - ripple from the press point on buttons, chips and nav links
 *  - cursor-following light on panels and buttons (sets --mx / --my)
 */
const RIPPLE = '.btn, .chip, .icon-btn, .snd, .theme-opt, .modes button, .play, .round-btn, .nav a, .tabbar a, .check, .pp, .mini, .tile-btn';
const SPOT = '.panel, .btn, .note, .tile, .course';

export function installInteractions() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  document.addEventListener('pointerdown', e => {
    const el = (e.target as HTMLElement).closest<HTMLElement>(RIPPLE);
    if (!el || (el as HTMLButtonElement).disabled) return;
    const r = el.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2.2;
    const dot = document.createElement('span');
    dot.className = 'ripple';
    dot.style.width = dot.style.height = `${size}px`;
    dot.style.left = `${e.clientX - r.left - size / 2}px`;
    dot.style.top = `${e.clientY - r.top - size / 2}px`;
    el.appendChild(dot);
    dot.addEventListener('animationend', () => dot.remove());
  }, { passive: true });

  let pending: PointerEvent | null = null;
  document.addEventListener('pointermove', e => {
    if (!pending) requestAnimationFrame(() => {
      const ev = pending!;
      pending = null;
      const el = (ev.target as HTMLElement)?.closest?.<HTMLElement>(SPOT);
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${ev.clientX - r.left}px`);
      el.style.setProperty('--my', `${ev.clientY - r.top}px`);
    });
    pending = e;
  }, { passive: true });
}
