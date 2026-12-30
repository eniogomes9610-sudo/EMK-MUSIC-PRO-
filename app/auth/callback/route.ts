import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  META_GRAPH_BASE,
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  fetchMetaPagesForUser,
  getRedirectUri,
  renderOAuthCallbackHtml,
  saveMetaSession,
} from '@/lib/meta-oauth';

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code') ?? undefined;
  const state = request.nextUrl.searchParams.get('state') ?? undefined;
  const error = request.nextUrl.searchParams.get('error') ?? undefined;
  const errorDescription =
    request.nextUrl.searchParams.get('error_description') ?? undefined;
  const stateNonce = request.cookies.get(STATE_COOKIE_NAME)?.value;

  const clearStateCookie = (resp: NextResponse) => {
    resp.cookies.set(STATE_COOKIE_NAME, '', {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/auth/callback',
      maxAge: 0,
    });
    return resp;
  };

  if (error || !code || !consumeOAuthState(state, stateNonce)) {
    return clearStateCookie(
      new NextResponse(
        renderOAuthCallbackHtml(
          false,
          errorDescription || error || 'Estado OAuth inválido ou expirado.'
        ),
        {
          status: 400,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }
      )
    );
  }

  const appId = process.env['META_APP_ID'] || '';
  const appSecret = process.env['META_APP_SECRET'] || '';
  if (!appId || !appSecret) {
    return clearStateCookie(
      new NextResponse(
        renderOAuthCallbackHtml(
          false,
          'Credenciais META_APP_ID ou META_APP_SECRET em falta no servidor.'
        ),
        {
          status: 500,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }
      )
    );
  }

  try {
    const tokenResp = await fetch(`${META_GRAPH_BASE}/oauth/access_token`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: appId,
        client_secret: appSecret,
        redirect_uri: getRedirectUri('/auth/callback'),
        code,
      }),
      cache: 'no-store',
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      error?: { message?: string };
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error?.message || 'Falha ao trocar código OAuth com o Meta.');
    }

    const userAccessToken = tokenData.access_token;

    // Fetch Meta user profile with Bearer header
    const meResp = await fetch(`${META_GRAPH_BASE}/me?fields=id,name`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${userAccessToken}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
    });
    const meData = meResp.ok
      ? ((await meResp.json()) as { id?: string; name?: string })
      : {};

    const pages = await fetchMetaPagesForUser(userAccessToken);

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveMetaSession(sessionId, {
      userAccessToken,
      userId: String(meData.id || 'meta-user'),
      userName: String(meData.name || 'Conta Meta'),
      pages,
      connectedAt: new Date().toISOString(),
    });

    const response = new NextResponse(renderOAuthCallbackHtml(true), {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
    response.cookies.set(SESSION_COOKIE_NAME, sessionId, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return clearStateCookie(response);
  } catch (err) {
    console.error('Meta OAuth callback error:', err instanceof Error ? err.message : 'Unknown');
    return clearStateCookie(
      new NextResponse(
        renderOAuthCallbackHtml(
          false,
          'Não foi possível concluir a autenticação com o Meta.'
        ),
        {
          status: 500,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }
      )
    );
  }
}
