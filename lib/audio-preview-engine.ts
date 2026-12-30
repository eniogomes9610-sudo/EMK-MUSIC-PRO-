/**
 * Deterministic studio-grade PCM WAV preview synthesizer used ONLY as a fallback
 * when a published song does not have its raw local MP3/WAV/FLAC file stored in
 * the current visitor's browser IndexedDB vault.
 *
 * Uploaded MP3/WAV/FLAC masters from the artist always take priority.
 */

const cachedPreviewUrls = new Map<string, string>();

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

const CHORD_PROGRESSIONS: number[][][] = [
  // Afro-House / Kizomba minor lush progression
  [
    [220.0, 261.63, 329.63, 392.0],
    [174.61, 220.0, 261.63, 329.63],
    [196.0, 246.94, 293.66, 392.0],
    [164.81, 196.0, 246.94, 329.63],
  ],
  // Amapiano / R&B warm chill progression
  [
    [196.0, 233.08, 293.66, 349.23],
    [155.56, 196.0, 233.08, 293.66],
    [174.61, 220.0, 261.63, 349.23],
    [146.83, 174.61, 220.0, 293.66],
  ],
  // Pop / Gospel bright progression
  [
    [261.63, 329.63, 392.0, 493.88],
    [220.0, 261.63, 329.63, 392.0],
    [174.61, 220.0, 261.63, 349.23],
    [196.0, 246.94, 293.66, 392.0],
  ],
];

function writeString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i += 1) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

export function getOrCreateStudioStreamUrl(params: {
  trackId: string;
  genre?: string;
  durationSec?: number;
}): { objectUrl: string; durationSec: number; waveformPeaks: number[] } {
  const key = `${params.trackId}:${params.genre || 'emk'}`;
  const seed = hashSeed(key);
  const clipDurationSec = Math.max(24, Math.min(36, Math.round(params.durationSec || 30)));

  const waveformPeaks: number[] = Array.from({ length: 48 }, (_, idx) => {
    const wave =
      Math.sin((idx + (seed % 11)) * 0.48) * 28 +
      Math.cos((idx + (seed % 7)) * 0.95) * 16 +
      54;
    return Math.max(18, Math.min(96, Math.round(wave)));
  });

  const existing = cachedPreviewUrls.get(key);
  if (existing) {
    return { objectUrl: existing, durationSec: clipDurationSec, waveformPeaks };
  }

  const sampleRate = 22050;
  const totalSamples = sampleRate * clipDurationSec;
  const buffer = new ArrayBuffer(44 + totalSamples * 2);
  const view = new DataView(buffer);

  // RIFF WAV header (16-bit mono PCM)
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + totalSamples * 2, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, totalSamples * 2, true);

  const prog = CHORD_PROGRESSIONS[seed % CHORD_PROGRESSIONS.length];
  const bpm = 104 + (seed % 20);
  const beatSec = 60 / bpm;
  const barSec = beatSec * 4;

  let offset = 44;
  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / sampleRate;
    const barIdx = Math.floor(t / barSec) % prog.length;
    const chord = prog[barIdx];
    const beatPos = (t % beatSec) / beatSec;
    const stepPos = (t % (beatSec / 2)) / (beatSec / 2);

    // Smooth electric-piano chord pad
    let pad = 0;
    for (let c = 0; c < chord.length; c += 1) {
      const freq = chord[c];
      pad += Math.sin(2 * Math.PI * freq * t) * (c === 0 ? 0.22 : 0.14);
    }
    const padEnv = 0.65 + 0.35 * Math.sin(Math.PI * ((t % barSec) / barSec));

    // Warm deep sub bass following chord root
    const bassFreq = chord[0] * 0.5;
    const bassEnv = Math.exp(-beatPos * 3.2);
    const bass = Math.sin(2 * Math.PI * bassFreq * t) * 0.34 * bassEnv;

    // Gentle Afrobeat/House soft kick pulse
    const kickFreq = 115 * Math.exp(-beatPos * 16) + 46;
    const kick =
      Math.sin(2 * Math.PI * kickFreq * beatPos * beatSec) *
      Math.exp(-beatPos * 9) *
      0.32;

    // Subtle melodic pluck arpeggio
    const arpIdx = Math.floor(t / (beatSec / 2)) % chord.length;
    const arpFreq = chord[arpIdx] * 2;
    const arpEnv = Math.exp(-stepPos * 7.5);
    const arp = Math.sin(2 * Math.PI * arpFreq * t) * 0.11 * arpEnv;

    // Smooth fade-in and fade-out
    const fadeIn = Math.min(1, t / 0.8);
    const fadeOut = Math.min(1, (clipDurationSec - t) / 1.4);
    const master = (pad * padEnv * 0.45 + bass + kick + arp) * fadeIn * fadeOut;

    const clamped = Math.max(-0.92, Math.min(0.92, master));
    view.setInt16(offset, Math.round(clamped * 32767), true);
    offset += 2;
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  const objectUrl = URL.createObjectURL(blob);
  cachedPreviewUrls.set(key, objectUrl);

  return { objectUrl, durationSec: clipDurationSec, waveformPeaks };
}
