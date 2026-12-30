import { NextRequest, NextResponse } from 'next/server';
import {
  SESSION_COOKIE_NAME,
  fetchMetaPagesForUser,
  getMetaSession,
  isAllowedRequestOrigin,
  saveMetaSession,
  toPublicMetaStatus,
} from '@/lib/meta-oauth';

export async function POST(request: NextRequest) {
  if (!isAllowedRequestOrigin(request.headers.get('origin') ?? undefined)) {
    return NextResponse.json({ error: 'Origem não autorizada.' }, { status: 403 });
  }

  const sid = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = getMetaSession(sid);
  if (!sid || !session) {
    return NextResponse.json({ error: 'Sessão Meta não ligada.' }, { status: 401 });
  }

  const pages = await fetchMetaPagesForUser(session.userAccessToken);
  const updated = {
    userAccessToken: session.userAccessToken,
    userId: session.userId,
    userName: session.userName,
    pages,
    connectedAt: session.connectedAt,
  };
  saveMetaSession(sid, updated);

  return NextResponse.json(
    toPublicMetaStatus({ ...updated, expiresAt: session.expiresAt })
  );
}
