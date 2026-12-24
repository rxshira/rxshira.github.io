import { existsSync, readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Content-Security-Policy for the built site. GitHub Pages can't send HTTP headers, so it goes
// in a <meta> tag. Added at build time only: the dev server injects inline scripts it would block.
// Hosts: Firebase (Firestore, Auth, Storage), Google sign-in popup, Google Analytics, Spotify embed.
// img-src allows any https image (content can link images from anywhere; OSM tiles in the demo).
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://www.googletagmanager.com https://apis.google.com",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firebasestorage.googleapis.com https://firebaseinstallations.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://apis.google.com https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com",
  "frame-src https://open.spotify.com https://*.firebaseapp.com https://accounts.google.com https://apis.google.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "upgrade-insecure-requests",
].join('; ')

const securityMeta = (): Plugin => ({
  name: 'security-meta',
  apply: 'build',
  // Placed right after <meta charset> so it covers every script and style that follows.
  transformIndexHtml: (html) =>
    html.replace(/(<meta charset="UTF-8" \/>)/, `$1\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
})

// Page title, description and share image come from the database snapshot taken before the
// build (scripts/snapshot-content.mjs), so no content is typed into index.html.
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const siteMeta = (): Plugin => ({
  name: 'site-meta',
  transformIndexHtml: (html) => {
    const file = new URL('./src/data/snapshot.json', import.meta.url)
    const s = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')).settings ?? {}) : {}
    const name = String(s.name || '').trim()
    const tagline = String(s.tagline || '').trim()
    const description = name && tagline ? `${name}: ${tagline}` : tagline || name
    const img = String(s.heroImage || '')
    const ogImage = /^https:\/\//.test(img) ? img : /^[\w\-./]+$/.test(img) && img ? `https://www.shirarubin.com/images/${img.replace(/^\/?images\//, '')}` : ''
    return html
      .replace(/%SITE_NAME%/g, esc(name))
      .replace(/%SITE_DESCRIPTION%/g, esc(description))
      .replace('<!--%SITE_OG_IMAGE%-->', ogImage ? `<meta property="og:image" content="${esc(ogImage)}" />` : '')
  },
})

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), securityMeta(), siteMeta()],
  base: '/',
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
})
