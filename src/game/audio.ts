import type { WeaponCategory } from '../shared/catalog.ts';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private sfxVolume = 0.7;
  private musicVolume = 0.35;
  private musicInterval: number | null = null;
  private musicStep = 0;
  private musicPlaying = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const sr = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sr * 1.0, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  public setVolumes(sfx: number, music: number) {
    this.sfxVolume = Math.max(0, Math.min(1, sfx));
    this.musicVolume = Math.max(0, Math.min(1, music));
    if (this.musicVolume <= 0.01 && this.musicPlaying) {
      this.stopMusic();
    }
  }

  public startMenuMusic() {
    if (this.musicPlaying || this.musicVolume <= 0.01) return;
    this.musicPlaying = true;
    const bassNotes = [55, 55, 65.4, 55, 49, 49, 61.7, 55];
    this.musicInterval = window.setInterval(() => {
      if (!this.musicPlaying || this.musicVolume <= 0.01) return;
      const ctx = this.ctx;
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const step = this.musicStep++ % bassNotes.length;

      // Subtle tactical bass pulse
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(bassNotes[step], now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(280, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.09 * this.musicVolume, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.38);

      // Soft percussion tick every 2nd beat
      if (step % 2 === 0 && this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(3200, now);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.028 * this.musicVolume, now);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
        src.connect(hp).connect(ng).connect(ctx.destination);
        src.start(now);
        src.stop(now + 0.07);
      }
    }, 420);
  }

  public stopMusic() {
    this.musicPlaying = false;
    if (this.musicInterval !== null) {
      clearInterval(this.musicInterval);
      this.musicInterval = null;
    }
  }

  public playUiClick() {
    const ctx = this.ensureContext();
    if (!ctx || this.sfxVolume <= 0.01) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);
    g.gain.setValueAtTime(0.08 * this.sfxVolume, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playShot(category: WeaponCategory, distanceFactor = 1) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || this.sfxVolume <= 0.01) return;
    const now = ctx.currentTime;
    const vol = this.sfxVolume * Math.max(0.15, Math.min(1, distanceFactor));

    const dur =
      category === 'sniper' ? 0.34 : category === 'shotgun' ? 0.26 : category === 'lmg' ? 0.14 : category === 'smg' ? 0.07 : 0.11;
    const pitch =
      category === 'sniper' ? 110 : category === 'shotgun' ? 85 : category === 'lmg' ? 140 : category === 'smg' ? 260 : category === 'pistol' ? 300 : 190;

    // Noise burst (gunpowder crack)
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(category === 'sniper' ? 700 : category === 'shotgun' ? 500 : 1200, now);
    bp.Q.setValueAtTime(0.8, now);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.28 * vol, now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    n.connect(bp).connect(ng).connect(ctx.destination);
    n.start(now);
    n.stop(now + dur + 0.02);

    // Low punch body
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + dur * 0.85);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.26 * vol, now);
    og.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.9);
    osc.connect(og).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur);
  }

  public playReload() {
    const ctx = this.ensureContext();
    if (!ctx || this.sfxVolume <= 0.01) return;
    const now = ctx.currentTime;
    [0, 0.24].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(idx === 0 ? 520 : 880, now + offset);
      osc.frequency.exponentialRampToValueAtTime(idx === 0 ? 280 : 620, now + offset + 0.05);
      g.gain.setValueAtTime(0.07 * this.sfxVolume, now + offset);
      g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.06);
      osc.connect(g).connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.07);
    });
  }

  public playHit(killed = false) {
    const ctx = this.ensureContext();
    if (!ctx || this.sfxVolume <= 0.01) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = killed ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(killed ? 980 : 1400, now);
    if (killed) osc.frequency.exponentialRampToValueAtTime(1480, now + 0.14);
    g.gain.setValueAtTime((killed ? 0.16 : 0.1) * this.sfxVolume, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (killed ? 0.2 : 0.05));
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (killed ? 0.22 : 0.06));
  }

  public playExplosion() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || this.sfxVolume <= 0.01) return;
    const now = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(600, now);
    lp.frequency.exponentialRampToValueAtTime(90, now + 0.75);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.42 * this.sfxVolume, now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
    n.connect(lp).connect(ng).connect(ctx.destination);
    n.start(now);
    n.stop(now + 0.9);
  }

  public playFootstep() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || this.sfxVolume <= 0.01) return;
    const now = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(320, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.045 * this.sfxVolume, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    n.connect(lp).connect(g).connect(ctx.destination);
    n.start(now);
    n.stop(now + 0.06);
  }

  public playAbility(pitch = 1) {
    const ctx = this.ensureContext();
    if (!ctx || this.sfxVolume <= 0.01) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(840 * pitch, now + 0.25);
    g.gain.setValueAtTime(0.14 * this.sfxVolume, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  public playMatchResult(victory: boolean) {
    const ctx = this.ensureContext();
    if (!ctx || this.sfxVolume <= 0.01) return;
    const now = ctx.currentTime;
    const notes = victory ? [392, 523.25, 659.25, 783.99] : [293.66, 261.63, 220, 174.61];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = victory ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      g.gain.setValueAtTime(0.12 * this.sfxVolume, now + i * 0.14);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.14 + 0.32);
      osc.connect(g).connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.34);
    });
  }
}

export const soundEngine = new SoundEngine();
