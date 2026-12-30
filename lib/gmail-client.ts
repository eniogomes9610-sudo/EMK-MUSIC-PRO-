'use client';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

export class GmailAuthExpiredError extends Error {
  constructor(message = 'Sessão do Gmail expirada. Reconecta a tua conta Google.') {
    super(message);
    this.name = 'GmailAuthExpiredError';
  }
}

export interface GmailProfile {
  emailAddress: string;
  messagesTotal: number;
  threadsTotal: number;
  historyId: string;
}

export interface GmailLabel {
  id: string;
  name: string;
  type?: 'system' | 'user';
  messagesTotal?: number;
  messagesUnread?: number;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  labelIds: string[];
  snippet: string;
  from: string;
  to: string;
  cc: string;
  subject: string;
  date: string;
  internalDateMs: number;
  isUnread: boolean;
  isStarred: boolean;
  messageIdHeader: string;
}

export interface GmailAttachmentMeta {
  filename: string;
  mimeType: string;
  size: number;
}

export interface GmailMessageDetail extends GmailMessageSummary {
  bodyText: string;
  attachments: GmailAttachmentMeta[];
}

export interface ListMessagesResult {
  messages: GmailMessageSummary[];
  nextPageToken?: string;
  resultSizeEstimate: number;
}

interface RawGmailHeader {
  name?: string;
  value?: string;
}

interface RawGmailPart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: RawGmailHeader[];
  body?: {
    size?: number;
    data?: string;
    attachmentId?: string;
  };
  parts?: RawGmailPart[];
}

interface RawGmailMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: RawGmailPart;
}

async function gmailFetch<T>(
  accessToken: string,
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${GMAIL_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });

  if (res.status === 401) {
    throw new GmailAuthExpiredError();
  }

  if (!res.ok) {
    let detail = `Erro Gmail API (${res.status})`;
    try {
      const payload = (await res.json()) as {
        error?: { message?: string; status?: string };
      };
      if (payload?.error?.message) {
        detail = payload.error.message;
      }
      if (
        res.status === 403 &&
        detail.toLowerCase().includes('insufficient authentication scopes')
      ) {
        throw new GmailAuthExpiredError(
          'Permissões do Gmail insuficientes. Autoriza novamente a tua conta Google.'
        );
      }
    } catch (e) {
      if (e instanceof GmailAuthExpiredError) throw e;
    }
    throw new Error(detail);
  }

  if (res.status === 204) {
    return {} as T;
  }

  return (await res.json()) as T;
}

function getHeader(headers: RawGmailHeader[] | undefined, name: string): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  const found = headers.find((h) => h.name?.toLowerCase() === target);
  return found?.value?.trim() || '';
}

function decodeBase64UrlUtf8(input: string): string {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLength);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

function encodeUtf8Base64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeMimeHeaderUtf8(value: string): string {
  if (/^[\x20-\x7E]*$/.test(value)) {
    return value;
  }
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

function stripHtmlToPlainText(html: string): string {
  if (typeof window !== 'undefined' && typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style, noscript').forEach((el) => el.remove());
    const text = doc.body?.textContent || '';
    return text.replace(/\n{3,}/g, '\n\n').trim();
  }
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function decodeHtmlEntities(text: string): string {
  if (!text) return '';
  if (typeof window !== 'undefined' && typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(text, 'text/html');
    return doc.documentElement.textContent || text;
  }
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function extractBodyAndAttachments(payload?: RawGmailPart): {
  bodyText: string;
  attachments: GmailAttachmentMeta[];
} {
  let plainText = '';
  let htmlFallback = '';
  const attachments: GmailAttachmentMeta[] = [];

  const walk = (part?: RawGmailPart) => {
    if (!part) return;
    if (part.filename && part.filename.trim().length > 0) {
      attachments.push({
        filename: part.filename,
        mimeType: part.mimeType || 'application/octet-stream',
        size: part.body?.size || 0,
      });
    }
    if (part.mimeType === 'text/plain' && part.body?.data && !plainText) {
      plainText = decodeBase64UrlUtf8(part.body.data);
    } else if (part.mimeType === 'text/html' && part.body?.data && !htmlFallback) {
      htmlFallback = decodeBase64UrlUtf8(part.body.data);
    }
    if (part.parts && part.parts.length > 0) {
      for (const child of part.parts) {
        walk(child);
      }
    }
  };

  walk(payload);

  if (!plainText && payload?.body?.data) {
    const raw = decodeBase64UrlUtf8(payload.body.data);
    if (payload.mimeType === 'text/html') {
      htmlFallback = raw;
    } else {
      plainText = raw;
    }
  }

  const finalBody = plainText.trim() || stripHtmlToPlainText(htmlFallback);
  return {
    bodyText: finalBody,
    attachments,
  };
}

function parseSummary(raw: RawGmailMessage): GmailMessageSummary {
  const headers = raw.payload?.headers;
  const labels = raw.labelIds || [];
  return {
    id: raw.id,
    threadId: raw.threadId,
    labelIds: labels,
    snippet: decodeHtmlEntities(raw.snippet || ''),
    from: getHeader(headers, 'From') || '(Remetente desconhecido)',
    to: getHeader(headers, 'To'),
    cc: getHeader(headers, 'Cc'),
    subject: getHeader(headers, 'Subject') || '(Sem assunto)',
    date: getHeader(headers, 'Date'),
    internalDateMs: Number(raw.internalDate || 0),
    isUnread: labels.includes('UNREAD'),
    isStarred: labels.includes('STARRED'),
    messageIdHeader: getHeader(headers, 'Message-ID'),
  };
}

export async function fetchGmailProfile(accessToken: string): Promise<GmailProfile> {
  return gmailFetch<GmailProfile>(accessToken, '/profile');
}

export async function listGmailLabels(accessToken: string): Promise<GmailLabel[]> {
  const data = await gmailFetch<{ labels?: GmailLabel[] }>(accessToken, '/labels');
  return data.labels || [];
}

export async function listGmailMessages(
  accessToken: string,
  options: {
    labelId?: string;
    query?: string;
    maxResults?: number;
    pageToken?: string;
  } = {}
): Promise<ListMessagesResult> {
  const params = new URLSearchParams();
  params.set('maxResults', String(options.maxResults ?? 20));
  if (options.labelId && options.labelId !== 'ALL') {
    params.set('labelIds', options.labelId);
  }
  if (options.query && options.query.trim()) {
    params.set('q', options.query.trim());
  }
  if (options.pageToken) {
    params.set('pageToken', options.pageToken);
  }

  const listData = await gmailFetch<{
    messages?: { id: string; threadId: string }[];
    nextPageToken?: string;
    resultSizeEstimate?: number;
  }>(accessToken, `/messages?${params.toString()}`);

  const ids = listData.messages || [];
  if (ids.length === 0) {
    return {
      messages: [],
      nextPageToken: listData.nextPageToken,
      resultSizeEstimate: listData.resultSizeEstimate || 0,
    };
  }

  const metaQuery =
    'format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=Message-ID';
  const results = await Promise.all(
    ids.map((m) =>
      gmailFetch<RawGmailMessage>(accessToken, `/messages/${m.id}?${metaQuery}`)
    )
  );

  return {
    messages: results.map(parseSummary),
    nextPageToken: listData.nextPageToken,
    resultSizeEstimate: listData.resultSizeEstimate || results.length,
  };
}

export async function getGmailMessage(
  accessToken: string,
  messageId: string
): Promise<GmailMessageDetail> {
  const raw = await gmailFetch<RawGmailMessage>(
    accessToken,
    `/messages/${messageId}?format=full`
  );
  const summary = parseSummary(raw);
  const { bodyText, attachments } = extractBodyAndAttachments(raw.payload);
  return {
    ...summary,
    bodyText: bodyText || summary.snippet || '(Mensagem sem conteúdo de texto)',
    attachments,
  };
}

function buildRfc2822Message(params: {
  to: string;
  cc?: string;
  subject: string;
  body: string;
  inReplyTo?: string;
}): string {
  const sanitizeHeader = (v: string) => v.replace(/[\r\n]+/g, ' ').trim();
  const lines: string[] = [`To: ${sanitizeHeader(params.to)}`];
  if (params.cc && params.cc.trim()) {
    lines.push(`Cc: ${sanitizeHeader(params.cc)}`);
  }
  lines.push(`Subject: ${encodeMimeHeaderUtf8(sanitizeHeader(params.subject))}`);
  if (params.inReplyTo && params.inReplyTo.trim()) {
    const cleanReply = sanitizeHeader(params.inReplyTo);
    lines.push(`In-Reply-To: ${cleanReply}`);
    lines.push(`References: ${cleanReply}`);
  }
  lines.push('MIME-Version: 1.0');
  lines.push('Content-Type: text/plain; charset="UTF-8"');
  lines.push('Content-Transfer-Encoding: 8bit');
  lines.push('');
  lines.push(params.body);
  return lines.join('\r\n');
}

export async function sendGmailMessage(
  accessToken: string,
  params: {
    to: string;
    cc?: string;
    subject: string;
    body: string;
    threadId?: string;
    inReplyTo?: string;
  }
): Promise<{ id: string; threadId: string }> {
  const rfc2822 = buildRfc2822Message(params);
  const raw = encodeUtf8Base64Url(rfc2822);
  const payload: { raw: string; threadId?: string } = { raw };
  if (params.threadId) {
    payload.threadId = params.threadId;
  }
  return gmailFetch<{ id: string; threadId: string }>(
    accessToken,
    '/messages/send',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function createGmailDraft(
  accessToken: string,
  params: {
    to: string;
    cc?: string;
    subject: string;
    body: string;
  }
): Promise<{ id: string }> {
  const rfc2822 = buildRfc2822Message(params);
  const raw = encodeUtf8Base64Url(rfc2822);
  return gmailFetch<{ id: string }>(accessToken, '/drafts', {
    method: 'POST',
    body: JSON.stringify({
      message: { raw },
    }),
  });
}

export async function modifyGmailMessageLabels(
  accessToken: string,
  messageId: string,
  changes: {
    addLabelIds?: string[];
    removeLabelIds?: string[];
  }
): Promise<RawGmailMessage> {
  return gmailFetch<RawGmailMessage>(
    accessToken,
    `/messages/${messageId}/modify`,
    {
      method: 'POST',
      body: JSON.stringify({
        addLabelIds: changes.addLabelIds || [],
        removeLabelIds: changes.removeLabelIds || [],
      }),
    }
  );
}

export async function trashGmailMessage(
  accessToken: string,
  messageId: string
): Promise<RawGmailMessage> {
  return gmailFetch<RawGmailMessage>(
    accessToken,
    `/messages/${messageId}/trash`,
    {
      method: 'POST',
    }
  );
}

export async function untrashGmailMessage(
  accessToken: string,
  messageId: string
): Promise<RawGmailMessage> {
  return gmailFetch<RawGmailMessage>(
    accessToken,
    `/messages/${messageId}/untrash`,
    {
      method: 'POST',
    }
  );
}
