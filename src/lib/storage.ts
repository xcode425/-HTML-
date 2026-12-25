import { INITIAL_PORTFOLIO_STATE } from '../data/initialPortfolio';
import { PortfolioDocumentState, PortfolioPage } from '../types/portfolio';
import { normalizePagesByChapter } from './templates';

function insertAfterAnchorOrChapterEnd(
  pages: PortfolioPage[],
  toInsert: PortfolioPage[],
  anchorIds: string[],
  chapterId: string
): PortfolioPage[] {
  const nextPages = [...pages];
  for (const id of anchorIds) {
    const idx = nextPages.findIndex((p) => p.id === id);
    if (idx >= 0) {
      nextPages.splice(idx + 1, 0, ...toInsert);
      return nextPages;
    }
  }
  const lastInChapter = nextPages
    .map((p, idx) => (p.chapterId === chapterId ? idx : -1))
    .reduce((a, b) => Math.max(a, b), -1);
  if (lastInChapter >= 0) {
    nextPages.splice(lastInChapter + 1, 0, ...toInsert);
  } else {
    nextPages.push(...toInsert);
  }
  return nextPages;
}

const STORAGE_KEY = 'a4-portfolio-studio-state-v2';

export function loadPortfolioState(): PortfolioDocumentState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_PORTFOLIO_STATE;
    const parsed = JSON.parse(raw) as Partial<PortfolioDocumentState>;
    if (!parsed || !Array.isArray(parsed.chapters) || !Array.isArray(parsed.pages)) {
      return INITIAL_PORTFOLIO_STATE;
    }
    const parsedVersion = parsed.version ?? 1;
    let pages = parsed.pages.map((page) => {
      if (
        parsedVersion < 2 &&
        page.id === 'p-02-open-r' &&
        !page.content?.meta?.trim()
      ) {
        return {
          ...page,
          content: {
            ...page.content,
            meta: 'Curatorial & Operations',
          },
        };
      }
      return page;
    });

    if (parsedVersion < 3) {
      const hasFeatL = pages.some((p) => p.id === 'p-02-feat-l');
      const hasFeatR = pages.some((p) => p.id === 'p-02-feat-r');
      const seedFeatL = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-feat-l');
      const seedFeatR = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-feat-r');
      const toInsert = [
        !hasFeatL ? seedFeatL : null,
        !hasFeatR ? seedFeatR : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));
      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(pages, toInsert, ['p-02-open-r'], 'ch-02');
      }
    }

    if (parsedVersion < 4) {
      const hasCaseL = pages.some((p) => p.id === 'p-02-case-l');
      const hasCaseR = pages.some((p) => p.id === 'p-02-case-r');
      const seedCaseL = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-case-l');
      const seedCaseR = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-case-r');
      const toInsert = [
        !hasCaseL ? seedCaseL : null,
        !hasCaseR ? seedCaseR : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));
      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-02-feat-r', 'p-02-open-r'],
          'ch-02'
        );
      }
    }

    if (parsedVersion < 5) {
      pages = pages.map((page) => {
        if (page.id === 'p-02-case-l' && page.slotIds.length >= 9) {
          const nextRoles = [...page.slotRoles];
          nextRoles[8] = '跨页主视觉（合并 014–015）';
          return { ...page, slotRoles: nextRoles };
        }
        if (page.id === 'p-02-case-r' && page.templateId === 'editorial-case-right') {
          return {
            ...page,
            slotIds: ['02-18'],
            slotRoles: ['跨页主视觉（合并 014–015）'],
          };
        }
        return page;
      });
    }

    if (parsedVersion < 6) {
      const seedCaseL = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-case-l');
      pages = pages.map((page) => {
        if (page.id === 'p-02-case-l' && page.templateId === 'editorial-case-left') {
          const keptFirst = page.slotIds[0] || '02-10';
          const keptBleed = page.slotIds.includes('02-18')
            ? '02-18'
            : page.slotIds[page.slotIds.length - 1] || '02-18';
          return {
            ...page,
            slotIds: [keptFirst, keptBleed],
            slotRoles: ['缩略图 1', '跨页主视觉（合并 014–015）'],
            content: {
              ...page.content,
              body: page.content?.body?.trim()
                ? page.content.body
                : seedCaseL?.content.body ?? '',
            },
          };
        }
        return page;
      });
    }

    if (parsedVersion < 7) {
      const seedCaseL = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-case-l');
      pages = pages.map((page) => {
        if (page.id === 'p-02-case-l' && page.templateId === 'editorial-case-left') {
          const isDefaultMeta =
            !page.content?.meta?.trim() ||
            page.content.meta.includes('林知夏 / 周明远');
          return {
            ...page,
            content: {
              ...page.content,
              toc: page.content?.toc?.trim()
                ? page.content.toc
                : seedCaseL?.content.toc ?? '',
              meta: isDefaultMeta
                ? seedCaseL?.content.meta ?? ''
                : page.content.meta,
            },
          };
        }
        return page;
      });
    }

    if (parsedVersion < 8) {
      const hasStoryL = pages.some((p) => p.id === 'p-02-story-l');
      const hasStoryR = pages.some((p) => p.id === 'p-02-story-r');
      const seedStoryL = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-story-l');
      const seedStoryR = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-story-r');
      const toInsert = [
        !hasStoryL ? seedStoryL : null,
        !hasStoryR ? seedStoryR : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));
      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-02-case-r', 'p-02-feat-r'],
          'ch-02'
        );
      }
    }

    if (parsedVersion < 9) {
      const hasPosterL = pages.some((p) => p.id === 'p-02-poster-l');
      const hasPosterR = pages.some((p) => p.id === 'p-02-poster-r');
      const seedPosterL = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-poster-l');
      const seedPosterR = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-poster-r');
      const toInsert = [
        !hasPosterL ? seedPosterL : null,
        !hasPosterR ? seedPosterR : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));
      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-02-story-r', 'p-02-case-r'],
          'ch-02'
        );
      }
    }

    if (parsedVersion < 10) {
      pages = pages.map((page) => {
        if (
          page.id === 'p-02-poster-r' &&
          page.templateId === 'editorial-poster-right' &&
          page.slotIds.length < 4
        ) {
          const keptFirst = page.slotIds[0] || '02-26';
          return {
            ...page,
            slotIds: [
              keptFirst,
              page.slotIds[1] || '02-27',
              page.slotIds[2] || '02-28',
              page.slotIds[3] || '02-29',
            ],
            slotRoles: ['左上图版 1', '右上图版 2', '左下图版 3', '右下图版 4'],
          };
        }
        return page;
      });
    }

    if (parsedVersion < 12) {
      const hasIntroL = pages.some((p) => p.id === 'p-01-intro-l');
      const hasIntroR = pages.some((p) => p.id === 'p-01-intro-r');
      const seedIntroL = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-01-intro-l');
      const seedIntroR = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-01-intro-r');
      const toInsert = [
        !hasIntroL ? seedIntroL : null,
        !hasIntroR ? seedIntroR : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));
      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-02', 'p-01'],
          'ch-01'
        );
      }
    }

    if (parsedVersion < 13) {
      const hasQaL = pages.some((p) => p.id === 'p-01-qa-l');
      const hasQaR = pages.some((p) => p.id === 'p-01-qa-r');
      const seedQaL = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-01-qa-l');
      const seedQaR = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-01-qa-r');
      const toInsert = [
        !hasQaL ? seedQaL : null,
        !hasQaR ? seedQaR : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));
      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-01-intro-r', 'p-01-intro-l', 'p-02'],
          'ch-01'
        );
      }
    }

    if (parsedVersion < 14) {
      pages = pages.map((page) => {
        if (page.id === 'p-01-qa-r' && page.templateId === 'editorial-qa-right') {
          return {
            ...page,
            slotIds: [],
            slotRoles: [],
          };
        }
        return page;
      });
    }

    pages = normalizePagesByChapter(parsed.chapters, pages);

    return {
      version: Math.max(parsedVersion, 14),
      chapters: parsed.chapters,
      pages,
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
