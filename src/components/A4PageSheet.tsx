import React, { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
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

/** 1mm in CSS pixels at 96dpi */
const MM_TO_PX = 96 / 25.4;

interface A4PageSheetProps {
  page: PortfolioPage;
  chapterFolder: string;
  images: Record<string, string>;
  crops: Record<string, CropState>;
  globalFonts?: FontSettings;
  selectedSlotId: string | null;
  selectedPageId: string | null;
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
  onUpdateText: (pageId: string, field: TextFrameDef['field'], value: string) => void;
  onSelectTextField?: (pageId: string, field: TextFrameDef['field']) => void;
}

export const A4PageSheet: React.FC<A4PageSheetProps> = ({
  page,
  chapterFolder,
  images,
  crops,
  globalFonts,
  selectedSlotId,
  selectedPageId,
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
  onSelectTextField,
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

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadSlotRef = useRef<string | null>(null);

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
      {geo.imageSlots.map((slot) => {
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
          </div>
        );
      })}

      {/* Reserved editable text frames */}
      {geo.textFrames.map((tf) => {
        const value = page.content[tf.field] ?? '';
        const isEmpty = value.trim().length === 0;
        const isEditing = editingFieldId === tf.id;
        const transformStyle = tf.rotateDeg
          ? {
              transformOrigin: 'left top',
              transform: `rotate(${tf.rotateDeg}deg)`,
            }
          : {};

        const resolvedColor = resolveTextColor(tf.color, lightInk);
        const fontFamily = buildFontStackForField(effectiveFonts, tf.field);

        const baseStyle: React.CSSProperties = {
          left: `${tf.x}mm`,
          top: `${tf.y}mm`,
          width: `${tf.w}mm`,
          height: `${tf.h}mm`,
          fontFamily,
          fontSize: `${tf.fontSizePt}pt`,
          fontWeight: tf.fontWeight,
          lineHeight: tf.lineHeight,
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
                    {para}
                  </p>
                ))
              ) : (
                value
              )}
            </div>
          );
        }

        // Crisp typographic display mode when not actively editing multi-line text
        if (!tf.singleLine && !isEditing && !isEmpty) {
          return (
            <div
              key={tf.id}
              lang={tf.hyphenate ? 'en' : undefined}
              role="textbox"
              tabIndex={0}
              aria-label={`${page.label} ${tf.hint}`}
              onClick={(e) => {
                e.stopPropagation();
                onSelectPage(page.id);
                onSelectTextField?.(page.id, tf.field);
                setEditingFieldId(tf.id);
              }}
              onFocus={() => {
                onSelectPage(page.id);
                onSelectTextField?.(page.id, tf.field);
                setEditingFieldId(tf.id);
              }}
              className={`absolute cursor-text break-words hover:ring-1 hover:ring-[#1D4ED8]/30 ${
                tf.paragraphGapMm ? '' : 'whitespace-pre-wrap'
              }`}
              style={{
                ...baseStyle,
                zIndex: tf.zIndex ?? 15,
              }}
            >
              {tf.paragraphGapMm
                ? paragraphs.map((para, idx) => (
                    <p
                      key={idx}
                      style={{
                        marginTop: 0,
                        marginBottom:
                          idx < paragraphs.length - 1 ? `${tf.paragraphGapMm}mm` : 0,
                      }}
                    >
                      {para}
                    </p>
                  ))
                : value}
            </div>
          );
        }

        if (tf.singleLine) {
          return (
            <input
              key={tf.id}
              type="text"
              value={value}
              onChange={(e) => onUpdateText(page.id, tf.field, e.target.value)}
              onFocus={() => {
                onSelectPage(page.id);
                onSelectTextField?.(page.id, tf.field);
              }}
              onClick={(e) => {
                e.stopPropagation();
                onSelectPage(page.id);
                onSelectTextField?.(page.id, tf.field);
              }}
              placeholder={showGuides ? tf.hint : ''}
              aria-label={`${page.label} ${tf.hint}`}
              spellCheck={false}
              className={`absolute block border-0 bg-transparent p-0 outline-none placeholder:text-[#A1A1AA] hover:ring-1 hover:ring-[#1D4ED8]/25 focus:bg-[#1D4ED8]/[0.03] focus:ring-1 focus:ring-[#1D4ED8]/40 ${
                isEmpty && showGuides ? 'ring-1 ring-dashed ring-[#D4D4D0]' : ''
              }`}
              style={{
                ...baseStyle,
                height: tf.rotateDeg ? `${tf.h}mm` : 'auto',
                color: resolvedColor,
                zIndex: tf.zIndex ?? (tf.rotateDeg ? 14 : 15),
              }}
            />
          );
        }

        return (
          <textarea
            key={tf.id}
            lang={tf.hyphenate ? 'en' : undefined}
            autoFocus={isEditing}
            value={value}
            onChange={(e) => onUpdateText(page.id, tf.field, e.target.value)}
            onFocus={() => {
              onSelectPage(page.id);
              onSelectTextField?.(page.id, tf.field);
              setEditingFieldId(tf.id);
            }}
            onBlur={() => {
              setEditingFieldId((curr) => (curr === tf.id ? null : curr));
            }}
            onClick={(e) => {
              e.stopPropagation();
              onSelectPage(page.id);
              onSelectTextField?.(page.id, tf.field);
            }}
            placeholder={showGuides ? tf.hint : ''}
            aria-label={`${page.label} ${tf.hint}`}
            spellCheck={false}
            className={`absolute resize-none bg-transparent p-0 outline-none placeholder:text-[#A1A1AA] focus:bg-[#1D4ED8]/[0.03] focus:ring-1 focus:ring-[#1D4ED8]/40 ${
              isEmpty && showGuides ? 'ring-1 ring-dashed ring-[#D4D4D0]' : ''
            }`}
            style={{
              ...baseStyle,
              color: resolvedColor,
              zIndex: tf.zIndex ?? 16,
            }}
          />
        );
      })}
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
    </div>
  );
};
