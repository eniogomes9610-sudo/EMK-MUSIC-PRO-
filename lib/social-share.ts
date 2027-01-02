export interface ReleaseShareInput {
  title: string;
  artistName: string;
  genre?: string;
  releaseType?: string;
  labelName?: string;
  shareUrl: string;
}

export interface FormattedReleaseShareLinks {
  whatsapp: string;
  telegram: string;
  x: string;
  linkedin: string;
  facebook: string;
  copyCaption: string;
}

function sanitizeHashtag(raw: string): string {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '');
  return cleaned.slice(0, 24);
}

export function buildReleaseShareLinks(
  input: ReleaseShareInput
): FormattedReleaseShareLinks {
  const title = input.title.trim();
  const artist = input.artistName.trim();
  const genre = (input.genre || 'Música').trim();
  const releaseType = (input.releaseType || 'single').toUpperCase();
  const labelSuffix = input.labelName?.trim()
    ? ` · ${input.labelName.trim()}`
    : '';
  const url = input.shareUrl;

  const genreTag = sanitizeHashtag(genre);
  const xHashtags = [genreTag, 'EMKMusicPro', 'NovoLancamento']
    .filter(Boolean)
    .join(',');

  // WhatsApp: rich formatted message with bold title/artist and Smart Link
  const whatsappText = [
    `🎵 *Novo Lançamento na EMK MUSIC PRO*`,
    `*"${title}"* — ${artist}${labelSuffix}`,
    `Género: ${genre} (${releaseType})`,
    '',
    `Ouve a amostra grátis e apoia diretamente o artista no Smart Link oficial:`,
    url,
  ].join('\n');

  // Telegram: official share/url with separate url + formatted text caption
  const telegramText = [
    `🎧 "${title}" — ${artist}`,
    `${releaseType} · ${genre}${labelSuffix}`,
    `Ouve agora no Smart Link oficial da EMK MUSIC PRO e acompanha a letra sincronizada:`,
  ].join('\n');

  // X (Twitter): concise high-impact launch tweet + url + hashtags
  const xText = `Novo lançamento: "${title}" de ${artist} (${genre}) já disponível na EMK MUSIC PRO. Ouve agora no Smart Link oficial:`;

  // LinkedIn: editorial release announcement pre-filled in share composer
  const linkedinText = [
    `Novo lançamento oficial na EMK MUSIC PRO: "${title}" — ${artist}${labelSuffix}.`,
    `Formato: ${releaseType} · Género: ${genre} · Distribuição global em plataformas DSP e audição direta com suporte ao artista.`,
    '',
    `Acede ao Smart Link oficial: ${url}`,
    `#EMKMusicPro #Musica #DistribuicaoMusical${genreTag ? ` #${genreTag}` : ''}`,
  ].join('\n');

  const facebookQuote = `Ouve "${title}" de ${artist} (${genre}) no Smart Link oficial da EMK MUSIC PRO!`;

  return {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(whatsappText)}`,
    telegram: `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(telegramText)}`,
    x: `https://twitter.com/intent/tweet?text=${encodeURIComponent(xText)}&url=${encodeURIComponent(url)}&hashtags=${encodeURIComponent(xHashtags)}`,
    linkedin: `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(linkedinText)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}&quote=${encodeURIComponent(facebookQuote)}`,
    copyCaption: whatsappText,
  };
}
