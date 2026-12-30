'use client';

import type { AudioFormat } from './emk-types';
import type { InspectedAudio, InspectedCover } from './media-inspector';

const DB_NAME = 'emk_media_vault_v1';
const DB_VERSION = 1;
const TRACKS_STORE = 'tracks';
const COVERS_STORE = 'covers';

interface StoredTrackRecord {
  trackId: string;
  blob: Blob;
  fileName: string;
  fileSizeBytes: number;
  audioFormat: AudioFormat;
  durationSec: number;
  sampleRateHz: number;
  bitDepth: number;
  channels: number;
  waveformPeaks: number[];
  dspCompliant: boolean;
  validationMessage: string;
  savedAt: number;
}

interface StoredCoverRecord {
  releaseId: string;
  blob: Blob;
  fileName: string;
  fileSizeBytes: number;
  width: number;
  height: number;
  isSquare: boolean;
  compliance: InspectedCover['compliance'];
  validationMessage: string;
  savedAt: number;
}

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(TRACKS_STORE)) {
          db.createObjectStore(TRACKS_STORE, { keyPath: 'trackId' });
        }
        if (!db.objectStoreNames.contains(COVERS_STORE)) {
          db.createObjectStore(COVERS_STORE, { keyPath: 'releaseId' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveTrackAudioToVault(
  trackId: string,
  file: Blob,
  meta: InspectedAudio
): Promise<boolean> {
  const db = await openVaultDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(TRACKS_STORE, 'readwrite');
      const store = tx.objectStore(TRACKS_STORE);
      const record: StoredTrackRecord = {
        trackId,
        blob: file,
        fileName: meta.fileName,
        fileSizeBytes: meta.fileSizeBytes,
        audioFormat: meta.audioFormat,
        durationSec: meta.durationSec,
        sampleRateHz: meta.sampleRateHz,
        bitDepth: meta.bitDepth,
        channels: meta.channels,
        waveformPeaks: meta.waveformPeaks,
        dspCompliant: meta.dspCompliant,
        validationMessage: meta.validationMessage,
        savedAt: Date.now(),
      };
      store.put(record);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function saveReleaseCoverToVault(
  releaseId: string,
  file: Blob,
  meta: InspectedCover
): Promise<boolean> {
  const db = await openVaultDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(COVERS_STORE, 'readwrite');
      const store = tx.objectStore(COVERS_STORE);
      const record: StoredCoverRecord = {
        releaseId,
        blob: file,
        fileName: meta.fileName,
        fileSizeBytes: meta.fileSizeBytes,
        width: meta.width,
        height: meta.height,
        isSquare: meta.isSquare,
        compliance: meta.compliance,
        validationMessage: meta.validationMessage,
        savedAt: Date.now(),
      };
      store.put(record);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function loadAllSavedTrackAudio(): Promise<
  Record<string, InspectedAudio>
> {
  const db = await openVaultDb();
  if (!db) return {};
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(TRACKS_STORE, 'readonly');
      const store = tx.objectStore(TRACKS_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const records = (req.result || []) as StoredTrackRecord[];
        const map: Record<string, InspectedAudio> = {};
        for (const rec of records) {
          if (!rec.blob || !rec.trackId) continue;
          map[rec.trackId] = {
            fileName: rec.fileName,
            fileSizeBytes: rec.fileSizeBytes,
            audioFormat: rec.audioFormat,
            durationSec: rec.durationSec,
            sampleRateHz: rec.sampleRateHz,
            bitDepth: rec.bitDepth,
            channels: rec.channels,
            objectUrl: URL.createObjectURL(rec.blob),
            waveformPeaks: rec.waveformPeaks,
            dspCompliant: rec.dspCompliant,
            validationMessage: rec.validationMessage,
          };
        }
        db.close();
        resolve(map);
      };
      req.onerror = () => {
        db.close();
        resolve({});
      };
    } catch {
      db.close();
      resolve({});
    }
  });
}

export async function loadAllSavedReleaseCovers(): Promise<
  Record<string, InspectedCover>
> {
  const db = await openVaultDb();
  if (!db) return {};
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(COVERS_STORE, 'readonly');
      const store = tx.objectStore(COVERS_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const records = (req.result || []) as StoredCoverRecord[];
        const map: Record<string, InspectedCover> = {};
        for (const rec of records) {
          if (!rec.blob || !rec.releaseId) continue;
          map[rec.releaseId] = {
            fileName: rec.fileName,
            fileSizeBytes: rec.fileSizeBytes,
            width: rec.width,
            height: rec.height,
            isSquare: rec.isSquare,
            objectUrl: URL.createObjectURL(rec.blob),
            compliance: rec.compliance,
            validationMessage: rec.validationMessage,
          };
        }
        db.close();
        resolve(map);
      };
      req.onerror = () => {
        db.close();
        resolve({});
      };
    } catch {
      db.close();
      resolve({});
    }
  });
}
