import { Component, inject, input, signal } from '@angular/core';
import { BACKDROPS, PALETTES, ThemeService } from '../core/theme.service';
import { ToastService } from '../core/toast.service';

/** Colour palette + background chooser, used in the top bar pop-over and in Settings. */
@Component({
  selector: 'app-appearance-picker',
  template: `
    <p class="title">Colours</p>
    <div class="pals" [class.big]="large()">
      @for (p of palettes; track p.id) {
        <button class="pal" [class.on]="theme.palette() === p.id" (click)="theme.setPalette(p.id)" [attr.aria-pressed]="theme.palette() === p.id">
          <span class="sw">@for (c of p.colors; track c) { <i [style.background]="c"></i> }</span>
          {{ p.label }}
        </button>
      }
    </div>

    <p class="title">Background</p>
    <div class="bgs" [class.big]="large()">
      <div class="bg-opt custom" [class.on]="theme.backdrop() === 'custom'">
        @if (theme.customImage(); as img) {
          <button class="thumb-btn" (click)="theme.setBackdrop('custom')" aria-label="Use your photo">
            <img [src]="img" alt="">
          </button>
          <span class="row">
            <span>Your photo</span>
            <label class="mini" title="Replace photo"><i class="fa-solid fa-arrow-up-from-bracket"></i>
              <input type="file" accept="image/*" class="sr-only" (change)="upload($event)"></label>
            <button class="mini" (click)="theme.removeCustom()" title="Remove photo" aria-label="Remove photo"><i class="fa-solid fa-xmark"></i></button>
          </span>
        } @else {
          <label class="upload">
            @if (busy()) { <i class="fa-solid fa-spinner fa-spin"></i> } @else { <i class="fa-solid fa-image"></i> }
            <span>Upload photo</span>
            <input type="file" accept="image/*" class="sr-only" (change)="upload($event)">
          </label>
          <span class="row"><span>Your photo</span></span>
        }
      </div>
      @for (b of backdrops; track b.id) {
        <button class="bg-opt" [class.on]="theme.backdrop() === b.id" (click)="theme.setBackdrop(b.id)">
          @if (b.image) { <img [src]="b.image" alt="" loading="lazy"> } @else { <span class="glow-swatch"></span> }
          <span class="row"><span>{{ b.label }}</span></span>
        </button>
      }
    </div>
    @if (large()) { <p class="note">Your photo is kept in this browser only. It isn’t uploaded to the server.</p> }
  `,
  styles: `
    :host { display: block; }
    .title { font-size: var(--fs-xs); color: var(--text-3); font-weight: 600; padding: 2px 2px 8px; }
    .title:not(:first-child) { margin-top: 12px; }
    .pals { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .pals.big { gap: 10px; }
    .pal { display: flex; flex-direction: column; gap: 7px; padding: 8px; border-radius: 12px; border: 2px solid transparent; background: var(--panel-2);
      cursor: pointer; font-size: 12px; font-weight: 700; color: var(--text-2); text-align: left; transition: border-color .2s, transform .2s var(--ease); }
    .pal:hover { transform: translateY(-2px); }
    .pal.on { border-color: var(--lamp); color: var(--text); }
    .pal .sw { display: flex; height: 18px; border-radius: 6px; overflow: hidden; }
    .big .pal .sw { height: 30px; }
    .pal .sw i { flex: 1; }
    .bgs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .bgs.big { gap: 12px; }
    .bg-opt { display: flex; flex-direction: column; gap: 6px; background: none; border: 0; padding: 0; cursor: pointer; font-size: 11.5px; color: var(--text-2); font-weight: 600; text-align: left; }
    .bg-opt img, .glow-swatch, .upload, .thumb-btn img { width: 100%; aspect-ratio: 16 / 10; object-fit: cover; border-radius: 10px; border: 2px solid transparent; display: block; }
    .thumb-btn { padding: 0; border: 0; background: none; cursor: pointer; }
    .glow-swatch { background: radial-gradient(circle at 20% 20%, var(--glow-1), transparent 60%), radial-gradient(circle at 80% 50%, var(--glow-2), transparent 55%), radial-gradient(circle at 50% 100%, color-mix(in srgb, var(--glow-3) 55%, transparent), transparent 60%), var(--ink); }
    .bg-opt.on img, .bg-opt.on .glow-swatch { border-color: var(--lamp); }
    .bg-opt.on { color: var(--text); }
    .upload { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; border: 2px dashed var(--line-2) !important; color: var(--text-3); cursor: pointer; font-size: 11px; transition: border-color .2s, color .2s; }
    .upload:hover { border-color: var(--lamp) !important; color: var(--text); }
    .upload i { font-size: 16px; }
    .row { display: flex; align-items: center; gap: 4px; }
    .row > span { flex: 1; }
    .mini { width: 22px; height: 22px; display: inline-grid; place-items: center; border-radius: 6px; border: 0; background: var(--panel-2); color: var(--text-3); cursor: pointer; font-size: 10px; }
    .mini:hover { color: var(--text); }
    .note { margin-top: 10px; font-size: var(--fs-xs); color: var(--text-3); }
  `,
})
export class AppearancePickerComponent {
  theme = inject(ThemeService);
  private toast = inject(ToastService);
  large = input(false);
  palettes = PALETTES;
  backdrops = BACKDROPS;
  busy = signal(false);

  async upload(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.busy.set(true);
    try {
      await this.theme.uploadCustom(file);
      this.toast.show('Your photo is now the background.');
    } catch (err: any) {
      this.toast.error(err?.message ?? 'This image could not be used.');
    } finally {
      this.busy.set(false);
    }
  }
}
