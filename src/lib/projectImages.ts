import { getPageBackgroundImageKey } from './appearance';
import { loadLegacyOriginalDataUrl, resolveProjectImageDataUrl } from './imageStore';
import { PortfolioDocumentState } from '../types/portfolio';
import { createProjectAssetId, registerProjectImageAsset } from './projectAssets';

export interface ResolvedExportImages {
  images: Record<string, string>;
  missingOriginals: string[];
}

export async function ensureProjectImageLinks(state: PortfolioDocumentState): Promise<number> {
  const registrations: Array<Promise<boolean>> = [];
  for (const page of state.pages) {
    const background = page.background;
    if (background?.imageFileName) {
      registrations.push(registerProjectImageAsset(
        background.imageAssetId || `BG-${page.code}`,
        background.imageFileName,
        background.imageSha256 || ''
      ));
    }
  }
  for (const [slotId, crop] of Object.entries(state.crops)) {
    const index = crop.activeImageIndex ?? 0;
    const metadata = state.slotImageMetadata?.[slotId]?.[index];
    const fileName = metadata?.fileName || crop.fileName;
    if (!fileName) continue;
    registrations.push(registerProjectImageAsset(
      metadata?.assetId || crop.assetId || createProjectAssetId(slotId, index + 1),
      fileName,
      metadata?.sourceHash || crop.sourceHash || ''
    ));
  }
  const results = await Promise.all(registrations);
  return results.filter((success) => !success).length;
}

export async function resolveImagesForExport(
  state: PortfolioDocumentState,
  previews: Record<string, string>
): Promise<ResolvedExportImages> {
  const fileNames = new Map<string, {
    fileName: string;
    assetId?: string;
    sourceHash?: string;
    index: number;
  }>();

  for (const page of state.pages) {
    const key = getPageBackgroundImageKey(page.id);
    if (previews[key] && page.background?.imageFileName) {
      fileNames.set(key, {
        fileName: page.background.imageFileName,
        assetId: page.background.imageAssetId || `BG-${page.code}`,
        sourceHash: page.background.imageSha256,
        index: 0,
      });
    }
  }
  for (const [slotId, crop] of Object.entries(state.crops)) {
    if (!previews[slotId]) continue;
    const index = crop.activeImageIndex ?? 0;
    const metadata = state.slotImageMetadata?.[slotId]?.[index];
    const fileName = metadata?.fileName || crop.fileName;
    if (fileName) fileNames.set(slotId, {
      fileName,
      assetId: metadata?.assetId || crop.assetId || createProjectAssetId(slotId, index + 1),
      sourceHash: metadata?.sourceHash || crop.sourceHash,
      index,
    });
  }

  const images: Record<string, string> = {};
  const missingOriginals: string[] = [];
  await ensureProjectImageLinks(state);
  await Promise.all(Object.entries(previews).map(async ([key, preview]) => {
    const source = fileNames.get(key);
    let original = source
      ? await resolveProjectImageDataUrl(source.fileName, source.assetId, source.sourceHash)
      : null;
    if (!original) original = await loadLegacyOriginalDataUrl(key, source?.index ?? 0).catch(() => null);
    images[key] = original ?? preview;
    if (!original && source) missingOriginals.push(source.fileName);
  }));

  return { images, missingOriginals: Array.from(new Set(missingOriginals)) };
}
