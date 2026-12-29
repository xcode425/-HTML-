export async function saveProjectOutput(fileName: string, blob: Blob): Promise<boolean> {
  try {
    const response = await fetch(`/api/save-project-output?name=${encodeURIComponent(fileName)}`, {
      method: 'POST',
      headers: { 'Content-Type': blob.type || 'application/octet-stream' },
      body: blob,
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function saveProjectBackup(fileName: string, blob: Blob): Promise<boolean> {
  try {
    const response = await fetch(`/api/save-project-backup?name=${encodeURIComponent(fileName)}`, {
      method: 'POST',
      headers: { 'Content-Type': blob.type || 'application/octet-stream' },
      body: blob,
    });
    return response.ok;
  } catch {
    return false;
  }
}
