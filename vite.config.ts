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

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), securityMeta()],
  base: '/',
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
})
