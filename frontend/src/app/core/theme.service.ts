import { Injectable, effect, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { Theme } from './models';

export interface Backdrop { id: string; label: string; image: string | null; }

export const BACKDROPS: Backdrop[] = [
  { id: 'aurora', label: 'Glow', image: null },
  { id: 'city', label: 'City sunset', image: 'backgrounds/City.jpg' },
  { id: 'forest', label: 'Forest path', image: 'backgrounds/Forest.jpg' },
  { id: 'mountains', label: 'Mountains', image: 'backgrounds/Mountains.jpg' },
  { id: 'ocean', label: 'Ocean', image: 'backgrounds/Ocean.jpg' },
  { id: 'lavender', label: 'Lavender', image: 'backgrounds/default.png' },
];

export const PALETTES = [
  { id: 'mocha', label: 'Mocha', colors: ['#2b1a11', '#72422a', '#a66a45', '#d6b89a', '#f5e6d3'] },
  { id: 'plumluxe', label: 'Plum', colors: ['#2e1a2e', '#563054', '#7d4a78', '#a56b9f', '#f2e4f3'] },
  { id: 'midnight', label: 'Midnight', colors: ['#0a1a3c', '#0f2e7a', '#1857d6', '#3b82f6', '#e0f2ff'] },
  { id: 'crimson', label: 'Crimson', colors: ['#2b000d', '#520018', '#7c0a2a', '#a5143c', '#f8b3c4'] },
  { id: 'aura', label: 'Aura', colors: ['#0d6e5d', '#14a085', '#2ec7a4', '#6de7c1', '#e8fff5'] },
  { id: 'plum', label: 'Violet', colors: ['#110f26', '#6d28d9', '#8b5cf6', '#f6b94b', '#ecebfb'] },
];

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private auth = inject(AuthService);

  readonly theme = signal<Theme>((localStorage.getItem('theme') as Theme) || 'dark');
  readonly backdrop = signal<string>(localStorage.getItem('backdrop') || 'aurora');
  readonly palette = signal<string>(localStorage.getItem('palette') || 'mocha');
  /** The user's own photo, resized and kept in this browser (data URL). */
  readonly customImage = signal<string | null>(localStorage.getItem('backdrop.custom'));

  constructor() {
    // Follow the account's saved settings when a profile arrives.
    effect(() => {
      const p = this.auth.profile();
      if (p) {
        this.theme.set(p.theme);
        const known = BACKDROPS.some(b => b.id === p.background) || (p.background === 'custom' && !!this.customImage());
        this.backdrop.set(known ? p.background : 'aurora');
        if (p.palette && PALETTES.some(x => x.id === p.palette)) this.palette.set(p.palette);
      }
    });
    effect(() => {
      const t = this.theme();
      document.documentElement.dataset['theme'] = t;
      localStorage.setItem('theme', t);
    });
    effect(() => localStorage.setItem('backdrop', this.backdrop()));
    effect(() => {
      const pal = this.palette();
      document.documentElement.dataset['palette'] = pal;
      localStorage.setItem('palette', pal);
    });
  }

  backdropImage(): string | null {
    if (this.backdrop() === 'custom') return this.customImage();
    return BACKDROPS.find(b => b.id === this.backdrop())?.image ?? null;
  }

  /** Resizes the picked photo (max 2400 px wide, JPEG) and uses it as the background. */
  async uploadCustom(file: File): Promise<void> {
    if (!file.type.startsWith('image/')) throw new Error('Choose an image file (JPG, PNG or WebP).');
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((ok, fail) => {
        const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error('This image could not be opened.')); i.src = url;
      });
      const scale = Math.min(1, 2400 / img.width);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      let quality = 0.85, data = canvas.toDataURL('image/jpeg', quality);
      while (data.length > 3_000_000 && quality > 0.4) { quality -= 0.15; data = canvas.toDataURL('image/jpeg', quality); }
      try { localStorage.setItem('backdrop.custom', data); }
      catch { throw new Error('This image is too large to keep in the browser. Try a smaller one.'); }
      this.customImage.set(data);
      this.setBackdrop('custom');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  removeCustom() {
    localStorage.removeItem('backdrop.custom');
    this.customImage.set(null);
    if (this.backdrop() === 'custom') this.setBackdrop('aurora');
  }

  toggleTheme() { this.setTheme(this.theme() === 'dark' ? 'light' : 'dark'); }

  setTheme(theme: Theme) {
    this.theme.set(theme);
    this.persist({ theme });
  }

  setBackdrop(id: string) {
    this.backdrop.set(id);
    this.persist({ background: id });
  }

  setPalette(id: string) {
    this.palette.set(id);
    this.persist({ palette: id });
  }

  private persist(patch: { theme?: Theme; background?: string; palette?: string }) {
    if (this.auth.isLoggedIn()) this.auth.updateProfile(patch).subscribe({ error: () => {} });
  }
}
