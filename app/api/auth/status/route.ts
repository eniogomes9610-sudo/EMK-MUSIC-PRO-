import { NextRequest, NextResponse } from 'next/server';
import {
  SESSION_COOKIE_NAME,
  getMetaSession,
  toPublicMetaStatus,
} from '@/lib/meta-oauth';

export async function GET(request: NextRequest) {
  const sid = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = getMetaSession(sid);
  return NextResponse.json(toPublicMetaStatus(session));
}
