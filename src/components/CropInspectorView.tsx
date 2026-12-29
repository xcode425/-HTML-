import React, { useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, ImagePlus, RotateCcw, Upload, Trash2 } from 'lucide-react';
import { CropState, PortfolioChapter, PortfolioPage } from '../types/portfolio';
import { clampOffsetsForCrop, computeImagePlacementMm, resolvePageGeometry } from '../lib/templates';

interface CropInspectorViewProps {
  chapters: PortfolioChapter[];
  pages: PortfolioPage[];
  images: Record<string, string>;
  imageCollections: Record<string, string[]>;
  crops: Record<string, CropState>;
  selectedSlotId: string | null;
  onSelectSlot: (slotId: string, pageId: string) => void;
  onUpdateCrop: (slotId: string, patch: Partial<CropState>) => void;
  onResetCrop: (slotId: string) => void;
  onUploadSingle: (slotId: string, file: File) => void;
  onUploadMultiple: (slotId: string, files: File[]) => void;
  onSelectImage: (slotId: string, index: number) => void;
  onMoveImage: (slotId: string, fromIndex: number, toIndex: number) => void;
  onRemoveImageAt: (slotId: string, index: number) => void;
  onRemoveImage: (slotId: string) => void;
}

export const CropInspectorView: React.FC<CropInspectorViewProps> = ({
  chapters,
  pages,
  images,
  imageCollections,
  crops,
  selectedSlotId,
  onSelectSlot,
  onUpdateCrop,
  onResetCrop,
  onUploadSingle,
  onUploadMultiple,
  onSelectImage,
  onMoveImage,
  onRemoveImageAt,
  onRemoveImage,
}) => {
  const [filter, setFilter] = useState<'all' | 'mapped' | 'empty'>('all');
  const [isDragging, setIsDragging] = useState(false);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const multiFileInputRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
    rectW: number;
    rectH: number;
  } | null>(null);

  const chapterById = useMemo(() => new Map(chapters.map((c) => [c.id, c])), [chapters]);

  const allSlots = useMemo(
    () =>
      pages.flatMap((page) => {
        const ch = chapterById.get(page.chapterId);
        return resolvePageGeometry(page)
          .imageSlots.filter((slot) => slot.spreadSpan?.part !== 'right')
          .map((slot) => ({
            page,
            chapter: ch,
            slot,
            hasImage: Boolean(images[slot.id] && crops[slot.id]),
          }));
      }),
    [pages, chapterById, images, crops]
  );

  const filteredSlots = useMemo(() => {
    if (filter === 'mapped') return allSlots.filter((item) => item.hasImage);
    if (filter === 'empty') return allSlots.filter((item) => !item.hasImage);
    return allSlots;
  }, [allSlots, filter]);

  const activeItem =
    allSlots.find((s) => s.slot.id === selectedSlotId) ??
    filteredSlots[0] ??
    allSlots[0] ??
    null;

  const activeSrc = activeItem ? images[activeItem.slot.id] : undefined;
  const activeCrop = activeItem ? crops[activeItem.slot.id] : undefined;
  const activeCollection = activeItem ? imageCollections[activeItem.slot.id] ?? [] : [];
  const activeImageIndex = Math.min(activeCrop?.activeImageIndex ?? 0, Math.max(0, activeCollection.length - 1));
  const effectiveW = activeItem ? activeItem.slot.spreadSpan?.totalW ?? activeItem.slot.w : 1;
  const effectiveH = activeItem ? activeItem.slot.spreadSpan?.totalH ?? activeItem.slot.h : 1;

  const placement = useMemo(() => {
    if (!activeItem || !activeCrop) return null;
    return computeImagePlacementMm(
      effectiveW,
      effectiveH,
      activeCrop.naturalWidth,
      activeCrop.naturalHeight,
      activeCrop.scale,
      activeCrop.offsetX,
      activeCrop.offsetY
    );
  }, [activeItem, activeCrop, effectiveW, effectiveH]);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!activeItem || !activeCrop || !activeSrc || !frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      offsetX: activeCrop.offsetX,
      offsetY: activeCrop.offsetY,
      rectW: rect.width,
      rectH: rect.height,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || !activeItem || !activeCrop) return;
    const nextX = d.offsetX + (e.clientX - d.startX) / d.rectW;
    const nextY = d.offsetY + (e.clientY - d.startY) / d.rectH;
    const clamped = clampOffsetsForCrop(
      effectiveW,
      effectiveH,
      activeCrop.naturalWidth,
      activeCrop.naturalHeight,
      activeCrop.scale,
      nextX,
      nextY
    );
    onUpdateCrop(activeItem.slot.id, clamped);
  };

  const handlePointerUp = () => {
    dragRef.current = null;
    setIsDragging(false);
  };

  const handleZoomChange = (nextScale: number) => {
    if (!activeItem || !activeCrop) return;
    const clamped = clampOffsetsForCrop(
      effectiveW,
      effectiveH,
      activeCrop.naturalWidth,
      activeCrop.naturalHeight,
      nextScale,
      activeCrop.offsetX,
      activeCrop.offsetY
    );
    onUpdateCrop(activeItem.slot.id, { scale: nextScale, ...clamped });
  };

  const handleFitImage = () => {
    if (!activeCrop?.naturalWidth || !activeCrop.naturalHeight) return;
    const imageRatio = activeCrop.naturalWidth / activeCrop.naturalHeight;
    const frameRatio = effectiveW / effectiveH;
    const containScale = imageRatio > frameRatio ? frameRatio / imageRatio : imageRatio / frameRatio;
    handleZoomChange(Math.max(0.01, Math.min(1, containScale)));
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (!activeCrop) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.08 : -0.08;
    const next = Math.max(0.01, Math.min(4, Number((activeCrop.scale + delta).toFixed(3))));
    handleZoomChange(next);
  };

  const jsxBounds =
    activeItem && placement
      ? [
          activeItem.slot.y + placement.top,
          activeItem.slot.x + placement.left,
          activeItem.slot.y + placement.top + placement.height,
          activeItem.slot.x + placement.left + placement.width,
        ].map((n) => n.toFixed(2))
      : null;

  return (
    <div className="mx-auto flex h-[calc(100vh-57px)] max-w-[1440px] flex-col md:flex-row">
      {/* Left slot list */}
      <aside className="w-full shrink-0 border-b border-[#E2E2DE] bg-white md:w-80 md:border-b-0 md:border-r flex flex-col">
        <div className="border-b border-[#E2E2DE] p-4">
          <h2 className="text-sm font-semibold text-[#18181B]">图位裁切列表</h2>
          <div className="mt-3 flex items-center gap-1 rounded-md bg-[#F3F3F1] p-1">
            {(
              [
                ['all', `全部 (${allSlots.length})`],
                ['mapped', `已上传 (${allSlots.filter((s) => s.hasImage).length})`],
                ['empty', `待上传 (${allSlots.filter((s) => !s.hasImage).length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`flex-1 rounded px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  filter === key
                    ? 'bg-white text-[#18181B] shadow-xs'
                    : 'text-[#71717A] hover:text-[#18181B]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#EFEFEC]">
          {filteredSlots.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#71717A]">当前筛选下暂无图位</div>
          ) : (
            filteredSlots.map(({ page, slot, hasImage }) => {
              const isSelected = activeItem?.slot.id === slot.id;
              const c = crops[slot.id];
              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => onSelectSlot(slot.id, page.id)}
                  className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors ${
                    isSelected ? 'bg-[#1D4ED8]/[0.06]' : 'hover:bg-[#F8F8F6]'
                  }`}
                >
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-sm border border-[#E2E2DE] bg-[#F4F4F2] flex items-center justify-center">
                    {hasImage ? (
                      <img src={images[slot.id]} alt={slot.id} className="h-full w-full object-cover" />
                    ) : (
                      <span className="font-mono text-[10px] text-[#A1A1AA]">{slot.id}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`font-mono text-xs font-medium ${isSelected ? 'text-[#1D4ED8]' : 'text-[#18181B]'}`}>
                        {slot.id}
                      </span>
                      <span className="font-mono text-[11px] text-[#71717A] tabular-nums">
                        {c ? `${Math.round(c.scale * 100)}%` : '空'}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-xs text-[#52525B]">{page.label}</div>
                    <div className="mt-0.5 text-[11px] text-[#A1A1AA] tabular-nums">
                      {slot.role} · {(slot.spreadSpan?.totalW ?? slot.w).toFixed(0)}×{(slot.spreadSpan?.totalH ?? slot.h).toFixed(0)}mm
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right interactive crop stage */}
      <div className="desk-surface flex flex-1 flex-col overflow-hidden">
        {activeItem ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E2DE] bg-white px-6 py-3.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm">
                  <span className="font-mono font-semibold text-[#18181B]">{activeItem.slot.id}</span>
                  <span className="text-[#A1A1AA]">·</span>
                  <span className="truncate text-[#3F3F46]">{activeItem.page.label}</span>
                  <span className="text-[#A1A1AA]">·</span>
                  <span className="text-[#71717A]">{activeItem.slot.role}</span>
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-[#71717A] tabular-nums">
                  框尺寸 {effectiveW.toFixed(1)} × {effectiveH.toFixed(1)} mm · 坐标 ({activeItem.slot.x.toFixed(1)}, {activeItem.slot.y.toFixed(1)}) mm
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4D0] bg-white px-3 py-1.5 text-xs font-medium text-[#18181B] hover:border-[#1D4ED8] hover:text-[#1D4ED8] transition-colors whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{activeSrc ? '更换图片' : '上传图片'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => multiFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4D0] bg-white px-3 py-1.5 text-xs font-medium text-[#18181B] hover:border-[#1D4ED8] hover:text-[#1D4ED8] transition-colors whitespace-nowrap"
                  title="向当前图片框追加多张图片"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>追加多图</span>
                </button>
                {activeSrc && (
                  <>
                    <button
                      type="button"
                      onClick={handleFitImage}
                      className="rounded-md border border-[#D4D4D0] bg-white px-3 py-1.5 text-xs font-medium text-[#52525B] hover:text-[#18181B] transition-colors whitespace-nowrap"
                    >
                      完整显示
                    </button>
                    <button
                      type="button"
                      onClick={() => onResetCrop(activeItem.slot.id)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4D0] bg-white px-3 py-1.5 text-xs font-medium text-[#52525B] hover:text-[#18181B] transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>复位</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveImage(activeItem.slot.id)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E2DE] bg-white px-2.5 py-1.5 text-xs text-[#71717A] hover:border-[#FCA5A5] hover:text-[#B91C1C] transition-colors"
                      aria-label="移除图片"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Stage */}
            <div className="flex flex-1 items-center justify-center overflow-auto p-8 md:p-14">
              <div
                ref={frameRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onWheel={handleWheel}
                className={`relative select-none ${
                  activeSrc ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-pointer'
                }`}
                style={{
                  width: '100%',
                  maxWidth: `${Math.min(540, Math.max(260, (effectiveW / effectiveH) * 380))}px`,
                  aspectRatio: `${effectiveW} / ${effectiveH}`,
                }}
                onClick={() => {
                  if (!activeSrc) fileInputRef.current?.click();
                }}
              >
                {/* Faint uncropped overflow ghost */}
                {activeSrc && activeCrop && placement && (
                  <img
                    src={activeSrc}
                    alt=""
                    aria-hidden="true"
                    draggable={false}
                    className="pointer-events-none absolute max-w-none max-h-none opacity-20"
                    style={{
                      left: `${(placement.left / effectiveW) * 100}%`,
                      top: `${(placement.top / effectiveH) * 100}%`,
                      width: `${(placement.width / effectiveW) * 100}%`,
                      height: `${(placement.height / effectiveH) * 100}%`,
                      opacity: (activeCrop.opacity ?? 1) * 0.2,
                    }}
                  />
                )}

                {/* Active crop frame */}
                <div className="relative h-full w-full overflow-hidden bg-white shadow-[0_8px_30px_rgba(0,0,0,0.12)] ring-1 ring-[#1D4ED8]/70">
                  {activeSrc && activeCrop && placement ? (
                    <>
                      <img
                        src={activeSrc}
                        alt={activeItem.slot.id}
                        draggable={false}
                        className="pointer-events-none absolute max-w-none max-h-none"
                        style={{
                          left: `${(placement.left / effectiveW) * 100}%`,
                          top: `${(placement.top / effectiveH) * 100}%`,
                          width: `${(placement.width / effectiveW) * 100}%`,
                          height: `${(placement.height / effectiveH) * 100}%`,
                          opacity: activeCrop.opacity ?? 1,
                        }}
                      />
                      {/* Drafting rule-of-thirds overlay */}
                      <div className="pointer-events-none absolute inset-0">
                        <div className="absolute inset-y-0 left-1/3 w-px bg-white/55" />
                        <div className="absolute inset-y-0 left-2/3 w-px bg-white/55" />
                        <div className="absolute inset-x-0 top-1/3 h-px bg-white/55" />
                        <div className="absolute inset-x-0 top-2/3 h-px bg-white/55" />
                      </div>
                    </>
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-[#F4F4F2] p-6 text-center">
                      <span className="font-mono text-lg font-medium text-[#18181B]">{activeItem.slot.id}</span>
                      <span className="mt-1.5 text-sm text-[#71717A]">点击上传图片后可拖动平移与滚轮缩放</span>
                      <span className="mt-1 font-mono text-xs text-[#A1A1AA] tabular-nums">
                        {activeItem.chapter?.folderName}/{activeItem.slot.id}.*
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {activeCollection.length > 0 && (
              <div className="border-t border-[#E2E2DE] bg-white px-6 py-3">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-[#52525B]">
                    当前框图片顺序 · {activeCollection.length} 张
                  </span>
                  <span className="text-[11px] text-[#A1A1AA]">点缩略图切换版面显示</span>
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {activeCollection.map((src, index) => (
                    <div
                      key={`${activeItem.slot.id}-${index}`}
                      className={`flex shrink-0 items-center gap-2 rounded-md border p-1.5 ${
                        index === activeImageIndex ? 'border-[#1D4ED8] bg-[#EFF6FF]' : 'border-[#E2E2DE] bg-white'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectImage(activeItem.slot.id, index)}
                        className="flex items-center gap-2 text-left"
                        aria-label={`显示第 ${index + 1} 张图片`}
                      >
                        <img src={src} alt="" className="h-10 w-14 rounded-sm object-cover" />
                        <span className="font-mono text-[11px] text-[#52525B]">{String(index + 1).padStart(2, '0')}</span>
                      </button>
                      <div className="flex flex-col">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => onMoveImage(activeItem.slot.id, index, index - 1)}
                          className="rounded p-0.5 text-[#52525B] hover:bg-[#E4E4E7] disabled:opacity-30"
                          aria-label={`第 ${index + 1} 张上移`}
                        >
                          <ChevronUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={index === activeCollection.length - 1}
                          onClick={() => onMoveImage(activeItem.slot.id, index, index + 1)}
                          className="rounded p-0.5 text-[#52525B] hover:bg-[#E4E4E7] disabled:opacity-30"
                          aria-label={`第 ${index + 1} 张下移`}
                        >
                          <ChevronDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveImageAt(activeItem.slot.id, index)}
                        className="rounded p-1 text-[#A1A1AA] hover:bg-red-50 hover:text-[#B91C1C]"
                        aria-label={`删除第 ${index + 1} 张图片`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Bottom numeric parameter bar */}
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3 border-t border-[#E2E2DE] bg-white px-6 py-4">
              <div className="flex flex-1 items-center gap-4 max-w-md">
                <span className="text-xs font-medium text-[#52525B] whitespace-nowrap">缩放</span>
                <input
                  type="range"
                  min={0.01}
                  max={4}
                  step={0.01}
                  disabled={!activeCrop}
                  value={activeCrop?.scale ?? 1}
                  onChange={(e) => handleZoomChange(parseFloat(e.target.value))}
                  className="flex-1 accent-[#1D4ED8]"
                  aria-label="图片缩放比例"
                />
                <span className="w-12 text-right font-mono text-xs text-[#18181B] tabular-nums">
                  {activeCrop ? `${Math.round(activeCrop.scale * 100)}%` : '—'}
                </span>
              </div>

              <div className="flex min-w-[260px] flex-1 items-center gap-3">
                <span className="text-xs font-medium text-[#52525B] whitespace-nowrap">透明度</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  disabled={!activeCrop}
                  value={Math.round((activeCrop?.opacity ?? 1) * 100)}
                  onChange={(e) => activeItem && onUpdateCrop(activeItem.slot.id, { opacity: Number(e.target.value) / 100 })}
                  className="flex-1 accent-[#1D4ED8]"
                  aria-label="图片透明度"
                />
                <span className="w-10 text-right font-mono text-xs text-[#18181B] tabular-nums">
                  {activeCrop ? `${Math.round((activeCrop.opacity ?? 1) * 100)}%` : '—'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-1 font-mono text-xs text-[#52525B] tabular-nums">
                <span>
                  偏移 X: <strong className="font-medium text-[#18181B]">{activeCrop ? activeCrop.offsetX.toFixed(4) : '—'}</strong>
                </span>
                <span>
                  偏移 Y: <strong className="font-medium text-[#18181B]">{activeCrop ? activeCrop.offsetY.toFixed(4) : '—'}</strong>
                </span>
                <span>
                  InDesign geometricBounds:{' '}
                  <strong className="font-medium text-[#18181B]">
                    {jsxBounds ? `[${jsxBounds.join(', ')}] mm` : '—'}
                  </strong>
                </span>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadSingle(activeItem.slot.id, file);
                e.target.value = '';
              }}
            />
            <input
              ref={multiFileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []).filter((file) => file.type.startsWith('image/'));
                if (files.length > 0) onUploadMultiple(activeItem.slot.id, files);
                e.target.value = '';
              }}
            />
          </>
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-[#71717A]">
            请先选择章节页面
          </div>
        )}
      </div>
    </div>
  );
};
