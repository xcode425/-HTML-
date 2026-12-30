import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  FileCode2,
  GripVertical,
  ImageDown,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  Trash2,
  Type,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  ActiveTab,
  CropState,
  FontSettings,
  ImageSlotDef,
  PageBackgroundSettings,
  PageTemplateId,
  PortfolioDocumentState,
  PortfolioPage,
  SlotImageMetadata,
  StudioSettings,
  TextFrameGeometryPatch,
  TextFrameDef,
} from './types/portfolio';
import { INITIAL_PORTFOLIO_STATE } from './data/initialPortfolio';
import {
  clampOffsetsForCrop,
  computeSlotImagePlacementMm,
  getOrderedSelectedPages,
  LAYOUT_TEMPLATES,
  normalizePagesByChapter,
  resolvePageGeometry,
} from './lib/templates';
import {
  clearAllSlotImages,
  deleteSlotImage,
  appendSlotImages,
  loadAllSlotImages,
  removeSlotImageAt as deleteSlotImageAt,
  reorderSlotImages,
  replaceSlotImageAt,
  readImageDimensions,
  readFileAsThumbnailDataUrl,
  makeThumbnailFromDataUrl,
  resolveProjectImageDataUrl,
  saveSlotImage,
} from './lib/imageStore';
import { resolveImagesForExport } from './lib/projectImages';
import { saveProjectBackup, saveProjectOutput } from './lib/projectOutput';
import { createProjectAssetId, hashProjectImage, registerProjectImageAsset } from './lib/projectAssets';
import {
  downloadTextFile,
  getNextSlotId,
  loadPortfolioState,
  mergePortfolioSnapshotUpdate,
  matchFilenameToSlotId,
  savePortfolioState,
} from './lib/storage';
import { A4PageSheet } from './components/A4PageSheet';
import { AppearanceControls } from './components/AppearanceControls';
import { AssetsManagerView } from './components/AssetsManagerView';
import { CropInspectorView } from './components/CropInspectorView';
import {
  FontSizeControlRow,
  getTextFieldFontRange,
  getTextFieldLabel,
} from './components/FontSizeControlRow';
import { JsxExportView } from './components/JsxExportView';
import {
  DEFAULT_FONT_SETTINGS,
  ensureGoogleFontLoaded,
  getPageBackgroundImageKey,
} from './lib/appearance';
import { generateStandaloneHtml } from './lib/htmlExporter';
import { downloadBlob, renderPageToJpgBlob, sanitizeFilename } from './lib/jpgExporter';

interface TextFrameGeometryUndoEntry {
  pageId: string;
  frameId: string;
  previous: TextFrameGeometryPatch;
  label: string;
}

type PageTextUndoEntry = {
  kind: 'content';
  pageId: string;
  field: TextFrameDef['field'];
  previousValue: string;
  nextValue: string;
  previousLabel: string;
  nextLabel: string;
} | {
  kind: 'caption';
  pageId: string;
  slotId: string;
  previousValue: string;
  nextValue: string;
};

export default function App() {
  const [state, setState] = useState<PortfolioDocumentState>(() => loadPortfolioState());
  const stateRef = useRef(state);
  stateRef.current = state;
  const lastProjectSnapshotRef = useRef(INITIAL_PORTFOLIO_STATE);
  const projectRevisionRef = useRef<string | null>(null);
  const pageTextUndoStackRef = useRef<PageTextUndoEntry[]>([]);
  const pageTextRedoStackRef = useRef<PageTextUndoEntry[]>([]);
  const textUndoSyncTokenRef = useRef(0);
  const [textUndoSyncRequest, setTextUndoSyncRequest] = useState<{
    token: number;
    pageId: string;
    kind: 'content' | 'caption';
    field?: TextFrameDef['field'];
    slotId?: string;
  } | null>(null);

  // Poll the shared project snapshot so separate chat previews receive saved changes.
  // A three-way merge keeps local unsaved edits while applying fields changed elsewhere.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    let cancelled = false;
    let polling = false;
    let timeoutId: number | undefined;

    const pollProjectSnapshot = async () => {
      if (polling || cancelled) return;
      polling = true;
      try {
        const since = projectRevisionRef.current;
        const query = since ? `?since=${encodeURIComponent(since)}` : '';
        const response = await fetch(`/api/portfolio-snapshot${query}`, { cache: 'no-store' });
        if (response.status === 200) {
          const payload = await response.json() as {
            revision?: string;
            state?: PortfolioDocumentState;
          };
          if (payload.revision && payload.state?.pages && !cancelled) {
            const previousSnapshot = lastProjectSnapshotRef.current;
            lastProjectSnapshotRef.current = payload.state;
            projectRevisionRef.current = payload.revision;
            setState((current) => mergePortfolioSnapshotUpdate(
              current,
              previousSnapshot,
              payload.state as PortfolioDocumentState
            ));
          }
        }
      } catch {
        // The local workbench remains usable while the development server is restarting.
      } finally {
        polling = false;
      }

      if (!cancelled) timeoutId = window.setTimeout(pollProjectSnapshot, 1200);
    };

    const syncWhenVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      void pollProjectSnapshot();
    };

    document.addEventListener('visibilitychange', syncWhenVisible);
    void pollProjectSnapshot();
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', syncWhenVisible);
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, []);

  useEffect(() => {
    setState((current) => {
      const page = current.pages.find((item) => item.id === 'p-03-expo-l');
      if (!page || page.hiddenTextFrameIds?.includes(`${page.id}-secondary`)) return current;
      const hiddenTextFrameIds = Array.from(new Set([
        ...(page.hiddenTextFrameIds ?? []), `${page.id}-meta`, `${page.id}-secondary`,
      ]));
      const body = [page.content.meta, page.content.body, page.content.secondary]
        .filter((text) => text?.trim()).join('\n\n');
      return {
        ...current,
        pages: current.pages.map((item) => item.id !== page.id ? item : {
          ...item,
          content: { ...item.content, meta: '', body, secondary: '' },
          hiddenTextFrameIds,
          textFrameGeometryOverrides: {
            ...item.textFrameGeometryOverrides,
            [`${item.id}-body`]: {
              ...item.textFrameGeometryOverrides?.[`${item.id}-body`],
              x: 13.5, y: 196, w: 185, h: 82, lineHeight: 1.2,
            },
          },
        }),
      };
    });
  }, []);
  const [images, setImages] = useState<Record<string, string>>({});
  const [imageCollections, setImageCollections] = useState<Record<string, string[]>>({});
  const imageCollectionsRef = useRef(imageCollections);
  imageCollectionsRef.current = imageCollections;
  const [activeTab, setActiveTab] = useState<ActiveTab>('preview');
  const [selectedPageId, setSelectedPageId] = useState<string | null>(() => {
    const selectedIds = new Set(state.chapters.filter((c) => c.selected).map((c) => c.id));
    return state.pages.find((p) => selectedIds.has(p.chapterId))?.id ?? state.pages[0]?.id ?? null;
  });
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(() => {
    const selectedIds = new Set(state.chapters.filter((c) => c.selected).map((c) => c.id));
    const first = state.pages.find((p) => selectedIds.has(p.chapterId)) ?? state.pages[0];
    return first?.slotIds[0] ?? null;
  });
  const [batchNotice, setBatchNotice] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [confirmReset, setConfirmReset] = useState(false);
  const [deletedPageUndo, setDeletedPageUndo] = useState<{
    page: PortfolioPage;
    index: number;
  } | null>(null);
  const [textFrameGeometryUndoStack, setTextFrameGeometryUndoStack] = useState<TextFrameGeometryUndoEntry[]>([]);
  const [renamingPageId, setRenamingPageId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [selectedTextField, setSelectedTextField] = useState<TextFrameDef['field'] | null>(null);
  const [selectedTextFrameId, setSelectedTextFrameId] = useState<string | null>(null);
  const [isAddingTextFrame, setIsAddingTextFrame] = useState(false);
  const [textColorDraft, setTextColorDraft] = useState('#18181B');
  const [draggingPageId, setDraggingPageId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    kind: 'page';
    pageId: string;
    position: 'before' | 'after';
  } | {
    kind: 'chapter';
    chapterId: string;
  } | null>(null);

  const inspectorFileRef = useRef<HTMLInputElement | null>(null);
  const sharedSpreadInputRef = useRef<HTMLInputElement | null>(null);
  const sharedSpreadDragRef = useRef<{
    startClientX: number;
    startClientY: number;
    startOffsetX: number;
    startOffsetY: number;
    frameW: number;
    frameH: number;
    crop: CropState;
  } | null>(null);
  const pageRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Load persisted uploads from IndexedDB. If a browser cache is missing, restore
  // the selected spread's previews from the project asset folder using metadata
  // saved in the project JSON.
  useEffect(() => {
    let active = true;
    const loadAndRestoreImages = async () => {
      try {
        const loadedCollections = await loadAllSlotImages();
        if (!active) return;
        const currentState = stateRef.current;
        let projectState: PortfolioDocumentState | null = null;
        try {
          const response = await fetch('/api/portfolio-snapshot', { cache: 'no-store' });
          if (response.ok) {
            const payload = await response.json() as { state?: PortfolioDocumentState };
            projectState = payload.state ?? null;
          }
        } catch {
          // Use the current in-memory state if the project snapshot is unavailable.
        }
        const orderedPages = getOrderedSelectedPages(currentState.chapters, currentState.pages);
        const selectedIndex = orderedPages.findIndex((page) => page.id === selectedPageId);
        const spreadStart = currentState.settings.spreadMode === 'spread' && selectedIndex >= 0
          ? Math.floor(selectedIndex / 2) * 2
          : selectedIndex;
        const pagesToRestore = selectedIndex < 0
          ? []
          : orderedPages.slice(spreadStart, currentState.settings.spreadMode === 'spread' ? spreadStart + 2 : spreadStart + 1);
        const restoreSlotIds = Array.from(new Set(pagesToRestore.flatMap((page) =>
          resolvePageGeometry(page).imageSlots.map((slot) => slot.id)
        )));
        const collections = { ...loadedCollections };
        const loadedImages = Object.fromEntries(Object.entries(loadedCollections).flatMap(([slotId, collection]) => {
          const activeIndex = currentState.crops[slotId]?.activeImageIndex
            ?? projectState?.crops[slotId]?.activeImageIndex
            ?? 0;
          const dataUrl = collection[activeIndex];
          return dataUrl ? [[slotId, dataUrl]] : [];
        }));
        const missingCrops: Record<string, CropState> = {};
        const missingMetadata: Record<string, SlotImageMetadata[]> = {};

        await Promise.all(restoreSlotIds.map(async (slotId) => {
          const crop = currentState.crops[slotId] ?? projectState?.crops[slotId];
          const activeIndex = crop?.activeImageIndex ?? 0;
          const collection = collections[slotId] ?? [];
          const metadata = currentState.slotImageMetadata?.[slotId]?.[activeIndex]
            ?? projectState?.slotImageMetadata?.[slotId]?.[activeIndex]
            ?? (activeIndex === 0 ? crop : undefined);
          if (!currentState.crops[slotId] && crop) missingCrops[slotId] = crop;
          if (!currentState.slotImageMetadata?.[slotId] && projectState?.slotImageMetadata?.[slotId]) {
            missingMetadata[slotId] = projectState.slotImageMetadata[slotId];
          }
          if (collection[activeIndex]) {
            loadedImages[slotId] = collection[activeIndex];
            return;
          }

          if (!metadata?.fileName) return;
          const source = await resolveProjectImageDataUrl(
            metadata.fileName,
            metadata.assetId,
            metadata.sourceHash
          );
          if (!source) return;
          const preview = await makeThumbnailFromDataUrl(source);
          loadedImages[slotId] = preview;
          if (activeIndex === 0 && collection.length === 0) {
            try {
              await saveSlotImage(slotId, preview);
              collections[slotId] = [preview];
            } catch {
              collections[slotId] = [preview];
            }
          }
        }));

        if (!active) return;
        imageCollectionsRef.current = collections;
        setImageCollections(collections);
        setImages(loadedImages);
        if (Object.keys(missingCrops).length || Object.keys(missingMetadata).length) {
          setState((previous) => {
            const crops = { ...previous.crops };
            const slotImageMetadata = { ...(previous.slotImageMetadata ?? {}) };
            let changed = false;
            for (const [slotId, crop] of Object.entries(missingCrops)) {
              if (!crops[slotId]) {
                crops[slotId] = crop;
                changed = true;
              }
            }
            for (const [slotId, metadata] of Object.entries(missingMetadata)) {
              if (!slotImageMetadata[slotId]) {
                slotImageMetadata[slotId] = metadata;
                changed = true;
              }
            }
            return changed ? { ...previous, crops, slotImageMetadata } : previous;
          });
        }
      } catch (error) {
        // Ignore IndexedDB unavailable error gracefully
      }
    };
    void loadAndRestoreImages();
    return () => {
      active = false;
    };
  }, [
    selectedPageId,
    selectedSlotId,
    selectedSlotId ? state.crops[selectedSlotId]?.activeImageIndex : 0,
    state.settings.spreadMode,
  ]);

  // Migrate the live 024 designer list from the former single-column text field
  // into the new aligned name and affiliation columns.
  useEffect(() => {
    const pageId = 'p-02-dial-l';
    const currentPage = state.pages.find((page) => page.id === pageId);
    const sourcePage = INITIAL_PORTFOLIO_STATE.pages.find((page) => page.id === pageId);
    if (
      state.version >= 49 ||
      !currentPage ||
      !sourcePage
    ) return;

    setState((previous) => ({
      ...previous,
      version: Math.max(previous.version, 49),
      pages: previous.pages.map((page) => page.id === pageId
        ? {
            ...page,
            slotIds: [],
            slotRoles: [],
            content: {
              ...page.content,
              toc: sourcePage.content.toc,
              meta: sourcePage.content.meta,
            },
          }
        : page),
    }));
    if (selectedPageId === pageId && selectedSlotId) setSelectedSlotId(null);
  }, [selectedPageId, selectedSlotId, state.pages, state.version]);

  useEffect(() => {
    const pageId = 'p-02-strip-l';
    const currentPage = state.pages.find((page) => page.id === pageId);
    const sourcePage = INITIAL_PORTFOLIO_STATE.pages.find((page) => page.id === pageId);
    if (
      !currentPage ||
      !sourcePage ||
      (state.version >= 51 && !currentPage.content.meta?.includes('介入关键词'))
    ) return;

    setState((previous) => ({
      ...previous,
      version: Math.max(previous.version, 51),
      pages: previous.pages.map((page) => page.id === pageId
        ? {
            ...page,
            content: {
              ...page.content,
              meta: sourcePage.content.meta,
            },
          }
        : page),
    }));
  }, [state.pages, state.version]);

  // Persist structural state, editable text, chapter selection, and crop params in localStorage
  useEffect(() => {
    savePortfolioState(state);
    setSaveStatus('idle');
  }, [state]);

  // Dynamically load any saved/selected curated Google Fonts
  useEffect(() => {
    const gf = state.settings.fonts;
    if (gf) {
      ensureGoogleFontLoaded(gf.latinFont);
      ensureGoogleFontLoaded(gf.displayFont);
      ensureGoogleFontLoaded(gf.cjkFont);
    }
    for (const p of state.pages) {
      if (p.fontOverrides) {
        ensureGoogleFontLoaded(p.fontOverrides.latinFont);
        ensureGoogleFontLoaded(p.fontOverrides.displayFont);
        ensureGoogleFontLoaded(p.fontOverrides.cjkFont);
      }
    }
  }, [state.settings.fonts, state.pages]);

  const chapterById = useMemo(
    () => new Map(state.chapters.map((c) => [c.id, c])),
    [state.chapters]
  );

  const visiblePages = useMemo(
    () => getOrderedSelectedPages(state.chapters, state.pages),
    [state.chapters, state.pages]
  );

  const selectedPage =
    state.pages.find((p) => p.id === selectedPageId) ?? visiblePages[0] ?? null;

  const selectedPageGeometry = useMemo(
    () => (selectedPage ? resolvePageGeometry(selectedPage) : null),
    [selectedPage]
  );
  const selectedTextFrame = selectedPageGeometry?.textFrames.find(
    (tf) => tf.id === selectedTextFrameId
  ) ?? (selectedTextField
    ? selectedPageGeometry?.textFrames.find((tf) => tf.field === selectedTextField) ?? null
    : null);

  useEffect(() => {
    setTextColorDraft(selectedTextFrame?.color ?? '#18181B');
  }, [selectedPage?.id, selectedTextField, selectedTextFrame?.color]);

  const selectedSlotDef = useMemo(() => {
    if (!selectedPageGeometry || !selectedSlotId) return null;
    return selectedPageGeometry.imageSlots.find((s) => s.id === selectedSlotId) ?? null;
  }, [selectedPageGeometry, selectedSlotId]);

  const selectedCrop = selectedSlotId ? state.crops[selectedSlotId] : undefined;
  const selectedSlotImage = selectedSlotId ? images[selectedSlotId] : undefined;

  const allValidSlotIds = useMemo(
    () => state.pages.flatMap((p) => p.slotIds),
    [state.pages]
  );

  const updateSettings = (patch: Partial<StudioSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  };

  const toggleChapter = (chapterId: string) => {
    setState((prev) => ({
      ...prev,
      chapters: prev.chapters.map((c) =>
        c.id === chapterId ? { ...c, selected: !c.selected } : c
      ),
    }));
  };

  const toggleAllChapters = (selected: boolean) => {
    setState((prev) => ({
      ...prev,
      chapters: prev.chapters.map((c) => ({ ...c, selected })),
    }));
  };

  const updateChapterNote = (
    chapterId: string,
    field: 'referenceNote' | 'referencePages' | 'folderName',
    value: string
  ) => {
    setState((prev) => ({
      ...prev,
      chapters: prev.chapters.map((c) =>
        c.id === chapterId ? { ...c, [field]: value } : c
      ),
    }));
  };

  const updatePageText = (
    pageId: string,
    field: TextFrameDef['field'],
    value: string,
    historyAction: 'record' | 'local-undo' = 'record'
  ) => {
    const currentPage = stateRef.current.pages.find((page) => page.id === pageId);
    const previousValue = currentPage?.content[field] ?? '';
    if (historyAction === 'local-undo') {
      const latestEntry = pageTextUndoStackRef.current[pageTextUndoStackRef.current.length - 1];
      if (latestEntry?.kind === 'content'
        && latestEntry.pageId === pageId
        && latestEntry.field === field
        && latestEntry.previousValue === value) {
        pageTextUndoStackRef.current.pop();
        pageTextRedoStackRef.current.push(latestEntry);
      }
    } else if (currentPage && previousValue !== value) {
      pageTextUndoStackRef.current.push({
        kind: 'content',
        pageId,
        field,
        previousValue,
        nextValue: value,
        previousLabel: currentPage.label,
        nextLabel: field === 'title'
          && value.trim()
          && (!currentPage.label.trim() || currentPage.label === '新建页面')
          ? value.trim()
          : currentPage.label,
      });
      if (pageTextUndoStackRef.current.length > 100) pageTextUndoStackRef.current.shift();
      pageTextRedoStackRef.current = [];
    }
    setState((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === pageId
          ? {
              ...p,
              label:
                field === 'title' &&
                value.trim() &&
                (!p.label.trim() || p.label === '新建页面')
                  ? value.trim()
                  : p.label,
              content: { ...p.content, [field]: value },
            }
          : p
      ),
    }));
  };

  const undoPageText = () => {
    const entry = pageTextUndoStackRef.current.pop();
    if (!entry) return;
    pageTextRedoStackRef.current.push(entry);

    setState((previous) => ({
      ...previous,
      pages: previous.pages.map((page) => {
        if (page.id !== entry.pageId) return page;
        if (entry.kind === 'caption') {
          return {
            ...page,
            slotCaptions: {
              ...page.slotCaptions,
              [entry.slotId]: entry.previousValue,
            },
          };
        }
        return {
          ...page,
          label: entry.field === 'title' ? entry.previousLabel : page.label,
          content: { ...page.content, [entry.field]: entry.previousValue },
        };
      }),
    }));
    setSelectedPageId(entry.pageId);
    const syncToken = ++textUndoSyncTokenRef.current;
    setTextUndoSyncRequest(entry.kind === 'content'
      ? { token: syncToken, pageId: entry.pageId, kind: 'content', field: entry.field }
      : { token: syncToken, pageId: entry.pageId, kind: 'caption', slotId: entry.slotId });
    if (entry.kind === 'content') setSelectedTextField(entry.field);
  };

  const redoPageText = () => {
    const entry = pageTextRedoStackRef.current.pop();
    if (!entry) return;
    pageTextUndoStackRef.current.push(entry);

    setState((previous) => ({
      ...previous,
      pages: previous.pages.map((page) => {
        if (page.id !== entry.pageId) return page;
        if (entry.kind === 'caption') {
          return {
            ...page,
            slotCaptions: {
              ...page.slotCaptions,
              [entry.slotId]: entry.nextValue,
            },
          };
        }
        return {
          ...page,
          label: entry.field === 'title' ? entry.nextLabel : page.label,
          content: { ...page.content, [entry.field]: entry.nextValue },
        };
      }),
    }));
    setSelectedPageId(entry.pageId);
    const syncToken = ++textUndoSyncTokenRef.current;
    setTextUndoSyncRequest(entry.kind === 'content'
      ? { token: syncToken, pageId: entry.pageId, kind: 'content', field: entry.field }
      : { token: syncToken, pageId: entry.pageId, kind: 'caption', slotId: entry.slotId });
    if (entry.kind === 'content') setSelectedTextField(entry.field);
  };

  const updatePageTextFrameGeometry = (
    pageId: string,
    frameId: string,
    patch: TextFrameGeometryPatch
  ) => {
    const currentPage = state.pages.find((page) => page.id === pageId);
    const currentFrame = currentPage
      ? resolvePageGeometry(currentPage).textFrames.find((frame) => frame.id === frameId)
      : null;
    if (currentFrame) {
      const keys = Object.keys(patch) as (keyof TextFrameGeometryPatch)[];
      const previous = Object.fromEntries(keys.map((key) => [key, currentFrame[key]])) as TextFrameGeometryPatch;
      const changed = keys.some((key) => currentFrame[key] !== patch[key]);
      if (changed) {
        const label = keys.some((key) => key === 'x' || key === 'y')
          ? '位置调整'
          : keys.some((key) => key === 'w' || key === 'h')
            ? '尺寸调整'
            : '文字间距调整';
        setTextFrameGeometryUndoStack((stack) => [
          ...stack,
          { pageId, frameId, previous, label },
        ].slice(-80));
      }
    }
    setState((previous) => ({
      ...previous,
      pages: previous.pages.map((page) => {
        if (page.id !== pageId) return page;
        const customIndex = page.customTextFrames?.findIndex((frame) => frame.id === frameId) ?? -1;
        if (customIndex >= 0) {
          const customTextFrames = [...(page.customTextFrames ?? [])];
          customTextFrames[customIndex] = { ...customTextFrames[customIndex], ...patch };
          return { ...page, customTextFrames };
        }
        return {
          ...page,
          textFrameGeometryOverrides: {
            ...(page.textFrameGeometryOverrides ?? {}),
            [frameId]: {
              ...(page.textFrameGeometryOverrides?.[frameId] ?? {}),
              ...patch,
            },
          },
        };
      }),
    }));
  };

  const undoTextFrameGeometry = () => {
    const entry = textFrameGeometryUndoStack[textFrameGeometryUndoStack.length - 1];
    if (!entry) return;
    setState((previous) => ({
      ...previous,
      pages: previous.pages.map((page) => {
        if (page.id !== entry.pageId) return page;
        const customIndex = page.customTextFrames?.findIndex((frame) => frame.id === entry.frameId) ?? -1;
        if (customIndex >= 0) {
          const customTextFrames = [...(page.customTextFrames ?? [])];
          customTextFrames[customIndex] = { ...customTextFrames[customIndex], ...entry.previous };
          return { ...page, customTextFrames };
        }
        return {
          ...page,
          textFrameGeometryOverrides: {
            ...(page.textFrameGeometryOverrides ?? {}),
            [entry.frameId]: {
              ...(page.textFrameGeometryOverrides?.[entry.frameId] ?? {}),
              ...entry.previous,
            },
          },
        };
      }),
    }));
    setSelectedPageId(entry.pageId);
    setSelectedTextFrameId(entry.frameId);
    const restoredPage = state.pages.find((page) => page.id === entry.pageId);
    const restoredFrame = restoredPage
      ? resolvePageGeometry(restoredPage).textFrames.find((frame) => frame.id === entry.frameId)
      : null;
    if (restoredFrame) setSelectedTextField(restoredFrame.field);
    setTextFrameGeometryUndoStack((stack) => stack.slice(0, -1));
  };

  useEffect(() => {
    const handleGeometryUndoShortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.defaultPrevented) return;
      const key = event.key.toLowerCase();
      const isUndo = key === 'z' && !event.shiftKey;
      const isRedo = (key === 'z' && event.shiftKey) || key === 'y';
      if (!isUndo && !isRedo) return;
      const target = event.target;
      if (target instanceof Element && target.closest('[data-page-text-undo="true"]')) {
        event.preventDefault();
        if (isUndo && pageTextUndoStackRef.current.length > 0) undoPageText();
        if (isRedo && pageTextRedoStackRef.current.length > 0) redoPageText();
        return;
      }
      if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (isUndo && textFrameGeometryUndoStack.length > 0) {
        event.preventDefault();
        undoTextFrameGeometry();
        return;
      }
      if (isRedo && pageTextRedoStackRef.current.length > 0) {
        event.preventDefault();
        redoPageText();
      }
    };
    document.addEventListener('keydown', handleGeometryUndoShortcut);
    return () => document.removeEventListener('keydown', handleGeometryUndoShortcut);
  }, [textFrameGeometryUndoStack]);

  const duplicateSelectedTextFrame = () => {
    if (!selectedPage || !selectedTextFrame) return;
    const id = `${selectedPage.id}-custom-${Date.now().toString(36)}`;
    const field = `custom:${id}` as TextFrameDef['field'];
    const copy: TextFrameDef = {
      ...selectedTextFrame,
      id,
      field,
      hint: `${selectedTextFrame.hint} 副本`,
      x: Math.min(selectedTextFrame.x + 5, 210 - selectedTextFrame.w),
      y: Math.min(selectedTextFrame.y + 5, 297 - selectedTextFrame.h),
    };
    setState((previous) => ({
      ...previous,
      pages: previous.pages.map((page) => page.id === selectedPage.id
        ? {
            ...page,
            customTextFrames: [...(page.customTextFrames ?? []), copy],
            content: {
              ...page.content,
              [field]: page.content[selectedTextFrame.field] ?? '',
            },
          }
        : page),
    }));
    setSelectedTextField(field);
    setSelectedTextFrameId(id);
  };

  const createTextFrame = (
    pageId: string,
    rect: Pick<TextFrameDef, 'x' | 'y' | 'w' | 'h'>
  ) => {
    const id = `${pageId}-custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const field = `custom:${id}` as TextFrameDef['field'];
    const frame: TextFrameDef = {
      id,
      field,
      hint: '新建文本',
      ...rect,
      fontSizePt: 12,
      fontWeight: 400,
      lineHeight: 1.4,
      align: 'left',
      color: '#18181B',
      fixedHeight: true,
    };
    setState((previous) => ({
      ...previous,
      pages: previous.pages.map((page) => page.id === pageId
        ? {
            ...page,
            customTextFrames: [...(page.customTextFrames ?? []), frame],
            content: { ...page.content, [field]: '' },
          }
        : page),
    }));
    setSelectedPageId(pageId);
    setSelectedTextField(field);
    setSelectedTextFrameId(id);
    setIsAddingTextFrame(false);
    return id;
  };

  useEffect(() => {
    if (!isAddingTextFrame) return;
    const cancelCreation = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsAddingTextFrame(false);
    };
    document.addEventListener('keydown', cancelCreation);
    return () => document.removeEventListener('keydown', cancelCreation);
  }, [isAddingTextFrame]);

  const updateSelectedFrameNumber = (
    key: keyof TextFrameGeometryPatch,
    rawValue: number
  ) => {
    if (!selectedPage || !selectedTextFrame || !Number.isFinite(rawValue)) return;
    const frame = selectedTextFrame;
    const value = key === 'x'
      ? Math.max(0, Math.min(210 - frame.w, rawValue))
      : key === 'y'
        ? Math.max(0, Math.min(297 - frame.h, rawValue))
        : key === 'w'
          ? Math.max(6, Math.min(210 - frame.x, rawValue))
          : key === 'h'
            ? Math.max(4, Math.min(297 - frame.y, rawValue))
            : key === 'lineHeight'
              ? Math.max(0.6, Math.min(3.5, rawValue))
              : key === 'paragraphGapMm'
                ? Math.max(0, Math.min(30, rawValue))
                : Math.max(0, Math.min(100, rawValue));
    updatePageTextFrameGeometry(selectedPage.id, frame.id, { [key]: value });
  };

  const updateSlotCaption = (pageId: string, slotId: string, caption: string) => {
    const previousValue = stateRef.current.pages.find((page) => page.id === pageId)?.slotCaptions?.[slotId] ?? '';
    if (previousValue !== caption) {
      pageTextUndoStackRef.current.push({
        kind: 'caption',
        pageId,
        slotId,
        previousValue,
        nextValue: caption,
      });
      if (pageTextUndoStackRef.current.length > 100) pageTextUndoStackRef.current.shift();
      pageTextRedoStackRef.current = [];
    }
    setState((previous) => ({
      ...previous,
      pages: previous.pages.map((page) => page.id === pageId
        ? { ...page, slotCaptions: { ...page.slotCaptions, [slotId]: caption } }
        : page),
    }));
  };

  const renamePage = (pageId: string, nextLabel: string) => {
    const trimmed = nextLabel.trim();
    if (!trimmed) return;
    setState((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === pageId ? { ...p, label: trimmed } : p
      ),
    }));
  };

  const startRenamingPage = (page: PortfolioPage) => {
    setRenamingPageId(page.id);
    setRenameDraft(page.label);
  };

  const commitRenamePage = () => {
    if (renamingPageId && renameDraft.trim()) {
      renamePage(renamingPageId, renameDraft);
    }
    setRenamingPageId(null);
  };

  const updatePageFontSize = (
    pageId: string,
    field: TextFrameDef['field'],
    fontSizePt: number
  ) => {
    setState((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === pageId
          ? {
              ...p,
              fontSizeOverrides: {
                ...(p.fontSizeOverrides ?? {}),
                [field]: fontSizePt,
              },
            }
          : p
      ),
    }));
  };

  const resetPageFontSizes = (pageId: string) => {
    setState((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === pageId ? { ...p, fontSizeOverrides: undefined } : p
      ),
    }));
  };

  const updatePageTextColor = (
    pageId: string,
    field: TextFrameDef['field'],
    color: string | null
  ) => {
    setState((prev) => ({
      ...prev,
      pages: prev.pages.map((p) => {
        if (p.id !== pageId) return p;
        const next = { ...(p.textColorOverrides ?? {}) };
        if (color && /^#[0-9a-f]{6}$/i.test(color)) next[field] = color.toUpperCase();
        else delete next[field];
        return {
          ...p,
          textColorOverrides: Object.keys(next).length ? next : undefined,
        };
      }),
    }));
  };

  const updatePageBackground = (
    pageId: string,
    patch: Partial<PageBackgroundSettings>
  ) => {
    setState((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === pageId
          ? {
              ...p,
              background: {
                color: p.background?.color ?? '#FFFFFF',
                ...p.background,
                ...patch,
              },
            }
          : p
      ),
    }));
  };

  const resetPageBackground = async (pageId: string) => {
    const bgKey = getPageBackgroundImageKey(pageId);
    if (images[bgKey]) {
      await deleteSlotImage(bgKey).catch(() => undefined);
      setImages((prev) => {
        const next = { ...prev };
        delete next[bgKey];
        return next;
      });
    }
    setState((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === pageId ? { ...p, background: undefined } : p
      ),
    }));
  };

  const applyBackgroundToSpread = (pageId: string) => {
    const source = visiblePages.find((p) => p.id === pageId);
    if (!source) return;
    const chapterPages = visiblePages.filter((p) => p.chapterId === source.chapterId);
    const localIdx = chapterPages.findIndex((p) => p.id === pageId);
    if (localIdx === -1) return;
    const spreadStart = Math.floor(localIdx / 2) * 2;
    const targetIds = new Set(
      chapterPages.slice(spreadStart, spreadStart + 2).map((p) => p.id)
    );
    const copiedBg = source.background ? { ...source.background } : undefined;
    setState((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        targetIds.has(p.id) ? { ...p, background: copiedBg ? { ...copiedBg } : undefined } : p
      ),
    }));
    setBatchNotice(`已将 ${source.code} 背景配色应用到当前跨页。`);
  };

  const applyBackgroundToAll = (pageId: string) => {
    const source = state.pages.find((p) => p.id === pageId);
    if (!source) return;
    const copiedBg = source.background ? { ...source.background } : undefined;
    setState((prev) => ({
      ...prev,
      pages: prev.pages.map((p) => ({
        ...p,
        background: copiedBg ? { ...copiedBg } : undefined,
      })),
    }));
    setBatchNotice(`已将 ${source.code} 背景配色应用到全部页面。`);
  };

  const uploadBackgroundImage = async (pageId: string, file: File) => {
    try {
      const [{ dataUrl }, sourceHash] = await Promise.all([
        readFileAsThumbnailDataUrl(file),
        hashProjectImage(file),
      ]);
      const bgKey = getPageBackgroundImageKey(pageId);
      const page = stateRef.current.pages.find((item) => item.id === pageId);
      const imageAssetId = `BG-${page?.code ?? pageId}`;
      const linked = await registerProjectImageAsset(imageAssetId, file.name, sourceHash);
      await saveSlotImage(bgKey, dataUrl);
      setImages((prev) => ({ ...prev, [bgKey]: dataUrl }));
      setState((prev) => ({
        ...prev,
        pages: prev.pages.map((p) =>
          p.id === pageId
            ? {
                ...p,
                background: {
                  color: p.background?.color ?? '#FFFFFF',
                  imageOpacity: p.background?.imageOpacity ?? 1,
                  imageFit: p.background?.imageFit ?? 'cover',
                  inkMode: p.background?.inkMode ?? 'auto',
                  imageFileName: file.name,
                  imageSha256: sourceHash,
                  imageAssetId,
                },
              }
            : p
        ),
      }));
      setBatchNotice(linked
        ? `已更新页面背景图（${file.name}），素材编号 ${imageAssetId} 已关联项目原图。`
        : `已更新页面背景图（${file.name}）。素材已记录，项目中暂未匹配到原图，稍后放入项目文件夹即可。`);
    } catch {
      setBatchNotice(`读取背景图 ${file.name} 失败，请检查格式。`);
    }
  };

  const removeBackgroundImage = async (pageId: string) => {
    const bgKey = getPageBackgroundImageKey(pageId);
    await deleteSlotImage(bgKey).catch(() => undefined);
    setImages((prev) => {
      const next = { ...prev };
      delete next[bgKey];
      return next;
    });
    setState((prev) => ({
      ...prev,
      pages: prev.pages.map((page) => page.id === pageId && page.background
        ? { ...page, background: { ...page.background, imageFileName: undefined, imageSha256: undefined, imageAssetId: undefined } }
        : page),
    }));
  };

  const updateGlobalFonts = (patch: Partial<FontSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        fonts: {
          ...DEFAULT_FONT_SETTINGS,
          ...(prev.settings.fonts ?? {}),
          ...patch,
        },
      },
    }));
  };

  const updatePageFonts = (pageId: string, patch: Partial<FontSettings>) => {
    setState((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === pageId
          ? {
              ...p,
              fontOverrides: {
                ...(p.fontOverrides ?? {}),
                ...patch,
              },
            }
          : p
      ),
    }));
  };

  const resetPageFonts = (pageId: string) => {
    setState((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === pageId ? { ...p, fontOverrides: undefined } : p
      ),
    }));
  };

  const changePageTemplate = (pageId: string, templateId: PageTemplateId) => {
    setState((prev) => {
      const target = prev.pages.find((p) => p.id === pageId);
      if (!target) return prev;
      const chapter = prev.chapters.find((c) => c.id === target.chapterId);
      const chapterNumber = chapter?.number ?? '00';
      const neededCount =
        templateId === 'editorial-opener-left' ||
        templateId === 'editorial-opener-right' ||
        templateId === 'editorial-opener3-left' ||
        templateId === 'editorial-opener3-right' ||
        templateId === 'editorial-feature-right' ||
        templateId === 'editorial-interview-left' ||
        templateId === 'editorial-tilted-left' ||
        templateId === 'editorial-manifesto-left' ||
        templateId === 'editorial-qa-left' ||
        templateId === 'editorial-qa-right' ||
        templateId === 'editorial-dialogue-right' ||
        templateId === 'editorial-essay-right'
          ? 0
          : templateId === 'editorial-feature-left' ||
              templateId === 'editorial-case-left' ||
              templateId === 'editorial-case-right' ||
              templateId === 'editorial-story-left' ||
              templateId === 'editorial-profile-right' ||
              templateId === 'editorial-foldout-left' ||
              templateId === 'editorial-foldout-right' ||
              templateId === 'editorial-dialogue-left' ||
              templateId === 'editorial-specimen-left' ||
              templateId === 'editorial-specimen-right' ||
              templateId === 'editorial-expo-left' ||
              templateId === 'editorial-archival-left' ||
              templateId === 'editorial-archival-right' ||
              templateId === 'editorial-identity-right' ||
              templateId === 'editorial-vintage-left' ||
              templateId === 'editorial-fullbleed-right' ||
              templateId === 'editorial-qa-media-right' ||
              templateId === 'editorial-photo-left' ||
              templateId === 'editorial-ui-case-right'
            ? 1
            : templateId === 'editorial-poster-left' ||
                templateId === 'editorial-strip-right' ||
                templateId === 'editorial-toc-left' ||
                templateId === 'editorial-tilted-right' ||
                templateId === 'bio-profile'
              ? 2
              : templateId === 'gallery-quad' ||
                  templateId === 'editorial-poster-right' ||
                  templateId === 'editorial-studio-right' ||
                  templateId === 'editorial-gallery-right' ||
                  templateId === 'editorial-panorama-left' ||
                  templateId === 'editorial-panorama-right' ||
                  templateId === 'editorial-brand-left' ||
                  templateId === 'editorial-workspace-left' ||
                  templateId === 'editorial-trio-right' ||
                  templateId === 'editorial-ui-case-left'
                ? 4
                : templateId === 'editorial-studio-left' ||
                    templateId === 'editorial-strip-left' ||
                    templateId === 'editorial-brand-right' ||
                    templateId === 'editorial-posters-left'
                  ? 5
                  : templateId === 'editorial-interview-right'
                    ? 6
                    : templateId === 'editorial-showcase-left' ||
                        templateId === 'editorial-showcase-right'
                      ? 7
                      : templateId === 'editorial-expo-right'
                        ? 10
                        : templateId === 'editorial-contact-left'
                          ? 16
                          : templateId === 'toc-index'
                            ? 1
                            : 3;

      const nextSlotIds = [...target.slotIds];
      const nextSlotRoles = [...target.slotRoles];
      const existingAll = prev.pages.flatMap((p) => p.slotIds);

      while (nextSlotIds.length < neededCount) {
        const nextId = getNextSlotId(chapterNumber, [...existingAll, ...nextSlotIds]);
        nextSlotIds.push(nextId);
        nextSlotRoles.push(`图版 ${nextSlotIds.length}`);
      }

      return {
        ...prev,
        pages: prev.pages.map((p) =>
          p.id === pageId
            ? {
                ...p,
                templateId,
                slotIds: nextSlotIds,
                slotRoles: nextSlotRoles,
              }
            : p
        ),
      };
    });
  };

  const addPageToChapter = (chapterId: string) => {
    setState((prev) => {
      const chapter = prev.chapters.find((c) => c.id === chapterId);
      if (!chapter) return prev;
      const existingAll = prev.pages.flatMap((p) => p.slotIds);
      const slotIds: string[] = [];
      const tempIds = [...existingAll];
      for (let i = 0; i < 3; i += 1) {
        const id = getNextSlotId(chapter.number, tempIds);
        slotIds.push(id);
        tempIds.push(id);
      }

      const maxPageNum = prev.pages.reduce((max, p) => {
        const n = parseInt(p.code.replace(/\D/g, ''), 10);
        return Number.isNaN(n) ? max : Math.max(max, n);
      }, 0);
      const nextCode = `P${String(maxPageNum + 1).padStart(2, '0')}`;
      const newPage: PortfolioPage = {
        id: `p-${Date.now()}`,
        chapterId,
        code: nextCode,
        label: '新建页面',
        templateId: chapter.id === 'ch-05' ? 'gallery-quad' : 'hero-duo',
        slotIds:
          chapter.id === 'ch-05'
            ? [...slotIds, getNextSlotId(chapter.number, tempIds)]
            : slotIds,
        slotRoles:
          chapter.id === 'ch-05'
            ? ['图版 1', '图版 2', '图版 3', '图版 4']
            : ['主图', '附图 1', '附图 2'],
        content: {
          title: '',
          meta: '',
          body: '',
          secondary: '',
          toc: '',
        },
        slotCaptions: {},
      };

      const lastIndex = prev.pages
        .map((p, idx) => (p.chapterId === chapterId ? idx : -1))
        .reduce((a, b) => Math.max(a, b), -1);
      const nextPages = [...prev.pages];
      if (lastIndex >= 0) {
        nextPages.splice(lastIndex + 1, 0, newPage);
      } else {
        nextPages.push(newPage);
      }

      setSelectedPageId(newPage.id);
      setSelectedSlotId(newPage.slotIds[0]);

      return {
        ...prev,
        chapters: prev.chapters.map((c) =>
          c.id === chapterId ? { ...c, selected: true } : c
        ),
        pages: nextPages,
      };
    });
  };

  const deletePage = (pageId: string) => {
    setState((prev) => {
      const targetIndex = prev.pages.findIndex((p) => p.id === pageId);
      if (targetIndex === -1) return prev;
      const target = prev.pages[targetIndex];
      const nextPages = prev.pages.filter((p) => p.id !== pageId);
      setDeletedPageUndo({ page: target, index: targetIndex });
      if (selectedPageId === pageId) {
        const fallback = nextPages[targetIndex] ?? nextPages[targetIndex - 1] ?? nextPages[0] ?? null;
        setSelectedPageId(fallback?.id ?? null);
        setSelectedSlotId(fallback?.slotIds[0] ?? null);
      }
      return { ...prev, pages: nextPages };
    });
  };

  const undoDeletePage = () => {
    if (!deletedPageUndo) return;
    const { page, index } = deletedPageUndo;
    setState((prev) => {
      if (prev.pages.some((p) => p.id === page.id)) return prev;
      const nextPages = [...prev.pages];
      nextPages.splice(Math.min(index, nextPages.length), 0, page);
      return { ...prev, pages: nextPages };
    });
    setSelectedPageId(page.id);
    setSelectedSlotId(page.slotIds[0] ?? null);
    setDeletedPageUndo(null);
  };

  const reorderPage = (
    draggedId: string,
    targetPageId: string,
    position: 'before' | 'after'
  ) => {
    if (!draggedId || draggedId === targetPageId) return;
    setState((prev) => {
      const draggedIndex = prev.pages.findIndex((p) => p.id === draggedId);
      const targetPage = prev.pages.find((p) => p.id === targetPageId);
      if (draggedIndex === -1 || !targetPage) return prev;

      const updatedDragged: PortfolioPage = {
        ...prev.pages[draggedIndex],
        chapterId: targetPage.chapterId,
      };
      const withoutDragged = prev.pages.filter((p) => p.id !== draggedId);
      const targetIndex = withoutDragged.findIndex((p) => p.id === targetPageId);
      if (targetIndex === -1) return prev;

      const insertIndex = position === 'before' ? targetIndex : targetIndex + 1;
      withoutDragged.splice(insertIndex, 0, updatedDragged);

      return {
        ...prev,
        pages: normalizePagesByChapter(prev.chapters, withoutDragged),
      };
    });
  };

  const movePageIntoChapter = (draggedId: string, targetChapterId: string) => {
    if (!draggedId) return;
    setState((prev) => {
      const dragged = prev.pages.find((p) => p.id === draggedId);
      if (!dragged) return prev;
      const updatedDragged: PortfolioPage = { ...dragged, chapterId: targetChapterId };
      const withoutDragged = prev.pages.filter((p) => p.id !== draggedId);
      withoutDragged.push(updatedDragged);
      return {
        ...prev,
        pages: normalizePagesByChapter(prev.chapters, withoutDragged),
      };
    });
  };

  const movePageRelative = (pageId: string, direction: -1 | 1) => {
    setState((prev) => {
      const ordered = normalizePagesByChapter(prev.chapters, prev.pages);
      const idx = ordered.findIndex((p) => p.id === pageId);
      if (idx === -1) return prev;
      const nextIdx = idx + direction;
      if (nextIdx < 0 || nextIdx >= ordered.length) return prev;

      const moving = ordered[idx];
      const neighbor = ordered[nextIdx];
      const updatedMoving: PortfolioPage =
        moving.chapterId === neighbor.chapterId
          ? moving
          : { ...moving, chapterId: neighbor.chapterId };

      const nextList = [...ordered];
      nextList.splice(idx, 1);
      nextList.splice(nextIdx, 0, updatedMoving);
      return {
        ...prev,
        pages: normalizePagesByChapter(prev.chapters, nextList),
      };
    });
  };

  const uploadFileToSlot = async (slotId: string, file: File) => {
    try {
      const [{ dataUrl, naturalWidth, naturalHeight }, sourceHash] = await Promise.all([
        readFileAsThumbnailDataUrl(file),
        hashProjectImage(file),
      ]);
      const existingCollection = imageCollectionsRef.current[slotId] ?? (images[slotId] ? [images[slotId]] : []);
      const previousCrop = stateRef.current.crops[slotId];
      const previousMetadata = stateRef.current.slotImageMetadata?.[slotId] ?? [];
      const activeIndex = Math.max(0, Math.min(
        previousCrop?.activeImageIndex ?? 0,
        Math.max(0, existingCollection.length - 1)
      ));
      const assetId = previousMetadata[activeIndex]?.assetId
        || previousCrop?.assetId
        || createProjectAssetId(slotId, activeIndex + 1);
      const linked = await registerProjectImageAsset(assetId, file.name, sourceHash);
      const nextCollection = await replaceSlotImageAt(slotId, activeIndex, dataUrl);
      setImages((prev) => ({ ...prev, [slotId]: dataUrl }));
      const nextCollections = { ...imageCollectionsRef.current, [slotId]: nextCollection };
      imageCollectionsRef.current = nextCollections;
      setImageCollections(nextCollections);
      setState((prev) => ({
        ...prev,
        slotImageMetadata: {
          ...(prev.slotImageMetadata ?? {}),
          [slotId]: (() => {
            const metadata = [...(prev.slotImageMetadata?.[slotId] ?? [])];
            while (metadata.length < nextCollection.length) {
              const itemIndex = metadata.length;
              const isExistingActiveImage = itemIndex === previousCrop?.activeImageIndex;
              metadata.push({
                scale: isExistingActiveImage ? previousCrop?.scale ?? 1 : 1,
                offsetX: isExistingActiveImage ? previousCrop?.offsetX ?? 0 : 0,
                offsetY: isExistingActiveImage ? previousCrop?.offsetY ?? 0 : 0,
                naturalWidth: isExistingActiveImage ? previousCrop?.naturalWidth ?? naturalWidth : naturalWidth,
                naturalHeight: isExistingActiveImage ? previousCrop?.naturalHeight ?? naturalHeight : naturalHeight,
                fileName: isExistingActiveImage ? previousCrop?.fileName ?? `${slotId}-${itemIndex + 1}.jpg` : `${slotId}-${itemIndex + 1}.jpg`,
                assetId: previousMetadata[itemIndex]?.assetId || createProjectAssetId(slotId, itemIndex + 1),
                mimeType: isExistingActiveImage ? previousCrop?.mimeType ?? 'image/jpeg' : 'image/jpeg',
                updatedAt: Date.now(),
                opacity: isExistingActiveImage ? previousCrop?.opacity ?? 1 : 1,
              });
            }
            metadata[activeIndex] = {
              scale: 1,
              offsetX: 0,
              offsetY: 0,
              fileName: file.name,
              assetId,
              sourceHash,
              mimeType: file.type || 'image/jpeg',
              naturalWidth,
              naturalHeight,
              updatedAt: Date.now(),
              opacity: previousCrop?.opacity ?? 1,
            };
            return metadata;
          })(),
        },
        crops: {
          ...prev.crops,
          [slotId]: {
            ...prev.slotImageMetadata?.[slotId]?.[activeIndex],
            scale: 1,
            offsetX: 0,
            offsetY: 0,
            naturalWidth,
            naturalHeight,
            fileName: file.name,
            assetId,
            sourceHash,
            mimeType: file.type || 'image/jpeg',
            updatedAt: Date.now(),
            activeImageIndex: activeIndex,
            opacity: previousCrop?.opacity ?? 1,
          },
        },
      }));
      setBatchNotice(linked
        ? `已放置图片到图位 ${slotId}，素材编号 ${assetId} 已关联项目原图。`
        : `已放置图片到图位 ${slotId}，素材编号 ${assetId}。项目文件夹中暂未匹配原图，放入后导出会自动关联。`);
    } catch {
      setBatchNotice(`读取 ${file.name} 失败，请检查图片格式。`);
    }
  };

  const uploadMultipleFilesToSlot = async (slotId: string, files: File[]) => {
    const imageFiles = files.filter((file) => file.type.startsWith('image/'));
    if (imageFiles.length === 0) return;
    try {
      const loadedFiles = await Promise.all(imageFiles.map(async (file) => ({
        file,
        ...(await readFileAsThumbnailDataUrl(file)),
        sourceHash: await hashProjectImage(file),
      })));
      const storedCollection = await appendSlotImages(
        slotId,
        loadedFiles.map((item) => item.dataUrl)
      );
      const previousCrop = stateRef.current.crops[slotId];
      const previousMetadata = (stateRef.current.slotImageMetadata?.[slotId] ?? [])
        .map((item, itemIndex) => ({
          ...item,
          assetId: item.assetId || createProjectAssetId(slotId, itemIndex + 1),
        }));
      while (previousMetadata.length < storedCollection.length - loadedFiles.length) {
        const itemIndex = previousMetadata.length;
        const isExistingActiveImage = itemIndex === previousCrop?.activeImageIndex;
        previousMetadata.push({
          scale: isExistingActiveImage ? previousCrop?.scale ?? 1 : 1,
          offsetX: isExistingActiveImage ? previousCrop?.offsetX ?? 0 : 0,
          offsetY: isExistingActiveImage ? previousCrop?.offsetY ?? 0 : 0,
          fileName: isExistingActiveImage
            ? previousCrop?.fileName ?? `${slotId}-${itemIndex + 1}.jpg`
            : `${slotId}-${itemIndex + 1}.jpg`,
          assetId: previousMetadata[itemIndex]?.assetId || createProjectAssetId(slotId, itemIndex + 1),
          mimeType: isExistingActiveImage ? previousCrop?.mimeType ?? 'image/jpeg' : 'image/jpeg',
          naturalWidth: previousCrop?.naturalWidth ?? 1,
          naturalHeight: previousCrop?.naturalHeight ?? 1,
          updatedAt: Date.now(),
          opacity: isExistingActiveImage ? previousCrop?.opacity ?? 1 : 1,
        });
      }
      const highestSequence = previousMetadata.reduce((highest, item, itemIndex) => {
        const fallback = itemIndex + 1;
        const suffix = Number(item.assetId?.match(/-(\d+)$/)?.[1] ?? fallback);
        return Math.max(highest, Number.isFinite(suffix) ? suffix : fallback);
      }, 0);
      const nextMetadata = [
        ...previousMetadata,
        ...loadedFiles.map(({ file, naturalWidth, naturalHeight, sourceHash }, fileIndex) => ({
          scale: 1,
          offsetX: 0,
          offsetY: 0,
          fileName: file.name,
          assetId: createProjectAssetId(slotId, highestSequence + fileIndex + 1),
          sourceHash,
          mimeType: file.type || 'image/jpeg',
          naturalWidth,
          naturalHeight,
          updatedAt: Date.now(),
          opacity: previousCrop?.opacity ?? 1,
        })),
      ];
      const linkResults = await Promise.all(loadedFiles.map((item, fileIndex) => registerProjectImageAsset(
        nextMetadata[previousMetadata.length + fileIndex].assetId || createProjectAssetId(slotId, highestSequence + fileIndex + 1),
        item.file.name,
        item.sourceHash
      )));
      const activeIndex = storedCollection.length - 1;
      const active = loadedFiles[loadedFiles.length - 1];
      const nextCollections = { ...imageCollectionsRef.current, [slotId]: storedCollection };
      imageCollectionsRef.current = nextCollections;
      setImageCollections(nextCollections);
      setImages((prev) => ({ ...prev, [slotId]: active.dataUrl }));
      setState((prev) => ({
        ...prev,
        slotImageMetadata: { ...(prev.slotImageMetadata ?? {}), [slotId]: nextMetadata },
        crops: {
          ...prev.crops,
          [slotId]: {
            scale: 1,
            offsetX: 0,
            offsetY: 0,
            naturalWidth: active.naturalWidth,
            naturalHeight: active.naturalHeight,
            fileName: active.file.name,
            assetId: nextMetadata[activeIndex]?.assetId,
            sourceHash: active.sourceHash,
            mimeType: active.file.type || 'image/jpeg',
            updatedAt: Date.now(),
            activeImageIndex: activeIndex,
            opacity: previousCrop?.opacity ?? 1,
          },
        },
      }));
      const linkedCount = linkResults.filter(Boolean).length;
      setBatchNotice(`已向图位 ${slotId} 追加 ${loadedFiles.length} 张图片，可在裁切面板中调整顺序。已关联 ${linkedCount}/${loadedFiles.length} 张项目原图。`);
    } catch {
      setBatchNotice(`追加图片到 ${slotId} 失败，请检查图片格式或存储空间。`);
    }
  };

  const selectSlotImage = async (slotId: string, index: number) => {
    const collection = imageCollectionsRef.current[slotId] ?? [];
    const dataUrl = collection[index];
    if (!dataUrl) return;
    const currentCrop = stateRef.current.crops[slotId];
    const metadata = stateRef.current.slotImageMetadata?.[slotId]?.[index];
    let dimensions = {
      naturalWidth: metadata?.naturalWidth ?? 0,
      naturalHeight: metadata?.naturalHeight ?? 0,
    };
    if (!dimensions.naturalWidth || !dimensions.naturalHeight) {
      try {
        dimensions = await readImageDimensions(dataUrl);
      } catch {
        dimensions = {
          naturalWidth: currentCrop?.naturalWidth ?? 1,
          naturalHeight: currentCrop?.naturalHeight ?? 1,
        };
      }
    }
    const selectedMetadata: SlotImageMetadata = metadata ?? {
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      fileName: `${slotId}-${index + 1}.jpg`,
      assetId: createProjectAssetId(slotId, index + 1),
      mimeType: 'image/jpeg',
      ...dimensions,
      updatedAt: Date.now(),
      opacity: currentCrop?.opacity ?? 1,
    };
    setImages((prev) => ({ ...prev, [slotId]: dataUrl }));
    setState((prev) => ({
      ...prev,
      slotImageMetadata: {
        ...(prev.slotImageMetadata ?? {}),
        [slotId]: (() => {
          const nextMetadata = [...(prev.slotImageMetadata?.[slotId] ?? [])];
          while (nextMetadata.length <= index) {
            const itemIndex = nextMetadata.length;
            nextMetadata.push({
              scale: 1,
              offsetX: 0,
              offsetY: 0,
              fileName: `${slotId}-${itemIndex + 1}.jpg`,
              assetId: createProjectAssetId(slotId, itemIndex + 1),
              mimeType: 'image/jpeg',
              ...dimensions,
              updatedAt: Date.now(),
              opacity: currentCrop?.opacity ?? 1,
            });
          }
          nextMetadata[index] = selectedMetadata;
          return nextMetadata;
        })(),
      },
      crops: {
        ...prev.crops,
        [slotId]: {
          ...selectedMetadata,
          updatedAt: Date.now(),
          activeImageIndex: index,
        },
      },
    }));
  };

  const moveSlotImage = async (slotId: string, fromIndex: number, toIndex: number) => {
    const nextCollection = await reorderSlotImages(slotId, fromIndex, toIndex);
    const nextCollections = { ...imageCollectionsRef.current, [slotId]: nextCollection };
    imageCollectionsRef.current = nextCollections;
    setImageCollections(nextCollections);
    const activeIndex = stateRef.current.crops[slotId]?.activeImageIndex ?? 0;
    const nextActiveIndex = activeIndex === fromIndex
      ? toIndex
      : fromIndex < toIndex && activeIndex > fromIndex && activeIndex <= toIndex
        ? activeIndex - 1
        : fromIndex > toIndex && activeIndex >= toIndex && activeIndex < fromIndex
          ? activeIndex + 1
          : activeIndex;
    setState((prev) => {
      const metadata = (prev.slotImageMetadata?.[slotId] ?? []).map((item, itemIndex) => ({
        ...item,
        assetId: item.assetId || createProjectAssetId(slotId, itemIndex + 1),
      }));
      if (fromIndex >= 0 && fromIndex < metadata.length && toIndex >= 0 && toIndex < metadata.length) {
        const [item] = metadata.splice(fromIndex, 1);
        metadata.splice(toIndex, 0, item);
      }
      return {
        ...prev,
        slotImageMetadata: { ...(prev.slotImageMetadata ?? {}), [slotId]: metadata },
        crops: prev.crops[slotId]
          ? {
              ...prev.crops,
              [slotId]: {
                ...prev.crops[slotId],
                ...metadata[nextActiveIndex],
                activeImageIndex: nextActiveIndex,
              },
            }
          : prev.crops,
      };
    });
  };

  const removeSlotImageAt = async (slotId: string, index: number) => {
    const nextCollection = await deleteSlotImageAt(slotId, index);
    const nextCollections = { ...imageCollectionsRef.current };
    if (nextCollection.length > 0) nextCollections[slotId] = nextCollection;
    else delete nextCollections[slotId];
    imageCollectionsRef.current = nextCollections;
    setImageCollections(nextCollections);

    const previousCrop = stateRef.current.crops[slotId];
    const oldActiveIndex = previousCrop?.activeImageIndex ?? 0;
    const nextActiveIndex = Math.max(0, Math.min(
      oldActiveIndex === index ? index : oldActiveIndex > index ? oldActiveIndex - 1 : oldActiveIndex,
      nextCollection.length - 1
    ));
    const nextImage = nextCollection[nextActiveIndex];
    const previousMetadata = [...(stateRef.current.slotImageMetadata?.[slotId] ?? [])];
    previousMetadata.splice(index, 1);
    const nextMetadata = previousMetadata[nextActiveIndex];
    let dimensions = {
      naturalWidth: nextMetadata?.naturalWidth ?? previousCrop?.naturalWidth ?? 1,
      naturalHeight: nextMetadata?.naturalHeight ?? previousCrop?.naturalHeight ?? 1,
    };
    if (nextImage && !nextMetadata) {
      try {
        dimensions = await readImageDimensions(nextImage);
      } catch {
        // Keep the previous dimensions as a usable fallback.
      }
    }
    setImages((prev) => {
      const next = { ...prev };
      if (nextImage) next[slotId] = nextImage;
      else delete next[slotId];
      return next;
    });
    setState((prev) => {
      const slotImageMetadata = { ...(prev.slotImageMetadata ?? {}) };
      if (nextMetadata) slotImageMetadata[slotId] = previousMetadata;
      else delete slotImageMetadata[slotId];
      const crops = { ...prev.crops };
      if (nextImage) {
        crops[slotId] = {
          ...(oldActiveIndex === index && nextMetadata
            ? nextMetadata
            : {
                scale: oldActiveIndex === index ? 1 : previousCrop?.scale ?? 1,
                offsetX: oldActiveIndex === index ? 0 : previousCrop?.offsetX ?? 0,
                offsetY: oldActiveIndex === index ? 0 : previousCrop?.offsetY ?? 0,
                fileName: nextMetadata?.fileName ?? `${slotId}-${nextActiveIndex + 1}.jpg`,
                mimeType: nextMetadata?.mimeType ?? 'image/jpeg',
                naturalWidth: nextMetadata?.naturalWidth ?? dimensions.naturalWidth,
                naturalHeight: nextMetadata?.naturalHeight ?? dimensions.naturalHeight,
                updatedAt: Date.now(),
                opacity: previousCrop?.opacity ?? 1,
              }),
          ...dimensions,
          updatedAt: Date.now(),
          activeImageIndex: nextActiveIndex,
        };
      } else {
        delete crops[slotId];
      }
      return { ...prev, slotImageMetadata, crops };
    });
  };

  const handleBatchUpload = async (fileList: FileList) => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    let matched = 0;
    const unmatched: string[] = [];

    for (const file of files) {
      const slotId = matchFilenameToSlotId(file.name, allValidSlotIds);
      if (slotId) {
        await uploadFileToSlot(slotId, file);
        matched += 1;
      } else {
        unmatched.push(file.name);
      }
    }

    if (unmatched.length > 0) {
      setBatchNotice(
        `批量导入完成：成功匹配 ${matched} 张，未匹配 ${unmatched.length} 张（请确保文件名含编号如 02-01）：${unmatched.slice(0, 5).join('、')}`
      );
    } else {
      setBatchNotice(`批量导入完成：已自动匹配并映射 ${matched} 张图片。`);
    }
  };

  const updateCrop = (slotId: string, patch: Partial<CropState>) => {
    setState((prev) => {
      const existing = prev.crops[slotId];
      if (!existing) return prev;
      const nextCrop = { ...existing, ...patch, updatedAt: Date.now() };
      const activeIndex = nextCrop.activeImageIndex ?? 0;
      const slotMetadata = [...(prev.slotImageMetadata?.[slotId] ?? [])];
      while (slotMetadata.length <= activeIndex) {
        slotMetadata.push({
          ...nextCrop,
          fileName: `${slotId}-${slotMetadata.length + 1}.jpg`,
        });
      }
      const { activeImageIndex: _activeImageIndex, ...activeMetadata } = nextCrop;
      slotMetadata[activeIndex] = activeMetadata;
      return {
        ...prev,
        slotImageMetadata: { ...(prev.slotImageMetadata ?? {}), [slotId]: slotMetadata },
        crops: {
          ...prev.crops,
          [slotId]: nextCrop,
        },
      };
    });
  };

  const resetCrop = (slotId: string) => {
    updateCrop(slotId, { scale: 1, offsetX: 0, offsetY: 0 });
  };

  const removeImage = async (slotId: string) => {
    try {
      await deleteSlotImage(slotId);
    } catch {
      // ignore
    }
    setImages((prev) => {
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
    const nextCollections = { ...imageCollectionsRef.current };
    delete nextCollections[slotId];
    imageCollectionsRef.current = nextCollections;
    setImageCollections(nextCollections);
    setState((prev) => {
      const nextCrops = { ...prev.crops };
      delete nextCrops[slotId];
      const slotImageMetadata = { ...(prev.slotImageMetadata ?? {}) };
      delete slotImageMetadata[slotId];
      return { ...prev, crops: nextCrops, slotImageMetadata };
    });
  };

  const handleExportJson = async () => {
    const { crops: _localCrops, slotImageMetadata: _localImageMetadata, ...sharedSnapshot } = state;
    const content = JSON.stringify(sharedSnapshot, null, 2);
    const timestamp = new Date().toISOString().replace(/[-:.]/g, '');
    const backupName = `project-${timestamp}.json`;
    const savedToProject = await saveProjectBackup(
      backupName,
      new Blob([content], { type: 'application/json;charset=utf-8' })
    );
    downloadTextFile(
      'portfolioSnapshot.json',
      content,
      'application/json;charset=utf-8'
    );
    setBatchNotice(savedToProject
      ? `配置备份已保存到个人zine/01-项目数据/backups/${backupName}，并下载到浏览器。`
      : '配置 JSON 已下载到浏览器。写入个人zine项目数据备份目录失败。');
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as PortfolioDocumentState;
      if (Array.isArray(parsed.chapters) && Array.isArray(parsed.pages)) {
        setState({
          ...state,
          ...INITIAL_PORTFOLIO_STATE,
          ...parsed,
          crops: parsed.crops ?? state.crops ?? {},
          slotImageMetadata: parsed.slotImageMetadata ?? state.slotImageMetadata ?? {},
          pages: normalizePagesByChapter(parsed.chapters, parsed.pages),
          settings: {
            ...INITIAL_PORTFOLIO_STATE.settings,
            ...(parsed.settings ?? {}),
          },
        });
        setBatchNotice(`已从 ${file.name} 恢复版式与裁切配置。`);
      }
    } catch {
      setBatchNotice('配置文件解析失败，请确认是工作台导出的 JSON 文件。');
    }
  };

  const handleResetWorkspace = async () => {
    await clearAllSlotImages().catch(() => undefined);
    setImages({});
    imageCollectionsRef.current = {};
    setImageCollections({});
    setState(INITIAL_PORTFOLIO_STATE);
    setSelectedPageId(INITIAL_PORTFOLIO_STATE.pages[0]?.id ?? null);
    setSelectedSlotId(INITIAL_PORTFOLIO_STATE.pages[0]?.slotIds[0] ?? null);
    setConfirmReset(false);
    setBatchNotice('已恢复初始章节结构与编号占位符。');
  };

  const handleJumpToSlot = (pageId: string, slotId: string) => {
    const page = state.pages.find((p) => p.id === pageId);
    if (page) {
      // Ensure chapter is visible
      setState((prev) => ({
        ...prev,
        chapters: prev.chapters.map((c) =>
          c.id === page.chapterId ? { ...c, selected: true } : c
        ),
      }));
    }
    setSelectedPageId(pageId);
    setSelectedSlotId(slotId);
    setActiveTab('preview');
    window.setTimeout(() => {
      pageRefs.current[pageId]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  };

  const handleQuickExportHtml = async () => {
    const resolved = await resolveImagesForExport(state, images);
    const html = generateStandaloneHtml(state, resolved.images, {
      embedDataUrls: true,
      includeToolbar: true,
      initialSpreadMode: state.settings.spreadMode,
      showGuides: state.settings.showGuides,
      printGuides: state.settings.printGuides,
      initialZoom: state.settings.zoom,
    });
    const savedToProject = await saveProjectOutput(
      'portfolio-a4-delivery.html',
      new Blob([html], { type: 'text/html;charset=utf-8' })
    );
    downloadTextFile('portfolio-a4-delivery.html', html, 'text/html;charset=utf-8');
    if (resolved.missingOriginals.length) {
      setBatchNotice(`有 ${resolved.missingOriginals.length} 张原图未在个人zine项目文件夹中匹配到，HTML 中保留了预览图。${savedToProject ? ' 文件已存入项目产出目录。' : ''}`);
    } else if (!savedToProject) {
      setBatchNotice('HTML 已下载到浏览器。写入个人zine项目产出目录失败。');
    } else {
      setBatchNotice('HTML 已下载，并已保存到个人zine/02-产出。');
    }
  };

  const handleSaveToProject = async () => {
    setSaveStatus('saving');
    try {
      const response = await fetch('/api/save-portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state),
      });
      if (!response.ok) throw new Error('保存失败');
      setSaveStatus('saved');
    } catch {
      setSaveStatus('error');
    }
  };

  const handleQuickExportJpg = async () => {
    if (!selectedPage) return;
    try {
      const resolved = await resolveImagesForExport(state, images);
      const blob = await renderPageToJpgBlob(selectedPage, resolved.images, state.crops, {
        dpi: 150,
        showGuides: state.settings.printGuides,
        globalFonts: state.settings.fonts,
      });
      const outputName = `${sanitizeFilename(selectedPage.code)}-${sanitizeFilename(selectedPage.label)}.jpg`;
      const savedToProject = await saveProjectOutput(outputName, blob);
      await downloadBlob(
        blob,
        outputName
      );
      if (resolved.missingOriginals.length) {
        setBatchNotice(`有 ${resolved.missingOriginals.length} 张原图未在个人zine项目文件夹中匹配到，JPG 中保留了预览图。${savedToProject ? ' 文件已存入项目产出目录。' : ''}`);
      } else if (!savedToProject) {
        setBatchNotice('JPG 已下载到浏览器。写入个人zine项目产出目录失败。');
      } else {
        setBatchNotice('JPG 已下载，并已保存到个人zine/02-产出。');
      }
    } catch {
      // Ignore canvas error silently
    }
  };

  const handlePrintPdf = () => {
    window.print();
  };

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: 'preview', label: '版面预览' },
    { id: 'assets', label: '章节与素材' },
    { id: 'crops', label: '裁切参数' },
    { id: 'jsx', label: '导出交付' },
  ];

  // Build spread pairs strictly within each chapter so different chapters never share a row
  const spreadRows = useMemo(() => {
    if (state.settings.spreadMode === 'single') {
      return visiblePages.map((p) => [p]);
    }
    const rows: PortfolioPage[][] = [];
    for (const chapter of state.chapters) {
      if (!chapter.selected) continue;
      const chPages = visiblePages.filter((p) => p.chapterId === chapter.id);
      for (let i = 0; i < chPages.length; i += 2) {
        rows.push(chPages.slice(i, i + 2));
      }
    }
    return rows;
  }, [state.chapters, visiblePages, state.settings.spreadMode]);

  return (
    <div className="min-h-screen bg-[#F3F3F1] text-[#18181B]">
      {/* Studio Top Bar — strict 3-zone contract */}
      <header className="no-print sticky top-0 z-40 flex h-14 items-center justify-between gap-8 border-b border-[#E2E2DE] bg-white px-6">
        {/* Zone 1: Single wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('preview');
          }}
          className="text-base font-semibold tracking-tight text-[#18181B] whitespace-nowrap shrink-0"
        >
          A4 作品集工作台
        </a>

        {/* Zone 2: 4 clean single-line nav links */}
        <nav className="flex items-center gap-6 text-sm overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === item.id
                  ? 'text-[#18181B]'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              {item.label}
              {activeTab === item.id && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#1D4ED8]" />
              )}
            </button>
          ))}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handlePrintPdf}
            disabled={visiblePages.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#18181B] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#27272A] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>打印导出 PDF</span>
          </button>
        </div>
      </header>

      {/* Main workspace (hidden when printing) */}
      <main className="no-print">
        {activeTab === 'preview' && (
          <div className="flex flex-col lg:flex-row lg:h-[calc(100vh-56px)]">
            {/* Left sidebar: Chapter selection (controls preview & print PDF) */}
            <aside className="w-full shrink-0 border-b border-[#E2E2DE] bg-white lg:w-72 lg:border-b-0 lg:border-r flex flex-col">
              <div className="flex items-center justify-between border-b border-[#E2E2DE] px-4 py-3">
                <h2 className="text-xs font-semibold text-[#18181B]">
                  章节与打印范围
                </h2>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => toggleAllChapters(true)}
                    className="text-[#1D4ED8] hover:underline whitespace-nowrap"
                  >
                    全选
                  </button>
                  <span className="text-[#D4D4D0]">/</span>
                  <button
                    type="button"
                    onClick={() => toggleAllChapters(false)}
                    className="text-[#71717A] hover:text-[#18181B] whitespace-nowrap"
                  >
                    清空
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
                {state.chapters.map((chapter) => {
                  const chPages = state.pages.filter((p) => p.chapterId === chapter.id);
                  return (
                    <div key={chapter.id} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 px-1 py-1">
                        <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={chapter.selected}
                            onChange={() => toggleChapter(chapter.id)}
                            className="h-3.5 w-3.5 accent-[#1D4ED8] shrink-0"
                          />
                          <span className="truncate text-xs font-semibold text-[#18181B]">
                            {chapter.number}. {chapter.name}
                          </span>
                        </label>
                        <button
                          type="button"
                          onClick={() => addPageToChapter(chapter.id)}
                          title="在本章新增一页"
                          className="rounded p-0.5 text-[#71717A] hover:bg-[#F3F3F1] hover:text-[#1D4ED8] shrink-0"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div
                        className="space-y-0.5 pl-3"
                        onDragOver={(e) => {
                          if (!draggingPageId || chPages.length > 0) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          setDropTarget({ kind: 'chapter', chapterId: chapter.id });
                        }}
                        onDrop={(e) => {
                          if (!draggingPageId || chPages.length > 0) return;
                          e.preventDefault();
                          const dragged = e.dataTransfer.getData('text/plain') || draggingPageId;
                          movePageIntoChapter(dragged, chapter.id);
                          setDraggingPageId(null);
                          setDropTarget(null);
                        }}
                      >
                        {chPages.length === 0 ? (
                          <div
                            className={`rounded px-2 py-1.5 text-[11px] ${
                              dropTarget?.kind === 'chapter' &&
                              dropTarget.chapterId === chapter.id
                                ? 'border border-dashed border-[#1D4ED8] bg-[#1D4ED8]/[0.06] text-[#1D4ED8]'
                                : 'text-[#A1A1AA]'
                            }`}
                          >
                            {dropTarget?.kind === 'chapter' &&
                            dropTarget.chapterId === chapter.id
                              ? '松开移入本章'
                              : '暂无页面，点击右上 + 新增'}
                          </div>
                        ) : (
                          chPages.map((page) => {
                            const isCurrent = selectedPage?.id === page.id;
                            const isRenaming = renamingPageId === page.id;
                            const isDragging = draggingPageId === page.id;
                            const globalIdx = state.pages.findIndex((p) => p.id === page.id);
                            const canMoveUp = globalIdx > 0;
                            const canMoveDown =
                              globalIdx !== -1 && globalIdx < state.pages.length - 1;
                            const showBeforeLine =
                              dropTarget?.kind === 'page' &&
                              dropTarget.pageId === page.id &&
                              dropTarget.position === 'before' &&
                              draggingPageId !== page.id;
                            const showAfterLine =
                              dropTarget?.kind === 'page' &&
                              dropTarget.pageId === page.id &&
                              dropTarget.position === 'after' &&
                              draggingPageId !== page.id;

                            return (
                              <div
                                key={page.id}
                                draggable={!isRenaming}
                                onDragStart={(e) => {
                                  if (isRenaming) {
                                    e.preventDefault();
                                    return;
                                  }
                                  setDraggingPageId(page.id);
                                  e.dataTransfer.effectAllowed = 'move';
                                  e.dataTransfer.setData('text/plain', page.id);
                                }}
                                onDragOver={(e) => {
                                  if (!draggingPageId || draggingPageId === page.id) return;
                                  e.preventDefault();
                                  e.dataTransfer.dropEffect = 'move';
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  const position: 'before' | 'after' =
                                    e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                                  setDropTarget((curr) =>
                                    curr?.kind === 'page' &&
                                    curr.pageId === page.id &&
                                    curr.position === position
                                      ? curr
                                      : { kind: 'page', pageId: page.id, position }
                                  );
                                }}
                                onDrop={(e) => {
                                  e.preventDefault();
                                  const dragged =
                                    e.dataTransfer.getData('text/plain') || draggingPageId;
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  const position: 'before' | 'after' =
                                    e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                                  if (dragged && dragged !== page.id) {
                                    reorderPage(dragged, page.id, position);
                                  }
                                  setDraggingPageId(null);
                                  setDropTarget(null);
                                }}
                                onDragEnd={() => {
                                  setDraggingPageId(null);
                                  setDropTarget(null);
                                }}
                                className={`group relative flex w-full items-center gap-0.5 rounded pr-1 ${
                                  isCurrent
                                    ? 'bg-[#1D4ED8]/[0.08] text-[#1D4ED8]'
                                    : 'text-[#52525B] hover:bg-[#F3F3F1] hover:text-[#18181B]'
                                } ${isDragging ? 'opacity-40' : ''} ${
                                  showBeforeLine ? 'border-t-2 border-[#1D4ED8]' : 'border-t-2 border-transparent'
                                } ${
                                  showAfterLine ? 'border-b-2 border-[#1D4ED8]' : 'border-b-2 border-transparent'
                                }`}
                              >
                                {isRenaming ? (
                                  <div className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1">
                                    <span className="font-mono text-[10px] opacity-75 tabular-nums shrink-0">
                                      {page.code}
                                    </span>
                                    <input
                                      type="text"
                                      autoFocus
                                      value={renameDraft}
                                      onChange={(e) => setRenameDraft(e.target.value)}
                                      onFocus={(e) => e.currentTarget.select()}
                                      onBlur={commitRenamePage}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          commitRenamePage();
                                        } else if (e.key === 'Escape') {
                                          e.preventDefault();
                                          setRenamingPageId(null);
                                        }
                                      }}
                                      aria-label={`重命名页面 ${page.code}`}
                                      className="min-w-0 flex-1 rounded border border-[#1D4ED8]/60 bg-white px-1.5 py-0.5 text-xs text-[#18181B] outline-none"
                                    />
                                  </div>
                                ) : (
                                  <>
                                    <span
                                      title="拖动以调整页面顺序（可跨章节）"
                                      className="cursor-grab pl-1 text-[#A1A1AA] hover:text-[#52525B] active:cursor-grabbing shrink-0"
                                    >
                                      <GripVertical className="h-3 w-3" />
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (!chapter.selected) toggleChapter(chapter.id);
                                        setSelectedPageId(page.id);
                                        setSelectedSlotId(page.slotIds[0] ?? null);
                                        window.setTimeout(() => {
                                          pageRefs.current[page.id]?.scrollIntoView({
                                            behavior: 'smooth',
                                            block: 'center',
                                          });
                                        }, 40);
                                      }}
                                      onDoubleClick={() => startRenamingPage(page)}
                                      title="点击切换页面，双击重命名，拖动调整顺序"
                                      className={`flex min-w-0 flex-1 items-center gap-1.5 px-1 py-1 text-left text-xs ${
                                        isCurrent ? 'font-medium' : ''
                                      }`}
                                    >
                                      <span className="font-mono text-[10px] opacity-75 tabular-nums shrink-0">
                                        {page.code}
                                      </span>
                                      <span className="truncate">{page.label}</span>
                                    </button>
                                    <div
                                      className={`flex items-center shrink-0 ${
                                        isCurrent
                                          ? 'opacity-100'
                                          : 'opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100'
                                      }`}
                                    >
                                      <button
                                        type="button"
                                        disabled={!canMoveUp}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          movePageRelative(page.id, -1);
                                        }}
                                        title={`上移页面 ${page.code}`}
                                        aria-label={`上移页面 ${page.code}`}
                                        className="rounded p-0.5 text-[#71717A] hover:bg-[#E0E7FF] hover:text-[#1D4ED8] disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-[#71717A]"
                                      >
                                        <ArrowUp className="h-3 w-3" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={!canMoveDown}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          movePageRelative(page.id, 1);
                                        }}
                                        title={`下移页面 ${page.code}`}
                                        aria-label={`下移页面 ${page.code}`}
                                        className="rounded p-0.5 text-[#71717A] hover:bg-[#E0E7FF] hover:text-[#1D4ED8] disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-[#71717A]"
                                      >
                                        <ArrowDown className="h-3 w-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          startRenamingPage(page);
                                        }}
                                        title={`重命名页面 ${page.code} ${page.label}`}
                                        aria-label={`重命名页面 ${page.code} ${page.label}`}
                                        className="rounded p-0.5 text-[#71717A] hover:bg-[#E0E7FF] hover:text-[#1D4ED8]"
                                      >
                                        <Pencil className="h-3 w-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          deletePage(page.id);
                                        }}
                                        title={`删除页面 ${page.code} ${page.label}`}
                                        aria-label={`删除页面 ${page.code} ${page.label}`}
                                        className="rounded p-0.5 text-[#71717A] hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    </div>
                                  </>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-[#E2E2DE] px-4 py-3 text-[11px] text-[#71717A] flex items-center justify-between">
                <span>已选打印页数</span>
                <span className="font-mono font-medium text-[#18181B] tabular-nums">
                  {visiblePages.length} / {state.pages.length} 页 (A4)
                </span>
              </div>
            </aside>

            {/* Center drafting desk canvas */}
            <section className="flex flex-1 flex-col min-w-0">
              {/* Compact desk toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E2DE] bg-white/95 px-4 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1 rounded-md bg-[#F3F3F1] p-0.5">
                    <button
                      type="button"
                      onClick={() => updateSettings({ spreadMode: 'single' })}
                      className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                        state.settings.spreadMode === 'single'
                          ? 'bg-white text-[#18181B] shadow-xs'
                          : 'text-[#71717A] hover:text-[#18181B]'
                      }`}
                    >
                      单页
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSettings({ spreadMode: 'spread' })}
                      className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                        state.settings.spreadMode === 'spread'
                          ? 'bg-white text-[#18181B] shadow-xs'
                          : 'text-[#71717A] hover:text-[#18181B]'
                      }`}
                    >
                      跨页
                    </button>
                  </div>

                  <label className="inline-flex items-center gap-1.5 text-[#3F3F46] cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={state.settings.showGuides}
                      onChange={(e) => updateSettings({ showGuides: e.target.checked })}
                      className="h-3.5 w-3.5 accent-[#1D4ED8]"
                    />
                    <span>编号占位框</span>
                  </label>

                  <label className="inline-flex items-center gap-1.5 text-[#3F3F46] cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={state.settings.showMarginBox}
                      onChange={(e) => updateSettings({ showMarginBox: e.target.checked })}
                      className="h-3.5 w-3.5 accent-[#1D4ED8]"
                    />
                    <span>版心参考线</span>
                  </label>

                  <label className="inline-flex items-center gap-1.5 text-[#3F3F46] cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={state.settings.printGuides}
                      onChange={(e) => updateSettings({ printGuides: e.target.checked })}
                      className="h-3.5 w-3.5 accent-[#1D4ED8]"
                    />
                    <span>打印时保留占位框</span>
                  </label>
                </div>

                {/* Quick exports + zoom controls */}
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={undoPageText}
                    disabled={pageTextUndoStackRef.current.length === 0}
                    className="inline-flex items-center gap-1 rounded border border-[#D4D4D0] bg-white px-2.5 py-1 text-xs font-medium text-[#18181B] hover:border-[#1D4ED8] hover:text-[#1D4ED8] disabled:cursor-default disabled:opacity-40 transition-colors whitespace-nowrap"
                    title="撤回页面文本编辑（Ctrl+Z）"
                    aria-label="撤回页面文本编辑"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>撤回</span>
                  </button>
                  <button
                    type="button"
                    onClick={redoPageText}
                    disabled={pageTextRedoStackRef.current.length === 0}
                    className="inline-flex items-center gap-1 rounded border border-[#D4D4D0] bg-white px-2.5 py-1 text-xs font-medium text-[#18181B] hover:border-[#1D4ED8] hover:text-[#1D4ED8] disabled:cursor-default disabled:opacity-40 transition-colors whitespace-nowrap"
                    title="重做页面文本编辑（Ctrl+Shift+Z / Ctrl+Y）"
                    aria-label="重做页面文本编辑"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    <span>重做</span>
                  </button>
                  <button type="button" onClick={handleSaveToProject} disabled={saveStatus === 'saving'} className="inline-flex items-center gap-1 rounded border border-[#D4D4D0] bg-white px-2.5 py-1 text-xs font-medium text-[#18181B] hover:border-[#1D4ED8] hover:text-[#1D4ED8] disabled:opacity-40 transition-colors whitespace-nowrap" title="将当前内容保存到 Git 管理的项目 JSON，并同步到本机个人zine目录。Git 提交和推送需另行执行。">
                    {saveStatus === 'saving' ? '保存中…' : saveStatus === 'saved' ? '已保存' : saveStatus === 'error' ? '保存失败，请重试' : '保存到工程'}
                  </button>
                  <button
                    type="button"
                    onClick={handleQuickExportHtml}
                    disabled={visiblePages.length === 0}
                    className="inline-flex items-center gap-1 rounded border border-[#D4D4D0] bg-white px-2.5 py-1 text-xs font-medium text-[#18181B] hover:border-[#1D4ED8] hover:text-[#1D4ED8] disabled:opacity-40 transition-colors whitespace-nowrap"
                  >
                    <FileCode2 className="h-3.5 w-3.5" />
                    <span>导出 HTML</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleQuickExportJpg}
                    disabled={!selectedPage}
                    className="inline-flex items-center gap-1 rounded border border-[#D4D4D0] bg-white px-2.5 py-1 text-xs font-medium text-[#18181B] hover:border-[#1D4ED8] hover:text-[#1D4ED8] disabled:opacity-40 transition-colors whitespace-nowrap"
                    title="导出当前选中页为 A4 JPG（150 DPI）"
                  >
                    <ImageDown className="h-3.5 w-3.5" />
                    <span>导出 JPG</span>
                  </button>
                  <span className="h-4 w-px bg-[#E2E2DE] mx-0.5" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        zoom: Math.max(0.4, Number((state.settings.zoom - 0.1).toFixed(2))),
                      })
                    }
                    className="rounded p-1 text-[#52525B] hover:bg-[#F3F3F1] hover:text-[#18181B]"
                    aria-label="缩小画布"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-11 text-center font-mono text-[11px] text-[#18181B] tabular-nums">
                    {Math.round(state.settings.zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        zoom: Math.min(1.25, Number((state.settings.zoom + 0.1).toFixed(2))),
                      })
                    }
                    className="rounded p-1 text-[#52525B] hover:bg-[#F3F3F1] hover:text-[#18181B]"
                    aria-label="放大画布"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-pressed={isAddingTextFrame}
                    onClick={() => setIsAddingTextFrame((current) => !current)}
                    className={`ml-1 inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      isAddingTextFrame
                        ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                        : 'border-[#D4D4D0] bg-white text-[#18181B] hover:border-[#1D4ED8] hover:text-[#1D4ED8]'
                    }`}
                    title={isAddingTextFrame ? '在页面上拖拽创建文本框，按 Esc 退出' : '新增文本框'}
                  >
                    <Type className="h-3.5 w-3.5" />
                    <span>{isAddingTextFrame ? '绘制文本框' : '新增文本'}</span>
                  </button>
                </div>
              </div>

              {/* Scrollable A4 pages area */}
              <div className="desk-surface flex-1 overflow-auto px-6 py-10">
                {visiblePages.length === 0 ? (
                  <div className="mx-auto mt-20 max-w-sm rounded-lg border border-[#E2E2DE] bg-white p-8 text-center">
                    <div className="text-sm font-medium text-[#18181B]">尚未勾选任何章节</div>
                    <p className="mt-1.5 text-xs text-[#71717A]">
                      请在左侧勾选要预览或导出打印 PDF 的章节。
                    </p>
                    <button
                      type="button"
                      onClick={() => toggleAllChapters(true)}
                      className="mt-4 rounded-md bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF]"
                    >
                      显示全部章节
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-12 pb-16">
                    {spreadRows.map((row, rowIdx) => {
                      const hasSharedSpreadSlot =
                        row.length === 2 && row[0].slotIds.some((id) => row[1].slotIds.includes(id));
                      const isSpecimenSpread =
                        row.length === 2 &&
                        row[0].templateId === 'editorial-specimen-left' &&
                        row[1].templateId === 'editorial-specimen-right';
                      const sharedSpreadSlot: ImageSlotDef | undefined = isSpecimenSpread
                        ? resolvePageGeometry(row[0]).imageSlots.find((slot) =>
                            row[1].slotIds.includes(slot.id)
                          )
                        : undefined;
                      const sharedSpreadCrop = sharedSpreadSlot
                        ? state.crops[sharedSpreadSlot.id]
                        : undefined;
                      const sharedSpreadSrc = sharedSpreadSlot
                        ? images[sharedSpreadSlot.id]
                        : undefined;
                      const sharedSpanW =
                        sharedSpreadSlot?.spreadSpan?.totalW ?? sharedSpreadSlot?.w ?? 0;
                      const sharedSpanH =
                        sharedSpreadSlot?.spreadSpan?.totalH ?? sharedSpreadSlot?.h ?? 0;
                      const sharedPlacement =
                        sharedSpreadSlot && sharedSpreadCrop && sharedSpreadSrc
                          ? computeSlotImagePlacementMm(
                              sharedSpreadSlot,
                              sharedSpreadCrop.naturalWidth,
                              sharedSpreadCrop.naturalHeight,
                              sharedSpreadCrop.scale,
                              sharedSpreadCrop.offsetX,
                              sharedSpreadCrop.offsetY
                            )
                          : null;
                      const previewPxPerMm = (96 / 25.4) * state.settings.zoom;
                      return (
                        <div
                          key={rowIdx}
                          className={`relative flex flex-wrap justify-center items-start ${
                            state.settings.spreadMode === 'spread' && row.length === 2
                              ? hasSharedSpreadSlot
                                ? 'gap-0'
                                : 'gap-0.5'
                              : 'gap-8'
                          }`}
                        >
                        {row.map((page) => {
                          const ch = chapterById.get(page.chapterId);
                          return (
                            <div
                              key={page.id}
                              ref={(el) => {
                                pageRefs.current[page.id] = el;
                              }}
                            >
                              <A4PageSheet
                                page={page}
                                chapterFolder={ch?.folderName ?? ''}
                                images={images}
                                crops={state.crops}
                                globalFonts={state.settings.fonts}
                                selectedSlotId={selectedSlotId}
                                selectedPageId={selectedPage?.id ?? null}
                                selectedTextFrameId={selectedTextFrameId}
                                isAddingTextFrame={isAddingTextFrame}
                                hiddenSlotIds={
                                  sharedSpreadSlot ? new Set([sharedSpreadSlot.id]) : undefined
                                }
                                showGuides={state.settings.showGuides}
                                showCropGhost={state.settings.showCropGhost}
                                showMarginBox={state.settings.showMarginBox}
                                zoom={state.settings.zoom}
                                onSelectPage={(pid) => setSelectedPageId(pid)}
                                onSelectSlot={(sid, pid) => {
                                  setSelectedSlotId(sid);
                                  setSelectedPageId(pid);
                                }}
                                onUpdateCrop={updateCrop}
                                onResetCrop={resetCrop}
                                onUploadFileToSlot={uploadFileToSlot}
                                onUpdateText={updatePageText}
                                textUndoSyncRequest={textUndoSyncRequest}
                                onUpdateTextFrameGeometry={updatePageTextFrameGeometry}
                                onCreateTextFrame={createTextFrame}
                                onUpdateSlotCaption={updateSlotCaption}
                                onSelectTextField={(pid, field, frameId) => {
                                  setSelectedPageId(pid);
                                  setSelectedTextField(field);
                                  setSelectedTextFrameId(frameId ?? null);
                                }}
                              />
                            </div>
                          );
                        })}
                        {sharedSpreadSlot && (
                          <div
                            data-slot-id={sharedSpreadSlot.id}
                            className="absolute z-30 overflow-hidden"
                            style={{
                              left: `${sharedSpreadSlot.x * previewPxPerMm}px`,
                              top: `${24 + sharedSpreadSlot.y * previewPxPerMm}px`,
                              width: `${sharedSpanW * previewPxPerMm}px`,
                              height: `${sharedSpanH * previewPxPerMm}px`,
                              background: '#F4F4F2',
                              border:
                                selectedSlotId === sharedSpreadSlot.id
                                  ? '0.4mm solid #1D4ED8'
                                  : state.settings.showGuides
                                    ? '0.3mm dashed #BDBDB7'
                                    : 'none',
                              cursor: sharedSpreadSrc ? 'grab' : 'pointer',
                            }}
                            onClick={() => {
                              setSelectedPageId(row[0].id);
                              setSelectedSlotId(sharedSpreadSlot.id);
                            }}
                            onDoubleClick={(event) => {
                              event.stopPropagation();
                              setSelectedPageId(row[0].id);
                              setSelectedSlotId(sharedSpreadSlot.id);
                              sharedSpreadInputRef.current?.click();
                            }}
                            onPointerDown={(event) => {
                              setSelectedPageId(row[0].id);
                              setSelectedSlotId(sharedSpreadSlot.id);
                              if (!sharedSpreadCrop) return;
                              event.currentTarget.setPointerCapture(event.pointerId);
                              sharedSpreadDragRef.current = {
                                startClientX: event.clientX,
                                startClientY: event.clientY,
                                startOffsetX: sharedSpreadCrop.offsetX,
                                startOffsetY: sharedSpreadCrop.offsetY,
                                frameW: sharedSpanW,
                                frameH: sharedSpanH,
                                crop: sharedSpreadCrop,
                              };
                            }}
                            onPointerMove={(event) => {
                              const drag = sharedSpreadDragRef.current;
                              if (!drag) return;
                              const next = clampOffsetsForCrop(
                                drag.frameW,
                                drag.frameH,
                                drag.crop.naturalWidth,
                                drag.crop.naturalHeight,
                                drag.crop.scale,
                                drag.startOffsetX +
                                  (event.clientX - drag.startClientX) /
                                    (sharedSpanW * previewPxPerMm),
                                drag.startOffsetY +
                                  (event.clientY - drag.startClientY) /
                                    (sharedSpanH * previewPxPerMm)
                              );
                              updateCrop(sharedSpreadSlot.id, next);
                            }}
                            onPointerUp={() => {
                              sharedSpreadDragRef.current = null;
                            }}
                            onPointerCancel={() => {
                              sharedSpreadDragRef.current = null;
                            }}
                            onWheel={(event) => {
                              if (!sharedSpreadCrop) return;
                              event.preventDefault();
                              event.stopPropagation();
                              const nextScale = Math.max(
                                0.01,
                                Math.min(
                                  4,
                                  Number(
                                    (
                                      sharedSpreadCrop.scale +
                                      (event.deltaY < 0 ? 0.08 : -0.08)
                                    ).toFixed(3)
                                  )
                                )
                              );
                              const next = clampOffsetsForCrop(
                                sharedSpanW,
                                sharedSpanH,
                                sharedSpreadCrop.naturalWidth,
                                sharedSpreadCrop.naturalHeight,
                                nextScale,
                                sharedSpreadCrop.offsetX,
                                sharedSpreadCrop.offsetY
                              );
                              updateCrop(sharedSpreadSlot.id, { scale: nextScale, ...next });
                            }}
                          >
                            {sharedPlacement && (
                              <img
                                src={sharedSpreadSrc}
                                alt={sharedSpreadSlot.id}
                                draggable={false}
                                className="pointer-events-none absolute max-w-none max-h-none block"
                                style={{
                                  left: `${sharedPlacement.left * previewPxPerMm}px`,
                                  top: `${sharedPlacement.top * previewPxPerMm}px`,
                                  width: `${sharedPlacement.width * previewPxPerMm}px`,
                                  height: `${sharedPlacement.height * previewPxPerMm}px`,
                                }}
                              />
                            )}
                            {state.settings.showGuides && !sharedSpreadSrc && (
                              <div className="flex h-full flex-col items-center justify-center text-center text-[#71717A]">
                                <span className="font-mono text-[10pt] font-medium text-[#18181B]">
                                  {sharedSpreadSlot.id}
                                </span>
                                <span className="mt-1 text-[8pt]">{sharedSpreadSlot.role}</span>
                                <span className="mt-0.5 font-mono text-[6.8pt]">
                                  {sharedSpanW.toFixed(1)} × {sharedSpanH.toFixed(1)} mm
                                </span>
                              </div>
                            )}
                            <input
                              ref={sharedSpreadInputRef}
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(event) => {
                                const file = event.target.files?.[0];
                                if (file) uploadFileToSlot(sharedSpreadSlot.id, file);
                                event.target.value = '';
                              }}
                            />
                          </div>
                        )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* Right contextual inspector */}
            <aside className="w-full shrink-0 border-t border-[#E2E2DE] bg-white lg:w-72 lg:border-t-0 lg:border-l flex flex-col overflow-y-auto">
              {/* Page layout inspector */}
              {selectedPage && (
                <div className="border-b border-[#E2E2DE] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-semibold text-[#18181B]">
                      当前页版式 · {selectedPage.code}
                    </h2>
                    <button
                      type="button"
                      onClick={() => deletePage(selectedPage.id)}
                      className="rounded p-1 text-[#71717A] hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                      title="删除此页"
                      aria-label="删除此页"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] text-[#71717A]">页面名称</label>
                    <input
                      type="text"
                      value={selectedPage.label}
                      onChange={(e) => {
                        const next = e.target.value;
                        setState((prev) => ({
                          ...prev,
                          pages: prev.pages.map((p) =>
                            p.id === selectedPage.id ? { ...p, label: next } : p
                          ),
                        }));
                      }}
                      onBlur={(e) => {
                        if (!e.target.value.trim()) {
                          renamePage(selectedPage.id, selectedPage.code);
                        }
                      }}
                      aria-label="页面名称"
                      placeholder="输入页面名称"
                      className="w-full rounded border border-[#D4D4D0] bg-white px-2.5 py-1.5 text-xs text-[#18181B]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] text-[#71717A]">页面基础结构</label>
                    <select
                      value={selectedPage.templateId}
                      onChange={(e) =>
                        changePageTemplate(selectedPage.id, e.target.value as PageTemplateId)
                      }
                      className="w-full rounded border border-[#D4D4D0] bg-white px-2.5 py-1.5 text-xs text-[#18181B]"
                    >
                      {LAYOUT_TEMPLATES.map((tpl) => (
                        <option key={tpl.id} value={tpl.id}>
                          {tpl.name}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] leading-relaxed text-[#71717A]">
                      切换版式会保留本页已上传的图片编号、裁切参数及文字内容。
                    </p>
                  </div>
                </div>
              )}

              {/* Page background editor & font replacement */}
              {selectedPage && (
                <AppearanceControls
                  page={selectedPage}
                  hasBackgroundImage={Boolean(images[getPageBackgroundImageKey(selectedPage.id)])}
                  globalFonts={state.settings.fonts ?? DEFAULT_FONT_SETTINGS}
                  onUpdatePageBackground={updatePageBackground}
                  onResetPageBackground={resetPageBackground}
                  onApplyBackgroundToSpread={applyBackgroundToSpread}
                  onApplyBackgroundToAll={applyBackgroundToAll}
                  onUploadBackgroundImage={uploadBackgroundImage}
                  onRemoveBackgroundImage={removeBackgroundImage}
                  onUpdateGlobalFonts={updateGlobalFonts}
                  onUpdatePageFonts={updatePageFonts}
                  onResetPageFonts={resetPageFonts}
                />
              )}

              {/* Per-block font size fine-tuning (syncs to preview, PDF, HTML, JPG & JSX) */}
              {selectedPage && selectedPageGeometry && selectedPageGeometry.textFrames.length > 0 && (
                <div className="border-b border-[#E2E2DE] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-semibold text-[#18181B]">文字字号 (pt)</h2>
                    {selectedPage.fontSizeOverrides &&
                      Object.keys(selectedPage.fontSizeOverrides).length > 0 && (
                        <button
                          type="button"
                          onClick={() => resetPageFontSizes(selectedPage.id)}
                          className="text-[11px] text-[#71717A] hover:text-[#18181B]"
                        >
                          恢复默认
                        </button>
                      )}
                  </div>
                  {selectedTextFrame && selectedTextField && (
                    <div className="rounded border border-[#E2E2DE] bg-[#FAFAF8] p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-[11px] font-medium text-[#3F3F46]">
                          {getTextFieldLabel(selectedTextField, selectedPage.templateId)}
                        </span>
                        <button
                          type="button"
                          onClick={duplicateSelectedTextFrame}
                          className="inline-flex shrink-0 items-center gap-1 rounded border border-[#D4D4D0] bg-white px-2 py-1 text-[11px] text-[#3F3F46] hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                        >
                          <Copy className="h-3 w-3" /> 复制文字框
                        </button>
                      </div>
                      {textFrameGeometryUndoStack.length > 0 && (
                        <button
                          type="button"
                          onClick={undoTextFrameGeometry}
                          className="inline-flex items-center gap-1 text-[10px] text-[#1D4ED8] hover:text-[#1E40AF]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          撤回上次{ textFrameGeometryUndoStack[textFrameGeometryUndoStack.length - 1].label } · Ctrl+Z
                        </button>
                      )}
                      {selectedTextField === 'title' && selectedTextFrame.fixedHeight && (
                        <label className="block space-y-1 text-[11px] text-[#52525B]">
                          <span>标题文本</span>
                          <textarea
                            rows={3}
                            aria-label="编辑章节标题"
                            data-page-text-undo="true"
                            value={selectedPage.content.title}
                            onFocus={() => {
                              setSelectedTextField('title');
                              setSelectedTextFrameId(selectedTextFrame.id);
                            }}
                            onChange={(event) =>
                              updatePageText(selectedPage.id, 'title', event.target.value)
                            }
                            className="min-h-[72px] w-full resize-y rounded border border-[#D4D4D0] bg-white px-2 py-1.5 text-xs leading-5 text-[#18181B] outline-none focus:border-[#1D4ED8]"
                          />
                        </label>
                      )}
                      <div className="flex items-center justify-between">
                        <label htmlFor="selected-text-color" className="text-[11px] text-[#52525B]">
                          {getTextFieldLabel(selectedTextField, selectedPage.templateId)} 文字颜色代码
                        </label>
                        {selectedPage.textColorOverrides?.[selectedTextField] && (
                          <button
                            type="button"
                            onClick={() => updatePageTextColor(selectedPage.id, selectedTextField, null)}
                            className="text-[10px] text-[#71717A] hover:text-[#18181B]"
                          >
                            恢复默认
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          aria-label="选择文字颜色"
                          value={/^#[0-9a-f]{6}$/i.test(textColorDraft) ? textColorDraft : selectedTextFrame.color}
                          onChange={(event) => {
                            const color = event.target.value.toUpperCase();
                            setTextColorDraft(color);
                            updatePageTextColor(selectedPage.id, selectedTextField, color);
                          }}
                          className="h-8 w-10 cursor-pointer rounded border border-[#D4D4D0] bg-white p-0.5"
                        />
                        <input
                          id="selected-text-color"
                          type="text"
                          value={textColorDraft}
                          onChange={(event) => {
                            const color = event.target.value;
                            setTextColorDraft(color);
                            if (/^#[0-9a-f]{6}$/i.test(color)) {
                              updatePageTextColor(selectedPage.id, selectedTextField, color);
                            }
                          }}
                          onBlur={() => {
                            if (!/^#[0-9a-f]{6}$/i.test(textColorDraft)) {
                              setTextColorDraft(selectedTextFrame.color);
                            }
                          }}
                          spellCheck={false}
                          className="h-8 min-w-0 flex-1 rounded border border-[#D4D4D0] bg-white px-2 font-mono text-xs uppercase text-[#18181B] outline-none focus:border-[#1D4ED8]"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2 border-t border-[#E4E4E0] pt-2">
                        {([
                          ['x', '左边距 X (mm)', selectedTextFrame.x, 0.5],
                          ['y', '上边距 Y (mm)', selectedTextFrame.y, 0.5],
                          ['w', '文字框宽度 (mm)', selectedTextFrame.w, 0.5],
                          ['h', '文字框高度 (mm)', selectedTextFrame.h, 0.5],
                          ['paddingTopMm', '框内上间距 (mm)', selectedTextFrame.paddingTopMm ?? 0, 0.5],
                          ['lineHeight', '行间距 (倍)', selectedTextFrame.lineHeight, 0.05],
                          ['paragraphGapMm', '段落间距 (mm)', selectedTextFrame.paragraphGapMm ?? 0, 0.5],
                        ] as const).map(([key, label, value, step]) => (
                          <label key={key} className="block space-y-1 text-[10px] text-[#71717A]">
                            <span>{label}</span>
                            <input
                              type="number"
                              min={0}
                              step={step}
                              value={Number(value.toFixed(2))}
                              onChange={(event) => updateSelectedFrameNumber(key, Number(event.target.value))}
                              className="w-full rounded border border-[#D4D4D0] bg-white px-2 py-1 text-xs text-[#18181B] outline-none focus:border-[#1D4ED8]"
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="space-y-1">
                    {selectedPageGeometry.textFrames.map((tf) => {
                      const label = getTextFieldLabel(tf.field, selectedPage.templateId);
                      const range = getTextFieldFontRange(tf);
                      const isOverridden =
                        typeof selectedPage.fontSizeOverrides?.[tf.field] === 'number';
                      const isActive = selectedTextFrameId === tf.id || (!selectedTextFrameId && selectedTextField === tf.field);
                      return (
                        <FontSizeControlRow
                          key={tf.id}
                          label={label}
                          valuePt={tf.fontSizePt}
                          min={range.min}
                          max={range.max}
                          step={range.step}
                          isActive={isActive}
                          isOverridden={isOverridden}
                          onFocusField={() => {
                            setSelectedTextField(tf.field);
                            setSelectedTextFrameId(tf.id);
                          }}
                          onChange={(nextPt) =>
                            updatePageFontSize(selectedPage.id, tf.field, nextPt)
                          }
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Selected image slot & crop controls */}
              <div className="p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-[#18181B]">图片裁切与编号</h2>
                  {selectedSlotDef && (
                    <span className="font-mono text-[11px] font-medium text-[#1D4ED8]">
                      {selectedSlotDef.id}
                    </span>
                  )}
                </div>

                {selectedSlotDef && selectedPage ? (
                  <>
                    {['p-02-story-l', 'p-02-story-r'].includes(selectedPage.id) && (
                      <label className="block space-y-1 text-xs text-[#52525B]">
                        <span>图片下方图注 · 8pt · 右对齐</span>
                        <input className="w-full rounded border border-[#D4D4D0] bg-white px-2 py-1.5 text-[#18181B]" value={selectedPage.slotCaptions[selectedSlotDef.id] ?? ''} onChange={(event) => updateSlotCaption(selectedPage.id, selectedSlotDef.id, event.target.value)} placeholder="输入这张图片的图注" />
                      </label>
                    )}
                    <div className="space-y-1 text-xs">
                      <div className="flex justify-between text-[#52525B]">
                        <span>对应目录</span>
                        <span className="font-mono text-[#18181B] truncate max-w-[150px]">
                          {chapterById.get(selectedPage.chapterId)?.folderName}
                        </span>
                      </div>
                      <div className="flex justify-between text-[#52525B] tabular-nums">
                        <span>图框尺寸</span>
                        <span className="font-mono text-[#18181B]">
                          {(selectedSlotDef.spreadSpan?.totalW ?? selectedSlotDef.w).toFixed(1)} × {(selectedSlotDef.spreadSpan?.totalH ?? selectedSlotDef.h).toFixed(1)} mm
                        </span>
                      </div>
                      <div className="flex justify-between text-[#52525B] tabular-nums">
                        <span>左上坐标</span>
                        <span className="font-mono text-[#18181B]">
                          {selectedSlotDef.x.toFixed(1)}, {selectedSlotDef.y.toFixed(1)} mm
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => inspectorFileRef.current?.click()}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md border border-[#D4D4D0] bg-white px-3 py-1.5 text-xs font-medium text-[#18181B] hover:border-[#1D4ED8] hover:text-[#1D4ED8] transition-colors"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>{selectedSlotImage ? '替换图片' : '放置图片'}</span>
                      </button>
                      {selectedSlotImage && (
                        <button
                          type="button"
                          onClick={() => removeImage(selectedSlotDef.id)}
                          className="rounded-md border border-[#E2E2DE] px-2.5 py-1.5 text-[#71717A] hover:border-[#FCA5A5] hover:text-[#B91C1C]"
                          title="移除图片"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {selectedCrop && selectedSlotImage ? (
                      <div className="space-y-3 border-t border-[#EFEFEC] pt-3">
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px] text-[#52525B]">
                            <span>缩放比例</span>
                            <span className="font-mono text-[#18181B] tabular-nums">
                              {Math.round(selectedCrop.scale * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.01}
                            max={4}
                            step={0.01}
                            value={selectedCrop.scale}
                            onChange={(e) => {
                              const nextScale = parseFloat(e.target.value);
                              const clamped = clampOffsetsForCrop(
                                selectedSlotDef.spreadSpan?.totalW ?? selectedSlotDef.w,
                                selectedSlotDef.spreadSpan?.totalH ?? selectedSlotDef.h,
                                selectedCrop.naturalWidth,
                                selectedCrop.naturalHeight,
                                nextScale,
                                selectedCrop.offsetX,
                                selectedCrop.offsetY
                              );
                              updateCrop(selectedSlotDef.id, { scale: nextScale, ...clamped });
                            }}
                            className="w-full accent-[#1D4ED8]"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2 font-mono text-[11px] text-[#52525B] tabular-nums">
                          <div className="rounded bg-[#F8F8F6] px-2.5 py-1.5">
                            X: <span className="text-[#18181B]">{selectedCrop.offsetX.toFixed(3)}</span>
                          </div>
                          <div className="rounded bg-[#F8F8F6] px-2.5 py-1.5">
                            Y: <span className="text-[#18181B]">{selectedCrop.offsetY.toFixed(3)}</span>
                          </div>
                        </div>

                        <label className="flex items-center gap-2 text-[11px] text-[#52525B] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={state.settings.showCropGhost}
                            onChange={(e) =>
                              updateSettings({ showCropGhost: e.target.checked })
                            }
                            className="h-3.5 w-3.5 accent-[#1D4ED8]"
                          />
                          <span>拖动时显示裁切外虚影</span>
                        </label>

                        <button
                          type="button"
                          onClick={() => resetCrop(selectedSlotDef.id)}
                          className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-[#E2E2DE] px-3 py-1.5 text-xs text-[#52525B] hover:border-[#D4D4D0] hover:text-[#18181B]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>复位裁切</span>
                        </button>
                      </div>
                    ) : (
                      <p className="text-[11px] leading-relaxed text-[#71717A]">
                        点击画布上的编号占位框并拖入本地图片，即可直接在框内拖动平移和滚轮缩放预览裁切效果。
                      </p>
                    )}

                    <input
                      ref={inspectorFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) uploadFileToSlot(selectedSlotDef.id, file);
                        e.target.value = '';
                      }}
                    />
                  </>
                ) : (
                  <p className="text-xs text-[#71717A]">点击任意编号图框以调整素材与裁切。</p>
                )}
              </div>

              {confirmReset && (
                <div className="mx-4 mb-4 rounded-md border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-xs text-[#7F1D1D] space-y-2">
                  <p>确认重置为初始 5 章结构并清空已保存图片吗？</p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleResetWorkspace}
                      className="rounded bg-[#B91C1C] px-2.5 py-1 text-white"
                    >
                      确认重置
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="rounded border border-[#D4D4D0] bg-white px-2.5 py-1 text-[#18181B]"
                    >
                      取消
                    </button>
                  </div>
                </div>
              )}
            </aside>
          </div>
        )}

        {activeTab === 'assets' && (
          <AssetsManagerView
            chapters={state.chapters}
            pages={state.pages}
            images={images}
            crops={state.crops}
            slotImageMetadata={state.slotImageMetadata}
            batchNotice={batchNotice}
            onToggleChapter={toggleChapter}
            onUpdateChapterNote={updateChapterNote}
            onBatchUpload={handleBatchUpload}
            onUploadSingle={uploadFileToSlot}
            onRemoveImage={removeImage}
            onJumpToSlot={handleJumpToSlot}
            onExportJson={handleExportJson}
            onImportJson={handleImportJson}
            onResetWorkspace={() => setConfirmReset(true)}
          />
        )}

        {activeTab === 'assets' && confirmReset && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
            <div className="w-full max-w-sm rounded-lg border border-[#E2E2DE] bg-white p-5 shadow-xl space-y-3">
              <h3 className="text-sm font-semibold text-[#18181B]">重置工作台</h3>
              <p className="text-xs leading-relaxed text-[#52525B]">
                将恢复至初始 5 章结构与编号占位符，并清空本地保存的图片与裁切参数。建议先备份配置。
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-md border border-[#D4D4D0] px-3 py-1.5 text-xs font-medium text-[#3F3F46]"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleResetWorkspace}
                  className="rounded-md bg-[#B91C1C] px-3 py-1.5 text-xs font-medium text-white"
                >
                  确认重置
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'crops' && (
          <CropInspectorView
            chapters={state.chapters}
            pages={state.pages}
            images={images}
            imageCollections={imageCollections}
            crops={state.crops}
            selectedSlotId={selectedSlotId}
            onSelectSlot={(sid, pid) => {
              setSelectedSlotId(sid);
              setSelectedPageId(pid);
            }}
            onUpdateCrop={updateCrop}
            onResetCrop={resetCrop}
            onUploadSingle={uploadFileToSlot}
            onUploadMultiple={uploadMultipleFilesToSlot}
            onSelectImage={selectSlotImage}
            onMoveImage={moveSlotImage}
            onRemoveImageAt={removeSlotImageAt}
            onRemoveImage={removeImage}
          />
        )}

        {activeTab === 'jsx' && (
          <JsxExportView
            state={state}
            images={images}
            onUpdateSettings={updateSettings}
            onToggleChapter={toggleChapter}
          />
        )}
      </main>

      {/* Non-printing inline undo bar after deleting a page */}
      {deletedPageUndo && (
        <div className="no-print fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-4 rounded-md border border-[#27272A] bg-[#18181B] px-4 py-2.5 text-xs text-white shadow-lg">
          <span className="truncate max-w-[260px]">
            已删除「{deletedPageUndo.page.code} {deletedPageUndo.page.label}」
          </span>
          <button
            type="button"
            onClick={undoDeletePage}
            className="font-medium text-[#93C5FD] hover:text-white transition-colors whitespace-nowrap"
          >
            撤销
          </button>
          <button
            type="button"
            onClick={() => setDeletedPageUndo(null)}
            className="text-[#A1A1AA] hover:text-white transition-colors whitespace-nowrap"
          >
            关闭
          </button>
        </div>
      )}

      {/* Dedicated unscaled A4 print container (only visible in @media print) */}
      <div className="print-only-container hidden">
        {visiblePages.map((page) => {
          const ch = chapterById.get(page.chapterId);
          return (
            <A4PageSheet
              key={`print-${page.id}`}
              page={page}
              chapterFolder={ch?.folderName ?? ''}
              images={images}
              crops={state.crops}
              globalFonts={state.settings.fonts}
              selectedSlotId={null}
              selectedPageId={null}
              showGuides={state.settings.printGuides}
              showCropGhost={false}
              showMarginBox={false}
              zoom={1}
              printMode
              onSelectPage={() => undefined}
              onSelectSlot={() => undefined}
              onUpdateCrop={() => undefined}
              onResetCrop={() => undefined}
              onUploadFileToSlot={() => undefined}
              onUpdateText={() => undefined}
              onUpdateSlotCaption={() => undefined}
            />
          );
        })}
      </div>
    </div>
  );
}
