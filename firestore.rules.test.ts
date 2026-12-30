/**
 * Phase 0 TDD Security Test Specification for EMK Music Global Firestore Rules.
 * Verifies that all 12 "Dirty Dozen" adversarial payloads are rejected with PERMISSION_DENIED.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  actor: { uid: string; email: string; emailVerified: boolean; isAdmin?: boolean };
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const dirtyDozenPayloads: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Self-Assigned Admin Escalation on Profile Create',
    collectionPath: 'profiles/user_attacker',
    operation: 'create',
    actor: { uid: 'user_attacker', email: 'attacker@example.com', emailVerified: true },
    payload: {
      uid: 'user_attacker',
      email: 'attacker@example.com',
      displayName: 'Attacker',
      accountType: 'artist',
      role: 'admin',
      country: 'AO',
      verificationStatus: 'verified',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Shadow Field Injection on Profile Update',
    collectionPath: 'profiles/user_artist',
    operation: 'update',
    actor: { uid: 'user_artist', email: 'artist@example.com', emailVerified: true },
    payload: { displayName: 'Legit Name', creditBalance: 999999, isVerified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-Tenant PII Read on Profile',
    collectionPath: 'profiles/user_victim',
    operation: 'get',
    actor: { uid: 'user_other', email: 'other@example.com', emailVerified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unscoped Collection List Scraping on Royalty Ledger',
    collectionPath: 'royalty_ledger',
    operation: 'list',
    actor: { uid: 'user_artist', email: 'artist@example.com', emailVerified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Immutable Royalty Ledger Tampering (Update)',
    collectionPath: 'royalty_ledger/entry_001',
    operation: 'update',
    actor: { uid: 'user_artist', email: 'artist@example.com', emailVerified: true },
    payload: { amountUsd: 50000 },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Immutable Audit Log Erasure (Delete by Admin)',
    collectionPath: 'audit_logs/log_001',
    operation: 'delete',
    actor: { uid: 'admin_uid', email: 'eniogomes9610@gmail.com', emailVerified: true, isAdmin: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Orphaned Track Creation Referencing Missing Release',
    collectionPath: 'tracks/track_orphan',
    operation: 'create',
    actor: { uid: 'user_artist', email: 'artist@example.com', emailVerified: true },
    payload: {
      ownerId: 'user_artist',
      releaseId: 'missing_release_999',
      title: 'Ghost Track',
      trackNumber: 1,
      isrc: 'AOEMK2600001',
      durationSec: 210,
      explicit: false,
      audioFileName: 'master.wav',
      audioFormat: 'WAV',
      sampleRateHz: 44100,
      bitDepth: 24,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Cross-Owner Split Hijack on Foreign Release',
    collectionPath: 'royalty_splits/split_hijack',
    operation: 'create',
    actor: { uid: 'user_attacker', email: 'attacker@example.com', emailVerified: true },
    payload: {
      ownerId: 'user_attacker',
      releaseId: 'release_owned_by_victim',
      releaseTitle: 'Victim Album',
      collaboratorName: 'Attacker',
      collaboratorEmail: 'attacker@example.com',
      role: 'producer',
      percentage: 90,
      status: 'accepted',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Royalty Split Percentage Boundary Violation (> 100)',
    collectionPath: 'royalty_splits/split_overflow',
    operation: 'create',
    actor: { uid: 'user_artist', email: 'artist@example.com', emailVerified: true },
    payload: {
      ownerId: 'user_artist',
      releaseId: 'release_owned_by_artist',
      releaseTitle: 'My Single',
      collaboratorName: 'Producer',
      collaboratorEmail: 'prod@example.com',
      role: 'producer',
      percentage: 150,
      status: 'proposed',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Payout Request Without Atomic Ledger Debit (Sync Bypass)',
    collectionPath: 'payout_requests/payout_fake',
    operation: 'create',
    actor: { uid: 'user_artist', email: 'artist@example.com', emailVerified: true },
    payload: {
      ownerId: 'user_artist',
      artistName: 'Artist',
      amountUsd: 500,
      method: 'bank_transfer_iban',
      destinationLabel: 'BAI Angola',
      destinationAccount: 'AO06004000001234567890123',
      status: 'requested',
      ledgerEntryId: 'nonexistent_ledger_id',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Non-Admin Self-Approval of Payout Request',
    collectionPath: 'payout_requests/payout_001',
    operation: 'update',
    actor: { uid: 'user_artist', email: 'artist@example.com', emailVerified: true },
    payload: { status: 'paid' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'ID Poisoning & Unverified Admin Email Spoofing',
    collectionPath: 'artists/invalid$$$id_with_special_chars',
    operation: 'create',
    actor: { uid: 'spoof_uid', email: 'eniogomes9610@gmail.com', emailVerified: false },
    payload: {
      ownerId: 'spoof_uid',
      name: 'Spoofed Artist',
      primaryGenre: 'Afrobeat',
      country: 'AO',
      status: 'active',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
];
