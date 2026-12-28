import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'save-portfolio-to-source',
        apply: 'serve',
        configureServer(server) {
          const snapshotPath = path.resolve(__dirname, 'src/data/portfolioSnapshot.json');
          let cachedSnapshot: { signature: string; revision: string; state: unknown } | null = null;

          const readSnapshot = () => {
            const stat = fs.statSync(snapshotPath);
            const signature = `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
            if (cachedSnapshot?.signature === signature) return cachedSnapshot;

            const raw = fs.readFileSync(snapshotPath, 'utf8');
            cachedSnapshot = {
              signature,
              revision: createHash('sha256').update(raw).digest('hex'),
              state: JSON.parse(raw),
            };
            return cachedSnapshot;
          };

          server.middlewares.use('/api/portfolio-snapshot', (request, response) => {
            const origin = request.headers.origin;
            if (origin && new URL(origin).host !== request.headers.host) {
              response.writeHead(403).end('Same-origin access only');
              return;
            }
            if (request.method !== 'GET') {
              response.writeHead(405).end('Method not allowed');
              return;
            }
            try {
              const snapshot = readSnapshot();
              const url = new URL(request.url ?? '/', 'http://localhost');
              response.setHeader('Cache-Control', 'no-store');
              if (url.searchParams.get('since') === snapshot.revision) {
                response.writeHead(304).end();
                return;
              }
              response.setHeader('Content-Type', 'application/json; charset=utf-8');
              response.end(JSON.stringify({ revision: snapshot.revision, state: snapshot.state }));
            } catch (error) {
              response.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
              response.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : '读取工程快照失败' }));
            }
          });

          server.middlewares.use('/api/save-portfolio', (request, response) => {
            const origin = request.headers.origin;
            if (origin && new URL(origin).host !== request.headers.host) {
              response.writeHead(403).end('Same-origin access only');
              return;
            }
            if (request.method !== 'POST') {
              response.writeHead(405).end('Method not allowed');
              return;
            }
            let body = '';
            request.on('data', (chunk: Buffer) => {
              body += chunk.toString();
              if (body.length > 5_000_000) request.destroy();
            });
            request.on('end', () => {
              try {
                const state = JSON.parse(body);
                if (!Number.isInteger(state.version) || !Array.isArray(state.pages) || !Array.isArray(state.chapters) || !state.settings || !state.crops) {
                  throw new Error('作品集数据格式无效');
                }
                const destination = path.resolve(__dirname, 'src/data/portfolioSnapshot.json');
                const temporary = `${destination}.tmp`;
                fs.writeFileSync(temporary, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
                fs.renameSync(temporary, destination);
                cachedSnapshot = null;
                response.setHeader('Content-Type', 'application/json; charset=utf-8');
                response.end(JSON.stringify({ ok: true, path: 'src/data/portfolioSnapshot.json', pages: state.pages.length }));
              } catch (error) {
                response.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
                response.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : '保存失败' }));
              }
            });
          });
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle shared React libraries for stable development updates.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: true,
      watch: {},
    },
  };
});
