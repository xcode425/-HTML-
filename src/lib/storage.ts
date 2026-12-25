import { INITIAL_PORTFOLIO_STATE } from '../data/initialPortfolio';
import { PortfolioDocumentState } from '../types/portfolio';

const STORAGE_KEY = 'a4-portfolio-studio-state-v2';

export function loadPortfolioState(): PortfolioDocumentState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_PORTFOLIO_STATE;
    const parsed = JSON.parse(raw) as Partial<PortfolioDocumentState>;
    if (!parsed || !Array.isArray(parsed.chapters) || !Array.isArray(parsed.pages)) {
      return INITIAL_PORTFOLIO_STATE;
    }
    return {
      version: parsed.version ?? 1,
      chapters: parsed.chapters,
      pages: parsed.pages,
      crops: parsed.crops ?? {},
      settings: {
        ...INITIAL_PORTFOLIO_STATE.settings,
        ...(parsed.settings ?? {}),
      },
    };
  } catch {
    return INITIAL_PORTFOLIO_STATE;
  }
}

export function savePortfolioState(state: PortfolioDocumentState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / privacy mode failures gracefully
  }
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Attempt to match an uploaded filename (e.g. "02-01_主图.jpg" or "02-01.png")
 * to an existing slot ID in the portfolio.
 */
export function matchFilenameToSlotId(fileName: string, validSlotIds: string[]): string | null {
  const baseName = fileName.replace(/\.[^/.]+$/, '').trim();
  // Exact match
  if (validSlotIds.includes(baseName)) return baseName;
  // Pattern match like 02-01 anywhere in filename (word-ish boundary)
  const regexMatch = baseName.match(/(?:^|[^0-9])(\d{2}-\d{2})(?:[^0-9]|$)/);
  if (regexMatch && validSlotIds.includes(regexMatch[1])) {
    return regexMatch[1];
  }
  return null;
}

/**
 * Suggest the next unused slot ID within a chapter prefix, e.g. "02-10".
 */
export function getNextSlotId(chapterNumber: string, existingSlotIds: string[]): string {
  const prefix = `${chapterNumber}-`;
  let maxNum = 0;
  for (const id of existingSlotIds) {
    if (id.startsWith(prefix)) {
      const n = parseInt(id.slice(prefix.length), 10);
      if (!Number.isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(2, '0')}`;
}
