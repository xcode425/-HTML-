import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bold,
  Italic,
  GripVertical,
  Move,
  Minus,
  Plus,
  RemoveFormatting,
  Underline,
  Upload,
} from 'lucide-react';
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  CropState,
  FontSettings,
  ImageSlotDef,
  PortfolioPage,
  TextFrameDef,
} from '../types/portfolio';
import { clampOffsetsForCrop, computeSlotImagePlacementMm, resolvePageGeometry } from '../lib/templates';
import {
  buildFontStackForField,
  getPageBackgroundColor,
  getPageBackgroundImageKey,
  resolveEffectiveFonts,
  resolveInkIsLight,
  resolveRuleColor,
  resolveTextColor,
} from '../lib/appearance';
import {
  applyInlineStyleToSelection,
  getSelectionOffsets,
  InlineStylePatch,
  inspectSelectionStyle,
  populateContentEditable,
  renderRichTextNodes,
  restoreRangeFromOffsets,
  SelectionStyleState,
  serializeEditableElement,
  TextOffsets,
} from '../lib/richText';

/** 1mm in CSS pixels at 96dpi */
const MM_TO_PX = 96 / 25.4;
const SMART_GUIDE_THRESHOLD_MM = 1.5;

function snapFrameAxis(
  position: number,
  size: number,
  limit: number,
  referenceLines: number[]
): { position: number; guide: number | null } {
  const boundedPosition = Math.max(0, Math.min(limit - size, position));
  const anchors = [0, size / 2, size];
  let closestDelta = 0;
  let closestGuide: number | null = null;
  let closestDistance = SMART_GUIDE_THRESHOLD_MM + Number.EPSILON;

  for (const anchor of anchors) {
    for (const guide of referenceLines) {
      const delta = guide - (boundedPosition + anchor);
      const distance = Math.abs(delta);
      if (distance <= SMART_GUIDE_THRESHOLD_MM && distance < closestDistance) {
        closestDelta = delta;
        closestGuide = guide;
        closestDistance = distance;
      }
    }
  }

  if (closestGuide === null) return { position: boundedPosition, guide: null };
  return {
    position: Math.max(0, Math.min(limit - size, boundedPosition + closestDelta)),
    guide: closestGuide,
  };
}

interface A4PageSheetProps {
  page: PortfolioPage;
  chapterFolder: string;
  images: Record<string, string>;
  crops: Record<string, CropState>;
  globalFonts?: FontSettings;
  selectedSlotId: string | null;
  selectedPageId: string | null;
  hiddenSlotIds?: Set<string>;
  showGuides: boolean;
  showCropGhost: boolean;
  showMarginBox: boolean;
  zoom: number;
  printMode?: boolean;
  onSelectPage: (pageId: string) => void;
  onSelectSlot: (slotId: string, pageId: string) => void;
  onUpdateCrop: (slotId: string, patch: Partial<CropState>) => void;
  onResetCrop: (slotId: string) => void;
  onUploadFileToSlot: (slotId: string, file: File) => void;
  onUpdateText: (
    pageId: string,
    field: TextFrameDef['field'],
    value: string,
    historyAction?: 'record' | 'local-undo'
  ) => void;
  textUndoSyncRequest?: {
    token: number;
    pageId: string;
    kind: 'content' | 'caption';
    field?: TextFrameDef['field'];
    slotId?: string;
  } | null;
  onUpdateSlotCaption: (pageId: string, slotId: string, caption: string) => void;
  onSelectTextField?: (pageId: string, field: TextFrameDef['field'], frameId?: string) => void;
  selectedTextFrameId?: string | null;
  isAddingTextFrame?: boolean;
  onCreateTextFrame?: (
    pageId: string,
    rect: Pick<TextFrameDef, 'x' | 'y' | 'w' | 'h'>
  ) => string;
  onUpdateTextFrameGeometry?: (
    pageId: string,
    frameId: string,
    patch: Partial<Pick<TextFrameDef, 'x' | 'y' | 'w' | 'h' | 'lineHeight' | 'paragraphGapMm' | 'paddingTopMm'>>
  ) => void;
}

export const A4PageSheet: React.FC<A4PageSheetProps> = ({
  page,
  chapterFolder,
  images,
  crops,
  globalFonts,
  selectedSlotId,
  selectedPageId,
  hiddenSlotIds,
  showGuides,
  showCropGhost,
  showMarginBox,
  zoom,
  printMode = false,
  onSelectPage,
  onSelectSlot,
  onUpdateCrop,
  onResetCrop,
  onUploadFileToSlot,
  onUpdateText,
  textUndoSyncRequest,
  onUpdateSlotCaption,
  onSelectTextField,
  selectedTextFrameId,
  onUpdateTextFrameGeometry,
  isAddingTextFrame = false,
  onCreateTextFrame,
}) => {
  const geo = resolvePageGeometry(page);
  const bgColor = getPageBackgroundColor(page);
  const bgImageSrc = images[getPageBackgroundImageKey(page.id)];
  const bgOpacity = page.background?.imageOpacity ?? 1;
  const bgFit = page.background?.imageFit ?? 'cover';
  const lightInk = resolveInkIsLight(page);
  const effectiveFonts = resolveEffectiveFonts(page, globalFonts);
  const [draggingSlotId, setDraggingSlotId] = useState<string | null>(null);
  const [dropHoverSlotId, setDropHoverSlotId] = useState<string | null>(null);
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [editingCaptionId, setEditingCaptionId] = useState<string | null>(null);
  const [floatingBar, setFloatingBar] = useState<{
    fieldId: string;
    field: TextFrameDef['field'];
    singleLine: boolean;
    x: number;
    y: number;
    placement: 'above' | 'below';
    offsets: TextOffsets;
    style: SelectionStyleState;
  } | null>(null);
  const [fontSizeDraft, setFontSizeDraft] = useState('');
  const [inlineColorDraft, setInlineColorDraft] = useState('#18181B');
  const [fontInputFocused, setFontInputFocused] = useState(false);
  const [frameDragPreview, setFrameDragPreview] = useState<{
    frameId: string;
    patch: Partial<Pick<TextFrameDef, 'x' | 'y' | 'w' | 'h'>>;
  } | null>(null);
  const [frameSmartGuides, setFrameSmartGuides] = useState<{
    vertical: number | null;
    horizontal: number | null;
  } | null>(null);
  const [textCreationPreview, setTextCreationPreview] = useState<Pick<TextFrameDef, 'x' | 'y' | 'w' | 'h'> | null>(null);

  const editableRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const captionEditableRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const populatedFieldRef = useRef<string | null>(null);
  const lastTextUndoSyncTokenRef = useRef(textUndoSyncRequest?.token ?? 0);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const textUndoHistoryRef = useRef<Array<{
    fieldId: string;
    field: TextFrameDef['field'];
    value: string;
    start: number;
    end: number;
  }>>([]);
  const fontInputFocusedRef = useRef(false);
  fontInputFocusedRef.current = fontInputFocused;

  const dragStateRef = useRef<{
    slotId: string;
    startClientX: number;
    startClientY: number;
    startOffsetX: number;
    startOffsetY: number;
    frameW: number;
    frameH: number;
    crop: CropState;
  } | null>(null);
  const textFrameDragRef = useRef<{
    frameId: string;
    mode: 'move' | 'resize';
    startClientX: number;
    startClientY: number;
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const textCreationDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadSlotRef = useRef<string | null>(null);

  useEffect(() => {
    if (isAddingTextFrame) return;
    textCreationDragRef.current = null;
    setTextCreationPreview(null);
  }, [isAddingTextFrame]);

  useEffect(() => {
    if (!editingCaptionId || printMode) return;
    const element = captionEditableRefs.current[editingCaptionId];
    if (!element) return;
    element.focus();
    const range = document.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }, [editingCaptionId, printMode]);

  const activeEditingTf = editingFieldId
    ? geo.textFrames.find((t) => t.id === editingFieldId) ?? null
    : null;

  const recordTextUndo = useCallback((
    fieldId: string,
    field: TextFrameDef['field'],
    value: string,
    root: HTMLElement
  ) => {
    const selection = window.getSelection();
    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    const offsets = range && root.contains(range.startContainer) && root.contains(range.endContainer)
      ? getSelectionOffsets(root, range)
      : null;
    const end = Math.min(offsets?.end ?? value.length, value.length);
    const start = Math.min(offsets?.start ?? end, end);
    textUndoHistoryRef.current.push({ fieldId, field, value, start, end });
    if (textUndoHistoryRef.current.length > 100) textUndoHistoryRef.current.shift();
  }, []);

  const undoTextChange = useCallback(() => {
    const previous = textUndoHistoryRef.current.pop();
    if (!previous) return;
    const root = editableRefs.current[previous.fieldId];
    const tf = geo.textFrames.find((item) => item.id === previous.fieldId);
    if (!root || !tf) return;
    const languageSizes = tf.field === 'body' || tf.field === 'secondary'
      ? { cjk: 10, latin: 8.5 }
      : undefined;
    populateContentEditable(root, previous.value, Boolean(tf.singleLine), languageSizes);
    const range = restoreRangeFromOffsets(root, {
      start: Math.min(previous.start, previous.value.length),
      end: Math.min(previous.end, previous.value.length),
    });
    if (range) {
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    } else {
      const caret = document.createRange();
      caret.selectNodeContents(root);
      caret.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(caret);
    }
    onUpdateText(page.id, previous.field, previous.value, 'local-undo');
    root.focus();
    setFloatingBar(null);
  }, [geo.textFrames, onUpdateText, page.id]);

  useEffect(() => {
    if (!textUndoSyncRequest || textUndoSyncRequest.token === lastTextUndoSyncTokenRef.current) return;
    lastTextUndoSyncTokenRef.current = textUndoSyncRequest.token;
    if (textUndoSyncRequest.pageId !== page.id) return;

    if (textUndoSyncRequest.kind === 'content' && textUndoSyncRequest.field) {
      const tf = geo.textFrames.find((item) => item.field === textUndoSyncRequest.field);
      if (!tf || editingFieldId !== tf.id) return;
      const root = editableRefs.current[tf.id];
      if (!root) return;
      populateContentEditable(
        root,
        page.content[tf.field] ?? '',
        Boolean(tf.singleLine),
        tf.field === 'body' || tf.field === 'secondary' ? { cjk: 10, latin: 8.5 } : undefined
      );
      textUndoHistoryRef.current = [];
      const range = document.createRange();
      range.selectNodeContents(root);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      root.focus();
      return;
    }

    if (textUndoSyncRequest.kind === 'caption' && textUndoSyncRequest.slotId) {
      if (editingCaptionId !== textUndoSyncRequest.slotId) return;
      const root = captionEditableRefs.current[textUndoSyncRequest.slotId];
      if (!root) return;
      root.textContent = page.slotCaptions[textUndoSyncRequest.slotId] ?? '';
      const range = document.createRange();
      range.selectNodeContents(root);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      root.focus();
    }
  }, [editingCaptionId, editingFieldId, geo.textFrames, page, textUndoSyncRequest]);

  // Populate contentEditable DOM safely when entering edit mode
  useEffect(() => {
    if (!editingFieldId || !activeEditingTf) {
      populatedFieldRef.current = null;
      textUndoHistoryRef.current = [];
      setFloatingBar(null);
      return;
    }
    const el = editableRefs.current[editingFieldId];
    if (!el) return;
    if (populatedFieldRef.current !== editingFieldId) {
      textUndoHistoryRef.current = [];
      populateContentEditable(
        el,
        page.content[activeEditingTf.field] ?? '',
        Boolean(activeEditingTf.singleLine),
        activeEditingTf.field === 'body' || activeEditingTf.field === 'secondary'
          ? { cjk: 10, latin: 8.5 }
          : undefined
      );
      populatedFieldRef.current = editingFieldId;
      el.focus();
      if (activeEditingTf.fixedHeight) {
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
    }
  }, [editingFieldId, activeEditingTf, page.content]);

  const updateToolbarFromSelection = useCallback(() => {
    if (printMode || !editingFieldId || !activeEditingTf) {
      setFloatingBar(null);
      return;
    }
    if (fontInputFocusedRef.current) return;

    const root = editableRefs.current[editingFieldId];
    const sel = window.getSelection();
    if (!root || !sel || sel.rangeCount === 0 || sel.isCollapsed) {
      setFloatingBar(null);
      return;
    }
    const range = sel.getRangeAt(0);
    if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) {
      setFloatingBar(null);
      return;
    }
    const offsets = getSelectionOffsets(root, range);
    if (!offsets) {
      setFloatingBar(null);
      return;
    }

    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setFloatingBar(null);
      return;
    }

    const toolbarApproxHalfW = 190;
    const clampedX = Math.min(
      window.innerWidth - toolbarApproxHalfW - 12,
      Math.max(toolbarApproxHalfW + 12, rect.left + rect.width / 2)
    );
    const showAbove = rect.top > 56;
    const y = showAbove ? rect.top - 10 : rect.bottom + 10;
    const style = inspectSelectionStyle(range, activeEditingTf.fontSizePt);

    setFloatingBar({
      fieldId: activeEditingTf.id,
      field: activeEditingTf.field,
      singleLine: Boolean(activeEditingTf.singleLine),
      x: clampedX,
      y,
      placement: showAbove ? 'above' : 'below',
      offsets,
      style,
    });
    setFontSizeDraft(String(style.fontSizePt));
    setInlineColorDraft(style.color);
  }, [printMode, editingFieldId, activeEditingTf]);

  useEffect(() => {
    if (printMode || !editingFieldId) return;
    const onSelChange = () => updateToolbarFromSelection();
    const onScrollOrResize = () => updateToolbarFromSelection();
    document.addEventListener('selectionchange', onSelChange);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      document.removeEventListener('selectionchange', onSelChange);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [printMode, editingFieldId, updateToolbarFromSelection]);

  const applySelectionFormat = useCallback(
    (patch: InlineStylePatch) => {
      if (!floatingBar) return;
      const root = editableRefs.current[floatingBar.fieldId];
      if (!root) return;
      const previousValue = serializeEditableElement(root, floatingBar.singleLine);
      const nextHtml = applyInlineStyleToSelection(
        root,
        floatingBar.offsets,
        patch,
        floatingBar.singleLine
      );
      if (nextHtml !== previousValue) {
        recordTextUndo(floatingBar.fieldId, floatingBar.field, previousValue, root);
      }
      onUpdateText(page.id, floatingBar.field, nextHtml);

      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        const tf = geo.textFrames.find((t) => t.id === floatingBar.fieldId);
        const nextStyle = inspectSelectionStyle(range, tf?.fontSizePt ?? floatingBar.style.fontSizePt);
        setFloatingBar((curr) =>
          curr ? { ...curr, style: nextStyle } : null
        );
        setInlineColorDraft(nextStyle.color);
        if (!fontInputFocusedRef.current) {
          setFontSizeDraft(String(nextStyle.fontSizePt));
        }
      }
    },
    [floatingBar, geo.textFrames, onUpdateText, page.id, recordTextUndo]
  );

  const commitFontSizeDraft = useCallback(() => {
    if (!floatingBar) return;
    const parsed = parseFloat(fontSizeDraft);
    if (!Number.isFinite(parsed)) {
      setFontSizeDraft(String(floatingBar.style.fontSizePt));
      return;
    }
    const clamped = Math.min(240, Math.max(4, Math.round(parsed * 2) / 2));
    applySelectionFormat({ fontSizePt: clamped });
    setFontSizeDraft(String(clamped));
  }, [floatingBar, fontSizeDraft, applySelectionFormat]);

  const sheetWidthPx = A4_WIDTH_MM * MM_TO_PX * (printMode ? 1 : zoom);
  const sheetHeightPx = A4_HEIGHT_MM * MM_TO_PX * (printMode ? 1 : zoom);

  const handlePointerDown = (
    e: React.PointerEvent,
    slot: ImageSlotDef,
    crop: CropState | undefined,
    hasImage: boolean
  ) => {
    if (printMode) return;
    e.stopPropagation();
    onSelectPage(page.id);
    onSelectSlot(slot.id, page.id);

    if (!hasImage || !crop) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingSlotId(slot.id);
    dragStateRef.current = {
      slotId: slot.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startOffsetX: crop.offsetX,
      startOffsetY: crop.offsetY,
      frameW: slot.spreadSpan?.totalW ?? slot.w,
      frameH: slot.spreadSpan?.totalH ?? slot.h,
      crop,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const ds = dragStateRef.current;
    if (!ds) return;
    const dxPx = e.clientX - ds.startClientX;
    const dyPx = e.clientY - ds.startClientY;
    const frameWidthPx = ds.frameW * MM_TO_PX * zoom;
    const frameHeightPx = ds.frameH * MM_TO_PX * zoom;
    if (frameWidthPx <= 0 || frameHeightPx <= 0) return;

    const nextX = ds.startOffsetX + dxPx / frameWidthPx;
    const nextY = ds.startOffsetY + dyPx / frameHeightPx;
    const clamped = clampOffsetsForCrop(
      ds.frameW,
      ds.frameH,
      ds.crop.naturalWidth,
      ds.crop.naturalHeight,
      ds.crop.scale,
      nextX,
      nextY
    );
    onUpdateCrop(ds.slotId, clamped);
  };

  const handlePointerUp = () => {
    if (!dragStateRef.current) return;
    dragStateRef.current = null;
    setDraggingSlotId(null);
  };

  const handleWheel = (e: React.WheelEvent, slot: ImageSlotDef, crop: CropState | undefined) => {
    if (printMode || !crop || selectedSlotId !== slot.id) return;
    e.preventDefault();
    e.stopPropagation();
    const delta = e.deltaY < 0 ? 0.08 : -0.08;
    const nextScale = Math.max(1, Math.min(4, Number((crop.scale + delta).toFixed(3))));
    const clamped = clampOffsetsForCrop(
      slot.spreadSpan?.totalW ?? slot.w,
      slot.spreadSpan?.totalH ?? slot.h,
      crop.naturalWidth,
      crop.naturalHeight,
      nextScale,
      crop.offsetX,
      crop.offsetY
    );
    onUpdateCrop(slot.id, { scale: nextScale, ...clamped });
  };

  const handleDropFile = (e: React.DragEvent, slotId: string) => {
    if (printMode) return;
    e.preventDefault();
    e.stopPropagation();
    setDropHoverSlotId(null);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onSelectPage(page.id);
      onSelectSlot(slotId, page.id);
      onUploadFileToSlot(slotId, file);
    }
  };

  const triggerUpload = (slotId: string) => {
    pendingUploadSlotRef.current = slotId;
    fileInputRef.current?.click();
  };

  const innerSheet = (
    <div
      className={`relative overflow-hidden ${
        printMode
          ? 'print-sheet'
          : `shadow-[0_1px_2px_rgba(0,0,0,0.06),0_10px_30px_rgba(0,0,0,0.07)] ${
              selectedPageId === page.id ? 'ring-1 ring-[#1D4ED8]/50' : 'ring-1 ring-black/8'
            }`
      }`}
      style={{
        width: `${A4_WIDTH_MM}mm`,
        height: `${A4_HEIGHT_MM}mm`,
        backgroundColor: bgColor,
        transform: printMode ? undefined : `scale(${zoom})`,
        transformOrigin: 'top left',
      }}
      onClick={() => {
        if (!printMode) onSelectPage(page.id);
      }}
    >
      {/* Optional full-page background image */}
      {bgImageSrc && (
        <img
          src={bgImageSrc}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="pointer-events-none absolute inset-0 h-full w-full select-none"
          style={{
            objectFit: bgFit,
            opacity: bgOpacity,
          }}
        />
      )}

      {/* Optional margin reference guide (screen only) */}
      {!printMode && showMarginBox && (
        <div
          className="pointer-events-none absolute border border-dashed border-[#1D4ED8]/30"
          style={{ left: '14mm', top: '14mm', width: '182mm', height: '269mm', zIndex: 40 }}
        />
      )}

      {/* Structural hairline rules */}
      {geo.rules.map((rule, idx) => {
        const isVertical = Math.abs(rule.x2 - rule.x1) < Math.abs(rule.y2 - rule.y1);
        const thickness = rule.thicknessMm ?? 0.25;
        const left = Math.min(rule.x1, rule.x2);
        const top = Math.min(rule.y1, rule.y2);
        const width = isVertical ? thickness : Math.max(thickness, Math.abs(rule.x2 - rule.x1));
        const height = isVertical ? Math.max(thickness, Math.abs(rule.y2 - rule.y1)) : thickness;
        return (
          <div
            key={idx}
            className="pointer-events-none absolute"
            style={{
              left: `${left}mm`,
              top: `${top}mm`,
              width: `${width}mm`,
              height: `${height}mm`,
              backgroundColor: resolveRuleColor(rule.color, lightInk),
              zIndex: 5,
            }}
          />
        );
      })}

      {/* Image Slots */}
      {geo.imageSlots.filter((slot) => !hiddenSlotIds?.has(slot.id)).map((slot) => {
        const src = images[slot.id];
        const crop = crops[slot.id];
        const hasImage = Boolean(src && crop);
        const isSelected = !printMode && selectedSlotId === slot.id;
        const isDragging = !printMode && draggingSlotId === slot.id;
        const isDropHover = !printMode && dropHoverSlotId === slot.id;

        const placement =
          hasImage && crop
            ? computeSlotImagePlacementMm(
                slot,
                crop.naturalWidth,
                crop.naturalHeight,
                crop.scale,
                crop.offsetX,
                crop.offsetY
              )
            : null;
        const displayW = slot.spreadSpan?.totalW ?? slot.w;
        const displayH = slot.spreadSpan?.totalH ?? slot.h;
        const isSpanLeft = slot.spreadSpan?.part === 'left';
        const isSpanRight = slot.spreadSpan?.part === 'right';
        const frameBorderStyle = isDropHover
          ? '0.45mm solid #1D4ED8'
          : isSelected
            ? '0.4mm solid #1D4ED8'
            : !hasImage && showGuides
              ? '0.3mm dashed #BDBDB7'
              : 'none';

        return (
          <div
            key={slot.id}
            data-slot-id={slot.id}
            className="absolute select-none"
            style={{
              left: `${slot.x}mm`,
              top: `${slot.y}mm`,
              width: `${slot.w}mm`,
              height: `${slot.h}mm`,
              zIndex: isDragging ? 30 : isSelected ? 20 : 10,
            }}
            onDragOver={(e) => {
              if (printMode) return;
              e.preventDefault();
              setDropHoverSlotId(slot.id);
            }}
            onDragLeave={() => {
              if (!printMode) setDropHoverSlotId(null);
            }}
            onDrop={(e) => handleDropFile(e, slot.id)}
          >
            {/* Uncropped faint ghost overlay shown while dragging */}
            {!printMode && showCropGhost && isDragging && hasImage && placement && (
              <img
                src={src}
                alt=""
                aria-hidden="true"
                draggable={false}
                className="pointer-events-none absolute max-w-none max-h-none opacity-25"
                style={{
                  left: `${placement.left}mm`,
                  top: `${placement.top}mm`,
                  width: `${placement.width}mm`,
                  height: `${placement.height}mm`,
                  opacity: (crop?.opacity ?? 1) * 0.25,
                }}
              />
            )}

            {/* Clipped frame */}
            <div
              onPointerDown={(e) => handlePointerDown(e, slot, crop, hasImage)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={(e) => handleWheel(e, slot, crop)}
              onDoubleClick={() => {
                if (printMode) return;
                if (hasImage) {
                  onResetCrop(slot.id);
                } else {
                  triggerUpload(slot.id);
                }
              }}
              className={`relative h-full w-full overflow-hidden ${
                hasImage
                  ? isDragging
                    ? 'cursor-grabbing'
                    : printMode
                      ? ''
                      : 'cursor-grab'
                  : 'cursor-pointer'
              } ${
                !hasImage && (showGuides || !printMode)
                  ? 'bg-[#F4F4F2]'
                  : hasImage
                    ? 'bg-[#F4F4F2]'
                    : 'bg-transparent'
              }`}
              style={{
                borderRadius: slot.circular ? '9999px' : undefined,
                borderTop: frameBorderStyle,
                borderBottom: frameBorderStyle,
                borderLeft: isSpanRight ? 'none' : frameBorderStyle,
                borderRight: isSpanLeft ? 'none' : frameBorderStyle,
              }}
            >
              {hasImage && placement ? (
                <img
                  src={src}
                  alt={slot.id}
                  draggable={false}
                  referrerPolicy="no-referrer"
                  className="pointer-events-none absolute max-w-none max-h-none block"
                  style={{
                    left: `${placement.left}mm`,
                    top: `${placement.top}mm`,
                    width: `${placement.width}mm`,
                    height: `${placement.height}mm`,
                    opacity: crop?.opacity ?? 1,
                  }}
                />
              ) : showGuides && !isSpanLeft ? (
                <div
                  className={`flex h-full flex-col items-center justify-center p-2 text-center ${
                    isSpanRight ? 'absolute inset-y-0 -translate-x-1/2' : 'w-full'
                  }`}
                  style={
                    isSpanRight && slot.spreadSpan
                      ? (() => {
                          const badgeW = Math.min(72, Math.max(46, slot.w - 4));
                          const halfBadgeW = badgeW / 2;
                          const clampedLeft = Math.max(
                            halfBadgeW,
                            Math.min(
                              slot.w - halfBadgeW,
                              slot.spreadSpan.totalW / 2 - slot.spreadSpan.sliceX
                            )
                          );
                          return {
                            left: `${clampedLeft}mm`,
                            width: `${badgeW}mm`,
                          };
                        })()
                      : undefined
                  }
                >
                  <div className="font-mono text-[10pt] font-medium tracking-wide text-[#18181B]">
                    {slot.id}
                  </div>
                  <div className="mt-1 text-[8pt] text-[#71717A]">{slot.role}</div>
                  <div className="mt-0.5 font-mono text-[6.8pt] text-[#A1A1AA] tabular-nums">
                    {displayW.toFixed(1)} × {displayH.toFixed(1)} mm
                  </div>
                  {!printMode && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectPage(page.id);
                        onSelectSlot(slot.id, page.id);
                        triggerUpload(slot.id);
                      }}
                      className="mt-2 inline-flex items-center gap-1 rounded border border-[#D4D4D0] bg-white px-2 py-0.5 text-[7pt] text-[#3F3F46] hover:border-[#1D4ED8] hover:text-[#1D4ED8] transition-colors"
                    >
                      <Upload className="h-2.5 w-2.5" />
                      <span>放置图片</span>
                    </button>
                  )}
                </div>
              ) : null}

              {/* Subtle rule-of-thirds overlay while dragging */}
              {!printMode && isDragging && hasImage && (
                <div className="pointer-events-none absolute inset-0">
                  <div className="absolute inset-y-0 left-1/3 w-px bg-white/60" />
                  <div className="absolute inset-y-0 left-2/3 w-px bg-white/60" />
                  <div className="absolute inset-x-0 top-1/3 h-px bg-white/60" />
                  <div className="absolute inset-x-0 top-2/3 h-px bg-white/60" />
                </div>
              )}

              {/* Non-printing slot ID corner tag when guides are enabled */}
              {showGuides && hasImage && !isSpanRight && (
                <div className="pointer-events-none absolute left-1 top-1 bg-white/90 px-1.5 py-0.5 font-mono text-[6.5pt] font-medium text-[#18181B]">
                  {slot.id}
                  {crop ? ` · ${Math.round(crop.scale * 100)}%` : ''}
                </div>
              )}
            </div>
            {['p-02-story-l', 'p-02-story-r'].includes(page.id) && (
              printMode ? (
                slot.caption ? (
                  <div className="pointer-events-none absolute left-0 w-full overflow-hidden whitespace-nowrap text-right text-[#3F3F46]" style={{ top: `calc(100% + 1mm)`, fontSize: '8pt', lineHeight: 1.2 }}>
                    {slot.caption}
                  </div>
                ) : null
              ) : (
                <div
                  key={`caption-${slot.id}`}
                  ref={(element) => { captionEditableRefs.current[slot.id] = element; }}
                  role="textbox"
                  aria-label={`图片图注 ${slot.id}`}
                  aria-multiline={false}
                  tabIndex={0}
                  contentEditable={editingCaptionId === slot.id}
                  suppressContentEditableWarning
                  data-page-text-undo="true"
                  spellCheck={false}
                  data-placeholder={`图注 · ${slot.id}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onSelectPage(page.id);
                    onSelectSlot(slot.id, page.id);
                    setEditingCaptionId(slot.id);
                  }}
                  onFocus={() => {
                    onSelectPage(page.id);
                    onSelectSlot(slot.id, page.id);
                    setEditingCaptionId(slot.id);
                  }}
                  onInput={(event) => {
                    onUpdateSlotCaption(page.id, slot.id, event.currentTarget.innerText.replace(/\r?\n/g, ' '));
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === 'Escape') {
                      event.preventDefault();
                      event.currentTarget.blur();
                    }
                  }}
                  onBlur={(event) => {
                    onUpdateSlotCaption(page.id, slot.id, event.currentTarget.innerText.replace(/\r?\n/g, ' '));
                    setEditingCaptionId((current) => current === slot.id ? null : current);
                  }}
                  className={`absolute left-0 z-40 w-full overflow-hidden whitespace-nowrap text-right text-[#3F3F46] outline-none ${editingCaptionId === slot.id ? 'cursor-text bg-[#1D4ED8]/[0.03] ring-1 ring-[#1D4ED8]/50' : 'cursor-text hover:ring-1 hover:ring-[#1D4ED8]/30'}`}
                  style={{ top: `calc(100% + 1mm)`, fontSize: '8pt', lineHeight: 1.2, minHeight: '1.2em', userSelect: 'text' }}
                >
                  {slot.caption || (editingCaptionId === slot.id ? '' : `图注 · ${slot.id}`)}
                </div>
              )
            )}
          </div>
        );
      })}

      {/* Reserved editable text frames */}
      {geo.textFrames.map((tf) => {
        const value = page.content[tf.field] ?? '';
        const isEmpty = value.trim().length === 0;
        const isEditing = editingFieldId === tf.id;
        const viewTf = frameDragPreview?.frameId === tf.id
          ? { ...tf, ...frameDragPreview.patch }
          : tf;
        const frameHasFixedHeight = !tf.singleLine || Boolean(tf.fixedHeight) ||
          Boolean(page.customTextFrames?.some((frame) => frame.id === tf.id)) ||
          typeof page.textFrameGeometryOverrides?.[tf.id]?.h === 'number' ||
          (frameDragPreview?.frameId === tf.id && typeof frameDragPreview.patch.h === 'number');
        const transformStyle = tf.rotateDeg
          ? {
              transformOrigin: 'left top',
              transform: `rotate(${tf.rotateDeg}deg)`,
            }
          : {};

        const resolvedColor = resolveTextColor(tf.color, lightInk);
        const fontFamily = buildFontStackForField(effectiveFonts, tf.field);
        const getAlignedFramePosition = (
          drag: NonNullable<typeof textFrameDragRef.current>,
          clientX: number,
          clientY: number
        ) => {
          const dx = (clientX - drag.startClientX) / (MM_TO_PX * zoom);
          const dy = (clientY - drag.startClientY) / (MM_TO_PX * zoom);
          const otherFrames = geo.textFrames.filter((frame) => frame.id !== drag.frameId);
          const verticalReferences = [
            0,
            A4_WIDTH_MM / 2,
            A4_WIDTH_MM,
            14,
            A4_WIDTH_MM - 14,
            ...otherFrames.flatMap((frame) => [frame.x, frame.x + frame.w / 2, frame.x + frame.w]),
            ...geo.imageSlots.flatMap((slot) => [slot.x, slot.x + slot.w / 2, slot.x + slot.w]),
          ].filter((position) => position >= 0 && position <= A4_WIDTH_MM);
          const horizontalReferences = [
            0,
            A4_HEIGHT_MM / 2,
            A4_HEIGHT_MM,
            14,
            A4_HEIGHT_MM - 14,
            ...otherFrames.flatMap((frame) => [frame.y, frame.y + frame.h / 2, frame.y + frame.h]),
            ...geo.imageSlots.flatMap((slot) => [slot.y, slot.y + slot.h / 2, slot.y + slot.h]),
          ].filter((position) => position >= 0 && position <= A4_HEIGHT_MM);
          const horizontal = snapFrameAxis(
            drag.y + dy,
            drag.h,
            A4_HEIGHT_MM,
            horizontalReferences
          );
          const vertical = snapFrameAxis(
            drag.x + dx,
            drag.w,
            A4_WIDTH_MM,
            verticalReferences
          );
          return {
            x: vertical.position,
            y: horizontal.position,
            verticalGuide: vertical.guide,
            horizontalGuide: horizontal.guide,
          };
        };

        const baseStyle: React.CSSProperties = {
          left: `${viewTf.x}mm`,
          top: `${viewTf.y}mm`,
          width: `${viewTf.w}mm`,
          height: `${viewTf.h}mm`,
          fontFamily,
          fontSize: `${tf.field === 'body' || tf.field === 'secondary' ? 10 : tf.fontSizePt}pt`,
          fontWeight: tf.fontWeight,
          lineHeight: tf.lineHeight,
          paddingTop: tf.paddingTopMm ? `${tf.paddingTopMm}mm` : undefined,
          letterSpacing: tf.letterSpacing,
          textAlign: tf.align,
          textAlignLast: tf.align === 'justify' ? 'left' : undefined,
          hyphens: tf.hyphenate ? 'auto' : undefined,
          color: isEmpty ? '#A1A1AA' : resolvedColor,
          overflow: tf.allowOverflow ? 'visible' : 'hidden',
          ...(tf.verticalRl
            ? {
                writingMode: 'vertical-rl' as const,
                textOrientation: 'upright' as const,
              }
            : {}),
          ...transformStyle,
        };

        const paragraphs = value.split(/\n+/);
        const isSelected = selectedTextFrameId === tf.id;
        const frameHandles = !printMode && isSelected ? (
          <>
            <button
              type="button"
              aria-label="拖动文字框"
              title="拖动文字框"
              className="no-print absolute z-[60] flex h-[6mm] w-[6mm] items-center justify-center rounded bg-[#1D4ED8] text-white shadow"
              style={{ left: `${viewTf.x}mm`, top: `${viewTf.y}mm`, transform: 'translate(-50%, -130%)', cursor: 'move', touchAction: 'none' }}
              onPointerDown={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onSelectPage(page.id);
                onSelectTextField?.(page.id, tf.field, tf.id);
                setFrameSmartGuides(null);
                event.currentTarget.setPointerCapture(event.pointerId);
                textFrameDragRef.current = {
                  frameId: tf.id, mode: 'move', startClientX: event.clientX, startClientY: event.clientY,
                  x: tf.x, y: tf.y, w: tf.w, h: tf.h,
                };
              }}
              onPointerMove={(event) => {
                const drag = textFrameDragRef.current;
                if (!drag || drag.frameId !== tf.id || drag.mode !== 'move') return;
                const next = getAlignedFramePosition(drag, event.clientX, event.clientY);
                setFrameDragPreview({ frameId: tf.id, patch: {
                  x: next.x,
                  y: next.y,
                } });
                setFrameSmartGuides({ vertical: next.verticalGuide, horizontal: next.horizontalGuide });
              }}
              onPointerUp={(event) => {
                const drag = textFrameDragRef.current;
                if (drag?.frameId === tf.id && drag.mode === 'move') {
                  const next = getAlignedFramePosition(drag, event.clientX, event.clientY);
                  onUpdateTextFrameGeometry?.(page.id, tf.id, {
                    x: next.x,
                    y: next.y,
                  });
                }
                if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
                textFrameDragRef.current = null;
                setFrameDragPreview(null);
                setFrameSmartGuides(null);
              }}
              onPointerCancel={() => {
                textFrameDragRef.current = null;
                setFrameDragPreview(null);
                setFrameSmartGuides(null);
              }}
            >
              <GripVertical className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="调整文字框尺寸"
              title="拖动调整文字框宽高"
              className="no-print absolute z-[60] flex h-[6mm] w-[6mm] items-center justify-center rounded bg-[#1D4ED8] text-white shadow"
              style={{ left: `${viewTf.x + viewTf.w}mm`, top: `${viewTf.y + viewTf.h}mm`, transform: 'translate(-50%, -50%)', cursor: 'nwse-resize', touchAction: 'none' }}
              onPointerDown={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onSelectPage(page.id);
                onSelectTextField?.(page.id, tf.field, tf.id);
                event.currentTarget.setPointerCapture(event.pointerId);
                textFrameDragRef.current = {
                  frameId: tf.id, mode: 'resize', startClientX: event.clientX, startClientY: event.clientY,
                  x: tf.x, y: tf.y, w: tf.w, h: tf.h,
                };
              }}
              onPointerMove={(event) => {
                const drag = textFrameDragRef.current;
                if (!drag || drag.frameId !== tf.id || drag.mode !== 'resize') return;
                const dx = (event.clientX - drag.startClientX) / (MM_TO_PX * zoom);
                const dy = (event.clientY - drag.startClientY) / (MM_TO_PX * zoom);
                setFrameDragPreview({ frameId: tf.id, patch: {
                  w: Math.max(6, Math.min(A4_WIDTH_MM - drag.x, drag.w + dx)),
                  h: Math.max(4, Math.min(A4_HEIGHT_MM - drag.y, drag.h + dy)),
                } });
              }}
              onPointerUp={(event) => {
                const drag = textFrameDragRef.current;
                if (drag?.frameId === tf.id && drag.mode === 'resize') {
                  const dx = (event.clientX - drag.startClientX) / (MM_TO_PX * zoom);
                  const dy = (event.clientY - drag.startClientY) / (MM_TO_PX * zoom);
                  onUpdateTextFrameGeometry?.(page.id, tf.id, {
                    w: Math.max(6, Math.min(A4_WIDTH_MM - drag.x, drag.w + dx)),
                    h: Math.max(4, Math.min(A4_HEIGHT_MM - drag.y, drag.h + dy)),
                  });
                }
                if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
                textFrameDragRef.current = null;
                setFrameDragPreview(null);
              }}
              onPointerCancel={() => { textFrameDragRef.current = null; setFrameDragPreview(null); }}
            >
              <Move className="h-3 w-3 rotate-90" />
            </button>
          </>
        ) : null;

        if (printMode) {
          if (isEmpty && !showGuides) return null;
          return (
            <div
              key={tf.id}
              lang={tf.hyphenate ? 'en' : undefined}
              className={`absolute break-words ${tf.singleLine ? 'whitespace-nowrap' : 'whitespace-pre-wrap'}`}
              style={baseStyle}
            >
              {isEmpty ? (
                tf.hint
              ) : tf.paragraphGapMm && !tf.singleLine ? (
                paragraphs.map((para, idx) => (
                  <p
                    key={idx}
                    style={{
                      marginBottom:
                        idx < paragraphs.length - 1 ? `${tf.paragraphGapMm}mm` : 0,
                    }}
                  >
                    {renderRichTextNodes(para, `${tf.id}-p-${idx}`, tf.field === 'body' || tf.field === 'secondary' ? { cjk: 10, latin: 8.5 } : undefined)}
                  </p>
                ))
              ) : (
                renderRichTextNodes(value, tf.id, tf.field === 'body' || tf.field === 'secondary' ? { cjk: 10, latin: 8.5 } : undefined)
              )}
            </div>
          );
        }

        // Crisp typographic display mode when not actively editing this text frame
        if (!isEditing) {
          return (
            <React.Fragment key={tf.id}>
            <div
              key={tf.id}
              lang={tf.hyphenate ? 'en' : undefined}
              role="textbox"
              tabIndex={0}
              aria-label={`${page.label} ${tf.hint}`}
              onClick={(e) => {
                e.stopPropagation();
                onSelectPage(page.id);
                onSelectTextField?.(page.id, tf.field, tf.id);
                setEditingFieldId(tf.id);
              }}
              onFocus={() => {
                onSelectPage(page.id);
                onSelectTextField?.(page.id, tf.field, tf.id);
                setEditingFieldId(tf.id);
              }}
              className={`absolute cursor-text break-words hover:ring-1 hover:ring-[#1D4ED8]/30 ${
                tf.singleLine
                  ? 'whitespace-nowrap'
                  : tf.paragraphGapMm
                    ? ''
                    : 'whitespace-pre-wrap'
              } ${isSelected ? 'ring-1 ring-[#1D4ED8]/60' : isEmpty && showGuides ? 'ring-1 ring-dashed ring-[#D4D4D0]' : ''}`}
              style={{
                ...baseStyle,
                height: frameHasFixedHeight || tf.rotateDeg || isEmpty ? `${viewTf.h}mm` : 'auto',
                minHeight: frameHasFixedHeight || isEmpty ? `${viewTf.h}mm` : undefined,
                zIndex: tf.zIndex ?? (tf.singleLine && tf.rotateDeg ? 14 : 15),
              }}
            >
              {isEmpty ? (
                showGuides ? (
                  <span className="text-[#A1A1AA]">{tf.hint}</span>
                ) : null
              ) : tf.paragraphGapMm && !tf.singleLine ? (
                paragraphs.map((para, idx) => (
                  <p
                    key={idx}
                    style={{
                      marginTop: 0,
                      marginBottom:
                        idx < paragraphs.length - 1 ? `${tf.paragraphGapMm}mm` : 0,
                    }}
                  >
                    {renderRichTextNodes(para, `${tf.id}-d-${idx}`, tf.field === 'body' || tf.field === 'secondary' ? { cjk: 10, latin: 8.5 } : undefined)}
                  </p>
                ))
              ) : (
                renderRichTextNodes(value, tf.id, tf.field === 'body' || tf.field === 'secondary' ? { cjk: 10, latin: 8.5 } : undefined)
              )}
            </div>
            {frameHandles}
            </React.Fragment>
          );
        }

        // Active WYSIWYG contentEditable mode (supports mixed bold / italic / underline / font-size)
        return (
          <React.Fragment key={`${tf.id}-edit-wrap`}>
          <div
            key={`${tf.id}-edit`}
            ref={(node) => {
              editableRefs.current[tf.id] = node;
            }}
            contentEditable
            suppressContentEditableWarning
            data-page-text-undo="true"
            lang={tf.hyphenate ? 'en' : undefined}
            role="textbox"
            aria-multiline={!tf.singleLine}
            aria-label={`${page.label} ${tf.hint}`}
            spellCheck={false}
            data-placeholder={showGuides ? tf.hint : ''}
            onClick={(e) => {
              e.stopPropagation();
              onSelectPage(page.id);
              onSelectTextField?.(page.id, tf.field, tf.id);
            }}
            onMouseUp={() => {
              window.setTimeout(updateToolbarFromSelection, 0);
            }}
            onKeyUp={() => {
              updateToolbarFromSelection();
            }}
            onInput={(e) => {
              const el = e.currentTarget;
              const previousVal = page.content[tf.field] ?? '';
              const nextVal = serializeEditableElement(el, Boolean(tf.singleLine));
              if (nextVal !== previousVal) recordTextUndo(tf.id, tf.field, previousVal, el);
              onUpdateText(page.id, tf.field, nextVal);
            }}
            onPaste={(e) => {
              e.preventDefault();
              const previousVal = serializeEditableElement(e.currentTarget, Boolean(tf.singleLine));
              const plain = e.clipboardData.getData('text/plain');
              const textToInsert = tf.singleLine ? plain.replace(/\r?\n/g, ' ') : plain;
              const sel = window.getSelection();
              if (!sel || sel.rangeCount === 0) return;
              recordTextUndo(tf.id, tf.field, previousVal, e.currentTarget);
              const range = sel.getRangeAt(0);
              range.deleteContents();
              if (tf.singleLine) {
                const tn = document.createTextNode(textToInsert);
                range.insertNode(tn);
                range.setStartAfter(tn);
                range.setEndAfter(tn);
              } else {
                const lines = textToInsert.split(/\r?\n/);
                const frag = document.createDocumentFragment();
                let lastNode: Node | null = null;
                lines.forEach((line, idx) => {
                  const tn = document.createTextNode(line);
                  frag.appendChild(tn);
                  lastNode = tn;
                  if (idx < lines.length - 1) {
                    const br = document.createElement('br');
                    frag.appendChild(br);
                    lastNode = br;
                  }
                });
                range.insertNode(frag);
                if (lastNode) {
                  range.setStartAfter(lastNode);
                  range.setEndAfter(lastNode);
                }
              }
              sel.removeAllRanges();
              sel.addRange(range);
              const nextVal = serializeEditableElement(e.currentTarget, Boolean(tf.singleLine));
              onUpdateText(page.id, tf.field, nextVal);
            }}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && textUndoHistoryRef.current.length > 0) {
                e.preventDefault();
                undoTextChange();
                return;
              }
              if (tf.singleLine && e.key === 'Enter') {
                e.preventDefault();
                e.currentTarget.blur();
                return;
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                e.currentTarget.blur();
                return;
              }
              if (e.metaKey || e.ctrlKey) {
                const key = e.key.toLowerCase();
                if (key === 'b' || key === 'i' || key === 'u') {
                  const root = e.currentTarget;
                  const sel = window.getSelection();
                  if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
                    const range = sel.getRangeAt(0);
                    const offsets = getSelectionOffsets(root, range);
                    if (offsets) {
                      e.preventDefault();
                      const current = inspectSelectionStyle(range, tf.fontSizePt);
                      const patch: InlineStylePatch =
                        key === 'b'
                          ? { bold: !current.bold }
                          : key === 'i'
                            ? { italic: !current.italic }
                            : { underline: !current.underline };
                      const previousVal = serializeEditableElement(root, Boolean(tf.singleLine));
                      const nextVal = applyInlineStyleToSelection(
                        root,
                        offsets,
                        patch,
                        Boolean(tf.singleLine)
                      );
                      if (nextVal !== previousVal) recordTextUndo(tf.id, tf.field, previousVal, root);
                      onUpdateText(page.id, tf.field, nextVal);
                      window.setTimeout(updateToolbarFromSelection, 0);
                    }
                  }
                }
              }
            }}
            onBlur={(e) => {
              const nextTarget = e.relatedTarget as Node | null;
              if (nextTarget && toolbarRef.current?.contains(nextTarget)) {
                return;
              }
              const nextVal = serializeEditableElement(e.currentTarget, Boolean(tf.singleLine));
              onUpdateText(page.id, tf.field, nextVal);
              populatedFieldRef.current = null;
              setFloatingBar(null);
              setEditingFieldId((curr) => (curr === tf.id ? null : curr));
            }}
            className={`absolute break-words bg-[#1D4ED8]/[0.03] outline-none ring-1 ring-[#1D4ED8]/50 ${
              tf.singleLine ? 'whitespace-nowrap' : 'whitespace-pre-wrap'
            }`}
            style={{
              ...baseStyle,
              height: frameHasFixedHeight || tf.rotateDeg || isEmpty ? `${viewTf.h}mm` : 'auto',
              minHeight: frameHasFixedHeight || isEmpty ? `${viewTf.h}mm` : undefined,
              color: resolvedColor,
              zIndex: tf.zIndex ?? 18,
              cursor: 'text',
            }}
          />
          {frameHandles}
          </React.Fragment>
        );
      })}

      {!printMode && frameSmartGuides && (
        <div className="pointer-events-none absolute inset-0 z-[90]" aria-hidden="true">
          {frameSmartGuides.vertical !== null && (
            <div
              className="absolute inset-y-0 border-l border-dashed border-[#E11D74] shadow-[0_0_1px_#fff]"
              style={{ left: `${frameSmartGuides.vertical}mm` }}
            />
          )}
          {frameSmartGuides.horizontal !== null && (
            <div
              className="absolute inset-x-0 border-t border-dashed border-[#E11D74] shadow-[0_0_1px_#fff]"
              style={{ top: `${frameSmartGuides.horizontal}mm` }}
            />
          )}
        </div>
      )}

      {!printMode && isAddingTextFrame && (
        <div
          className="no-print absolute inset-0 z-[100] cursor-crosshair touch-none"
          style={{ touchAction: 'none' }}
          aria-label="拖拽创建文本框"
          onPointerDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
            const bounds = event.currentTarget.getBoundingClientRect();
            const x = Math.max(0, Math.min(A4_WIDTH_MM, (event.clientX - bounds.left) / bounds.width * A4_WIDTH_MM));
            const y = Math.max(0, Math.min(A4_HEIGHT_MM, (event.clientY - bounds.top) / bounds.height * A4_HEIGHT_MM));
            event.currentTarget.setPointerCapture(event.pointerId);
            onSelectPage(page.id);
            textCreationDragRef.current = {
              pointerId: event.pointerId,
              startX: x,
              startY: y,
              currentX: x,
              currentY: y,
            };
            setTextCreationPreview({ x, y, w: 0, h: 0 });
          }}
          onPointerMove={(event) => {
            const drag = textCreationDragRef.current;
            if (!drag || drag.pointerId !== event.pointerId) return;
            const bounds = event.currentTarget.getBoundingClientRect();
            const currentX = Math.max(0, Math.min(A4_WIDTH_MM, (event.clientX - bounds.left) / bounds.width * A4_WIDTH_MM));
            const currentY = Math.max(0, Math.min(A4_HEIGHT_MM, (event.clientY - bounds.top) / bounds.height * A4_HEIGHT_MM));
            drag.currentX = currentX;
            drag.currentY = currentY;
            setTextCreationPreview({
              x: Math.min(drag.startX, currentX),
              y: Math.min(drag.startY, currentY),
              w: Math.abs(currentX - drag.startX),
              h: Math.abs(currentY - drag.startY),
            });
          }}
          onPointerUp={(event) => {
            const drag = textCreationDragRef.current;
            if (!drag || drag.pointerId !== event.pointerId) return;
            event.preventDefault();
            event.stopPropagation();
            const bounds = event.currentTarget.getBoundingClientRect();
            const endX = Math.max(0, Math.min(A4_WIDTH_MM, (event.clientX - bounds.left) / bounds.width * A4_WIDTH_MM));
            const endY = Math.max(0, Math.min(A4_HEIGHT_MM, (event.clientY - bounds.top) / bounds.height * A4_HEIGHT_MM));
            const draggedW = Math.abs(endX - drag.startX);
            const draggedH = Math.abs(endY - drag.startY);
            let rect: Pick<TextFrameDef, 'x' | 'y' | 'w' | 'h'>;
            if (draggedW < 3 && draggedH < 3) {
              const w = 64;
              const h = 24;
              rect = {
                x: Math.max(0, Math.min(A4_WIDTH_MM - w, drag.startX)),
                y: Math.max(0, Math.min(A4_HEIGHT_MM - h, drag.startY)),
                w,
                h,
              };
            } else {
              const w = Math.max(8, draggedW);
              const h = Math.max(8, draggedH);
              rect = {
                x: Math.max(0, Math.min(A4_WIDTH_MM - w, Math.min(drag.startX, endX))),
                y: Math.max(0, Math.min(A4_HEIGHT_MM - h, Math.min(drag.startY, endY))),
                w,
                h,
              };
            }
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
            textCreationDragRef.current = null;
            setTextCreationPreview(null);
            const frameId = onCreateTextFrame?.(page.id, rect);
            if (frameId) {
              const field = `custom:${frameId}` as TextFrameDef['field'];
              onSelectTextField?.(page.id, field, frameId);
              setEditingFieldId(frameId);
            }
          }}
          onPointerCancel={() => {
            textCreationDragRef.current = null;
            setTextCreationPreview(null);
          }}
          onClick={(event) => event.stopPropagation()}
        >
          {textCreationPreview && textCreationPreview.w > 0 && textCreationPreview.h > 0 && (
            <div
              className="pointer-events-none absolute border border-dashed border-[#1D4ED8] bg-[#1D4ED8]/10"
              style={{
                left: `${textCreationPreview.x}mm`,
                top: `${textCreationPreview.y}mm`,
                width: `${textCreationPreview.w}mm`,
                height: `${textCreationPreview.h}mm`,
              }}
            />
          )}
          <div className="pointer-events-none absolute left-2 top-2 rounded bg-[#18181B]/80 px-2 py-1 text-[10px] text-white shadow">
            拖拽创建文本框，单击插入默认大小，Esc 退出
          </div>
        </div>
      )}
    </div>
  );

  if (printMode) {
    return innerSheet;
  }

  return (
    <div className="flex flex-col items-start gap-2">
      {/* Subtle desk caption above the sheet (OUTSIDE the A4 page — never printed!) */}
      <div
        className="flex w-full items-center justify-between text-xs text-[#71717A]"
        style={{ width: `${sheetWidthPx}px` }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-[11px] font-medium text-[#18181B] tabular-nums shrink-0">
            {page.code}
          </span>
          <span className="truncate text-[#52525B]">{page.label}</span>
        </div>
        <span className="font-mono text-[11px] text-[#A1A1AA] shrink-0">
          {chapterFolder}
        </span>
      </div>

      {/* Exact scaled bounding box so flexbox/scrolling matches visual A4 scale */}
      <div
        className="relative shrink-0"
        style={{ width: `${sheetWidthPx}px`, height: `${sheetHeightPx}px` }}
      >
        {innerSheet}
      </div>

      {/* Hidden file input for per-slot image uploads */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const slotId = pendingUploadSlotRef.current;
          if (file && slotId) {
            onUploadFileToSlot(slotId, file);
          }
          e.target.value = '';
          pendingUploadSlotRef.current = null;
        }}
      />

      {/* Floating text-selection formatting toolbar (viewport-fixed portal) */}
      {floatingBar &&
        createPortal(
          <div
            ref={toolbarRef}
            role="toolbar"
            aria-label="文字格式工具栏"
            onMouseDown={(e) => {
              // Keep the text selection intact unless clicking a toolbar input
              if ((e.target as HTMLElement).tagName.toLowerCase() !== 'input') {
                e.preventDefault();
              }
            }}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && textUndoHistoryRef.current.length > 0) {
                e.preventDefault();
                undoTextChange();
              }
            }}
            className="fixed z-[120] flex items-center gap-0.5 rounded border border-[#27272A] bg-[#18181B] px-1.5 py-1 text-white shadow-[0_8px_24px_rgba(0,0,0,0.28)]"
            style={{
              left: `${floatingBar.x}px`,
              top: `${floatingBar.y}px`,
              transform:
                floatingBar.placement === 'above'
                  ? 'translate(-50%, -100%)'
                  : 'translate(-50%, 0)',
            }}
          >
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={undoTextChange}
              disabled={textUndoHistoryRef.current.length === 0}
              title="撤回 (Ctrl+Z)"
              aria-label="撤回"
              className="rounded px-1.5 py-1 text-[10px] text-[#E4E4E7] hover:bg-[#27272A] disabled:cursor-default disabled:opacity-40"
            >
              撤回
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applySelectionFormat({ bold: !floatingBar.style.bold })}
              title="加粗 (Ctrl/⌘ + B)"
              aria-label="加粗"
              aria-pressed={floatingBar.style.bold}
              className={`rounded p-1.5 ${
                floatingBar.style.bold
                  ? 'bg-[#1D4ED8] text-white'
                  : 'text-[#E4E4E7] hover:bg-[#27272A]'
              }`}
            >
              <Bold className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applySelectionFormat({ italic: !floatingBar.style.italic })}
              title="倾斜 (Ctrl/⌘ + I)"
              aria-label="倾斜"
              aria-pressed={floatingBar.style.italic}
              className={`rounded p-1.5 ${
                floatingBar.style.italic
                  ? 'bg-[#1D4ED8] text-white'
                  : 'text-[#E4E4E7] hover:bg-[#27272A]'
              }`}
            >
              <Italic className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() =>
                applySelectionFormat({ underline: !floatingBar.style.underline })
              }
              title="下划线 (Ctrl/⌘ + U)"
              aria-label="下划线"
              aria-pressed={floatingBar.style.underline}
              className={`rounded p-1.5 ${
                floatingBar.style.underline
                  ? 'bg-[#1D4ED8] text-white'
                  : 'text-[#E4E4E7] hover:bg-[#27272A]'
              }`}
            >
              <Underline className="h-3.5 w-3.5" />
            </button>

            <label className="ml-1 flex items-center gap-1 rounded bg-[#27272A] px-1" title={`选中文字颜色 ${floatingBar.style.color}`}>
              <input
                type="color"
                aria-label="选中文字颜色"
                value={floatingBar.style.color}
                onChange={(event) => {
                  const color = event.target.value.toUpperCase();
                  setInlineColorDraft(color);
                  applySelectionFormat({ color });
                }}
                className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
              />
              <input
                type="text"
                aria-label="选中文字颜色代码"
                value={inlineColorDraft}
                onFocus={(event) => {
                  setFontInputFocused(true);
                  event.currentTarget.select();
                }}
                onChange={(event) => {
                  const color = event.target.value;
                  setInlineColorDraft(color);
                  if (/^#[0-9a-f]{6}$/i.test(color)) {
                    applySelectionFormat({ color: color.toUpperCase() });
                  }
                }}
                onBlur={() => {
                  setFontInputFocused(false);
                  if (!/^#[0-9a-f]{6}$/i.test(inlineColorDraft)) {
                    setInlineColorDraft(floatingBar.style.color);
                  }
                  editableRefs.current[floatingBar.fieldId]?.focus();
                  window.setTimeout(updateToolbarFromSelection, 0);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    editableRefs.current[floatingBar.fieldId]?.focus();
                    setFontInputFocused(false);
                    window.setTimeout(updateToolbarFromSelection, 0);
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    setInlineColorDraft(floatingBar.style.color);
                    editableRefs.current[floatingBar.fieldId]?.focus();
                    setFontInputFocused(false);
                  }
                }}
                spellCheck={false}
                className="w-[58px] border-0 bg-transparent font-mono text-[9px] uppercase text-[#D4D4D8] outline-none"
              />
            </label>

            <span className="mx-1 h-4 w-px bg-[#3F3F46]" aria-hidden="true" />

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const next = Math.max(4, Math.round((floatingBar.style.fontSizePt - 1) * 2) / 2);
                applySelectionFormat({ fontSizePt: next });
                setFontSizeDraft(String(next));
              }}
              title="减小字号"
              aria-label="减小字号"
              className="rounded p-1 text-[#E4E4E7] hover:bg-[#27272A]"
            >
              <Minus className="h-3 w-3" />
            </button>

            <div className="flex items-center gap-0.5 rounded bg-[#27272A] px-1.5 py-0.5">
              <input
                type="number"
                min={4}
                max={240}
                step={0.5}
                value={fontSizeDraft}
                onFocus={(e) => {
                  setFontInputFocused(true);
                  e.currentTarget.select();
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  setFontSizeDraft(val);
                  const num = parseFloat(val);
                  if (Number.isFinite(num) && num >= 4 && num <= 240) {
                    applySelectionFormat({ fontSizePt: num });
                  }
                }}
                onBlur={() => {
                  setFontInputFocused(false);
                  commitFontSizeDraft();
                  const root = editableRefs.current[floatingBar.fieldId];
                  if (root && !root.contains(document.activeElement)) {
                    const sel = window.getSelection();
                    if (!sel || sel.isCollapsed) {
                      setFloatingBar(null);
                      setEditingFieldId(null);
                    }
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitFontSizeDraft();
                    const root = editableRefs.current[floatingBar.fieldId];
                    root?.focus();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setFontSizeDraft(String(floatingBar.style.fontSizePt));
                    const root = editableRefs.current[floatingBar.fieldId];
                    root?.focus();
                  }
                }}
                aria-label="选中文本字号 (pt)"
                className="w-10 bg-transparent text-center font-mono text-[11px] text-white outline-none tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
              <span className="font-mono text-[10px] text-[#A1A1AA]">pt</span>
            </div>

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const next = Math.min(240, Math.round((floatingBar.style.fontSizePt + 1) * 2) / 2);
                applySelectionFormat({ fontSizePt: next });
                setFontSizeDraft(String(next));
              }}
              title="增大字号"
              aria-label="增大字号"
              className="rounded p-1 text-[#E4E4E7] hover:bg-[#27272A]"
            >
              <Plus className="h-3 w-3" />
            </button>

            <span className="mx-1 h-4 w-px bg-[#3F3F46]" aria-hidden="true" />

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applySelectionFormat({ clear: true })}
              title="清除选中文字格式"
              aria-label="清除格式"
              className="rounded p-1.5 text-[#D4D4D8] hover:bg-[#27272A] hover:text-white"
            >
              <RemoveFormatting className="h-3.5 w-3.5" />
            </button>
          </div>,
          document.body
        )}
    </div>
  );
};
