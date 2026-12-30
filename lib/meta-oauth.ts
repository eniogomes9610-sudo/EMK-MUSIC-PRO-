import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export const META_GRAPH_VERSION = 'v21.0';
export const META_GRAPH_BASE = `https://graph.facebook.com/${META_GRAPH_VERSION}`;
export const META_AUTHORIZE_URL = `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth`;
export const META_SCOPES = [
  'public_profile',
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_posts',
  'instagram_basic',
  'instagram_content_publish',
].join(',');

export interface MetaInstagramAccount {
  id: string;
  username: string;
  name?: string;
}

export interface MetaPageRecord {
  id: string;
  name: string;
  accessToken: string;
  instagramAccount?: MetaInstagramAccount;
}

export interface MetaSessionEntry {
  userAccessToken: string;
  userId: string;
  userName: string;
  pages: MetaPageRecord[];
  connectedAt: string;
  expiresAt: number;
}

export interface PublicMetaPage {
  id: string;
  name: string;
  instagramAccount?: MetaInstagramAccount;
}

export interface PublicMetaStatus {
  configured: boolean;
  connected: boolean;
  appUrl: string;
  callbackUrl: string;
  userName?: string;
  connectedAt?: string;
  pages: PublicMetaPage[];
}

interface PendingStateEntry {
  nonceHash: string;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __emkMetaPendingStates?: Map<string, PendingStateEntry>;
  __emkMetaSessions?: Map<string, MetaSessionEntry>;
};

const pendingStates = (globalStore.__emkMetaPendingStates ??= new Map());
const sessions = (globalStore.__emkMetaSessions ??= new Map());

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    return 'http://localhost:3000';
  }
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  return Boolean(originHeader && originHeader === getExpectedOrigin());
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

export function isMetaConfigured(): boolean {
  return Boolean(process.env['META_APP_ID'] && process.env['META_APP_SECRET']);
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): boolean {
  if (!incomingState || !cookieNonce) return false;
  const entry = pendingStates.get(incomingState);
  if (!entry) return false;
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return false;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  return (
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf)
  );
}

export function saveMetaSession(
  sessionId: string,
  data: Omit<MetaSessionEntry, 'expiresAt'>
): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, {
    ...data,
    expiresAt: now + SESSION_TTL_MS,
  });
}

export function getMetaSession(sessionId: string | undefined): MetaSessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteMetaSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

/**
 * Strips all access tokens before sending session details to the browser.
 */
export function toPublicMetaStatus(session: MetaSessionEntry | null): PublicMetaStatus {
  const base = {
    configured: isMetaConfigured(),
    appUrl: getAppUrl(),
    callbackUrl: getRedirectUri('/auth/callback'),
  };
  if (!session) {
    return {
      ...base,
      connected: false,
      pages: [],
    };
  }
  return {
    ...base,
    connected: true,
    userName: session.userName,
    connectedAt: session.connectedAt,
    pages: session.pages.map((p) => ({
      id: p.id,
      name: p.name,
      instagramAccount: p.instagramAccount
        ? {
            id: p.instagramAccount.id,
            username: p.instagramAccount.username,
            name: p.instagramAccount.name,
          }
        : undefined,
    })),
  };
}

interface GraphAccountItem {
  id?: string;
  name?: string;
  access_token?: string;
  instagram_business_account?: {
    id?: string;
    username?: string;
    name?: string;
  };
}

export async function fetchMetaPagesForUser(
  userAccessToken: string
): Promise<MetaPageRecord[]> {
  const fields = 'id,name,access_token,instagram_business_account{id,username,name}';
  const resp = await fetch(
    `${META_GRAPH_BASE}/me/accounts?fields=${encodeURIComponent(fields)}&limit=25`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${userAccessToken}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
    }
  );
  if (!resp.ok) return [];
  const json = (await resp.json()) as { data?: GraphAccountItem[] };
  if (!Array.isArray(json.data)) return [];

  const pages: MetaPageRecord[] = [];
  for (const item of json.data) {
    if (!item.id || !item.name || !item.access_token) continue;
    const ig = item.instagram_business_account;
    pages.push({
      id: String(item.id),
      name: String(item.name),
      accessToken: String(item.access_token),
      instagramAccount:
        ig?.id && ig?.username
          ? {
              id: String(ig.id),
              username: String(ig.username),
              name: ig.name ? String(ig.name) : undefined,
            }
          : undefined,
    });
  }
  return pages;
}

export function validateShareUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : {
        type: 'OAUTH_AUTH_ERROR',
        error: errorMessage || 'Falha na autenticação com o Meta',
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Conta Instagram & Facebook ligada com sucesso. Esta janela vai fechar automaticamente.'
    : 'Não foi possível concluir a ligação com o Meta. Podes fechar esta janela e tentar novamente.';

  return `<!doctype html>
<html lang="pt">
  <head>
    <meta charset="utf-8" />
    <title>EMK MUSIC PRO — Ligação Meta</title>
    <style>
      body { font-family: system-ui, sans-serif; background: #09090b; color: #f4f4f5; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
      p { max-width: 420px; font-size: 14px; line-height: 1.6; color: #d4d4d8; }
    </style>
  </head>
  <body>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
