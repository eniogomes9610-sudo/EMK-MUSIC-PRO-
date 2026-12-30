import { NextRequest, NextResponse } from 'next/server';
import {
  SESSION_COOKIE_NAME,
  deleteMetaSession,
  isAllowedRequestOrigin,
} from '@/lib/meta-oauth';

export async function POST(request: NextRequest) {
  if (!isAllowedRequestOrigin(request.headers.get('origin') ?? undefined)) {
    return NextResponse.json({ error: 'Origem não autorizada.' }, { status: 403 });
  }

  const sid = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  deleteMetaSession(sid);

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
    maxAge: 0,
  });
  return response;
}
