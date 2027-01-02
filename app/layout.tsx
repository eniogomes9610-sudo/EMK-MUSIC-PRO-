import type { Metadata } from 'next';
import './globals.css';
import { FirebaseProvider } from '@/components/FirebaseProvider';
import { ErrorBoundary } from '@/components/ErrorBoundary';

function resolveMetadataBase(): URL {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  try {
    return new URL(raw);
  } catch {
    return new URL('http://localhost:3000');
  }
}

const APP_BASE_URL = resolveMetadataBase();

export const metadata: Metadata = {
  metadataBase: APP_BASE_URL,
  title: 'EMK MUSIC PRO — Distribuição Musical Mundial e Gestão de Royalties',
  description:
    'Plataforma mundial de distribuição musical, gestão inteligente de royalties com ledger contabilístico imutável e independência para artistas e editoras pela EMK Business.',
  openGraph: {
    title: 'EMK MUSIC PRO — Distribuição Musical Mundial e Gestão de Royalties',
    description:
      'Distribui a tua música em 150+ territórios (Spotify, Apple Music, TikTok, Boomplay, Audiomack) e acompanha royalties com transparência total.',
    url: '/',
    siteName: 'EMK MUSIC PRO',
    locale: 'pt_AO',
    type: 'website',
    images: [
      {
        url: '/assets/aistudio/emk_music_pro_1878afad.jpg',
        width: 1200,
        height: 630,
        alt: 'EMK MUSIC PRO — Distribuição Musical Mundial',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'EMK MUSIC PRO — Distribuição Musical Mundial',
    description:
      'Distribuição musical mundial em 150+ territórios, ledger financeiro imutável e independência para artistas.',
    images: ['/assets/aistudio/emk_music_pro_1878afad.jpg'],
  },
};

const JSON_LD = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'EMK MUSIC PRO',
  applicationCategory: 'MusicApplication',
  operatingSystem: 'Web',
  url: APP_BASE_URL.toString(),
  description:
    'Plataforma mundial de distribuição musical, gestão de royalties e independência para artistas e editoras pela EMK Business.',
  publisher: {
    '@type': 'Organization',
    name: 'EMK Business',
  },
}).replace(/</g, '\\u003c');

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON_LD }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){if(typeof window==='undefined')return;var KEY='emk_early_chunk_reload_at';function reloadOnce(){try{var last=Number(window.sessionStorage.getItem(KEY)||'0');if(Date.now()-last>10000){window.sessionStorage.setItem(KEY,String(Date.now()));window.location.reload();}}catch(e){window.location.reload();}}function isChunkMsg(m){var s=String(m||'');return s.indexOf('Failed to load chunk')!==-1||s.indexOf('ChunkLoadError')!==-1||s.indexOf('Loading chunk')!==-1||s.indexOf('Failed to fetch dynamically imported module')!==-1;}window.addEventListener('error',function(e){var t=e&&e.target;if(t&&t.tagName==='SCRIPT'&&typeof t.src==='string'&&t.src.indexOf('/_next/static/chunks/')!==-1){reloadOnce();return;}if(isChunkMsg((e&&e.message)||(e&&e.error&&e.error.message))){reloadOnce();}},true);window.addEventListener('unhandledrejection',function(e){var r=e&&e.reason;if(isChunkMsg(typeof r==='string'?r:(r&&r.message)||r)){if(e&&e.preventDefault)e.preventDefault();reloadOnce();}});})();`,
          }}
        />
      </head>
      <body
        suppressHydrationWarning
        className="min-h-screen bg-zinc-950 text-zinc-100 antialiased"
      >
        <ErrorBoundary>
          <FirebaseProvider>{children}</FirebaseProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
