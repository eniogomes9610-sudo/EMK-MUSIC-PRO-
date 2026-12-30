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
