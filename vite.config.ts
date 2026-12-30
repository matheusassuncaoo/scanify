import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/** Política única: vira <meta>, cabeçalho do preview, _headers (Netlify/Cloudflare) no build. */
const CSP = [
  "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:", "font-src 'self'", "media-src 'self' blob:", "connect-src 'self'", "manifest-src 'self'",
  "base-uri 'none'", "form-action 'none'",
].join('; ')
const HEADERS = {
  'Content-Security-Policy': `${CSP}; frame-ancestors 'none'`,
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Opener-Policy': 'same-origin',
}

const privacy: Plugin = {
  name: 'scanify-privacy',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
  generateBundle() {
    const lines = Object.entries(HEADERS).map(([name, value]) => `  ${name}: ${value}`)
    this.emitFile({ type: 'asset', fileName: '_headers', source: `/*\n${lines.join('\n')}\n` })
  },
}

const { version } = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')) as { version: string }

// https://vite.dev/config/
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: { assetsInlineLimit: 0, rollupOptions: { input: ['index.html', 'apresentacao.html'] } },
  preview: { headers: HEADERS },
  plugins: [react(), privacy, VitePWA({
    registerType: 'prompt',
    workbox: {
      importScripts: ['sw-privacy.js'],
      globPatterns: ['**/*.{js,mjs,css,html,txt,png,jpg,svg,woff2,gz,wasm,pfb,ttf}'],
      // O núcleo sem SIMD só serve a aparelhos antigos: baixado sob demanda.
      globIgnores: ['previa.png', 'ocr/tesseract-core-lstm.wasm.js', 'sw-privacy.js', 'pdf/cmaps/**', '**/*-{cyrillic,greek,vietnamese,extra}*'],
      maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      navigateFallbackDenylist: [/\.txt$/],
      cleanupOutdatedCaches: true,
      ignoreURLParametersMatching: [/^acao$/],
      runtimeCaching: [{ urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/(ocr|pdf)\//.test(url.pathname), handler: 'CacheFirst', options: { cacheName: 'motores' } }],
    },
    manifest: {
      id: './',
      name: 'Scanify',
      short_name: 'Scanify',
      description: 'Digitalize documentos no seu aparelho, sem enviar nada para servidores. / Scan documents on your device, with no uploads.',
      lang: 'pt-BR',
      categories: ['productivity', 'utilities'],
      theme_color: '#e9f0f2',
      background_color: '#e9f0f2',
      display: 'standalone',
      start_url: './',
      scope: './',
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
      shortcuts: [
        { name: 'Digitalizar / Scan', short_name: 'Scan', url: './?acao=escanear', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
        { name: 'Identidade / ID card', short_name: 'ID', url: './?acao=identidade', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
      ],
    },
  })],
})
