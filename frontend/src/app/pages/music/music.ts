import { Component, inject } from '@angular/core';
import { PRESETS, SOUNDS, SoundService } from '../../core/sound.service';

@Component({
  selector: 'app-music',
  templateUrl: './music.html',
  styleUrl: './music.css',
})
export class MusicComponent {
  s = inject(SoundService);
  sounds = SOUNDS;
  presets = PRESETS;

  vol(id: string) { return this.s.mix()[id] ?? 0; }
  isOn(id: string) { return this.vol(id) > 0; }

  presetActive(mix: Record<string, number>) {
    const cur = this.s.mix();
    const on = Object.keys(cur).filter(k => cur[k] > 0).sort().join();
    return this.s.playing() && on === Object.keys(mix).sort().join();
  }

  fmt(sec: number) {
    if (!isFinite(sec)) return '0:00';
    return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  }

  num(e: Event) { return +(e.target as HTMLInputElement).value; }
}
