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

// A new key ensures older browser drafts cannot mask the current project snapshot.
const STORAGE_KEY = 'a4-portfolio-studio-state-v3';
const SOURCE_KEY = `${STORAGE_KEY}-source`;
const PREVIOUS_DRAFT_KEY = `${STORAGE_KEY}-previous-draft`;
const SOURCE_REVISION = JSON.stringify(INITIAL_PORTFOLIO_STATE);

function parseStoredSourceSnapshot(raw: string | null): PortfolioDocumentState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PortfolioDocumentState>;
    if (
      Array.isArray(parsed.chapters)
      && Array.isArray(parsed.pages)
      && parsed.settings
      && parsed.crops
    ) return parsed as PortfolioDocumentState;
  } catch {
    // Fall back to the legacy draft migration when no valid source snapshot was stored.
  }
  return null;
}

const MISSING_VALUE = Symbol('missing-value');
type MissingValue = typeof MISSING_VALUE;

function jsonEqual(left: unknown | MissingValue, right: unknown | MissingValue): boolean {
  if (left === MISSING_VALUE || right === MISSING_VALUE) return left === right;
  return JSON.stringify(left) === JSON.stringify(right);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function mergeEntityArrays(
  local: unknown[],
  base: unknown[] | MissingValue,
  remote: unknown[]
): unknown[] | null {
  const arrays = [local, ...(base === MISSING_VALUE ? [] : [base]), remote];
  if (!arrays.some((items) => items.length > 0) || arrays.some((items) =>
    items.some((item) => !isRecord(item) || typeof item.id !== 'string')
  )) return null;

  const baseItems = base === MISSING_VALUE ? [] : base;
  const baseById = new Map(baseItems.map((item) => [(item as { id: string }).id, item]));
  const localById = new Map(local.map((item) => [(item as { id: string }).id, item]));
  const remoteById = new Map(remote.map((item) => [(item as { id: string }).id, item]));
  const baseOrder = baseItems.map((item) => (item as { id: string }).id);
  const localOrder = local.map((item) => (item as { id: string }).id);
  const remoteOrder = remote.map((item) => (item as { id: string }).id);
  const sameOrder = (left: string[], right: string[]) => JSON.stringify(left) === JSON.stringify(right);
  const preferredOrder = sameOrder(localOrder, baseOrder)
    ? remoteOrder
    : sameOrder(remoteOrder, baseOrder)
      ? localOrder
      : [...localOrder, ...remoteOrder.filter((id) => !localById.has(id))];
  const allIds = new Set([...baseOrder, ...localOrder, ...remoteOrder]);
  const mergedById = new Map<string, unknown>();

  for (const id of allIds) {
    const baseItem = baseById.has(id) ? baseById.get(id) : MISSING_VALUE;
    const localItem = localById.has(id) ? localById.get(id) : MISSING_VALUE;
    const remoteItem = remoteById.has(id) ? remoteById.get(id) : MISSING_VALUE;
    const merged = mergeSyncValue(localItem, baseItem, remoteItem);
    if (merged !== MISSING_VALUE) mergedById.set(id, merged);
  }

  return [...preferredOrder, ...[...mergedById.keys()].filter((id) => !preferredOrder.includes(id))]
    .filter((id) => mergedById.has(id))
    .map((id) => mergedById.get(id));
}

function mergeSyncValue(
  local: unknown | MissingValue,
  base: unknown | MissingValue,
  remote: unknown | MissingValue
): unknown | MissingValue {
  if (jsonEqual(local, base)) return remote;
  if (jsonEqual(remote, base) || jsonEqual(local, remote)) return local;

  if (Array.isArray(local) && Array.isArray(remote)) {
    const baseArray = base === MISSING_VALUE || Array.isArray(base) ? base : MISSING_VALUE;
    const mergedEntities = mergeEntityArrays(local, baseArray, remote);
    return mergedEntities ?? local;
  }

  if (isRecord(local) && isRecord(remote)) {
    const baseRecord: Record<string, unknown> = isRecord(base) ? base : {};
    const localRecord = local as Record<string, unknown>;
    const remoteRecord = remote as Record<string, unknown>;
    const keys = new Set([...Object.keys(baseRecord), ...Object.keys(localRecord), ...Object.keys(remoteRecord)]);
    const merged: Record<string, unknown> = {};
    for (const key of keys) {
      const baseValue = Object.hasOwn(baseRecord, key) ? baseRecord[key] : MISSING_VALUE;
      const localValue = Object.hasOwn(localRecord, key) ? localRecord[key] : MISSING_VALUE;
      const remoteValue = Object.hasOwn(remoteRecord, key) ? remoteRecord[key] : MISSING_VALUE;
      const nextValue = mergeSyncValue(localValue, baseValue, remoteValue);
      if (nextValue !== MISSING_VALUE) merged[key] = nextValue;
    }
    return merged;
  }

  // Keep a local edit when both workbenches changed the same value independently.
  return local;
}

/** Merge a new project snapshot while preserving unsaved edits made in this workbench. */
export function mergePortfolioSnapshotUpdate(
  local: PortfolioDocumentState,
  previousSnapshot: PortfolioDocumentState,
  nextSnapshot: PortfolioDocumentState
): PortfolioDocumentState {
  const merged = mergeSyncValue(local, previousSnapshot, nextSnapshot) as PortfolioDocumentState;
  let migrated = merged;
  if (previousSnapshot.version < 53 && nextSnapshot.version >= 53) {
    const workspaceSeed = nextSnapshot.pages.find((page) => page.id === 'p-03-ws-r');
    migrated = {
      ...migrated,
      version: Math.max(migrated.version, 53),
      pages: migrated.pages.map((page) => page.id !== 'p-03-ws-r'
        ? page
        : {
            ...page,
            content: {
              ...page.content,
              title: page.content.title?.trim() || workspaceSeed?.content.title || 'Studio Space',
            },
            hiddenTextFrameIds: (page.hiddenTextFrameIds ?? [])
              .filter((id) => id !== `${page.id}-title`),
          }),
    };
  }
  if (previousSnapshot.version < 54 && nextSnapshot.version >= 54) {
    const guidePageSeed = nextSnapshot.pages.find((page) => page.id === 'p-04-open5-r');
    migrated = {
      ...migrated,
      version: Math.max(migrated.version, 54),
      pages: migrated.pages.map((page) => page.id !== 'p-04-open5-r'
        ? page
        : {
            ...page,
            content: {
              ...page.content,
              title: !page.content.title?.trim()
                || page.content.title === '说明指南'
                || page.content.title === '说明\n指南'
                ? guidePageSeed?.content.title || page.content.title
                : page.content.title,
            },
            hiddenTextFrameIds: (page.hiddenTextFrameIds ?? [])
              .filter((id) => id !== `${page.id}-title`),
            textFrameGeometryOverrides: {
              ...(page.textFrameGeometryOverrides ?? {}),
              [`${page.id}-title`]: {
                ...(page.textFrameGeometryOverrides?.[`${page.id}-title`] ?? {}),
                h: 24,
              },
            },
          }),
    };
  }
  return migrated;
}

function mergeDraftWithCurrentSource(
  draft: Partial<PortfolioDocumentState>
): PortfolioDocumentState {
  const draftPages = Array.isArray(draft.pages) ? draft.pages : [];
  const draftPageById = new Map(draftPages.map((page) => [page.id, page]));
  const sourcePageIds = new Set(INITIAL_PORTFOLIO_STATE.pages.map((page) => page.id));

  const pages = INITIAL_PORTFOLIO_STATE.pages.map((sourcePage) => {
    const draftPage = draftPageById.get(sourcePage.id);
    if (!draftPage) return sourcePage;

    const content = { ...sourcePage.content, ...draftPage.content };
    // The approved page 050 Chinese heading is stored in the project snapshot.
    // An older conversation-local draft may still contain the previous heading,
    // so keep the shared snapshot value when migrating that stale draft.
    if (sourcePage.id === 'p-03-expo-l' && sourcePage.content.displayLine1?.trim()) {
      content.displayLine1 = sourcePage.content.displayLine1;
    }
    if (sourcePage.id === 'p-03-ws-r' && !content.title?.trim()) {
      content.title = sourcePage.content.title?.trim() || 'Studio Space';
    }
    if (sourcePage.id === 'p-04-open5-r' && (
      !content.title?.trim()
      || content.title === '说明指南'
      || content.title === '说明\n指南'
    )) {
      content.title = sourcePage.content.title || content.title;
    }
    const sourceHiddenIds = sourcePage.hiddenTextFrameIds ?? [];
    const hasNewMergedTextFrame = sourceHiddenIds.includes(`${sourcePage.id}-meta`) &&
      sourceHiddenIds.includes(`${sourcePage.id}-secondary`);
    const draftHasMergedTextFrame = (draftPage.hiddenTextFrameIds ?? []).some((id) =>
      sourceHiddenIds.includes(id)
    );
    let geometryOverrides = {
      ...(sourcePage.textFrameGeometryOverrides ?? {}),
      ...(draftPage.textFrameGeometryOverrides ?? {}),
    };
    if (sourcePage.id === 'p-04-open5-r') {
      const titleFrameId = `${sourcePage.id}-title`;
      geometryOverrides = {
        ...geometryOverrides,
        [titleFrameId]: {
          ...(geometryOverrides[titleFrameId] ?? {}),
          h: 24,
        },
      };
    }

    // Preserve text entered in the old three frames while adopting the new single-frame layout.
    if (hasNewMergedTextFrame && !draftHasMergedTextFrame) {
      const combinedText = [
        draftPage.content.meta,
        draftPage.content.body,
        draftPage.content.secondary,
      ].filter((value) => Boolean(value?.trim())).join('\n\n');
      content.body = combinedText;
      content.meta = '';
      content.secondary = '';

      const bodyFrameId = `${sourcePage.id}-body`;
      const sourceBodyGeometry = sourcePage.textFrameGeometryOverrides?.[bodyFrameId] ?? {};
      const draftBodyGeometry = draftPage.textFrameGeometryOverrides?.[bodyFrameId] ?? {};
      geometryOverrides = {
        ...geometryOverrides,
        [bodyFrameId]: {
          ...sourceBodyGeometry,
          ...draftBodyGeometry,
          x: sourceBodyGeometry.x ?? draftBodyGeometry.x,
          y: sourceBodyGeometry.y ?? draftBodyGeometry.y,
          w: sourceBodyGeometry.w ?? draftBodyGeometry.w,
          h: sourceBodyGeometry.h ?? draftBodyGeometry.h,
          lineHeight: draftBodyGeometry.lineHeight ?? sourceBodyGeometry.lineHeight,
        },
      };
    }

    const hiddenTextFrameIds = sourceHiddenIds.length ? sourceHiddenIds : draftPage.hiddenTextFrameIds;
    return {
      ...sourcePage,
      ...draftPage,
      content,
      slotCaptions: {
        ...sourcePage.slotCaptions,
        ...draftPage.slotCaptions,
      },
      fontSizeOverrides: {
        ...(sourcePage.fontSizeOverrides ?? {}),
        ...(draftPage.fontSizeOverrides ?? {}),
      },
      textColorOverrides: {
        ...(sourcePage.textColorOverrides ?? {}),
        ...(draftPage.textColorOverrides ?? {}),
      },
      textFrameGeometryOverrides: geometryOverrides,
      customTextFrames: draftPage.customTextFrames ?? sourcePage.customTextFrames,
      hiddenTextFrameIds: sourcePage.id === 'p-03-ws-r' || sourcePage.id === 'p-04-open5-r'
        ? (hiddenTextFrameIds ?? []).filter((id) => id !== `${sourcePage.id}-title`)
        : hiddenTextFrameIds,
    };
  });

  const addedDraftPages = draftPages.filter((page) => !sourcePageIds.has(page.id));
  return {
    ...INITIAL_PORTFOLIO_STATE,
    ...draft,
    version: Math.max(INITIAL_PORTFOLIO_STATE.version, draft.version ?? 0),
    chapters: draft.chapters ?? INITIAL_PORTFOLIO_STATE.chapters,
    pages: [...pages, ...addedDraftPages],
    settings: draft.settings ?? INITIAL_PORTFOLIO_STATE.settings,
    crops: draft.crops ?? INITIAL_PORTFOLIO_STATE.crops,
  };
}

export function loadPortfolioState(): PortfolioDocumentState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_PORTFOLIO_STATE;
    const parsed = JSON.parse(raw) as Partial<PortfolioDocumentState>;
    if (!parsed || !Array.isArray(parsed.chapters) || !Array.isArray(parsed.pages)) {
      return INITIAL_PORTFOLIO_STATE;
    }
    if (localStorage.getItem(SOURCE_KEY) !== SOURCE_REVISION) {
      localStorage.setItem(PREVIOUS_DRAFT_KEY, raw);
      const previousSnapshot = parseStoredSourceSnapshot(localStorage.getItem(SOURCE_KEY));
      if (previousSnapshot) {
        localStorage.setItem(PREVIOUS_DRAFT_KEY, SOURCE_REVISION);
        return mergePortfolioSnapshotUpdate(
          parsed as PortfolioDocumentState,
          previousSnapshot,
          INITIAL_PORTFOLIO_STATE,
        );
      }
      return mergeDraftWithCurrentSource(parsed);
    }

    const previousDraftRaw = localStorage.getItem(PREVIOUS_DRAFT_KEY);
    const previousDraft = parseStoredSourceSnapshot(previousDraftRaw);
    if (previousDraft && JSON.stringify(parsed) === SOURCE_REVISION) {
      localStorage.setItem(PREVIOUS_DRAFT_KEY, SOURCE_REVISION);
      return mergeDraftWithCurrentSource(previousDraft);
    }
    if (previousDraft) {
      // A prior app version may have stamped a stale draft with the new source
      // revision. Use its archived draft as a one-time merge base to recover
      // source fields that were not actually edited in the browser.
      const reconciled = mergePortfolioSnapshotUpdate(
        parsed as PortfolioDocumentState,
        previousDraft,
        INITIAL_PORTFOLIO_STATE,
      );
      localStorage.setItem(PREVIOUS_DRAFT_KEY, SOURCE_REVISION);
      return reconciled;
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

    if (parsedVersion < 15) {
      const hasFoldL = pages.some((p) => p.id === 'p-02-fold-l');
      const hasFoldR = pages.some((p) => p.id === 'p-02-fold-r');
      const seedFoldL = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-fold-l');
      const seedFoldR = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-fold-r');
      const toInsert = [
        !hasFoldL ? seedFoldL : null,
        !hasFoldR ? seedFoldR : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));
      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-02-story-r', 'p-02-case-r'],
          'ch-02'
        );
      }
      pages = pages.map((page) => {
        if (page.id === 'p-02-poster-l') {
          return {
            ...page,
            code: page.code === '018' ? '020' : page.code,
            label: page.label === '视觉专题 · 018 左页' ? '视觉专题 · 020 左页' : page.label,
            content: {
              ...page.content,
              runningLeft:
                page.content.runningLeft === '018' ? '020' : page.content.runningLeft,
            },
          };
        }
        if (page.id === 'p-02-poster-r') {
          return {
            ...page,
            code: page.code === '019' ? '021' : page.code,
            label: page.label === '视觉专题 · 019 右页' ? '视觉专题 · 021 右页' : page.label,
            content: {
              ...page.content,
              runningLeft:
                page.content.runningLeft === '019' ? '021' : page.content.runningLeft,
            },
          };
        }
        return page;
      });
    }

    if (parsedVersion < 16) {
      pages = pages.map((page) => {
        if (
          (page.id === 'p-02-fold-l' || page.id === 'p-02-fold-r') &&
          (page.templateId === 'editorial-foldout-left' ||
            page.templateId === 'editorial-foldout-right')
        ) {
          const kept = page.slotIds.includes('02-30')
            ? '02-30'
            : page.slotIds[0] || '02-30';
          return {
            ...page,
            slotIds: [kept],
            slotRoles: ['跨页整图（合并 018–019）'],
          };
        }
        return page;
      });
    }

    if (parsedVersion < 17) {
      const hasShowL = pages.some((p) => p.id === 'p-02-show-l');
      const hasShowR = pages.some((p) => p.id === 'p-02-show-r');
      const seedShowL = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-show-l');
      const seedShowR = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-show-r');
      const toInsert = [
        !hasShowL ? seedShowL : null,
        !hasShowR ? seedShowR : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));
      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-02-poster-r', 'p-02-fold-r', 'p-02-story-r'],
          'ch-02'
        );
      }
    }

    if (parsedVersion < 18) {
      pages = pages.map((page) => {
        if (
          page.id === 'p-02-show-l' &&
          page.templateId === 'editorial-showcase-left' &&
          page.slotIds.includes('02-33')
        ) {
          const removeIdx = page.slotIds.indexOf('02-33');
          return {
            ...page,
            slotIds: page.slotIds.filter((_, idx) => idx !== removeIdx),
            slotRoles: page.slotRoles.filter((_, idx) => idx !== removeIdx),
          };
        }
        return page;
      });
    }

    if (parsedVersion < 19) {
      const hasDialL = pages.some((p) => p.id === 'p-02-dial-l');
      const hasDialR = pages.some((p) => p.id === 'p-02-dial-r');
      const seedDialL = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-dial-l');
      const seedDialR = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-dial-r');
      const toInsert = [
        !hasDialL ? seedDialL : null,
        !hasDialR ? seedDialR : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));
      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-02-show-r', 'p-02-poster-r', 'p-02-fold-r'],
          'ch-02'
        );
      }
    }

    if (parsedVersion < 20) {
      const seedCaseL = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-case-l');
      pages = pages.map((page) => {
        if (page.id === 'p-02-case-l' && page.templateId === 'editorial-case-left') {
          const keptBleed = page.slotIds.includes('02-18')
            ? '02-18'
            : page.slotIds[page.slotIds.length - 1] || '02-18';
          const prevMeta = page.content?.meta ?? '';
          const hasLegacyMeta =
            !prevMeta.trim() ||
            prevMeta.includes('Design Studios') ||
            prevMeta.includes('设计单位 11');
          return {
            ...page,
            slotIds: [keptBleed],
            slotRoles: ['跨页主视觉（合并 014–015）'],
            content: {
              ...page.content,
              title: '',
              body: '',
              toc: '',
              meta: hasLegacyMeta ? seedCaseL?.content.meta ?? '' : prevMeta,
            },
          };
        }
        return page;
      });
    }

    if (parsedVersion < 21) {
      const seedCaseL = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-case-l');
      pages = pages.map((page) => {
        if (page.id === 'p-02-case-l' && page.templateId === 'editorial-case-left') {
          const prevMeta = (page.content?.meta ?? '').trim();
          if (!prevMeta) {
            return {
              ...page,
              content: { ...page.content, meta: seedCaseL?.content.meta ?? '' },
            };
          }
          if (!prevMeta.includes('No. 01')) {
            const lines = prevMeta
              .split(/\n+/)
              .map((l) => l.trim())
              .filter(Boolean);
            if (lines.length > 0 && lines.length <= 25) {
              const formatted = lines
                .map((name, idx) => `No. ${String(idx + 1).padStart(2, '0')}\n${name}`)
                .join('\n\n');
              return {
                ...page,
                content: { ...page.content, meta: formatted },
              };
            }
          }
        }
        return page;
      });
    }

    if (parsedVersion < 22) {
      const seedEssayR = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-dial-r');
      pages = pages.map((page) => {
        if (page.id === 'p-02-dial-r') {
          const isUntouchedSeed =
            page.content?.title === 'Walking the\nLine Between\nOrder & Play' &&
            page.content?.secondary?.startsWith('You mentioned treating curatorial planning');
          return {
            ...page,
            label:
              page.label === '项目对话 · 025 右页'
                ? seedEssayR?.label ?? '专题长文 · 025 右页'
                : page.label,
            templateId: 'editorial-essay-right',
            content:
              isUntouchedSeed && seedEssayR
                ? { ...seedEssayR.content }
                : page.content,
          };
        }
        return page;
      });
    }

    if (parsedVersion < 23) {
      const hasStudioL = pages.some((p) => p.id === 'p-02-studio-l');
      const hasStudioR = pages.some((p) => p.id === 'p-02-studio-r');
      const seedStudioL = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-studio-l');
      const seedStudioR = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-studio-r');
      const toInsert = [
        !hasStudioL ? seedStudioL : null,
        !hasStudioR ? seedStudioR : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));
      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-02-dial-r', 'p-02-show-r', 'p-02-poster-r'],
          'ch-02'
        );
      }
    }

    if (parsedVersion < 24) {
      const studioL = pages.find((p) => p.id === 'p-02-studio-l');
      const sharedId = studioL?.slotIds[4] || '02-50';
      pages = pages.map((page) => {
        if (page.id === 'p-02-studio-l' && page.templateId === 'editorial-studio-left') {
          const nextRoles = [...page.slotRoles];
          nextRoles[4] = '跨页底部宽图（合并 026–027）';
          return { ...page, slotRoles: nextRoles };
        }
        if (page.id === 'p-02-studio-r' && page.templateId === 'editorial-studio-right') {
          const nextIds = [...page.slotIds];
          const nextRoles = [...page.slotRoles];
          nextIds[2] = sharedId;
          nextRoles[2] = '跨页底部宽图（合并 026–027）';
          return { ...page, slotIds: nextIds, slotRoles: nextRoles };
        }
        return page;
      });
    }

    if (parsedVersion < 25) {
      const hasStripL = pages.some((p) => p.id === 'p-02-strip-l');
      const hasStripR = pages.some((p) => p.id === 'p-02-strip-r');
      const seedStripL = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-strip-l');
      const seedStripR = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-strip-r');
      const toInsert = [
        !hasStripL ? seedStripL : null,
        !hasStripR ? seedStripR : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));
      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-02-studio-r', 'p-02-dial-r', 'p-02-show-r'],
          'ch-02'
        );
      }
    }

    if (parsedVersion < 26) {
      const seedCaseL = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-case-l');
      pages = pages.map((page) => {
        if (page.id === 'p-02-case-l' && page.templateId === 'editorial-case-left') {
          return {
            ...page,
            content: {
              ...page.content,
              title: page.content?.title?.trim()
                ? page.content.title
                : seedCaseL?.content.title ?? '',
              body: page.content?.body?.trim()
                ? page.content.body
                : seedCaseL?.content.body ?? '',
            },
          };
        }
        return page;
      });
    }

    if (parsedVersion < 27) {
      const hasTocL = pages.some((p) => p.id === 'p-01-toc-l');
      const hasTocR = pages.some((p) => p.id === 'p-01-toc-r');
      const seedTocL = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-01-toc-l');
      const seedTocR = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-01-toc-r');
      const toInsert = [
        !hasTocL ? seedTocL : null,
        !hasTocR ? seedTocR : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));
      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-01-qa-r', 'p-01-qa-l', 'p-01-intro-r', 'p-02', 'p-01'],
          'ch-01'
        );
      }
    }

    if (parsedVersion < 28) {
      const hasFold2L = pages.some((p) => p.id === 'p-02-fold2-l');
      const hasFold2R = pages.some((p) => p.id === 'p-02-fold2-r');
      const sourceFoldL = pages.find((p) => p.id === 'p-02-fold-l');
      const sourceFoldR = pages.find((p) => p.id === 'p-02-fold-r');
      const seedFold2L = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-fold2-l');
      const seedFold2R = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-02-fold2-r');

      const cloneFoldPage = (
        seed: PortfolioPage | undefined,
        src: PortfolioPage | undefined
      ): PortfolioPage | null => {
        if (!seed) return null;
        return {
          ...seed,
          background: src?.background ? { ...src.background } : seed.background,
          fontOverrides: src?.fontOverrides ? { ...src.fontOverrides } : undefined,
          fontSizeOverrides: src?.fontSizeOverrides ? { ...src.fontSizeOverrides } : undefined,
        };
      };

      const toInsert = [
        !hasFold2L ? cloneFoldPage(seedFold2L, sourceFoldL) : null,
        !hasFold2R ? cloneFoldPage(seedFold2R, sourceFoldR) : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));

      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-02-dial-r', 'p-02-dial-l', 'p-02-show-r'],
          'ch-02'
        );
      }

      pages = pages.map((page) => {
        if (page.id === 'p-02-studio-l') {
          return {
            ...page,
            code: page.code === '026' ? '028' : page.code,
            label: page.label === '空间图集 · 026 左页' ? '空间图集 · 028 左页' : page.label,
            content: {
              ...page.content,
              runningLeft:
                page.content.runningLeft === '026' ? '028' : page.content.runningLeft,
            },
          };
        }
        if (page.id === 'p-02-studio-r') {
          return {
            ...page,
            code: page.code === '027' ? '029' : page.code,
            label: page.label === '空间图集 · 027 右页' ? '空间图集 · 029 右页' : page.label,
            content: {
              ...page.content,
              runningRight:
                page.content.runningRight === '027' ? '029' : page.content.runningRight,
            },
          };
        }
        if (page.id === 'p-02-strip-l') {
          return {
            ...page,
            code: page.code === '028' ? '030' : page.code,
            label: page.label === '连环图辑 · 028 左页' ? '连环图辑 · 030 左页' : page.label,
            content: {
              ...page.content,
              runningLeft:
                page.content.runningLeft === '028' ? '030' : page.content.runningLeft,
            },
          };
        }
        if (page.id === 'p-02-strip-r') {
          return {
            ...page,
            code: page.code === '029' ? '031' : page.code,
            label: page.label === '连环图辑 · 029 右页' ? '连环图辑 · 031 右页' : page.label,
            content: {
              ...page.content,
              runningLeft:
                page.content.runningLeft === '029' ? '031' : page.content.runningLeft,
            },
          };
        }
        return page;
      });
    }

    let chapters = parsed.chapters;

    if (parsedVersion < 29) {
      const hasOpener3L = pages.some((p) => p.id === 'p-03-open-l');
      const hasOpener3R = pages.some((p) => p.id === 'p-03-open-r');
      const seedOpener3L = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-03-open-l');
      const seedOpener3R = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-03-open-r');
      const toInsert = [
        !hasOpener3L ? seedOpener3L : null,
        !hasOpener3R ? seedOpener3R : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));
      if (toInsert.length > 0) {
        const firstCh3Idx = pages.findIndex((p) => p.chapterId === 'ch-03');
        if (firstCh3Idx >= 0) {
          pages = [
            ...pages.slice(0, firstCh3Idx),
            ...toInsert,
            ...pages.slice(firstCh3Idx),
          ];
        } else {
          pages = insertAfterAnchorOrChapterEnd(pages, toInsert, ['p-02-strip-r', 'p-05'], 'ch-03');
        }
      }
      chapters = chapters.map((ch) =>
        ch.id === 'ch-03'
          ? {
              ...ch,
              selected: true,
              referenceNote:
                ch.referenceNote === '参考产品类杂志，具体主题与版式待补充。'
                  ? '开篇跨页参考《brandesign》058–059 页结构（暖黄底色 + 三列竖排大标 + 大数字 2 + 左题右文中文 + 下方通栏英文）。'
                  : ch.referenceNote,
              referencePages:
                ch.referencePages === '待参考确认'
                  ? '开篇 2 页已排版（其余待补充）'
                  : ch.referencePages,
            }
          : ch
      );
    }

    if (parsedVersion < 30) {
      const hasFeat3L = pages.some((p) => p.id === 'p-03-feat-l');
      const hasFeat3R = pages.some((p) => p.id === 'p-03-feat-r');
      const sourceFeatL = pages.find((p) => p.id === 'p-02-feat-l');
      const sourceFeatR = pages.find((p) => p.id === 'p-02-feat-r');
      const seedFeat3L = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-03-feat-l');
      const seedFeat3R = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-03-feat-r');

      const cloneFeatureStyle = (
        seed: PortfolioPage | undefined,
        src: PortfolioPage | undefined
      ): PortfolioPage | null => {
        if (!seed) return null;
        return {
          ...seed,
          background: src?.background ? { ...src.background } : seed.background,
          fontOverrides: src?.fontOverrides ? { ...src.fontOverrides } : undefined,
          fontSizeOverrides: src?.fontSizeOverrides ? { ...src.fontSizeOverrides } : undefined,
        };
      };

      const toInsert = [
        !hasFeat3L ? cloneFeatureStyle(seedFeat3L, sourceFeatL) : null,
        !hasFeat3R ? cloneFeatureStyle(seedFeat3R, sourceFeatR) : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));

      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-03-open-r', 'p-03-open-l'],
          'ch-03'
        );
      }

      chapters = chapters.map((ch) =>
        ch.id === 'ch-03'
          ? {
              ...ch,
              selected: true,
              referenceNote:
                ch.referenceNote ===
                '开篇跨页参考《brandesign》058–059 页结构（暖黄底色 + 三列竖排大标 + 大数字 2 + 左题右文中文 + 下方通栏英文）。'
                  ? '开篇跨页参考《brandesign》058–059 页；首层专题跨页参考第 02 章 012–013 版式（左页肖像/主视觉 + 旋转大标 + 中英简介，右页通栏英文 + 底部中英双语标题）。'
                  : ch.referenceNote,
              referencePages:
                ch.referencePages === '开篇 2 页已排版（其余待补充）'
                  ? '已排版 4 页（开篇 + 首层专题跨页）'
                  : ch.referencePages,
            }
          : ch
      );
    }

    if (parsedVersion < 31) {
      const hasInt3L = pages.some((p) => p.id === 'p-03-int-l');
      const hasInt3R = pages.some((p) => p.id === 'p-03-int-r');
      const seedInt3L = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-03-int-l');
      const seedInt3R = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-03-int-r');

      const toInsert = [
        !hasInt3L ? seedInt3L : null,
        !hasInt3R ? seedInt3R : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));

      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-03-feat-r', 'p-03-feat-l', 'p-03-open-r'],
          'ch-03'
        );
      }

      chapters = chapters.map((ch) =>
        ch.id === 'ch-03'
          ? {
              ...ch,
              selected: true,
              referenceNote:
                ch.referenceNote ===
                '开篇跨页参考《brandesign》058–059 页；首层专题跨页参考第 02 章 012–013 版式（左页肖像/主视觉 + 旋转大标 + 中英简介，右页通栏英文 + 底部中英双语标题）。'
                  ? '开篇跨页参考《brandesign》058–059 页；034–035 参考第 02 章 012–013 版式；036–037 参考双栏访谈与上六图展陈跨页版式。'
                  : ch.referenceNote,
              referencePages:
                ch.referencePages === '已排版 4 页（开篇 + 首层专题跨页）'
                  ? '已排版 6 页（开篇 + 专题 + 访谈展陈跨页）'
                  : ch.referencePages,
            }
          : ch
      );
    }

    if (parsedVersion < 32) {
      const hasGal3L = pages.some((p) => p.id === 'p-03-gal-l');
      const hasGal3R = pages.some((p) => p.id === 'p-03-gal-r');
      const seedGal3L = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-03-gal-l');
      const seedGal3R = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-03-gal-r');

      const toInsert = [
        !hasGal3L ? seedGal3L : null,
        !hasGal3R ? seedGal3R : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));

      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-03-int-r', 'p-03-int-l', 'p-03-feat-r', 'p-03-open-r'],
          'ch-03'
        );
      }

      chapters = chapters.map((ch) =>
        ch.id === 'ch-03'
          ? {
              ...ch,
              selected: true,
              referenceNote:
                ch.referenceNote ===
                '开篇跨页参考《brandesign》058–059 页；034–035 参考第 02 章 012–013 版式；036–037 参考双栏访谈与上六图展陈跨页版式。'
                  ? '开篇跨页参考《brandesign》058–059 页；034–035 参考第 02 章 012–013；036–037 参考双栏访谈与上六图展陈；038–039 参考图版画廊跨页（3+4图版）。'
                  : ch.referenceNote,
              referencePages:
                ch.referencePages === '已排版 6 页（开篇 + 专题 + 访谈展陈跨页）'
                  ? '已排版 8 页（开篇 + 专题 + 访谈 + 图版画廊跨页）'
                  : ch.referencePages,
            }
          : ch
      );
    }

    if (parsedVersion < 33) {
      const hasPan3L = pages.some((p) => p.id === 'p-03-pan-l');
      const hasPan3R = pages.some((p) => p.id === 'p-03-pan-r');
      const seedPan3L = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-03-pan-l');
      const seedPan3R = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-03-pan-r');

      const toInsert = [
        !hasPan3L ? seedPan3L : null,
        !hasPan3R ? seedPan3R : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));

      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-03-gal-r', 'p-03-gal-l', 'p-03-int-r', 'p-03-open-r'],
          'ch-03'
        );
      }

      chapters = chapters.map((ch) =>
        ch.id === 'ch-03'
          ? {
              ...ch,
              selected: true,
              referenceNote:
                ch.referenceNote ===
                '开篇跨页参考《brandesign》058–059 页；034–035 参考第 02 章 012–013；036–037 参考双栏访谈与上六图展陈；038–039 参考图版画廊跨页（3+4图版）。'
                  ? '开篇跨页参考《brandesign》058–059 页；034–035 参考第 02 章 012–013；036–037 参考双栏访谈与上六图展陈；038–039 参考图版画廊；040–041 参考跨页双拼全景展陈。'
                  : ch.referenceNote,
              referencePages:
                ch.referencePages === '已排版 8 页（开篇 + 专题 + 访谈 + 图版画廊跨页）'
                  ? '已排版 10 页（开篇 + 专题 + 访谈 + 画廊 + 全景双拼跨页）'
                  : ch.referencePages,
            }
          : ch
      );
    }

    if (parsedVersion < 34) {
      const hasTilt3L = pages.some((p) => p.id === 'p-03-tilt-l');
      const hasTilt3R = pages.some((p) => p.id === 'p-03-tilt-r');
      const seedTilt3L = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-03-tilt-l');
      const seedTilt3R = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-03-tilt-r');

      const toInsert = [
        !hasTilt3L ? seedTilt3L : null,
        !hasTilt3R ? seedTilt3R : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));

      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-03-pan-r', 'p-03-pan-l', 'p-03-gal-r', 'p-03-open-r'],
          'ch-03'
        );
      }

      chapters = chapters.map((ch) =>
        ch.id === 'ch-03'
          ? {
              ...ch,
              selected: true,
              referenceNote:
                ch.referenceNote ===
                '开篇跨页参考《brandesign》058–059 页；034–035 参考第 02 章 012–013；036–037 参考双栏访谈与上六图展陈；038–039 参考图版画廊；040–041 参考跨页双拼全景展陈。'
                  ? '开篇跨页参考《brandesign》058–059 页；034–035 参考 012–013；036–037 参考双栏访谈与展陈；038–039 参考图版画廊；040–041 参考双拼全景；042–043 参考斜排大字与方法人物跨页。'
                  : ch.referenceNote,
              referencePages:
                ch.referencePages === '已排版 10 页（开篇 + 专题 + 访谈 + 画廊 + 全景双拼跨页）'
                  ? '已排版 12 页（开篇 + 专题 + 访谈 + 画廊 + 全景 + 斜排跨页）'
                  : ch.referencePages,
            }
          : ch
      );
    }

    if (parsedVersion < 35) {
      const hasSpec3L = pages.some((p) => p.id === 'p-03-spec-l');
      const hasSpec3R = pages.some((p) => p.id === 'p-03-spec-r');
      const seedSpec3L = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-03-spec-l');
      const seedSpec3R = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-03-spec-r');

      const toInsert = [
        !hasSpec3L ? seedSpec3L : null,
        !hasSpec3R ? seedSpec3R : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));

      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-03-tilt-r', 'p-03-tilt-l', 'p-03-pan-r', 'p-03-open-r'],
          'ch-03'
        );
      }

      chapters = chapters.map((ch) =>
        ch.id === 'ch-03'
          ? {
              ...ch,
              selected: true,
              referenceNote:
                ch.referenceNote ===
                '开篇跨页参考《brandesign》058–059 页；034–035 参考 012–013；036–037 参考双栏访谈与展陈；038–039 参考图版画廊；040–041 参考双拼全景；042–043 参考斜排大字与方法人物跨页。'
                  ? '开篇跨页参考《brandesign》058–059 页；034–035 参考 012–013；036–037 参考双栏访谈；038–039 参考图版画廊；040–041 参考双拼全景；042–043 参考斜排大字；044–045 参考 134–135 浅灰底标本图集。'
                  : ch.referenceNote,
              referencePages:
                ch.referencePages === '已排版 12 页（开篇 + 专题 + 访谈 + 画廊 + 全景 + 斜排跨页）'
                  ? '已排版 14 页（开篇 + 专题 + 访谈 + 画廊 + 全景 + 斜排 + 标本跨页）'
                  : ch.referencePages,
            }
          : ch
      );
    }

    if (parsedVersion < 36) {
      const hasBrand3L = pages.some((p) => p.id === 'p-03-brand-l');
      const hasBrand3R = pages.some((p) => p.id === 'p-03-brand-r');
      const seedBrand3L = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-03-brand-l');
      const seedBrand3R = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-03-brand-r');

      const toInsert = [
        !hasBrand3L ? seedBrand3L : null,
        !hasBrand3R ? seedBrand3R : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));

      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-03-spec-r', 'p-03-spec-l', 'p-03-tilt-r', 'p-03-open-r'],
          'ch-03'
        );
      }

      chapters = chapters.map((ch) =>
        ch.id === 'ch-03'
          ? {
              ...ch,
              selected: true,
              referenceNote:
                ch.referenceNote ===
                '开篇跨页参考《brandesign》058–059 页；034–035 参考 012–013；036–037 参考双栏访谈；038–039 参考图版画廊；040–041 参考双拼全景；042–043 参考斜排大字；044–045 参考 134–135 浅灰底标本图集。'
                  ? '开篇跨页参考《brandesign》058–059 页；034–045 已排版；046–047 参考品牌视觉与物料九宫格展陈跨页。'
                  : ch.referenceNote,
              referencePages:
                ch.referencePages === '已排版 14 页（开篇 + 专题 + 访谈 + 画廊 + 全景 + 斜排 + 标本跨页）'
                  ? '已排版 16 页（开篇 + 专题 + 访谈 + 画廊 + 全景 + 斜排 + 标本 + 品牌视觉跨页）'
                  : ch.referencePages,
            }
          : ch
      );
    }

    if (parsedVersion < 37) {
      const hasBrand3L = pages.some((p) => p.id === 'p-03-brand-l');
      const hasBrand3R = pages.some((p) => p.id === 'p-03-brand-r');
      const seedBrand3L = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-03-brand-l');
      const seedBrand3R = INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === 'p-03-brand-r');

      const toInsert = [
        !hasBrand3L ? seedBrand3L : null,
        !hasBrand3R ? seedBrand3R : null,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));

      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-03-spec-r', 'p-03-spec-l', 'p-03-tilt-r', 'p-03-open-r'],
          'ch-03'
        );
      }

      chapters = chapters.map((ch) =>
        ch.id === 'ch-03'
          ? {
              ...ch,
              selected: true,
              referenceNote:
                '开篇跨页参考《brandesign》058–059 页；034–035 参考 012–013；036–037 参考双栏访谈；038–039 参考图版画廊；040–041 参考双拼全景；042–043 参考斜排大字；044–045 参考 134–135 浅灰底标本图集；046–047 参考品牌视觉与物料展陈跨页。',
              referencePages:
                '已排版 16 页（开篇 + 专题 + 访谈 + 画廊 + 全景 + 斜排 + 标本 + 品牌视觉跨页）',
            }
          : ch
      );
    }

    if (parsedVersion < 38) {
      const batchIds = [
        'p-03-open4-l',
        'p-03-open4-r',
        'p-03-expo-l',
        'p-03-expo-r',
        'p-03-ws-l',
        'p-03-ws-r',
        'p-03-way-l',
        'p-03-way-r',
        'p-03-arch-l',
        'p-03-arch-r',
        'p-03-id-l',
        'p-03-id-r',
      ];
      const toInsert = batchIds
        .filter((id) => !pages.some((p) => p.id === id))
        .map((id) => INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === id))
        .filter((item): item is NonNullable<typeof item> => Boolean(item));

      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-03-brand-r', 'p-03-brand-l', 'p-03-spec-r', 'p-03-open-r'],
          'ch-03'
        );
      }

      chapters = chapters.map((ch) =>
        ch.id === 'ch-03'
          ? {
              ...ch,
              selected: true,
              referenceNote:
                '开篇跨页参考《brandesign》058–059 页；034–047 已排版；新增 048–059 六组跨页（冰蓝开篇、群展总览、工作空间与地图、导视案例、居中档案跨页、双语访谈与主视觉）。',
              referencePages: '已排版 28 页（032–059）',
            }
          : ch
      );
    }

    if (parsedVersion < 39) {
      const movedIds = [
        'p-03-open4-l',
        'p-03-open4-r',
        'p-03-expo-l',
        'p-03-expo-r',
        'p-03-ws-l',
        'p-03-ws-r',
        'p-03-way-l',
        'p-03-way-r',
        'p-03-arch-l',
        'p-03-arch-r',
        'p-03-id-l',
        'p-03-id-r',
      ];
      const movedSet = new Set(movedIds);
      const movedPages = movedIds
        .map((id) => pages.find((p) => p.id === id))
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .map((p) => ({ ...p, chapterId: 'ch-04' }));

      if (movedPages.length > 0) {
        const remaining = pages.filter((p) => !movedSet.has(p.id));
        const firstCh04Idx = remaining.findIndex((p) => p.chapterId === 'ch-04');
        if (firstCh04Idx >= 0) {
          remaining.splice(firstCh04Idx, 0, ...movedPages);
        } else {
          const lastCh03Idx = remaining
            .map((p, idx) => (p.chapterId === 'ch-03' ? idx : -1))
            .reduce((a, b) => Math.max(a, b), -1);
          if (lastCh03Idx >= 0) {
            remaining.splice(lastCh03Idx + 1, 0, ...movedPages);
          } else {
            remaining.push(...movedPages);
          }
        }
        pages = remaining;
      }

      chapters = chapters.map((ch) => {
        if (ch.id === 'ch-03') {
          return {
            ...ch,
            referenceNote:
              '开篇跨页参考《brandesign》058–059 页；034–035 参考 012–013；036–037 参考双栏访谈；038–039 参考图版画廊；040–041 参考双拼全景；042–043 参考斜排大字；044–045 参考 134–135 浅灰底标本图集；046–047 参考品牌视觉与物料展陈跨页。',
            referencePages: '已排版 16 页（032–047）',
          };
        }
        if (ch.id === 'ch-04') {
          return {
            ...ch,
            selected: true,
            referenceNote:
              '已移入 048–059 六组跨页（冰蓝开篇、群展总览、工作空间与地图、导视案例、居中档案跨页、双语访谈与主视觉）。',
            referencePages: '已排版 12 页（048–059）',
          };
        }
        return ch;
      });
    }

    if (parsedVersion < 40) {
      const toInsert = ['p-04-vint-l', 'p-04-vint-r']
        .filter((id) => !pages.some((p) => p.id === id))
        .map((id) => INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === id))
        .filter((item): item is NonNullable<typeof item> => Boolean(item));

      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-03-id-r', 'p-03-id-l', 'p-03-arch-r', 'p-03-open4-r'],
          'ch-04'
        );
      }

      chapters = chapters.map((ch) =>
        ch.id === 'ch-04'
          ? {
              ...ch,
              selected: true,
              referenceNote:
                '已排版 048–059 六组跨页及 060–061（左页斜标人文布局 + 右页整页满幅图像容器）。',
              referencePages: '已排版 14 页（048–061）',
            }
          : ch
      );
    }

    if (parsedVersion < 41) {
      const batchIds = [
        'p-04-qam-l',
        'p-04-qam-r',
        'p-04-open5-l',
        'p-04-open5-r',
        'p-04-grid-l',
        'p-04-quote-r',
        'p-04-pic-l',
        'p-04-pic-r',
      ];
      const toInsert = batchIds
        .filter((id) => !pages.some((p) => p.id === id))
        .map((id) => INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === id))
        .filter((item): item is NonNullable<typeof item> => Boolean(item));

      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-04-vint-r', 'p-04-vint-l', 'p-03-id-r'],
          'ch-04'
        );
      }

      chapters = chapters.map((ch) =>
        ch.id === 'ch-04'
          ? {
              ...ch,
              selected: true,
              referenceNote:
                '已排版 048–069（含冰蓝开篇、群展总览、工作空间、导视改造、档案跨页、双语访谈、斜标人文、物料与问答、米黄开篇 4、红底图阵海报与居中引文、满幅纪实与三联图版）。',
              referencePages: '已排版 22 页（048–069）',
            }
          : ch
      );
    }

    if (parsedVersion < 42) {
      pages = pages.map((page) => {
        if (page.id === 'p-04-pic-r') {
          const kept = page.slotIds.slice(0, 6);
          const extraIds = ['04-36', '04-37', '04-38', '04-39', '04-40', '04-41'];
          const nextSlotIds = [...kept];
          for (const id of extraIds) {
            if (nextSlotIds.length >= 6) break;
            if (!nextSlotIds.includes(id)) nextSlotIds.push(id);
          }
          return {
            ...page,
            label: page.label === '三联图版 · 069 右页' ? '六图横版 · 069 右页' : page.label,
            slotIds: nextSlotIds,
            slotRoles: nextSlotIds.map((_, i) => `横版图版 ${i + 1}`),
            content: {
              ...page.content,
              title:
                page.content.title === '三联图版 · 069 右页'
                  ? '六图横版 · 069 右页'
                  : page.content.title,
            },
          };
        }
        return page;
      });
    }

    if (parsedVersion < 43) {
      pages = pages.map((page) => {
        if (page.id === 'p-04-pic-r') {
          const kept = page.slotIds.slice(0, 4);
          const fallbackIds = ['04-36', '04-37', '04-38', '04-39'];
          const nextSlotIds = [...kept];
          for (const id of fallbackIds) {
            if (nextSlotIds.length >= 4) break;
            if (!nextSlotIds.includes(id)) nextSlotIds.push(id);
          }
          return {
            ...page,
            label:
              page.label === '六图横版 · 069 右页' || page.label === '三联图版 · 069 右页'
                ? '四图竖列 · 069 右页'
                : page.label,
            slotIds: nextSlotIds,
            slotRoles: nextSlotIds.map((_, i) => `横版图版 ${i + 1}`),
            content: {
              ...page.content,
              title:
                page.content.title === '六图横版 · 069 右页' ||
                page.content.title === '三联图版 · 069 右页'
                  ? '四图竖列 · 069 右页'
                  : page.content.title,
            },
          };
        }
        return page;
      });
    }

    if (parsedVersion < 44) {
      const batchIds = [
        'p-04-dir-l',
        'p-04-dir-r',
        'p-04-uic-l',
        'p-04-uic-r',
        'p-04-post-l',
        'p-04-post-r',
      ];
      const toInsert = batchIds
        .filter((id) => !pages.some((p) => p.id === id))
        .map((id) => INITIAL_PORTFOLIO_STATE.pages.find((p) => p.id === id))
        .filter((item): item is NonNullable<typeof item> => Boolean(item));

      if (toInsert.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          toInsert,
          ['p-04-pic-r', 'p-04-pic-l', 'p-04-vint-r'],
          'ch-04'
        );
      }

      chapters = chapters.map((ch) =>
        ch.id === 'ch-04'
          ? {
              ...ch,
              selected: true,
              referenceNote:
                '已排版 048–075（含品牌标识扉页、暖金三段目录、界面插画跨页案例与海报跨页展陈）。',
              referencePages: '已排版 28 页（048–075）',
            }
          : ch
      );
    }

    if (parsedVersion < 45) {
      const movedIds = [
        'p-04-open5-l',
        'p-04-open5-r',
        'p-04-grid-l',
        'p-04-quote-r',
        'p-04-pic-l',
        'p-04-pic-r',
        'p-04-dir-l',
        'p-04-dir-r',
        'p-04-uic-l',
        'p-04-uic-r',
        'p-04-post-l',
        'p-04-post-r',
      ];
      const movedSet = new Set(movedIds);
      const movedPages = movedIds
        .map((id) => pages.find((p) => p.id === id))
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .map((p) => ({ ...p, chapterId: 'ch-05' }));

      if (movedPages.length > 0) {
        const remaining = pages.filter((p) => !movedSet.has(p.id));
        const firstCh05Idx = remaining.findIndex((p) => p.chapterId === 'ch-05');
        if (firstCh05Idx >= 0) {
          remaining.splice(firstCh05Idx, 0, ...movedPages);
        } else {
          const lastCh04Idx = remaining
            .map((p, idx) => (p.chapterId === 'ch-04' ? idx : -1))
            .reduce((a, b) => Math.max(a, b), -1);
          if (lastCh04Idx >= 0) {
            remaining.splice(lastCh04Idx + 1, 0, ...movedPages);
          } else {
            remaining.push(...movedPages);
          }
        }
        pages = remaining;
      }

      chapters = chapters.map((ch) => {
        if (ch.id === 'ch-04') {
          return {
            ...ch,
            referenceNote:
              '已排版 048–063（含冰蓝开篇、群展总览、工作空间与地图、导视改造、档案跨页、双语访谈、斜标人文、物料与问答）。',
            referencePages: '已排版 16 页（048–063）',
          };
        }
        if (ch.id === 'ch-05') {
          return {
            ...ch,
            selected: true,
            referenceNote:
              '已移入 064–075 六组跨页（米黄开篇 4、红底图阵海报与居中引文、满幅纪实与四图竖列、字标扉页与暖金三段目录、跨页案例、海报展陈）。',
            referencePages: '已排版 12 页（064–075）',
          };
        }
        return ch;
      });
    }

    if (parsedVersion < 46) {
      const retiredBrandPageIds = new Set(['p-03-brand-gallery-l', 'p-03-brand-gallery-r']);
      pages = pages.filter((page) => !retiredBrandPageIds.has(page.id));

      pages = pages.map((page) =>
        page.id === 'p-03-spec-l' || page.id === 'p-03-spec-r'
          ? {
              ...page,
              slotIds: ['03-32'],
              slotRoles: ['跨页标本主图（合并 044–045）'],
            }
          : page
      );

      const brandPageIds = ['p-03-brand-l', 'p-03-brand-r'];
      const brandPagesToAdd = brandPageIds
        .filter((id) => !pages.some((page) => page.id === id))
        .map((id) => INITIAL_PORTFOLIO_STATE.pages.find((page) => page.id === id))
        .filter((page): page is NonNullable<typeof page> => Boolean(page));

      if (brandPagesToAdd.length > 0) {
        pages = insertAfterAnchorOrChapterEnd(
          pages,
          brandPagesToAdd,
          ['p-03-spec-r', 'p-03-spec-l'],
          'ch-03'
        );
      }
    }

    if (parsedVersion < 47) {
      const designerDirectorySeed = INITIAL_PORTFOLIO_STATE.pages.find(
        (page) => page.id === 'p-02-dial-l'
      );
      pages = pages.map((page) => {
        if (
          page.id === 'p-02-dial-l' &&
          page.content.toc?.includes('设计师与所属单位') &&
          designerDirectorySeed
        ) {
          return {
            ...page,
            slotIds: [],
            slotRoles: [],
            content: {
              ...page.content,
              toc: designerDirectorySeed.content.toc,
              meta: designerDirectorySeed.content.meta,
            },
          };
        }
        return page;
      });
    }

    if (parsedVersion < 48) {
      const designerDirectorySeed = INITIAL_PORTFOLIO_STATE.pages.find(
        (page) => page.id === 'p-02-dial-l'
      );
      pages = pages.map((page) => {
        const hasSplitDirectory = Boolean(
          page.content.toc?.includes('汪妍泽') &&
          page.content.meta?.includes('同济大学')
        );
        const hasLegacyDirectory = page.content.toc?.includes('设计师与所属单位') ?? false;
        if (
          page.id === 'p-02-dial-l' &&
          designerDirectorySeed &&
          (hasSplitDirectory || hasLegacyDirectory || page.slotIds.includes('02-45'))
        ) {
          return {
            ...page,
            slotIds: [],
            slotRoles: [],
            content: {
              ...page.content,
              toc: designerDirectorySeed.content.toc,
              meta: designerDirectorySeed.content.meta,
            },
          };
        }
        return page;
      });
    }

    if (parsedVersion < 49) {
      const designerDirectorySeed = INITIAL_PORTFOLIO_STATE.pages.find(
        (page) => page.id === 'p-02-dial-l'
      );
      if (designerDirectorySeed) {
        pages = pages.map((page) => page.id === 'p-02-dial-l'
          ? {
              ...page,
              slotIds: [],
              slotRoles: [],
              content: {
                ...page.content,
                toc: designerDirectorySeed.content.toc,
                meta: designerDirectorySeed.content.meta,
              },
            }
          : page);
      }
    }

    if (parsedVersion < 51) {
      const stripPageSeed = INITIAL_PORTFOLIO_STATE.pages.find(
        (page) => page.id === 'p-02-strip-l'
      );
      if (stripPageSeed) {
        pages = pages.map((page) => page.id === 'p-02-strip-l'
          ? {
              ...page,
              content: {
                ...page.content,
                meta: stripPageSeed.content.meta,
              },
            }
          : page);
      }
    }

    if (parsedVersion < 52) {
      pages = pages.map((page) => {
        if (page.id !== 'p-03-open4-r') return page;
        const titleFrameId = `${page.id}-title`;
        return {
          ...page,
          content: {
            ...page.content,
            title: '建\n筑',
          },
          textFrameGeometryOverrides: {
            ...(page.textFrameGeometryOverrides ?? {}),
            [titleFrameId]: {
              ...(page.textFrameGeometryOverrides?.[titleFrameId] ?? {}),
              h: 24,
            },
          },
        };
      });
    }

    if (parsedVersion < 53) {
      const workspaceRightSeed = INITIAL_PORTFOLIO_STATE.pages.find((page) => page.id === 'p-03-ws-r');
      pages = pages.map((page) => page.id !== 'p-03-ws-r'
        ? page
        : {
            ...page,
            content: {
              ...page.content,
              title: page.content.title?.trim() || workspaceRightSeed?.content.title || 'Studio Space',
            },
            hiddenTextFrameIds: (page.hiddenTextFrameIds ?? [])
              .filter((id) => id !== `${page.id}-title`),
          });
    }

    if (parsedVersion < 54) {
      const guidePageSeed = INITIAL_PORTFOLIO_STATE.pages.find((page) => page.id === 'p-04-open5-r');
      pages = pages.map((page) => page.id !== 'p-04-open5-r'
        ? page
        : {
            ...page,
            content: {
              ...page.content,
              title: !page.content.title?.trim()
                || page.content.title === '说明指南'
                || page.content.title === '说明\n指南'
                ? guidePageSeed?.content.title || page.content.title
                : page.content.title,
            },
            hiddenTextFrameIds: (page.hiddenTextFrameIds ?? [])
              .filter((id) => id !== `${page.id}-title`),
            textFrameGeometryOverrides: {
              ...(page.textFrameGeometryOverrides ?? {}),
              [`${page.id}-title`]: {
                ...(page.textFrameGeometryOverrides?.[`${page.id}-title`] ?? {}),
                h: 24,
              },
            },
          });
    }

    pages = normalizePagesByChapter(chapters, pages);

    return {
      version: Math.max(parsedVersion, 54),
      chapters,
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
    localStorage.setItem(SOURCE_KEY, SOURCE_REVISION);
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
