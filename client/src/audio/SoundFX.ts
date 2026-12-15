export type SoundCue =
  | "place_wood"
  | "place_heavy"
  | "rotate"
  | "synergy"
  | "warning"
  | "gong_depart";

export interface SoundFXHooks {
  vibrate?: (type: "light" | "medium" | "heavy") => void;
}

const CUE_VIBRATE: Record<SoundCue, "light" | "medium" | "heavy"> = {
  place_wood: "light",
  place_heavy: "heavy",
  rotate: "light",
  synergy: "medium",
  warning: "medium",
  gong_depart: "heavy",
};

export class SoundFX {
  muted = false;
  private readonly vibrateHook: (type: "light" | "medium" | "heavy") => void;
  private audioCtx: any = null;

  constructor(hooks: SoundFXHooks = {}) {
    this.vibrateHook = hooks.vibrate ?? ((type) => this.defaultVibrate(type));
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  play(cue: SoundCue): void {
    if (this.muted) return;
    this.vibrateHook(CUE_VIBRATE[cue]);
    this.playProceduralTone(cue);
  }

  private defaultVibrate(type: "light" | "medium" | "heavy"): void {
    const g = globalThis as any;
    if (typeof g.wx !== "undefined" && typeof g.wx.vibrateShort === "function") {
      try {
        g.wx.vibrateShort({ type });
      } catch {
        // ignore unsupported device vibrate errors
      }
    }
  }

  private getAudioContext(): any {
    if (this.audioCtx) return this.audioCtx;
    const g = globalThis as any;
    if (typeof g.wx !== "undefined" && typeof g.wx.createWebAudioContext === "function") {
      try {
        this.audioCtx = g.wx.createWebAudioContext();
        return this.audioCtx;
      } catch {
        // fallback below
      }
    }
    const Ctor = g.AudioContext || g.webkitAudioContext;
    if (!Ctor) return null;
    try {
      this.audioCtx = new Ctor();
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  private playProceduralTone(cue: SoundCue): void {
    const ctx = this.getAudioContext();
    if (!ctx) return;
    try {
      if (ctx.state === "suspended" && typeof ctx.resume === "function") {
        void ctx.resume();
      }
      const now = ctx.currentTime;
      const emit = (freq: number, dur: number, type: string, gainPeak: number, delay = 0) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now + delay);
        gain.gain.setValueAtTime(0.001, now + delay);
        gain.gain.exponentialRampToValueAtTime(gainPeak, now + delay + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + dur + 0.02);
      };

      switch (cue) {
        case "place_wood":
          emit(190, 0.09, "triangle", 0.14);
          break;
        case "place_heavy":
          emit(110, 0.16, "sine", 0.22);
          emit(82, 0.18, "triangle", 0.14, 0.02);
          break;
        case "rotate":
          emit(420, 0.05, "sine", 0.08);
          break;
        case "synergy":
          // Pentatonic chime (Gong-Zhi bell chord)
          emit(523.25, 0.22, "sine", 0.14, 0);
          emit(783.99, 0.30, "sine", 0.16, 0.08);
          break;
        case "warning":
          emit(240, 0.14, "sawtooth", 0.09, 0);
          emit(185, 0.16, "sawtooth", 0.09, 0.12);
          break;
        case "gong_depart":
          // Deep Qin bronze gong resonance
          emit(196, 0.65, "triangle", 0.24, 0);
          emit(293.66, 0.55, "sine", 0.16, 0.03);
          emit(587.33, 0.45, "sine", 0.08, 0.06);
          break;
      }
    } catch {
      // ignore audio autoplay restrictions
    }
  }
}
