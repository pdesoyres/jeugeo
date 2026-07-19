// Synthesized sound (Web Audio): the countdown beeps and the win fanfare.
// Created lazily on first use so the AudioContext starts after a user gesture.
let audioCtx: AudioContext | null = null;

function ac(): AudioContext {
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!audioCtx) audioCtx = new Ctor();
  if (audioCtx.state === "suspended") void audioCtx.resume();
  return audioCtx;
}

function tone(freq: number, t0: number, dur: number, type: OscillatorType, gain: number): void {
  const c = ac(),
    o = c.createOscillator(),
    g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  o.connect(g);
  g.connect(c.destination);
  const t = c.currentTime + t0;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.start(t);
  o.stop(t + dur + 0.05);
}

export function playBeep(go: boolean): void {
  try {
    tone(go ? 880 : 523.25, 0, go ? 0.4 : 0.15, "triangle", go ? 0.16 : 0.12);
  } catch {
    // audio unavailable
  }
}

export function playFanfare(big: boolean): void {
  try {
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C E G C
    notes.forEach((f, i) => tone(f, i * 0.09, 0.42, "triangle", 0.18));
    if (big) {
      tone(1318.5, notes.length * 0.09, 0.6, "triangle", 0.16); // high E to finish
      for (let i = 0; i < 7; i++)
        tone(1568 + Math.random() * 500, 0.45 + i * 0.07, 0.22, "sine", 0.09); // sparkles
    }
  } catch {
    // audio unavailable
  }
}
