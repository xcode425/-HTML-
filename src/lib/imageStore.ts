const DB_NAME = 'a4-portfolio-image-store';
const DB_VERSION = 2;
const STORE_NAME = 'slot-images';

interface StoredImageRecord {
  previewDataUrl: string;
  thumbnailVersion: 0 | 1;
  legacyOriginalDataUrl?: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function normalizeStoredCollection(value: unknown): StoredImageRecord[] {
  const values = typeof value === 'string' ? [value] : Array.isArray(value) ? value : [];
  return values.flatMap((item): StoredImageRecord[] => {
    if (typeof item === 'string' && item) {
      return [{ previewDataUrl: item, thumbnailVersion: 0, legacyOriginalDataUrl: item }];
    }
    if (item && typeof item === 'object' && 'previewDataUrl' in item) {
      const record = item as StoredImageRecord;
      return typeof record.previewDataUrl === 'string' && record.previewDataUrl
        ? [{ ...record, thumbnailVersion: record.thumbnailVersion === 1 ? 1 : 0 }]
        : [];
    }
    return [];
  });
}

function thumbnailFromImage(image: CanvasImageSource, width: number, height: number, maxEdge = 1280): string {
  const ratio = Math.min(1, maxEdge / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法生成图片预览');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const webp = canvas.toDataURL('image/webp', 0.84);
  return webp.startsWith('data:image/webp,') ? webp : canvas.toDataURL('image/jpeg', 0.84);
}

export async function readFileAsThumbnailDataUrl(file: File, maxEdge = 1280): Promise<{
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
}> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    return {
      dataUrl: thumbnailFromImage(bitmap, bitmap.width, bitmap.height, maxEdge),
      naturalWidth: bitmap.width,
      naturalHeight: bitmap.height,
    };
  } finally {
    bitmap.close();
  }
}

/** Convert a restored original into the compact preview format stored by the workbench. */
export async function makeThumbnailFromDataUrl(dataUrl: string): Promise<string> {
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error('无法读取旧图片'));
    image.src = dataUrl;
  });
  return thumbnailFromImage(image, image.naturalWidth || 1, image.naturalHeight || 1);
}

async function writeStoredCollection(slotId: string, records: StoredImageRecord[]): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    if (records.length) tx.objectStore(STORE_NAME).put(records, slotId);
    else tx.objectStore(STORE_NAME).delete(slotId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to migrate image collection'));
    tx.onabort = () => reject(tx.error ?? new Error('Failed to migrate image collection'));
  }).finally(() => db.close());
}

export async function saveSlotImage(slotId: string, dataUrl: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put([{ previewDataUrl: dataUrl, thumbnailVersion: 1 } satisfies StoredImageRecord], slotId);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to save image'));
    };
  });
}

export function normalizeImageCollection(value: unknown): string[] {
  return normalizeStoredCollection(value).map((record) => record.previewDataUrl);
}

export function moveImageInCollection(images: string[], fromIndex: number, toIndex: number): string[] {
  if (
    fromIndex < 0 || fromIndex >= images.length ||
    toIndex < 0 || toIndex >= images.length ||
    fromIndex === toIndex
  ) return [...images];
  const next = [...images];
  const [image] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, image);
  return next;
}

export function removeImageFromCollection(images: string[], index: number): string[] {
  return images.filter((_, itemIndex) => itemIndex !== index);
}

export function replaceImageInCollection(images: string[], index: number, dataUrl: string): string[] {
  const next = [...images];
  if (index >= 0 && index < next.length) next[index] = dataUrl;
  else next.push(dataUrl);
  return next;
}

async function updateSlotImageCollection(
  slotId: string,
  update: (images: StoredImageRecord[]) => StoredImageRecord[]
): Promise<StoredImageRecord[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    let nextImages: StoredImageRecord[] = [];
    const getRequest = store.get(slotId);
    getRequest.onsuccess = () => {
      nextImages = update(normalizeStoredCollection(getRequest.result));
      if (nextImages.length > 0) store.put(nextImages, slotId);
      else store.delete(slotId);
    };
    getRequest.onerror = () => tx.abort();
    tx.oncomplete = () => {
      db.close();
      resolve(nextImages);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to update image collection'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to update image collection'));
    };
  });
}

export function appendSlotImages(slotId: string, dataUrls: string[]): Promise<string[]> {
  return updateSlotImageCollection(slotId, (images) => [
    ...images,
    ...dataUrls.map((previewDataUrl) => ({ previewDataUrl, thumbnailVersion: 1 as const })),
  ]).then((records) => records.map((record) => record.previewDataUrl));
}

export function replaceSlotImageAt(
  slotId: string,
  index: number,
  dataUrl: string
): Promise<string[]> {
  return updateSlotImageCollection(slotId, (images) => {
    const next = [...images];
    if (index >= 0 && index < next.length) next[index] = { previewDataUrl: dataUrl, thumbnailVersion: 1 };
    else next.push({ previewDataUrl: dataUrl, thumbnailVersion: 1 });
    return next;
  }).then((records) => records.map((record) => record.previewDataUrl));
}

export function reorderSlotImages(
  slotId: string,
  fromIndex: number,
  toIndex: number
): Promise<string[]> {
  return updateSlotImageCollection(slotId, (images) => {
    if (fromIndex < 0 || fromIndex >= images.length || toIndex < 0 || toIndex >= images.length || fromIndex === toIndex) return images;
    const next = [...images];
    const [image] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, image);
    return next;
  }).then((records) => records.map((record) => record.previewDataUrl));
}

export function removeSlotImageAt(slotId: string, index: number): Promise<string[]> {
  return updateSlotImageCollection(slotId, (images) => images.filter((_, itemIndex) => itemIndex !== index))
    .then((records) => records.map((record) => record.previewDataUrl));
}

export async function deleteSlotImage(slotId: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(slotId);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to delete image'));
    };
  });
}

export async function loadAllSlotImages(): Promise<Record<string, string[]>> {
  const db = await openDb();
  const stored = await new Promise<Record<string, StoredImageRecord[]>>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const result: Record<string, StoredImageRecord[]> = {};
    const cursorReq = store.openCursor();
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        if (typeof cursor.key === 'string') {
          const images = normalizeStoredCollection(cursor.value);
          if (images.length > 0) result[cursor.key] = images;
        }
        cursor.continue();
      }
    };
    tx.oncomplete = () => {
      db.close();
      resolve(result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to read images'));
    };
  });
  db.close();

  const previews: Record<string, string[]> = {};
  for (const [slotId, records] of Object.entries(stored)) {
    let changed = false;
    const nextRecords = await Promise.all(records.map(async (record) => {
      if (record.thumbnailVersion === 1 || !record.legacyOriginalDataUrl) return record;
      try {
        const previewDataUrl = await makeThumbnailFromDataUrl(record.legacyOriginalDataUrl);
        changed = true;
        return { ...record, previewDataUrl, thumbnailVersion: 1 as const };
      } catch {
        return record;
      }
    }));
    previews[slotId] = nextRecords.map((record) => record.previewDataUrl);
    if (changed) await writeStoredCollection(slotId, nextRecords);
  }
  return previews;
}

export async function loadLegacyOriginalDataUrl(slotId: string, index = 0): Promise<string | null> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).get(slotId);
      request.onsuccess = () => resolve(normalizeStoredCollection(request.result)[index]?.legacyOriginalDataUrl ?? null);
      request.onerror = () => reject(request.error ?? new Error('Failed to read original image'));
    });
  } finally {
    db.close();
  }
}

export async function resolveProjectImageDataUrl(
  fileName: string,
  assetId?: string,
  sourceHash?: string
): Promise<string | null> {
  const queries = [
    assetId ? `id=${encodeURIComponent(assetId)}` : '',
    sourceHash ? `sha256=${encodeURIComponent(sourceHash)}` : '',
    fileName ? `name=${encodeURIComponent(fileName)}` : '',
  ].filter(Boolean);
  for (const query of queries) {
    try {
      const response = await fetch(`/api/project-image?${query}`, { cache: 'no-store' });
      if (!response.ok) continue;
      const blob = await response.blob();
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => reject(reader.error ?? new Error('Failed to read project image'));
        reader.readAsDataURL(blob);
      });
    } catch {
      // Try the next exact identifier and filename fallback.
    }
  }
  return null;
}

export async function clearAllSlotImages(): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to clear images'));
    };
  });
}

export function readFileAsDataUrl(file: File): Promise<{
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const img = new Image();
      img.onload = () => {
        resolve({
          dataUrl,
          naturalWidth: img.naturalWidth || 1,
          naturalHeight: img.naturalHeight || 1,
        });
      };
      img.onerror = () => reject(new Error('无法读取图片尺寸'));
      img.src = dataUrl;
    };
    reader.onerror = () => reject(new Error('文件读取失败'));
    reader.readAsDataURL(file);
  });
}

export function readImageDimensions(dataUrl: string): Promise<{ naturalWidth: number; naturalHeight: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({
      naturalWidth: img.naturalWidth || 1,
      naturalHeight: img.naturalHeight || 1,
    });
    img.onerror = () => reject(new Error('无法读取图片尺寸'));
    img.src = dataUrl;
  });
}
