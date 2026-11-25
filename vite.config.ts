import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'node:fs';
import path from 'node:path';

/** Dev only: the model viewer can POST a canvas capture to /__shot?name=x.png (saved to .shots/). */
const shots = () => ({
  name: 'dev-shots',
  apply: 'serve' as const,
  configureServer(server: { middlewares: { use: (p: string, h: (req: any, res: any) => void) => void } }) {
    server.middlewares.use('/__shot', (req, res) => {
      const name = path.basename(new URL(req.url, 'http://x').searchParams.get('name') ?? 'shot.png');
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        fs.mkdirSync('.shots', { recursive: true });
        fs.writeFileSync(path.join('.shots', name), Buffer.concat(chunks));
        res.end('ok');
      });
    });
  },
});

export default defineConfig({
  plugins: [
    shots(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png', 'icon.svg'],
      manifest: {
        lang: 'uk',
        name: 'Барсик — котик-компаньйон',
        short_name: 'Барсик',
        description: 'Затишна гра-тамагочі: доглядай за котом Барсиком.',
        theme_color: '#3b2620',
        background_color: '#2a1a16',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webp,json,glb,woff2}'],
        runtimeCaching: [
          {
            // Optional art assets (room backgrounds, cat clips) — cache on first use.
            urlPattern: ({ url }) => url.pathname.startsWith('/art/'),
            handler: 'CacheFirst',
            options: { cacheName: 'barsik-art', expiration: { maxEntries: 80 } },
          },
        ],
      },
    }),
  ],
});
