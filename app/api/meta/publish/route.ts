import { NextRequest, NextResponse } from 'next/server';
import {
  META_GRAPH_BASE,
  SESSION_COOKIE_NAME,
  getAppUrl,
  getMetaSession,
  isAllowedRequestOrigin,
  validateShareUrl,
} from '@/lib/meta-oauth';

interface PublishRequestBody {
  target?: 'facebook' | 'instagram' | 'both';
  pageId?: string;
  message?: string;
  shareUrl?: string;
}

interface NetworkPublishResult {
  ok: boolean;
  postId?: string;
  error?: string;
}

export async function POST(request: NextRequest) {
  if (!isAllowedRequestOrigin(request.headers.get('origin') ?? undefined)) {
    return NextResponse.json({ error: 'Origem não autorizada.' }, { status: 403 });
  }

  const sid = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = getMetaSession(sid);
  if (!session) {
    return NextResponse.json(
      { error: 'Sessão Meta não ligada. Liga primeiro o teu Facebook e Instagram.' },
      { status: 401 }
    );
  }

  let body: PublishRequestBody;
  try {
    body = (await request.json()) as PublishRequestBody;
  } catch {
    return NextResponse.json({ error: 'Corpo JSON inválido.' }, { status: 400 });
  }

  const target = body.target;
  if (target !== 'facebook' && target !== 'instagram' && target !== 'both') {
    return NextResponse.json({ error: 'Destino de publicação inválido.' }, { status: 400 });
  }

  const pageId = typeof body.pageId === 'string' ? body.pageId.trim() : '';
  const selectedPage = session.pages.find((p) => p.id === pageId);
  if (!selectedPage) {
    return NextResponse.json(
      { error: 'Página do Facebook não encontrada na tua sessão ligada.' },
      { status: 403 }
    );
  }

  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message || message.length > 2000) {
    return NextResponse.json(
      { error: 'A legenda deve ter entre 1 e 2000 caracteres.' },
      { status: 400 }
    );
  }

  const safeUrl = validateShareUrl(
    typeof body.shareUrl === 'string' ? body.shareUrl : getAppUrl()
  );
  if (!safeUrl) {
    return NextResponse.json(
      { error: 'O link de partilha indicado não é um URL HTTP/HTTPS válido.' },
      { status: 400 }
    );
  }

  const results: {
    facebook?: NetworkPublishResult;
    instagram?: NetworkPublishResult;
  } = {};

  // 1. Publish to Facebook Page Feed with link card
  if (target === 'facebook' || target === 'both') {
    try {
      const fbResp = await fetch(
        `${META_GRAPH_BASE}/${encodeURIComponent(selectedPage.id)}/feed`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${selectedPage.accessToken}`,
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            message,
            link: safeUrl,
          }),
          cache: 'no-store',
        }
      );
      const fbData = (await fbResp.json()) as {
        id?: string;
        error?: { message?: string };
      };
      if (fbResp.ok && fbData.id) {
        results.facebook = { ok: true, postId: String(fbData.id) };
      } else {
        results.facebook = {
          ok: false,
          error:
            fbData.error?.message ||
            'O Facebook recusou a publicação. Confirma a permissão pages_manage_posts.',
        };
      }
    } catch {
      results.facebook = {
        ok: false,
        error: 'Erro de rede ao publicar na Página do Facebook.',
      };
    }
  }

  // 2. Publish to connected Instagram Business account via Graph Content Publishing API
  if (target === 'instagram' || target === 'both') {
    const ig = selectedPage.instagramAccount;
    if (!ig) {
      results.instagram = {
        ok: false,
        error:
          'Esta Página do Facebook não tem uma conta Instagram Profissional (Business/Creator) vinculada.',
      };
    } else {
      try {
        // Strictly construct public same-origin brand artwork URL (prevents SSRF)
        const bannerImageUrl = `${getAppUrl()}/assets/aistudio/emk_music_pro_1878afad.jpg`;
        const fullCaption = message.includes(safeUrl)
          ? message
          : `${message}\n\n🔗 ${safeUrl}`;

        const containerResp = await fetch(
          `${META_GRAPH_BASE}/${encodeURIComponent(ig.id)}/media`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${selectedPage.accessToken}`,
              Accept: 'application/json',
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({
              image_url: bannerImageUrl,
              caption: fullCaption,
            }),
            cache: 'no-store',
          }
        );
        const containerData = (await containerResp.json()) as {
          id?: string;
          error?: { message?: string };
        };

        if (!containerResp.ok || !containerData.id) {
          results.instagram = {
            ok: false,
            error:
              containerData.error?.message ||
              'Falha ao preparar o conteúdo no Instagram Graph API.',
          };
        } else {
          const publishResp = await fetch(
            `${META_GRAPH_BASE}/${encodeURIComponent(ig.id)}/media_publish`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${selectedPage.accessToken}`,
                Accept: 'application/json',
                'Content-Type': 'application/x-www-form-urlencoded',
              },
              body: new URLSearchParams({
                creation_id: String(containerData.id),
              }),
              cache: 'no-store',
            }
          );
          const publishData = (await publishResp.json()) as {
            id?: string;
            error?: { message?: string };
          };
          if (publishResp.ok && publishData.id) {
            results.instagram = { ok: true, postId: String(publishData.id) };
          } else {
            results.instagram = {
              ok: false,
              error:
                publishData.error?.message ||
                'O contentor foi criado mas a publicação final no Instagram falhou.',
            };
          }
        }
      } catch {
        results.instagram = {
          ok: false,
          error: 'Erro de rede ao publicar no Instagram.',
        };
      }
    }
  }

  const anySuccess = Boolean(results.facebook?.ok || results.instagram?.ok);
  return NextResponse.json(
    { ok: anySuccess, results },
    { status: anySuccess ? 200 : 400 }
  );
}
