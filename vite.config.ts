import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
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
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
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
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
