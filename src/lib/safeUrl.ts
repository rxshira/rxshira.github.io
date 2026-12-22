// Helpers that keep content from the database from turning into script.
// Anything stored in site/content is rendered into links, images and iframes, so a
// value like "javascript:..." must never reach an href/src.

const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

/** A safe href for an <a>, or undefined if the URL isn't http(s)/mailto. */
export const safeHref = (url: string | null | undefined): string | undefined => {
  const raw = (url ?? '').trim();
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    return LINK_PROTOCOLS.has(parsed.protocol) ? parsed.href : undefined;
  } catch {
    // Bare domains like "github.com/me" are a common typo: treat them as https.
    if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(raw)) {
      try {
        return new URL(`https://${raw}`).href;
      } catch {
        return undefined;
      }
    }
    return undefined;
  }
};

/** A safe mailto: href for a plain email address. */
export const safeMailto = (email: string | null | undefined): string | undefined => {
  const raw = (email ?? '').trim();
  return /^[^\s@<>"']+@[^\s@<>"']+$/.test(raw) ? `mailto:${raw}` : undefined;
};

/**
 * A safe image source: an http(s) URL, an uploaded data:image (base64), or a bare
 * file name under /images/. Returns undefined for anything else.
 */
export const safeImageSrc = (path: string | null | undefined): string | undefined => {
  const raw = (path ?? '').trim();
  if (!raw) return undefined;
  if (/^data:image\/(png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=\s]+$/i.test(raw)) return raw;
  if (/^https?:\/\//i.test(raw)) {
    try {
      return new URL(raw).href;
    } catch {
      return undefined;
    }
  }
  // Relative file name in public/images (no protocol, no path traversal).
  if (/^[\w\-./ ]+$/.test(raw) && !raw.includes('..') && !raw.includes(':')) {
    return `/images/${raw.replace(/^\/+/, '').replace(/^images\//, '')}`;
  }
  return undefined;
};

/** CSS background-image value for a safe image source, quoted so it can't break out. */
export const cssImage = (path: string | null | undefined): string | undefined => {
  const src = safeImageSrc(path);
  return src ? `url("${src.replace(/["\\\n\r]/g, '')}")` : undefined;
};

/** Only Spotify embed URLs may be framed. */
export const safeSpotifyEmbed = (url: string | null | undefined): string | undefined => {
  const raw = (url ?? '').trim();
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'open.spotify.com') return undefined;
    // Accept a normal share link too, by turning it into the embed form.
    if (!parsed.pathname.startsWith('/embed/')) parsed.pathname = `/embed${parsed.pathname}`;
    return parsed.href;
  } catch {
    return undefined;
  }
};
