import { NextRequest, NextResponse } from 'next/server';

const COUNTRY_NAMES_PT: Record<string, string> = {
  AO: 'Angola',
  PT: 'Portugal',
  BR: 'Brasil',
  MZ: 'Moçambique',
  CV: 'Cabo Verde',
  GW: 'Guiné-Bissau',
  ST: 'São Tomé e Príncipe',
  TL: 'Timor-Leste',
  ZA: 'África do Sul',
  NG: 'Nigéria',
  GH: 'Gana',
  KE: 'Quénia',
  CD: 'RD Congo',
  NA: 'Namíbia',
  FR: 'França',
  GB: 'Reino Unido',
  ES: 'Espanha',
  DE: 'Alemanha',
  IT: 'Itália',
  NL: 'Países Baixos',
  BE: 'Bélgica',
  CH: 'Suíça',
  US: 'Estados Unidos',
  CA: 'Canadá',
  MX: 'México',
  AR: 'Argentina',
  JP: 'Japão',
  AU: 'Austrália',
  AE: 'Emirados Árabes Unidos',
  IN: 'Índia',
};

function normalizeCountryCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const code = raw.trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(code) && code !== 'ZZ' && code !== 'XX') {
    return code;
  }
  return null;
}

function resolveCountryName(code: string): string {
  if (COUNTRY_NAMES_PT[code]) return COUNTRY_NAMES_PT[code];
  try {
    const displayNames = new Intl.DisplayNames(['pt'], { type: 'region' });
    return displayNames.of(code) || code;
  } catch {
    return code;
  }
}

function extractFromAcceptLanguage(header: string | null): string | null {
  if (!header) return null;
  const parts = header.split(',');
  for (const part of parts) {
    const tag = part.split(';')[0]?.trim() || '';
    const match = tag.match(/^[a-zA-Z]{2,3}[-_]([a-zA-Z]{2})$/);
    if (match?.[1]) {
      const code = normalizeCountryCode(match[1]);
      if (code) return code;
    }
  }
  return null;
}

export async function GET(request: NextRequest) {
  const headerCandidates = [
    request.headers.get('x-appengine-country'),
    request.headers.get('cf-ipcountry'),
    request.headers.get('x-vercel-ip-country'),
    request.headers.get('x-country-code'),
    request.headers.get('x-geo-country'),
  ];

  for (const candidate of headerCandidates) {
    const code = normalizeCountryCode(candidate);
    if (code) {
      return NextResponse.json({
        countryCode: code,
        countryName: resolveCountryName(code),
        source: 'header',
      });
    }
  }

  const localeCode = extractFromAcceptLanguage(
    request.headers.get('accept-language')
  );
  if (localeCode) {
    return NextResponse.json({
      countryCode: localeCode,
      countryName: resolveCountryName(localeCode),
      source: 'locale',
    });
  }

  return NextResponse.json({
    countryCode: null,
    countryName: null,
    source: 'unknown',
  });
}
