import { Injectable, computed, signal } from '@angular/core';

export interface Sound {
  id: string;
  name: string;
  icon: string;
  hint: string;
}

export const SOUNDS: Sound[] = [
  { id: 'lofi', name: 'Lo-fi beat', icon: 'fa-solid fa-record-vinyl', hint: 'Mellow chords and a slow beat' },
  { id: 'rain', name: 'Rain', icon: 'fa-solid fa-cloud-rain', hint: 'Steady rain on the window' },
  { id: 'ocean', name: 'Ocean', icon: 'fa-solid fa-water', hint: 'Slow waves rolling in' },
  { id: 'forest', name: 'Forest', icon: 'fa-solid fa-tree', hint: 'Wind in the trees and birds' },
  { id: 'fire', name: 'Fireplace', icon: 'fa-solid fa-fire', hint: 'Low rumble with crackles' },
  { id: 'brown', name: 'Brown noise', icon: 'fa-solid fa-wave-square', hint: 'Deep, even noise that masks chatter' },
];

export const PRESETS: { name: string; mix: Record<string, number> }[] = [
  { name: 'Rainy library', mix: { lofi: 0.55, rain: 0.45 } },
  { name: 'Cabin night', mix: { fire: 0.6, rain: 0.3 } },
  { name: 'Seaside', mix: { ocean: 0.7, forest: 0.2 } },
  { name: 'Deep focus', mix: { brown: 0.5 } },
];

const STORE_KEY = 'sounds.mix';

interface Voice { gain: GainNode; stop: () => void; }

/**
 * Ambient sound mixer. Every sound is synthesised with the Web Audio API,
 * so the app needs no audio files. Lives in a root service: sound keeps
 * playing while you switch pages.
 */
@Injectable({ providedIn: 'root' })
export class SoundService {
  /** Volume 0–1 per sound; a sound is on when its volume is > 0. */
  readonly mix = signal<Record<string, number>>({});
  readonly master = signal(0.8);
  readonly playing = signal(false);
  readonly activeCount = computed(() => Object.values(this.mix()).filter(v => v > 0).length);

  /** Tracks the user picked from their own computer (object URLs, this session only). */
  readonly tracks = signal<{ name: string; url: string }[]>([]);
  readonly trackIndex = signal(-1);
  readonly trackPlaying = signal(false);
  readonly trackTime = signal(0);
  readonly trackDuration = signal(0);

  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private voices = new Map<string, Voice>();
  private noise: Record<string, AudioBuffer> = {};
  private audio = new Audio();

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      this.mix.set(saved.mix ?? {});
      this.master.set(saved.master ?? 0.8);
    } catch { /* ignore */ }

    this.audio.addEventListener('timeupdate', () => this.trackTime.set(this.audio.currentTime));
    this.audio.addEventListener('loadedmetadata', () => this.trackDuration.set(this.audio.duration));
    this.audio.addEventListener('ended', () => this.nextTrack());
    this.audio.addEventListener('pause', () => this.trackPlaying.set(false));
    this.audio.addEventListener('play', () => this.trackPlaying.set(true));
  }

  // ---------- mixer controls ----------

  toggleSound(id: string) {
    const on = (this.mix()[id] ?? 0) > 0;
    this.setVolume(id, on ? 0 : 0.6);
  }

  setVolume(id: string, v: number) {
    this.mix.update(m => ({ ...m, [id]: v }));
    this.persist();
    if (v > 0 && !this.playing()) { this.play(); return; }
    if (!this.playing()) return;
    if (v > 0) this.ensureVoice(id);
    const voice = this.voices.get(id);
    if (voice && this.ctx) voice.gain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.15);
    if (v === 0 && voice) this.dropVoice(id);
    if (this.activeCount() === 0) this.stop();
  }

  setMaster(v: number) {
    this.master.set(v);
    this.persist();
    if (this.out && this.ctx) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1);
    this.audio.volume = v;
  }

  applyPreset(mix: Record<string, number>) {
    this.stop();
    this.mix.set({ ...mix });
    this.persist();
    this.play();
  }

  play() {
    if (this.activeCount() === 0) this.mix.set({ rain: 0.5 });
    const ctx = this.context();
    ctx.resume();
    this.playing.set(true);
    for (const [id, v] of Object.entries(this.mix())) if (v > 0) this.ensureVoice(id);
  }

  stop() {
    for (const id of [...this.voices.keys()]) this.dropVoice(id);
    this.playing.set(false);
  }

  togglePlay() { this.playing() ? this.stop() : this.play(); }

  // ---------- own audio files ----------

  addFiles(files: FileList | null) {
    if (!files?.length) return;
    const added = Array.from(files).filter(f => f.type.startsWith('audio/'))
      .map(f => ({ name: f.name.replace(/\.[^.]+$/, ''), url: URL.createObjectURL(f) }));
    const wasEmpty = this.tracks().length === 0;
    this.tracks.update(t => [...t, ...added]);
    if (wasEmpty && added.length) this.playTrack(0);
  }

  playTrack(i: number) {
    const t = this.tracks()[i];
    if (!t) return;
    if (i === this.trackIndex()) { this.audio.paused ? this.audio.play() : this.audio.pause(); return; }
    this.trackIndex.set(i);
    this.audio.src = t.url;
    this.audio.volume = this.master();
    this.audio.play();
  }

  toggleTrack() {
    if (this.trackIndex() < 0) { this.playTrack(0); return; }
    this.audio.paused ? this.audio.play() : this.audio.pause();
  }

  nextTrack() {
    const n = this.tracks().length;
    if (n) { const i = (this.trackIndex() + 1) % n; this.trackIndex.set(-1); this.playTrack(i); }
  }

  prevTrack() {
    const n = this.tracks().length;
    if (n) { const i = (this.trackIndex() - 1 + n) % n; this.trackIndex.set(-1); this.playTrack(i); }
  }

  seek(fraction: number) {
    if (this.audio.duration) this.audio.currentTime = fraction * this.audio.duration;
  }

  removeTrack(i: number) {
    const t = this.tracks()[i];
    if (i === this.trackIndex()) { this.audio.pause(); this.audio.removeAttribute('src'); this.trackIndex.set(-1); }
    else if (i < this.trackIndex()) this.trackIndex.update(x => x - 1);
    URL.revokeObjectURL(t.url);
    this.tracks.update(list => list.filter((_, j) => j !== i));
  }

  // ---------- engine ----------

  private persist() {
    localStorage.setItem(STORE_KEY, JSON.stringify({ mix: this.mix(), master: this.master() }));
  }

  private context(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.out = this.ctx.createGain();
      this.out.gain.value = this.master();
      const comp = this.ctx.createDynamicsCompressor();
      this.out.connect(comp).connect(this.ctx.destination);
      this.noise['white'] = this.makeNoise('white');
      this.noise['pink'] = this.makeNoise('pink');
      this.noise['brown'] = this.makeNoise('brown');
    }
    return this.ctx;
  }

  private ensureVoice(id: string) {
    if (this.voices.has(id)) return;
    const ctx = this.context();
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(this.out!);
    const stop = this.build(id, ctx, gain);
    gain.gain.setTargetAtTime(this.mix()[id] ?? 0.5, ctx.currentTime, 0.4);
    this.voices.set(id, { gain, stop });
  }

  private dropVoice(id: string) {
    const v = this.voices.get(id);
    if (!v || !this.ctx) return;
    this.voices.delete(id);
    v.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
    setTimeout(() => { v.stop(); v.gain.disconnect(); }, 900);
  }

  private makeNoise(kind: 'white' | 'pink' | 'brown'): AudioBuffer {
    const ctx = this.ctx!;
    const len = ctx.sampleRate * 8;
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        if (kind === 'white') d[i] = w * 0.5;
        else if (kind === 'pink') {
          b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856;
          b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
          d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
          b6 = w * 0.115926;
        } else {
          last = (last + 0.02 * w) / 1.02;
          d[i] = last * 3.5;
        }
      }
      // short crossfade so the loop point doesn't click
      const fade = 2000;
      for (let i = 0; i < fade; i++) {
        const t = i / fade;
        d[i] = d[i] * t + d[len - fade + i] * (1 - t);
      }
    }
    return buf;
  }

  private noiseSource(kind: string): AudioBufferSourceNode {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noise[kind];
    src.loop = true;
    src.loopEnd = src.buffer.duration - 2000 / this.ctx!.sampleRate;
    return src;
  }

  private lfo(ctx: AudioContext, freq: number, depth: number, target: AudioParam): OscillatorNode {
    const osc = ctx.createOscillator();
    const amt = ctx.createGain();
    osc.frequency.value = freq;
    amt.gain.value = depth;
    osc.connect(amt).connect(target);
    osc.start();
    return osc;
  }

  /** Builds the node graph for one sound and returns its stop function. */
  private build(id: string, ctx: AudioContext, dest: GainNode): () => void {
    const nodes: AudioScheduledSourceNode[] = [];
    const timers: ReturnType<typeof setInterval>[] = [];

    if (id === 'rain') {
      const src = this.noiseSource('pink');
      const hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 500 });
      const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 7000 });
      const g = new GainNode(ctx, { gain: 0.9 });
      src.connect(hp).connect(lp).connect(g).connect(dest);
      nodes.push(src, this.lfo(ctx, 0.13, 0.12, g.gain));
      src.start();
      // individual drops
      timers.push(setInterval(() => this.blip(ctx, dest, 2500 + Math.random() * 3000, 0.05, 0.03), 90));
    }

    if (id === 'ocean') {
      const src = this.noiseSource('brown');
      const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 700, Q: 0.3 });
      const g = new GainNode(ctx, { gain: 0.55 });
      src.connect(lp).connect(g).connect(dest);
      nodes.push(src, this.lfo(ctx, 0.09, 0.45, g.gain), this.lfo(ctx, 0.09, 500, lp.frequency));
      src.start();
      const hiss = this.noiseSource('white');
      const bp = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 3000, Q: 0.6 });
      const hg = new GainNode(ctx, { gain: 0.04 });
      hiss.connect(bp).connect(hg).connect(dest);
      nodes.push(hiss, this.lfo(ctx, 0.09, 0.04, hg.gain));
      hiss.start();
    }

    if (id === 'forest') {
      const src = this.noiseSource('pink');
      const bp = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 600, Q: 0.8 });
      const g = new GainNode(ctx, { gain: 0.5 });
      src.connect(bp).connect(g).connect(dest);
      nodes.push(src, this.lfo(ctx, 0.05, 350, bp.frequency), this.lfo(ctx, 0.07, 0.25, g.gain));
      src.start();
      timers.push(setInterval(() => { if (Math.random() < 0.35) this.bird(ctx, dest); }, 1400));
    }

    if (id === 'fire') {
      const src = this.noiseSource('brown');
      const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 380 });
      const g = new GainNode(ctx, { gain: 0.9 });
      src.connect(lp).connect(g).connect(dest);
      nodes.push(src, this.lfo(ctx, 0.3, 0.2, g.gain));
      src.start();
      timers.push(setInterval(() => {
        const n = Math.random() < 0.2 ? 3 : 1;
        for (let i = 0; i < n; i++) {
          setTimeout(() => this.blip(ctx, dest, 1200 + Math.random() * 4000, 0.02 + Math.random() * 0.04, 0.18 + Math.random() * 0.25), i * 30);
        }
      }, 120 + Math.random() * 200));
    }

    if (id === 'brown') {
      const src = this.noiseSource('brown');
      const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 900 });
      src.connect(lp).connect(dest);
      nodes.push(src);
      src.start();
    }

    if (id === 'lofi') {
      const stopLofi = this.lofi(ctx, dest);
      return () => { stopLofi(); };
    }

    return () => {
      timers.forEach(clearInterval);
      nodes.forEach(n => { try { n.stop(); } catch { /* already stopped */ } });
    };
  }

  /** A short filtered noise click - rain drops and fire crackles. */
  private blip(ctx: AudioContext, dest: AudioNode, freq: number, dur: number, vol: number) {
    if (ctx.state !== 'running') return;
    const src = this.noiseSource('white');
    const bp = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: freq, Q: 2 });
    const g = new GainNode(ctx, { gain: 0 });
    const t = ctx.currentTime;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp).connect(g).connect(dest);
    src.start(t, Math.random() * 6);
    src.stop(t + dur + 0.02);
  }

  private bird(ctx: AudioContext, dest: AudioNode) {
    const t0 = ctx.currentTime;
    const base = 2600 + Math.random() * 1800;
    const chirps = 2 + Math.floor(Math.random() * 4);
    const pan = new StereoPannerNode(ctx, { pan: Math.random() * 1.6 - 0.8 });
    pan.connect(dest);
    for (let i = 0; i < chirps; i++) {
      const t = t0 + i * (0.12 + Math.random() * 0.08);
      const osc = new OscillatorNode(ctx, { type: 'sine', frequency: base });
      const g = new GainNode(ctx, { gain: 0 });
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * (1.3 + Math.random() * 0.4), t + 0.06);
      osc.frequency.exponentialRampToValueAtTime(base * 0.9, t + 0.1);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.06, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      osc.connect(g).connect(pan);
      osc.start(t);
      osc.stop(t + 0.12);
    }
  }

  /** Lo-fi loop: jazzy 7th chords, soft kick/snare/hat, vinyl crackle. */
  private lofi(ctx: AudioContext, dest: AudioNode): () => void {
    const bpm = 74;
    const beat = 60 / bpm;
    // Dm9 · G13 · Cmaj9 · Am7 (MIDI notes)
    const chords = [[50, 57, 60, 64, 69], [43, 53, 59, 64, 65], [48, 55, 59, 62, 64], [45, 55, 60, 64, 67]];
    const bus = new GainNode(ctx, { gain: 0.9 });
    const warm = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2200, Q: 0.4 });
    bus.connect(warm).connect(dest);

    const crackle = this.noiseSource('white');
    const cg = new GainNode(ctx, { gain: 0.012 });
    const chp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 3000 });
    crackle.connect(chp).connect(cg).connect(dest);
    crackle.start();

    const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
    let step = 0;
    let next = ctx.currentTime + 0.1;

    const keys = (notes: number[], t: number, dur: number) => {
      notes.forEach((n, i) => {
        const osc = new OscillatorNode(ctx, { type: i === 0 ? 'triangle' : 'sine', frequency: midi(n) });
        osc.detune.value = (Math.random() - 0.5) * 12;
        const g = new GainNode(ctx, { gain: 0 });
        const tt = t + i * 0.012;
        g.gain.setValueAtTime(0, tt);
        g.gain.linearRampToValueAtTime(i === 0 ? 0.12 : 0.05, tt + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, tt + dur);
        osc.connect(g).connect(bus);
        osc.start(tt);
        osc.stop(tt + dur + 0.05);
      });
    };
    const kick = (t: number) => {
      const osc = new OscillatorNode(ctx, { type: 'sine', frequency: 120 });
      const g = new GainNode(ctx, { gain: 0 });
      osc.frequency.setValueAtTime(120, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.18);
      g.gain.setValueAtTime(0.5, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      osc.connect(g).connect(bus);
      osc.start(t);
      osc.stop(t + 0.4);
    };
    const hit = (t: number, freq: number, dur: number, vol: number) => {
      const src = this.noiseSource('white');
      const f = new BiquadFilterNode(ctx, { type: freq > 4000 ? 'highpass' : 'bandpass', frequency: freq, Q: 0.8 });
      const g = new GainNode(ctx, { gain: 0 });
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f).connect(g).connect(bus);
      src.start(t, Math.random() * 6);
      src.stop(t + dur + 0.02);
    };

    // look-ahead scheduler, 8th-note grid with a lazy swing
    const timer = setInterval(() => {
      while (next < ctx.currentTime + 0.3) {
        const eighth = step % 8;
        const bar = Math.floor(step / 8) % chords.length;
        const swing = eighth % 2 === 1 ? beat * 0.08 : 0;
        const t = next + swing;
        if (eighth === 0) keys(chords[bar], t, beat * 4);
        if (eighth === 5) keys(chords[bar].slice(2), t, beat * 1.2);
        if (eighth === 0 || eighth === 3) kick(t);
        if (eighth === 4) hit(t, 1800, 0.18, 0.18);
        hit(t, 8000, 0.04, eighth % 2 ? 0.03 : 0.05);
        next += beat / 2;
        step++;
      }
    }, 50);

    return () => {
      clearInterval(timer);
      try { crackle.stop(); } catch { /* noop */ }
      setTimeout(() => bus.disconnect(), 1200);
    };
  }
}
