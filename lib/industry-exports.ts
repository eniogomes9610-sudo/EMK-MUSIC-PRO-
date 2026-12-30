'use client';

import type {
  ContributorDoc,
  DeliveryDoc,
  DspName,
  ReleaseDoc,
  RoyaltySplitDoc,
  TrackDoc,
} from './emk-types';
import { formatDuration } from './media-inspector';

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function triggerFileDownload(content: string, mimeType: string, fileName: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function printHtmlViaHiddenIframe(html: string) {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 2000);
    }
  }, 250);
}

export interface SplitSheetPayload {
  release: ReleaseDoc;
  tracks: TrackDoc[];
  contributors: ContributorDoc[];
  splits: RoyaltySplitDoc[];
  primaryOwnerName: string;
  primaryOwnerEmail: string;
}

export function buildSplitSheetHtml(payload: SplitSheetPayload): string {
  const { release, tracks, contributors, splits, primaryOwnerName, primaryOwnerEmail } = payload;
  const collabTotal = splits.reduce((acc, s) => acc + s.percentage, 0);
  const ownerRemaining = Math.max(0, Number((100 - collabTotal).toFixed(2)));
  const issuedAt = new Date().toLocaleDateString('pt-PT', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  const allHolders = [
    {
      name: primaryOwnerName,
      email: primaryOwnerEmail,
      role: 'Titular Principal / Master Owner',
      percentage: ownerRemaining,
      status: 'confirmado',
    },
    ...splits.map((s) => ({
      name: s.collaboratorName,
      email: s.collaboratorEmail,
      role: s.role,
      percentage: s.percentage,
      status: s.status,
    })),
  ];

  const tracksRows =
    tracks.length === 0
      ? `<tr><td colspan="5" style="padding:10px;color:#71717a;text-align:center;">Sem faixas registadas.</td></tr>`
      : tracks
          .map(
            (t) => `
          <tr>
            <td class="mono">${String(t.trackNumber).padStart(2, '0')}</td>
            <td><strong>${escapeHtml(t.title)}</strong>${t.explicit ? ' [Explícito]' : ''}</td>
            <td class="mono">${escapeHtml(t.isrc)}</td>
            <td class="mono">${escapeHtml(t.audioFormat)} ${(t.sampleRateHz / 1000).toFixed(1)}kHz/${t.bitDepth}b</td>
            <td class="num">${escapeHtml(formatDuration(t.durationSec))}</td>
          </tr>`
          )
          .join('');

  const holdersRows = allHolders
    .map(
      (h) => `
      <tr>
        <td><strong>${escapeHtml(h.name)}</strong></td>
        <td>${escapeHtml(h.role)}</td>
        <td class="mono">${escapeHtml(h.email)}</td>
        <td>${escapeHtml(h.status)}</td>
        <td class="num"><strong>${h.percentage.toFixed(1)}%</strong></td>
      </tr>`
    )
    .join('');

  const contributorsBlock =
    contributors.length === 0
      ? ''
      : `
      <h2>Ficha Técnica & Códigos IPI (${contributors.length})</h2>
      <table>
        <thead>
          <tr>
            <th>Nome Completo</th>
            <th>Função</th>
            <th>Código IPI / Contacto</th>
          </tr>
        </thead>
        <tbody>
          ${contributors
            .map(
              (c) => `
            <tr>
              <td>${escapeHtml(c.fullName)}</td>
              <td>${escapeHtml(c.role)}</td>
              <td class="mono">${escapeHtml(c.ipiNumber || c.email || '—')}</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>`;

  const signatureBlocks = allHolders
    .map(
      (h) => `
      <div class="sig-box">
        <div class="sig-line"></div>
        <div class="sig-name">${escapeHtml(h.name)} (${h.percentage.toFixed(1)}%)</div>
        <div class="sig-meta">${escapeHtml(h.role)} · ${escapeHtml(h.email)}</div>
        <div class="sig-meta">Data: ____/____/________</div>
      </div>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="utf-8" />
  <title>Folha de Divisão de Royalties (Split-Sheet) — ${escapeHtml(release.title)}</title>
  <style>
    @page { size: A4; margin: 16mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #18181b;
      background: #ffffff;
      font-size: 11px;
      line-height: 1.45;
      margin: 0;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #18181b;
      padding-bottom: 12px;
      margin-bottom: 16px;
    }
    .brand { font-size: 17px; font-weight: 700; }
    .sub { font-size: 10px; color: #52525b; margin-top: 2px; }
    .meta { text-align: right; font-size: 10px; color: #3f3f46; }
    .release-card {
      border: 1px solid #d4d4d8;
      border-radius: 6px;
      padding: 12px;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      margin-bottom: 16px;
      background: #fafafa;
    }
    .label { font-size: 9px; color: #71717a; text-transform: uppercase; letter-spacing: 0.04em; }
    .val { font-size: 11px; font-weight: 600; margin-top: 2px; }
    h2 {
      font-size: 12px;
      font-weight: 700;
      margin: 16px 0 8px 0;
      padding-bottom: 4px;
      border-bottom: 1px solid #e4e4e7;
    }
    table { width: 100%; border-collapse: collapse; font-size: 10px; }
    th {
      text-align: left;
      font-weight: 600;
      color: #52525b;
      border-bottom: 1px solid #d4d4d8;
      padding: 6px 6px 6px 0;
    }
    td {
      border-bottom: 1px solid #f4f4f5;
      padding: 6px 6px 6px 0;
    }
    .num { text-align: right; font-family: ui-monospace, SFMono-Regular, monospace; }
    .mono { font-family: ui-monospace, SFMono-Regular, monospace; }
    .clause {
      margin-top: 14px;
      padding: 10px 12px;
      background: #fffbeb;
      border: 1px solid #fcd34d;
      border-radius: 6px;
      font-size: 10px;
      color: #451a03;
    }
    .sigs {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 20px;
      margin-top: 26px;
    }
    .sig-box { padding-top: 16px; }
    .sig-line { border-bottom: 1px solid #18181b; height: 24px; margin-bottom: 6px; }
    .sig-name { font-weight: 600; font-size: 10px; }
    .sig-meta { font-size: 9px; color: #52525b; }
    .footer {
      margin-top: 24px;
      padding-top: 8px;
      border-top: 1px solid #d4d4d8;
      display: flex;
      justify-content: space-between;
      font-size: 9px;
      color: #71717a;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">EMK MUSIC PRO — Folha de Divisão (Split-Sheet)</div>
      <div class="sub">Acordo Formal de Titularidade e Repartição Percentual de Royalties</div>
    </div>
    <div class="meta">
      <div><strong>Ref. Obra:</strong> <span class="mono">${escapeHtml(release.id)}</span></div>
      <div><strong>UPC:</strong> <span class="mono">${escapeHtml(release.upc)}</span></div>
      <div><strong>Emitido em:</strong> ${escapeHtml(issuedAt)}</div>
    </div>
  </div>

  <div class="release-card">
    <div>
      <div class="label">Título do Lançamento</div>
      <div class="val">${escapeHtml(release.title)}</div>
    </div>
    <div>
      <div class="label">Artista Principal</div>
      <div class="val">${escapeHtml(release.artistName)}</div>
    </div>
    <div>
      <div class="label">Editora / Selo</div>
      <div class="val">${escapeHtml(release.labelName || 'Independente EMK')}</div>
    </div>
    <div>
      <div class="label">Formato & Género</div>
      <div class="val">${escapeHtml(release.releaseType.toUpperCase())} · ${escapeHtml(release.genre)}</div>
    </div>
    <div>
      <div class="label">Idioma</div>
      <div class="val">${escapeHtml(release.language)}</div>
    </div>
    <div>
      <div class="label">Data de Lançamento</div>
      <div class="val mono">${escapeHtml(release.releaseDate)}</div>
    </div>
  </div>

  <h2>Repartição Acordada de Royalties Líquidos (Total 100.0%)</h2>
  <table>
    <thead>
      <tr>
        <th>Titular / Beneficiário</th>
        <th>Função</th>
        <th>Email de Registo</th>
        <th>Estado</th>
        <th class="num">Quota (%)</th>
      </tr>
    </thead>
    <tbody>
      ${holdersRows}
      <tr>
        <td colspan="4" style="font-weight:700;padding-top:8px;">Total Alocado</td>
        <td class="num" style="font-weight:700;padding-top:8px;">${(ownerRemaining + collabTotal).toFixed(1)}%</td>
      </tr>
    </tbody>
  </table>

  <h2>Obras & Códigos ISRC Abrangidos (${tracks.length})</h2>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Título da Faixa</th>
        <th>ISRC</th>
        <th>Especificação Master</th>
        <th class="num">Duração</th>
      </tr>
    </thead>
    <tbody>${tracksRows}</tbody>
  </table>

  ${contributorsBlock}

  <div class="clause">
    <strong>Declaração de Conformidade:</strong> Os titulares abaixo identificados acordam que as percentagens indicadas neste Split-Sheet regem a repartição automática dos royalties líquidos apurados no ledger contabilístico da EMK MUSIC PRO (EMK Business) provenientes da exploração digital nas plataformas DSP.
  </div>

  <div class="sigs">${signatureBlocks}</div>

  <div class="footer">
    <span>EMK MUSIC PRO · Infraestrutura Própria de Distribuição & Royalties (EMK Business)</span>
    <span>UPC ${escapeHtml(release.upc)}</span>
  </div>
</body>
</html>`;
}

export function printSplitSheetPdf(payload: SplitSheetPayload) {
  const html = buildSplitSheetHtml(payload);
  printHtmlViaHiddenIframe(html);
}

export interface DdexManifestInput {
  release: ReleaseDoc;
  tracks: TrackDoc[];
  contributors: ContributorDoc[];
  splits: RoyaltySplitDoc[];
  deliveries: DeliveryDoc[];
  targetDsps: DspName[];
  territoryScope: string;
}

export function buildDdexManifest(input: DdexManifestInput) {
  const {
    release,
    tracks,
    contributors,
    splits,
    deliveries,
    targetDsps,
    territoryScope,
  } = input;

  const collabPct = splits.reduce((acc, s) => acc + s.percentage, 0);
  const ownerRemainingPct = Math.max(0, Number((100 - collabPct).toFixed(2)));
  const hasSupportedAudio = tracks.some(
    (t) =>
      t.audioFormat === 'WAV' ||
      t.audioFormat === 'FLAC' ||
      t.audioFormat === 'MP3'
  );

  const readinessIssues: string[] = [];
  if (tracks.length === 0) readinessIssues.push('Nenhuma faixa associada ao lançamento.');
  if (!hasSupportedAudio) {
    readinessIssues.push('Nenhuma faixa em formato suportado (WAV, FLAC ou MP3).');
  }
  if (!release.releaseDate) readinessIssues.push('Data de lançamento não definida.');
  if (targetDsps.length === 0) readinessIssues.push('Nenhuma loja DSP selecionada.');

  return {
    schema: 'EMK-DDEX-ERN-4.3-READY',
    exportedAt: new Date().toISOString(),
    platform: 'EMK MUSIC PRO (EMK Business)',
    aggregatorCompatibility: ['LabelGrid API Sandbox', 'DDEX ERN 4.3 JSON'],
    commercialMode: release.distributionMode,
    readiness: {
      readyForAggregator: readinessIssues.length === 0,
      issues: readinessIssues,
    },
    release: {
      id: release.id,
      upc: release.upc,
      title: release.title,
      artistName: release.artistName,
      labelName: release.labelName || 'Independente EMK',
      releaseType: release.releaseType,
      primaryGenre: release.genre,
      metadataLanguage: release.language,
      originalReleaseDate: release.releaseDate,
      coverFileName: release.coverFileName || 'capa_oficial_3000px.jpg',
      status: release.status,
    },
    distribution: {
      territoryScope,
      targetDsps,
      existingDeliveries: deliveries.map((d) => ({
        dsp: d.dsp,
        status: d.status,
        externalRef: d.externalRef,
        aggregatorMode: d.aggregatorMode,
      })),
    },
    soundRecordings: tracks
      .slice()
      .sort((a, b) => a.trackNumber - b.trackNumber)
      .map((t) => ({
        sequenceNumber: t.trackNumber,
        isrc: t.isrc,
        title: t.title,
        durationSec: t.durationSec,
        parentalWarning: t.explicit ? 'Explicit' : 'NotExplicit',
        technicalDetails: {
          fileName: t.audioFileName,
          codec: t.audioFormat,
          sampleRateHz: t.sampleRateHz,
          bitDepth: t.bitDepth,
        },
      })),
    credits: contributors.map((c) => ({
      fullName: c.fullName,
      role: c.role,
      ipiNumber: c.ipiNumber || null,
      email: c.email || null,
    })),
    royaltySplits: {
      primaryOwnerRemainingPct: ownerRemainingPct,
      collaborators: splits.map((s) => ({
        name: s.collaboratorName,
        email: s.collaboratorEmail,
        role: s.role,
        percentage: s.percentage,
        status: s.status,
      })),
    },
  };
}

export function downloadDdexManifestJson(input: DdexManifestInput) {
  const manifest = buildDdexManifest(input);
  const json = JSON.stringify(manifest, null, 2);
  const safeUpc = input.release.upc.replace(/[^a-zA-Z0-9]/g, '');
  triggerFileDownload(
    json,
    'application/json;charset=utf-8;',
    `emk_ddex_manifest_${safeUpc || input.release.id}.json`
  );
}

export interface EpkPressKitPayload {
  release: ReleaseDoc;
  tracks: TrackDoc[];
  contributors: ContributorDoc[];
  artistBio: string;
  contactEmail: string;
  moods: string[];
  instruments: string;
  targetCurators: string[];
  editorialStory: string;
  pressQuote: string;
}

export function printEpkPressKitPdf(payload: EpkPressKitPayload) {
  const {
    release,
    tracks,
    contributors,
    artistBio,
    contactEmail,
    moods,
    instruments,
    targetCurators,
    editorialStory,
    pressQuote,
  } = payload;

  const issuedAt = new Date().toLocaleDateString('pt-PT', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  const tracksRows =
    tracks.length === 0
      ? `<tr><td colspan="4" style="padding:8px;color:#71717a;">Sem faixas registadas.</td></tr>`
      : tracks
          .slice()
          .sort((a, b) => a.trackNumber - b.trackNumber)
          .map(
            (t) => `
        <tr>
          <td class="mono">${String(t.trackNumber).padStart(2, '0')}</td>
          <td><strong>${escapeHtml(t.title)}</strong>${t.explicit ? ' [Explícito]' : ''}</td>
          <td class="mono">${escapeHtml(t.isrc)}</td>
          <td class="num">${escapeHtml(formatDuration(t.durationSec))}</td>
        </tr>`
          )
          .join('');

  const creditsList =
    contributors.length === 0
      ? '<p style="color:#71717a;">Créditos técnicos geridos no catálogo EMK MUSIC PRO.</p>'
      : `<ul>${contributors
          .map(
            (c) =>
              `<li><strong>${escapeHtml(c.fullName)}</strong> — ${escapeHtml(c.role)}${c.ipiNumber ? ` (IPI: ${escapeHtml(c.ipiNumber)})` : ''}</li>`
          )
          .join('')}</ul>`;

  const html = `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="utf-8" />
  <title>EPK & Pitch Editorial — ${escapeHtml(release.title)}</title>
  <style>
    @page { size: A4; margin: 16mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #18181b;
      background: #ffffff;
      font-size: 11px;
      line-height: 1.5;
      margin: 0;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #18181b;
      padding-bottom: 12px;
      margin-bottom: 16px;
    }
    .brand { font-size: 18px; font-weight: 700; }
    .sub { font-size: 10px; color: #52525b; margin-top: 2px; }
    .meta { text-align: right; font-size: 10px; color: #3f3f46; }
    .hero-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      padding: 12px;
      background: #fafafa;
      border: 1px solid #d4d4d8;
      border-radius: 6px;
      margin-bottom: 16px;
    }
    .label { font-size: 9px; color: #71717a; text-transform: uppercase; letter-spacing: 0.04em; }
    .val { font-size: 11px; font-weight: 600; margin-top: 2px; }
    .mono { font-family: ui-monospace, SFMono-Regular, monospace; }
    .num { text-align: right; font-family: ui-monospace, SFMono-Regular, monospace; }
    h2 {
      font-size: 12px;
      font-weight: 700;
      margin: 16px 0 6px 0;
      padding-bottom: 4px;
      border-bottom: 1px solid #e4e4e7;
    }
    p { margin: 4px 0 8px 0; }
    .quote {
      padding: 10px 14px;
      background: #fffbeb;
      border: 1px solid #fcd34d;
      border-radius: 6px;
      font-style: italic;
      color: #451a03;
      margin: 12px 0;
    }
    table { width: 100%; border-collapse: collapse; font-size: 10px; }
    th {
      text-align: left;
      font-weight: 600;
      color: #52525b;
      border-bottom: 1px solid #d4d4d8;
      padding: 6px 6px 6px 0;
    }
    td { border-bottom: 1px solid #f4f4f5; padding: 6px 6px 6px 0; }
    ul { margin: 4px 0; padding-left: 18px; }
    li { margin-bottom: 3px; }
    .footer {
      margin-top: 22px;
      padding-top: 8px;
      border-top: 1px solid #d4d4d8;
      display: flex;
      justify-content: space-between;
      font-size: 9px;
      color: #71717a;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">${escapeHtml(release.artistName)} — ${escapeHtml(release.title)}</div>
      <div class="sub">Electronic Press Kit (EPK) & Dossiê de Pitch Editorial · EMK MUSIC PRO</div>
    </div>
    <div class="meta">
      <div><strong>UPC:</strong> <span class="mono">${escapeHtml(release.upc)}</span></div>
      <div><strong>Lançamento:</strong> <span class="mono">${escapeHtml(release.releaseDate)}</span></div>
      <div><strong>Emitido em:</strong> ${escapeHtml(issuedAt)}</div>
    </div>
  </div>

  <div class="hero-grid">
    <div>
      <div class="label">Formato & Género</div>
      <div class="val">${escapeHtml(release.releaseType.toUpperCase())} · ${escapeHtml(release.genre)}</div>
    </div>
    <div>
      <div class="label">Editora / Selo</div>
      <div class="val">${escapeHtml(release.labelName || 'Independente EMK')}</div>
    </div>
    <div>
      <div class="label">Contacto Imprensa / Booking</div>
      <div class="val mono">${escapeHtml(contactEmail || 'emkbusiness039@gmail.com')}</div>
    </div>
    <div>
      <div class="label">Atmosfera / Moods</div>
      <div class="val">${escapeHtml(moods.length > 0 ? moods.join(' · ') : 'A definir')}</div>
    </div>
    <div>
      <div class="label">Instrumentação Chave</div>
      <div class="val">${escapeHtml(instruments || 'Produção contemporânea')}</div>
    </div>
    <div>
      <div class="label">Curadorias Alvo</div>
      <div class="val">${escapeHtml(targetCurators.length > 0 ? targetCurators.join(', ') : 'Spotify, Apple Music, Boomplay')}</div>
    </div>
  </div>

  ${pressQuote ? `<div class="quote">“${escapeHtml(pressQuote)}”</div>` : ''}

  <h2>Narrativa & Pitch para Curadores de Playlists</h2>
  <p>${escapeHtml(editorialStory || 'Obra original distribuída globalmente pela EMK MUSIC PRO.')}</p>

  <h2>Biografia do Artista / Projeto</h2>
  <p>${escapeHtml(artistBio || 'Artista independente distribuído globalmente pela rede EMK MUSIC PRO (150+ territórios).')}</p>

  <h2>Alinhamento de Faixas & Códigos ISRC (${tracks.length})</h2>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Faixa</th>
        <th>ISRC</th>
        <th class="num">Duração</th>
      </tr>
    </thead>
    <tbody>${tracksRows}</tbody>
  </table>

  <h2>Ficha Técnica & Créditos</h2>
  ${creditsList}

  <div class="footer">
    <span>EMK MUSIC PRO · Distribuição Musical Mundial & Gestão de Royalties</span>
    <span>Contacto: ${escapeHtml(contactEmail || 'emkbusiness039@gmail.com')}</span>
  </div>
</body>
</html>`;

  printHtmlViaHiddenIframe(html);
}
