import type { StoreReportDoc, TrackPlayDoc } from './emk-types';

export interface CountryInfo {
  countryCode: string;
  countryName: string;
}

export interface CountryListenerStat {
  countryCode: string;
  countryName: string;
  flag: string;
  playerPlays: number;
  dspStreams: number;
  totalListens: number;
  sharePct: number;
  dsps: string[];
  lastPlayedIso: string | null;
}

const TIMEZONE_TO_COUNTRY: Record<string, CountryInfo> = {
  'Africa/Luanda': { countryCode: 'AO', countryName: 'Angola' },
  'Europe/Lisbon': { countryCode: 'PT', countryName: 'Portugal' },
  'Atlantic/Madeira': { countryCode: 'PT', countryName: 'Portugal' },
  'Atlantic/Azores': { countryCode: 'PT', countryName: 'Portugal' },
  'America/Sao_Paulo': { countryCode: 'BR', countryName: 'Brasil' },
  'America/Fortaleza': { countryCode: 'BR', countryName: 'Brasil' },
  'America/Recife': { countryCode: 'BR', countryName: 'Brasil' },
  'America/Manaus': { countryCode: 'BR', countryName: 'Brasil' },
  'Africa/Maputo': { countryCode: 'MZ', countryName: 'Moçambique' },
  'Atlantic/Cape_Verde': { countryCode: 'CV', countryName: 'Cabo Verde' },
  'Africa/Bissau': { countryCode: 'GW', countryName: 'Guiné-Bissau' },
  'Africa/Sao_Tome': { countryCode: 'ST', countryName: 'São Tomé e Príncipe' },
  'Africa/Johannesburg': { countryCode: 'ZA', countryName: 'África do Sul' },
  'Africa/Lagos': { countryCode: 'NG', countryName: 'Nigéria' },
  'Africa/Accra': { countryCode: 'GH', countryName: 'Gana' },
  'Africa/Nairobi': { countryCode: 'KE', countryName: 'Quénia' },
  'Africa/Kinshasa': { countryCode: 'CD', countryName: 'RD Congo' },
  'Africa/Windhoek': { countryCode: 'NA', countryName: 'Namíbia' },
  'Europe/Paris': { countryCode: 'FR', countryName: 'França' },
  'Europe/London': { countryCode: 'GB', countryName: 'Reino Unido' },
  'Europe/Madrid': { countryCode: 'ES', countryName: 'Espanha' },
  'Europe/Berlin': { countryCode: 'DE', countryName: 'Alemanha' },
  'Europe/Rome': { countryCode: 'IT', countryName: 'Itália' },
  'Europe/Amsterdam': { countryCode: 'NL', countryName: 'Países Baixos' },
  'Europe/Brussels': { countryCode: 'BE', countryName: 'Bélgica' },
  'Europe/Zurich': { countryCode: 'CH', countryName: 'Suíça' },
  'America/New_York': { countryCode: 'US', countryName: 'Estados Unidos' },
  'America/Chicago': { countryCode: 'US', countryName: 'Estados Unidos' },
  'America/Denver': { countryCode: 'US', countryName: 'Estados Unidos' },
  'America/Los_Angeles': { countryCode: 'US', countryName: 'Estados Unidos' },
  'America/Toronto': { countryCode: 'CA', countryName: 'Canadá' },
  'America/Vancouver': { countryCode: 'CA', countryName: 'Canadá' },
  'America/Mexico_City': { countryCode: 'MX', countryName: 'México' },
  'America/Argentina/Buenos_Aires': { countryCode: 'AR', countryName: 'Argentina' },
  'Asia/Tokyo': { countryCode: 'JP', countryName: 'Japão' },
  'Australia/Sydney': { countryCode: 'AU', countryName: 'Austrália' },
  'Asia/Dubai': { countryCode: 'AE', countryName: 'Emirados Árabes Unidos' },
};

const KNOWN_TERRITORY_ALIASES: Record<string, CountryInfo> = {
  angola: { countryCode: 'AO', countryName: 'Angola' },
  ao: { countryCode: 'AO', countryName: 'Angola' },
  portugal: { countryCode: 'PT', countryName: 'Portugal' },
  pt: { countryCode: 'PT', countryName: 'Portugal' },
  brasil: { countryCode: 'BR', countryName: 'Brasil' },
  brazil: { countryCode: 'BR', countryName: 'Brasil' },
  br: { countryCode: 'BR', countryName: 'Brasil' },
  mocambique: { countryCode: 'MZ', countryName: 'Moçambique' },
  mozambique: { countryCode: 'MZ', countryName: 'Moçambique' },
  mz: { countryCode: 'MZ', countryName: 'Moçambique' },
  'cabo verde': { countryCode: 'CV', countryName: 'Cabo Verde' },
  'cape verde': { countryCode: 'CV', countryName: 'Cabo Verde' },
  cv: { countryCode: 'CV', countryName: 'Cabo Verde' },
  'guine-bissau': { countryCode: 'GW', countryName: 'Guiné-Bissau' },
  'sao tome': { countryCode: 'ST', countryName: 'São Tomé e Príncipe' },
  'sao tome e principe': { countryCode: 'ST', countryName: 'São Tomé e Príncipe' },
  'africa do sul': { countryCode: 'ZA', countryName: 'África do Sul' },
  'south africa': { countryCode: 'ZA', countryName: 'África do Sul' },
  za: { countryCode: 'ZA', countryName: 'África do Sul' },
  nigeria: { countryCode: 'NG', countryName: 'Nigéria' },
  ng: { countryCode: 'NG', countryName: 'Nigéria' },
  gana: { countryCode: 'GH', countryName: 'Gana' },
  ghana: { countryCode: 'GH', countryName: 'Gana' },
  quenia: { countryCode: 'KE', countryName: 'Quénia' },
  kenya: { countryCode: 'KE', countryName: 'Quénia' },
  namibia: { countryCode: 'NA', countryName: 'Namíbia' },
  franca: { countryCode: 'FR', countryName: 'França' },
  france: { countryCode: 'FR', countryName: 'França' },
  fr: { countryCode: 'FR', countryName: 'França' },
  'reino unido': { countryCode: 'GB', countryName: 'Reino Unido' },
  uk: { countryCode: 'GB', countryName: 'Reino Unido' },
  'united kingdom': { countryCode: 'GB', countryName: 'Reino Unido' },
  gb: { countryCode: 'GB', countryName: 'Reino Unido' },
  espanha: { countryCode: 'ES', countryName: 'Espanha' },
  spain: { countryCode: 'ES', countryName: 'Espanha' },
  alemanha: { countryCode: 'DE', countryName: 'Alemanha' },
  germany: { countryCode: 'DE', countryName: 'Alemanha' },
  italia: { countryCode: 'IT', countryName: 'Itália' },
  italy: { countryCode: 'IT', countryName: 'Itália' },
  'paises baixos': { countryCode: 'NL', countryName: 'Países Baixos' },
  netherlands: { countryCode: 'NL', countryName: 'Países Baixos' },
  holanda: { countryCode: 'NL', countryName: 'Países Baixos' },
  belgica: { countryCode: 'BE', countryName: 'Bélgica' },
  suica: { countryCode: 'CH', countryName: 'Suíça' },
  'estados unidos': { countryCode: 'US', countryName: 'Estados Unidos' },
  eua: { countryCode: 'US', countryName: 'Estados Unidos' },
  usa: { countryCode: 'US', countryName: 'Estados Unidos' },
  'united states': { countryCode: 'US', countryName: 'Estados Unidos' },
  us: { countryCode: 'US', countryName: 'Estados Unidos' },
  canada: { countryCode: 'CA', countryName: 'Canadá' },
  ca: { countryCode: 'CA', countryName: 'Canadá' },
  global: { countryCode: 'GL', countryName: 'Global / Outros' },
  mundial: { countryCode: 'GL', countryName: 'Global / Outros' },
};

export function countryCodeToFlag(code: string): string {
  const upper = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper) || upper === 'GL') return '🌍';
  const offset = 0x1f1e6;
  const first = upper.charCodeAt(0) - 65 + offset;
  const second = upper.charCodeAt(1) - 65 + offset;
  return String.fromCodePoint(first, second);
}

function normalizeLookupKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function parseTerritoryToCountries(territory: string): CountryInfo[] {
  const parts = territory
    .split(/[\/,|;]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return [{ countryCode: 'GL', countryName: 'Global / Outros' }];
  }

  const resolved: CountryInfo[] = [];
  const seen = new Set<string>();

  for (const part of parts) {
    const key = normalizeLookupKey(part);
    const known = KNOWN_TERRITORY_ALIASES[key];
    if (known) {
      if (!seen.has(known.countryCode)) {
        seen.add(known.countryCode);
        resolved.push(known);
      }
    } else if (part.length >= 2) {
      const code = part.slice(0, 2).toUpperCase();
      if (!seen.has(part.toLowerCase())) {
        seen.add(part.toLowerCase());
        resolved.push({
          countryCode: /^[A-Z]{2}$/.test(code) ? code : 'GL',
          countryName: part,
        });
      }
    }
  }

  return resolved.length > 0
    ? resolved
    : [{ countryCode: 'GL', countryName: 'Global / Outros' }];
}

export async function detectListenerCountry(): Promise<CountryInfo> {
  // 1. Try server-side geo headers / Accept-Language
  try {
    const res = await fetch('/api/geo-country', { cache: 'no-store' });
    if (res.ok) {
      const json = (await res.json()) as {
        countryCode?: string | null;
        countryName?: string | null;
        source?: string;
      };
      if (json.source === 'header' && json.countryCode && json.countryName) {
        return {
          countryCode: json.countryCode,
          countryName: json.countryName,
        };
      }
      // If server only guessed from Accept-Language, prefer browser timezone first when exact
      const tz =
        typeof Intl !== 'undefined'
          ? Intl.DateTimeFormat().resolvedOptions().timeZone
          : '';
      if (tz && TIMEZONE_TO_COUNTRY[tz]) {
        return TIMEZONE_TO_COUNTRY[tz];
      }
      if (json.countryCode && json.countryName) {
        return {
          countryCode: json.countryCode,
          countryName: json.countryName,
        };
      }
    }
  } catch {
    // Fall through to client timezone detection
  }

  // 2. Client timezone detection
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && TIMEZONE_TO_COUNTRY[tz]) {
      return TIMEZONE_TO_COUNTRY[tz];
    }
  } catch {
    // Ignore
  }

  // 3. Browser language region fallback
  if (typeof navigator !== 'undefined' && navigator.language) {
    const match = navigator.language.match(/[-_]([a-zA-Z]{2})$/);
    if (match?.[1]) {
      const code = match[1].toUpperCase();
      const alias = KNOWN_TERRITORY_ALIASES[code.toLowerCase()];
      if (alias) return alias;
      return { countryCode: code, countryName: code };
    }
  }

  return { countryCode: 'AO', countryName: 'Angola' };
}

export function aggregateCountriesListening(params: {
  storeReports: StoreReportDoc[];
  trackPlays: TrackPlayDoc[];
  releaseId?: string | null;
}): CountryListenerStat[] {
  const { storeReports, trackPlays, releaseId } = params;

  const filteredReports = releaseId
    ? storeReports.filter((r) => r.releaseId === releaseId)
    : storeReports;

  const filteredPlays = releaseId
    ? trackPlays.filter((p) => p.releaseId === releaseId)
    : trackPlays;

  const map = new Map<
    string,
    {
      countryCode: string;
      countryName: string;
      playerPlays: number;
      dspStreams: number;
      dsps: Set<string>;
      lastPlayedIso: string | null;
    }
  >();

  const ensureEntry = (code: string, name: string) => {
    const key = code !== 'GL' ? code : `name:${normalizeLookupKey(name)}`;
    let entry = map.get(key);
    if (!entry) {
      entry = {
        countryCode: code,
        countryName: name,
        playerPlays: 0,
        dspStreams: 0,
        dsps: new Set<string>(),
        lastPlayedIso: null,
      };
      map.set(key, entry);
    }
    return entry;
  };

  for (const rep of filteredReports) {
    const countries = parseTerritoryToCountries(rep.territory || 'Global');
    const shareStreams = Math.max(
      0,
      Math.round(rep.streamsCount / Math.max(1, countries.length))
    );
    for (const c of countries) {
      const entry = ensureEntry(c.countryCode, c.countryName);
      entry.dspStreams += shareStreams;
      if (rep.dsp) entry.dsps.add(rep.dsp);
    }
  }

  for (const play of filteredPlays) {
    const code = (play.countryCode || 'AO').toUpperCase();
    const name = play.countryName || code;
    const entry = ensureEntry(code, name);
    entry.playerPlays += 1;
    entry.dsps.add('EMK Player');
    const iso =
      play.playedAt && typeof play.playedAt.toDate === 'function'
        ? play.playedAt.toDate().toISOString()
        : null;
    if (iso && (!entry.lastPlayedIso || iso > entry.lastPlayedIso)) {
      entry.lastPlayedIso = iso;
    }
  }

  const rows = Array.from(map.values()).map((e) => ({
    countryCode: e.countryCode,
    countryName: e.countryName,
    flag: countryCodeToFlag(e.countryCode),
    playerPlays: e.playerPlays,
    dspStreams: e.dspStreams,
    totalListens: e.playerPlays + e.dspStreams,
    sharePct: 0,
    dsps: Array.from(e.dsps),
    lastPlayedIso: e.lastPlayedIso,
  }));

  const grandTotal = rows.reduce((sum, r) => sum + r.totalListens, 0);
  for (const r of rows) {
    r.sharePct =
      grandTotal > 0 ? Number(((r.totalListens / grandTotal) * 100).toFixed(1)) : 0;
  }

  return rows.sort(
    (a, b) =>
      b.totalListens - a.totalListens ||
      b.playerPlays - a.playerPlays ||
      a.countryName.localeCompare(b.countryName, 'pt')
  );
}
