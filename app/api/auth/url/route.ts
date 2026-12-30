import { NextResponse } from 'next/server';
import {
  META_AUTHORIZE_URL,
  META_SCOPES,
  STATE_COOKIE_NAME,
  createOAuthState,
  getRedirectUri,
  isMetaConfigured,
} from '@/lib/meta-oauth';

export async function GET() {
  const appId = process.env['META_APP_ID'];
  if (!appId || !isMetaConfigured()) {
    return NextResponse.json(
      {
        configured: false,
        callbackUrl: getRedirectUri('/auth/callback'),
        error:
          'Adiciona META_APP_ID e META_APP_SECRET em Settings > Secrets para ativar a ligação direta com Instagram e Facebook.',
      },
      { status: 400 }
    );
  }

  const { state, nonce } = createOAuthState();
  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: getRedirectUri('/auth/callback'),
    response_type: 'code',
    scope: META_SCOPES,
    state,
  });

  const response = NextResponse.json({
    configured: true,
    url: `${META_AUTHORIZE_URL}?${params.toString()}`,
  });

  response.cookies.set(STATE_COOKIE_NAME, nonce, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/callback',
    maxAge: 600,
  });

  return response;
}
