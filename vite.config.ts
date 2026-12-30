import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'save-portfolio-to-project',
        apply: 'serve',
        configureServer(server) {
          const externalProjectRootPath = path.resolve(__dirname, '..', '个人zine');
          const externalProjectDataPath = path.join(externalProjectRootPath, '01-项目数据');
          const externalSnapshotPath = path.join(externalProjectDataPath, 'portfolioSnapshot.json');
          const previewProjectRootPath = path.resolve(__dirname, 'src', 'data', 'preview-project');
          const previewProjectDataPath = path.join(previewProjectRootPath, '01-项目数据');
          const useExternalProjectData = process.env.WORKBENCH_USE_REPO_PREVIEW !== '1'
            && fs.existsSync(externalSnapshotPath);
          const projectRootPath = useExternalProjectData ? externalProjectRootPath : previewProjectRootPath;
          const projectDataPath = useExternalProjectData ? externalProjectDataPath : previewProjectDataPath;
          // Keep the tracked repository snapshot authoritative so layouts move
          // between computers with Git. The adjacent personalzine project is
          // synchronized as a local mirror when it exists.
          const snapshotPath = path.join(previewProjectDataPath, 'portfolioSnapshot.json');
          const localImageMapPath = path.join(previewProjectDataPath, 'local-image-map.json');
          const projectAssetLinksPath = path.join(projectDataPath, '素材链接');
          const projectOutputPath = path.join(projectRootPath, '02-产出');
          let cachedSnapshot: { signature: string; revision: string; state: unknown } | null = null;
          const imageExtensions = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.tif', '.tiff']);
          let cachedImageIndex: {
            signature: string;
            byName: Map<string, string[]>;
            byHash: Map<string, string>;
          } | null = null;

          type LocalImageEntry = {
            path?: string;
            assetId?: string;
            fileName?: string;
            sourceHash?: string;
            [key: string]: unknown;
          };
          type LocalImageMap = {
            version: number;
            images: Record<string, LocalImageEntry[]>;
            crops: Record<string, unknown>;
          };

          const emptyLocalImageMap = (): LocalImageMap => ({ version: 1, images: {}, crops: {} });
          const readLocalImageMap = (): { map: LocalImageMap; raw: string; signature: string } => {
            if (!fs.existsSync(localImageMapPath)) return { map: emptyLocalImageMap(), raw: '', signature: 'missing' };
            const stat = fs.statSync(localImageMapPath);
            const raw = fs.readFileSync(localImageMapPath, 'utf8');
            const parsed = JSON.parse(raw) as Partial<LocalImageMap>;
            const map: LocalImageMap = {
              version: Number.isInteger(parsed.version) ? Number(parsed.version) : 1,
              images: parsed.images && typeof parsed.images === 'object' ? parsed.images : {},
              crops: parsed.crops && typeof parsed.crops === 'object' ? parsed.crops : {},
            };
            return { map, raw, signature: `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}` };
          };

          const resolveLocalImagePath = (entry: LocalImageEntry): string | null => {
            if (!entry.path || typeof entry.path !== 'string') return null;
            const candidate = path.isAbsolute(entry.path)
              ? entry.path
              : path.resolve(path.dirname(localImageMapPath), entry.path);
            return fs.existsSync(candidate) && fs.statSync(candidate).isFile() ? candidate : null;
          };

          const metadataFromLocalMap = (map: LocalImageMap) => Object.fromEntries(
            Object.entries(map.images).map(([slotId, entries]) => [
              slotId,
              entries.map(({ path: _localPath, ...metadata }) => metadata),
            ])
          );

          const writeLocalImageMap = (map: LocalImageMap) => {
            fs.mkdirSync(previewProjectDataPath, { recursive: true });
            const temporary = `${localImageMapPath}.${process.pid}.tmp`;
            fs.writeFileSync(temporary, `${JSON.stringify(map, null, 2)}\n`, 'utf8');
            fs.renameSync(temporary, localImageMapPath);
          };

          const readSnapshot = () => {
            const stat = fs.statSync(snapshotPath);
            const localImageMap = readLocalImageMap();
            const signature = `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}:${localImageMap.signature}`;
            if (cachedSnapshot?.signature === signature) return cachedSnapshot;

            const raw = fs.readFileSync(snapshotPath, 'utf8');
            const sharedState = JSON.parse(raw) as Record<string, unknown>;
            const localState = {
              ...sharedState,
              crops: localImageMap.map.crops,
              slotImageMetadata: metadataFromLocalMap(localImageMap.map),
            };
            cachedSnapshot = {
              signature,
              revision: createHash('sha256').update(raw).update(localImageMap.raw).digest('hex'),
              state: localState,
            };
            return cachedSnapshot;
          };

          const readProjectImageIndex = () => {
            const files: Array<{ fullPath: string; name: string; size: number; mtimeMs: number }> = [];
            const visit = (directory: string) => {
              if (!fs.existsSync(directory)) return;
              for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
                const fullPath = path.join(directory, entry.name);
                if (entry.isDirectory()) {
                  if (fullPath === projectDataPath || fullPath === projectOutputPath) continue;
                  visit(fullPath);
                } else if (entry.isFile() && imageExtensions.has(path.extname(entry.name).toLocaleLowerCase())) {
                  const stat = fs.statSync(fullPath);
                  files.push({ fullPath, name: entry.name, size: stat.size, mtimeMs: stat.mtimeMs });
                }
              }
            };
            visit(projectRootPath);
            files.sort((left, right) => left.fullPath.localeCompare(right.fullPath));
            const signature = files.map((file) => `${file.fullPath}:${file.size}:${file.mtimeMs}`).join('|');
            if (cachedImageIndex?.signature === signature) return cachedImageIndex;
            const byName = new Map<string, string[]>();
            const byHash = new Map<string, string>();
            for (const file of files) {
              const key = file.name.toLocaleLowerCase();
              byName.set(key, [...(byName.get(key) ?? []), file.fullPath]);
              const hash = createHash('sha256').update(fs.readFileSync(file.fullPath)).digest('hex');
              if (!byHash.has(hash)) byHash.set(hash, file.fullPath);
            }
            cachedImageIndex = { signature, byName, byHash };
            return cachedImageIndex;
          };

          const sendProjectImage = (imagePath: string, response: ServerResponse) => {
            const contentTypes: Record<string, string> = {
              '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
              '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp',
              '.tif': 'image/tiff', '.tiff': 'image/tiff',
            };
            response.setHeader('Content-Type', contentTypes[path.extname(imagePath).toLocaleLowerCase()] ?? 'application/octet-stream');
            response.setHeader('Cache-Control', 'no-store');
            fs.createReadStream(imagePath).pipe(response);
          };

          server.middlewares.use('/api/project-image', (request, response) => {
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
              const url = new URL(request.url ?? '/', 'http://localhost');
              const assetId = url.searchParams.get('id')?.trim();
              if (assetId) {
                if (!/^[a-z0-9_-]+$/i.test(assetId)) {
                  response.writeHead(400).end('Invalid project asset ID');
                  return;
                }
                const mappedImage = Object.values(readLocalImageMap().map.images)
                  .flat()
                  .find((entry) => entry.assetId?.toLocaleLowerCase() === assetId.toLocaleLowerCase());
                const mappedPath = mappedImage ? resolveLocalImagePath(mappedImage) : null;
                if (mappedPath) {
                  sendProjectImage(mappedPath, response);
                  return;
                }
                const aliasFiles = fs.existsSync(projectAssetLinksPath)
                  ? fs.readdirSync(projectAssetLinksPath)
                    .filter((entry) => path.parse(entry).name.toLocaleLowerCase() === assetId.toLocaleLowerCase())
                    .map((entry) => path.join(projectAssetLinksPath, entry))
                    .filter((entry) => fs.statSync(entry).isFile())
                  : [];
                if (aliasFiles.length === 1) {
                  sendProjectImage(aliasFiles[0], response);
                  return;
                }
                if (aliasFiles.length > 1) {
                  response.writeHead(409).end('More than one numbered link has this ID');
                  return;
                }
                response.writeHead(404).end('Numbered project image is not registered');
                return;
              }
              const sha256 = url.searchParams.get('sha256')?.trim().toLocaleLowerCase();
              if (sha256) {
                if (!/^[a-f0-9]{64}$/.test(sha256)) {
                  response.writeHead(400).end('Invalid SHA-256 image hash');
                  return;
                }
                const mappedImage = Object.values(readLocalImageMap().map.images)
                  .flat()
                  .find((entry) => entry.sourceHash?.toLocaleLowerCase() === sha256);
                const mappedPath = mappedImage ? resolveLocalImagePath(mappedImage) : null;
                if (mappedPath) {
                  sendProjectImage(mappedPath, response);
                  return;
                }
                const imagePath = readProjectImageIndex().byHash.get(sha256);
                if (!imagePath) {
                  response.writeHead(404).end('Original image hash not found in the project folder');
                  return;
                }
                sendProjectImage(imagePath, response);
                return;
              }
              const name = url.searchParams.get('name')?.trim();
              if (!name || path.basename(name) !== name) {
                response.writeHead(400).end('Image file name required');
                return;
              }
              const mappedImage = Object.values(readLocalImageMap().map.images)
                .flat()
                .find((entry) => entry.fileName?.toLocaleLowerCase() === name.toLocaleLowerCase());
              const mappedPath = mappedImage ? resolveLocalImagePath(mappedImage) : null;
              if (mappedPath) {
                sendProjectImage(mappedPath, response);
                return;
              }
              const matches = readProjectImageIndex().byName.get(name.toLocaleLowerCase()) ?? [];
              if (matches.length === 0) {
                response.writeHead(404).end('Original image not found in the project folder');
                return;
              }
              if (matches.length > 1) {
                response.writeHead(409).end('Multiple project images have this file name');
                return;
              }
              sendProjectImage(matches[0], response);
            } catch (error) {
              response.writeHead(500).end(error instanceof Error ? error.message : 'Unable to read project image');
            }
          });

          server.middlewares.use('/api/register-project-image', (request, response) => {
            const origin = request.headers.origin;
            if (origin && new URL(origin).host !== request.headers.host) {
              response.writeHead(403).end('Same-origin access only');
              return;
            }
            if (request.method !== 'POST') {
              response.writeHead(405).end('Method not allowed');
              return;
            }
            const bodyChunks: Buffer[] = [];
            let bodySize = 0;
            request.on('data', (chunk: Buffer) => {
              bodySize += chunk.length;
              if (bodySize > 20_000) {
                response.writeHead(413).end('Request body is too large');
                request.destroy();
                return;
              }
              bodyChunks.push(chunk);
            });
            request.on('end', () => {
              if (response.writableEnded) return;
              try {
                const payload = JSON.parse(Buffer.concat(bodyChunks, bodySize).toString('utf8')) as { assetId?: string; fileName?: string; sha256?: string };
                const assetId = payload.assetId?.trim() ?? '';
                const fileName = payload.fileName?.trim() ?? '';
                const sha256 = payload.sha256?.trim().toLocaleLowerCase() ?? '';
                if (!/^[a-z0-9_-]+$/i.test(assetId) || !fileName || path.basename(fileName) !== fileName || (sha256 && !/^[a-f0-9]{64}$/.test(sha256))) {
                  response.writeHead(400).end('Invalid numbered image mapping');
                  return;
                }
                const imageIndex = readProjectImageIndex();
                const byHash = sha256 ? imageIndex.byHash.get(sha256) : undefined;
                const matchingNames = imageIndex.byName.get(fileName.toLocaleLowerCase()) ?? [];
                const source = sha256 ? byHash ?? null : matchingNames.length === 1 ? matchingNames[0] : null;
                if (!source) {
                  response.writeHead(matchingNames.length > 1 ? 409 : 404).end(matchingNames.length > 1
                    ? 'Duplicate file names require an exact uploaded image hash'
                    : 'Original image is not yet in the project folder');
                  return;
                }
                fs.mkdirSync(projectAssetLinksPath, { recursive: true });
                const extension = path.extname(source).toLocaleLowerCase();
                const aliasPath = path.join(projectAssetLinksPath, `${assetId}${extension}`);
                const matchingAliases = fs.readdirSync(projectAssetLinksPath)
                  .filter((entry) => path.parse(entry).name.toLocaleLowerCase() === assetId.toLocaleLowerCase());
                for (const entry of matchingAliases) fs.unlinkSync(path.join(projectAssetLinksPath, entry));
                fs.linkSync(source, aliasPath);
                const slotId = assetId.replace(/-\d{2}$/i, '');
                if (slotId && slotId !== assetId) {
                  const localMap = readLocalImageMap().map;
                  const entries = [...(localMap.images[slotId] ?? [])].filter((entry) => entry.assetId !== assetId);
                  entries.push({ assetId, fileName: path.basename(source), sourceHash: sha256 || undefined, path: aliasPath });
                  localMap.images[slotId] = entries;
                  writeLocalImageMap(localMap);
                }
                response.setHeader('Content-Type', 'application/json; charset=utf-8');
                response.end(JSON.stringify({ ok: true, assetId, sourceName: path.basename(source) }));
              } catch (error) {
                response.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
                response.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : 'Unable to register project image' }));
              }
            });
          });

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
            const bodyChunks: Buffer[] = [];
            let bodySize = 0;
            request.on('data', (chunk: Buffer) => {
              bodySize += chunk.length;
              if (bodySize > 5_000_000) {
                response.writeHead(413).end('Request body is too large');
                request.destroy();
                return;
              }
              bodyChunks.push(chunk);
            });
            request.on('end', () => {
              if (response.writableEnded) return;
              try {
                const state = JSON.parse(Buffer.concat(bodyChunks, bodySize).toString('utf8')) as Record<string, unknown>;
                if (!Number.isInteger(state.version) || !Array.isArray(state.pages) || !Array.isArray(state.chapters) || !state.settings) {
                  throw new Error('作品集数据格式无效');
                }
                const localMap = readLocalImageMap().map;
                if (Object.prototype.hasOwnProperty.call(state, 'crops')) {
                  localMap.crops = state.crops && typeof state.crops === 'object'
                    ? state.crops as Record<string, unknown>
                    : {};
                }
                if (Object.prototype.hasOwnProperty.call(state, 'slotImageMetadata')) {
                  const incomingMetadata = state.slotImageMetadata && typeof state.slotImageMetadata === 'object'
                    ? state.slotImageMetadata as Record<string, LocalImageEntry[]>
                    : {};
                  const imageIndex = readProjectImageIndex();
                  const nextImages: Record<string, LocalImageEntry[]> = {};
                  for (const [slotId, entries] of Object.entries(incomingMetadata)) {
                    nextImages[slotId] = (Array.isArray(entries) ? entries : []).map((entry) => {
                      const previous = (localMap.images[slotId] ?? []).find((candidate) =>
                        (entry.assetId && candidate.assetId === entry.assetId)
                        || (entry.sourceHash && candidate.sourceHash === entry.sourceHash)
                        || (entry.fileName && candidate.fileName === entry.fileName)
                      );
                      const previousPath = previous ? resolveLocalImagePath(previous) : null;
                      const aliasMatches = entry.assetId && fs.existsSync(projectAssetLinksPath)
                        ? fs.readdirSync(projectAssetLinksPath)
                          .filter((file) => path.parse(file).name.toLocaleLowerCase() === entry.assetId?.toLocaleLowerCase())
                          .map((file) => path.join(projectAssetLinksPath, file))
                        : [];
                      const sourcePath = entry.sourceHash
                        ? imageIndex.byHash.get(entry.sourceHash.toLocaleLowerCase())
                        : undefined;
                      const nameMatches = entry.fileName
                        ? imageIndex.byName.get(entry.fileName.toLocaleLowerCase()) ?? []
                        : [];
                      const resolvedPath = previousPath
                        ?? (aliasMatches.length === 1 ? aliasMatches[0] : null)
                        ?? sourcePath
                        ?? (nameMatches.length === 1 ? nameMatches[0] : undefined);
                      return { ...entry, ...(resolvedPath ? { path: resolvedPath } : {}) };
                    });
                  }
                  localMap.images = nextImages;
                }
                const sharedState = { ...state };
                delete sharedState.crops;
                delete sharedState.slotImageMetadata;
                const timestamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
                const backupName = `project-${timestamp}.json`;
                const repositoryBackupsPath = path.join(previewProjectDataPath, 'backups');
                fs.mkdirSync(repositoryBackupsPath, { recursive: true });
                if (fs.existsSync(snapshotPath)) {
                  fs.copyFileSync(snapshotPath, path.join(repositoryBackupsPath, backupName));
                }
                if (useExternalProjectData && fs.existsSync(externalSnapshotPath)) {
                  const externalBackupsPath = path.join(externalProjectDataPath, 'backups');
                  fs.mkdirSync(externalBackupsPath, { recursive: true });
                  fs.copyFileSync(externalSnapshotPath, path.join(externalBackupsPath, backupName));
                }
                // Persist local-only image state first. If the shared snapshot write
                // later fails, extra map entries are harmless and the old layout
                // remains readable. This avoids a new layout pointing at a map that
                // was never written.
                writeLocalImageMap(localMap);
                const serializedState = `${JSON.stringify(sharedState, null, 2)}\n`;
                const writeSnapshot = (destination: string) => {
                  const temporary = `${destination}.${process.pid}.tmp`;
                  fs.writeFileSync(temporary, serializedState, 'utf8');
                  fs.renameSync(temporary, destination);
                };
                fs.mkdirSync(previewProjectDataPath, { recursive: true });
                writeSnapshot(snapshotPath);
                if (useExternalProjectData && externalSnapshotPath !== snapshotPath) {
                  fs.mkdirSync(externalProjectDataPath, { recursive: true });
                  writeSnapshot(externalSnapshotPath);
                }
                cachedSnapshot = null;
                response.setHeader('Content-Type', 'application/json; charset=utf-8');
                response.end(JSON.stringify({
                  ok: true,
                  paths: [
                    'src/data/preview-project/01-项目数据/portfolioSnapshot.json',
                    'src/data/preview-project/01-项目数据/local-image-map.json',
                    ...(useExternalProjectData ? ['个人zine/01-项目数据/portfolioSnapshot.json'] : []),
                  ],
                  pages: state.pages.length,
                }));
              } catch (error) {
                response.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
                response.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : '保存失败' }));
              }
            });
          });

          server.middlewares.use('/api/save-project-output', (request, response) => {
            const origin = request.headers.origin;
            if (origin && new URL(origin).host !== request.headers.host) {
              response.writeHead(403).end('Same-origin access only');
              return;
            }
            if (request.method !== 'POST') {
              response.writeHead(405).end('Method not allowed');
              return;
            }
            try {
              const url = new URL(request.url ?? '/', 'http://localhost');
              const name = url.searchParams.get('name')?.trim();
              if (!name || path.basename(name) !== name || /[<>:"/\\|?*\x00-\x1f]/.test(name)) {
                response.writeHead(400).end('A safe output file name is required');
                return;
              }
              fs.mkdirSync(projectOutputPath, { recursive: true });
              const destination = path.join(projectOutputPath, name);
              const temporary = `${destination}.${process.pid}.tmp`;
              const output = fs.createWriteStream(temporary);
              output.on('error', (error) => {
                fs.rmSync(temporary, { force: true });
                if (!response.headersSent) response.writeHead(500);
                response.end(error.message);
              });
              output.on('finish', () => {
                try {
                  fs.renameSync(temporary, destination);
                  response.setHeader('Content-Type', 'application/json; charset=utf-8');
                  response.end(JSON.stringify({ ok: true, path: `个人zine/02-产出/${name}` }));
                } catch (error) {
                  fs.rmSync(temporary, { force: true });
                  response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
                  response.end(error instanceof Error ? error.message : 'Unable to save project output');
                }
              });
              request.pipe(output);
            } catch (error) {
              response.writeHead(500).end(error instanceof Error ? error.message : 'Unable to save project output');
            }
          });

          server.middlewares.use('/api/save-project-backup', (request, response) => {
            const origin = request.headers.origin;
            if (origin && new URL(origin).host !== request.headers.host) {
              response.writeHead(403).end('Same-origin access only');
              return;
            }
            if (request.method !== 'POST') {
              response.writeHead(405).end('Method not allowed');
              return;
            }
            try {
              const url = new URL(request.url ?? '/', 'http://localhost');
              const name = url.searchParams.get('name')?.trim();
              if (!name || path.basename(name) !== name || /[<>:"/\\|?*\x00-\x1f]/.test(name)) {
                response.writeHead(400).end('A safe backup file name is required');
                return;
              }
              const repositoryBackupsPath = path.join(previewProjectDataPath, 'backups');
              fs.mkdirSync(repositoryBackupsPath, { recursive: true });
              const destination = path.join(repositoryBackupsPath, name);
              const temporary = `${destination}.${process.pid}.tmp`;
              const output = fs.createWriteStream(temporary);
              output.on('error', (error) => {
                fs.rmSync(temporary, { force: true });
                if (!response.headersSent) response.writeHead(500);
                response.end(error.message);
              });
              output.on('finish', () => {
                try {
                  fs.renameSync(temporary, destination);
                  if (useExternalProjectData) {
                    const externalBackupsPath = path.join(externalProjectDataPath, 'backups');
                    fs.mkdirSync(externalBackupsPath, { recursive: true });
                    fs.copyFileSync(destination, path.join(externalBackupsPath, name));
                  }
                  response.setHeader('Content-Type', 'application/json; charset=utf-8');
                  response.end(JSON.stringify({ ok: true, paths: [
                    `src/data/preview-project/01-项目数据/backups/${name}`,
                    ...(useExternalProjectData ? [`个人zine/01-项目数据/backups/${name}`] : []),
                  ] }));
                } catch (error) {
                  fs.rmSync(temporary, { force: true });
                  response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
                  response.end(error instanceof Error ? error.message : 'Unable to save project backup');
                }
              });
              request.pipe(output);
            } catch (error) {
              response.writeHead(500).end(error instanceof Error ? error.message : 'Unable to save project backup');
            }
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
      fs: { allow: [path.resolve(__dirname, '..')] },
    },
  };
});
