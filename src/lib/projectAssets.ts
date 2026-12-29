export function createProjectAssetId(slotId: string, sequence: number): string {
  const safeSlotId = slotId.replace(/[^a-z0-9_-]/gi, '-');
  return `${safeSlotId}-${String(sequence).padStart(2, '0')}`;
}

export async function hashProjectImage(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
}

export async function registerProjectImageAsset(
  assetId: string,
  fileName: string,
  sha256: string
): Promise<boolean> {
  try {
    const response = await fetch('/api/register-project-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ assetId, fileName, sha256 }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
