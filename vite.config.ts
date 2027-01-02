import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Dev-only proxy so `npm run dev` on localhost:5173 can fetch all 31 real
// RSS/Atom/Podcast feeds (bypassing browser CORS strictly during local preview).
// Never runs in or affects production builds (`dist/` or `dist-firefox/`).
function devRssProxyPlugin(): Plugin {
  return {
    name: 'broadsheet-dev-rss-proxy',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__dev_rss_proxy', async (req, res) => {
        try {
          const reqUrl = new URL(req.url ?? '', 'http://localhost');
          const target = reqUrl.searchParams.get('url') ?? '';
          const parsed = new URL(target);
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            res.statusCode = 400;
            res.end('Invalid protocol');
            return;
          }

          const upstream = await fetch(parsed.toString(), {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) BroadsheetDev/1.0',
              Accept:
                'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
            },
            signal: AbortSignal.timeout(9000),
          });

          const body = await upstream.text();
          res.statusCode = upstream.status;
          res.setHeader(
            'Content-Type',
            upstream.headers.get('content-type') || 'application/xml; charset=utf-8'
          );
          res.end(body);
        } catch (err) {
          res.statusCode = 502;
          res.end(err instanceof Error ? err.message : 'Proxy fetch failed');
        }
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), devRssProxyPlugin()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        newtab: resolve(__dirname, 'src/newtab/index.html'),
        popup: resolve(__dirname, 'src/popup/index.html'),
      },
    },
  },
});
