'use client';

import type { AudioFormat } from './emk-types';

export interface InspectedAudio {
  fileName: string;
  fileSizeBytes: number;
  audioFormat: AudioFormat;
  durationSec: number;
  sampleRateHz: number;
  bitDepth: number;
  channels: number;
  objectUrl: string;
  waveformPeaks: number[];
  dspCompliant: boolean;
  validationMessage: string;
}

export interface InspectedCover {
  fileName: string;
  fileSizeBytes: number;
  width: number;
  height: number;
  isSquare: boolean;
  objectUrl: string;
  compliance: 'optimal' | 'acceptable' | 'invalid';
  validationMessage: string;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDuration(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function detectFormatFromName(fileName: string, mimeType = ''): AudioFormat {
  const ext = fileName.split('.').pop()?.toUpperCase();
  if (ext === 'FLAC' || mimeType.includes('flac')) return 'FLAC';
  if (ext === 'MP3' || mimeType.includes('mpeg') || mimeType.includes('mp3')) return 'MP3';
  if (ext === 'WAV' || mimeType.includes('wav')) return 'WAV';
  return 'WAV';
}

function extractWaveformPeaks(buffer: AudioBuffer, bars = 48): number[] {
  const channelData = buffer.getChannelData(0);
  const totalSamples = channelData.length;
  if (totalSamples === 0) return Array.from({ length: bars }, () => 0.25);

  const blockSize = Math.max(1, Math.floor(totalSamples / bars));
  const raw: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < bars; i++) {
    const start = i * blockSize;
    const end = Math.min(totalSamples, start + blockSize);
    const step = Math.max(1, Math.floor((end - start) / 120));
    let peak = 0;
    for (let j = start; j < end; j += step) {
      const amp = Math.abs(channelData[j]);
      if (amp > peak) peak = amp;
    }
    raw.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  return raw.map((val) =>
    Math.max(0.12, Math.min(1, Number((val / maxPeak).toFixed(3))))
  );
}

function fallbackAudioDuration(objectUrl: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio();
    audio.preload = 'metadata';
    const done = (val: number) => {
      audio.src = '';
      resolve(val);
    };
    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0;
      done(dur);
    };
    audio.onerror = () => done(0);
    audio.src = objectUrl;
  });
}

export async function inspectAudioFile(file: File): Promise<InspectedAudio> {
  const objectUrl = URL.createObjectURL(file);
  const audioFormat = detectFormatFromName(file.name, file.type);
  let durationSec = 0;
  let sampleRateHz = audioFormat === 'MP3' ? 44100 : 48000;
  let channels = 2;
  const bitDepth = audioFormat === 'MP3' ? 16 : 24;
  let waveformPeaks: number[] = Array.from({ length: 48 }, (_, i) =>
    Number((0.25 + 0.55 * Math.abs(Math.sin(i * 0.42))).toFixed(3))
  );

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (AudioCtx && file.size <= 80 * 1024 * 1024) {
      const arrayBuf = await file.arrayBuffer();
      const ctx = new AudioCtx();
      try {
        const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
        durationSec = Math.round(decoded.duration);
        sampleRateHz = decoded.sampleRate || sampleRateHz;
        channels = decoded.numberOfChannels || 2;
        waveformPeaks = extractWaveformPeaks(decoded, 48);
      } finally {
        await ctx.close().catch(() => {});
      }
    } else {
      durationSec = await fallbackAudioDuration(objectUrl);
    }
  } catch {
    durationSec = await fallbackAudioDuration(objectUrl);
  }

  const isSupportedFormat =
    audioFormat === 'WAV' || audioFormat === 'FLAC' || audioFormat === 'MP3';
  const hasMinDuration = durationSec >= 10;
  const hasMinRate = sampleRateHz >= 22050;
  const dspCompliant = isSupportedFormat && hasMinRate && hasMinDuration;

  let validationMessage =
    audioFormat === 'MP3'
      ? `Áudio MP3 pronto para envio (${(sampleRateHz / 1000).toFixed(1)}kHz · ${channels === 1 ? 'Mono' : 'Estéreo'})`
      : `Master pronto para envio (${audioFormat} · ${(sampleRateHz / 1000).toFixed(1)}kHz · ${channels === 1 ? 'Mono' : 'Estéreo'})`;

  if (!isSupportedFormat) {
    validationMessage =
      'Formato não suportado — utiliza WAV, FLAC ou MP3.';
  } else if (!hasMinRate) {
    validationMessage = `Taxa de amostragem ${(sampleRateHz / 1000).toFixed(1)}kHz abaixo do mínimo permitido (22.05kHz).`;
  } else if (!hasMinDuration) {
    validationMessage =
      'Duração inferior a 10 segundos (ou áudio não descodificado — confirma a duração manualmente).';
  }

  return {
    fileName: file.name,
    fileSizeBytes: file.size,
    audioFormat,
    durationSec: Math.max(10, durationSec || 10),
    sampleRateHz: Math.max(22050, Math.min(192000, Math.round(sampleRateHz))),
    bitDepth,
    channels,
    objectUrl,
    waveformPeaks,
    dspCompliant,
    validationMessage,
  };
}

export function inspectCoverImage(file: File): Promise<InspectedCover> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      const width = img.naturalWidth;
      const height = img.naturalHeight;
      const isSquare = width > 0 && width === height;

      let compliance: InspectedCover['compliance'] = 'invalid';
      let validationMessage = '';

      if (!isSquare) {
        compliance = 'invalid';
        validationMessage = `Proporção inválida (${width}×${height}px) — as DSPs exigem capa quadrada 1:1.`;
      } else if (width >= 3000) {
        compliance = 'optimal';
        validationMessage = `Capa aprovada (${width}×${height}px · 1:1 · Padrão DSP Oficial).`;
      } else if (width >= 1400) {
        compliance = 'acceptable';
        validationMessage = `Capa aceite (${width}×${height}px · 1:1) — recomendado 3000×3000px.`;
      } else {
        compliance = 'invalid';
        validationMessage = `Resolução baixa (${width}×${height}px) — mínimo aceite pelas DSPs é 1400×1400px (ideal 3000×3000px).`;
      }

      resolve({
        fileName: file.name,
        fileSizeBytes: file.size,
        width,
        height,
        isSquare,
        objectUrl,
        compliance,
        validationMessage,
      });
    };
    img.onerror = () => {
      resolve({
        fileName: file.name,
        fileSizeBytes: file.size,
        width: 0,
        height: 0,
        isSquare: false,
        objectUrl,
        compliance: 'invalid',
        validationMessage: 'Não foi possível ler as dimensões desta imagem.',
      });
    };
    img.src = objectUrl;
  });
}
