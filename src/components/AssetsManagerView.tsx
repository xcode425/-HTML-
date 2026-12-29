import React, { useRef } from 'react';
import { FolderOpen, Upload, Trash2, ArrowUpRight, Download, RotateCcw } from 'lucide-react';
import {
  CropState,
  PortfolioChapter,
  PortfolioPage,
  SlotImageMetadata,
} from '../types/portfolio';
import { resolvePageGeometry } from '../lib/templates';
import { createProjectAssetId } from '../lib/projectAssets';

interface AssetsManagerViewProps {
  chapters: PortfolioChapter[];
  pages: PortfolioPage[];
  images: Record<string, string>;
  crops: Record<string, CropState>;
  slotImageMetadata?: Record<string, SlotImageMetadata[]>;
  batchNotice: string | null;
  onToggleChapter: (chapterId: string) => void;
  onUpdateChapterNote: (chapterId: string, field: 'referenceNote' | 'referencePages' | 'folderName', value: string) => void;
  onBatchUpload: (files: FileList) => void;
  onUploadSingle: (slotId: string, file: File) => void;
  onRemoveImage: (slotId: string) => void;
  onJumpToSlot: (pageId: string, slotId: string) => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onResetWorkspace: () => void;
}

export const AssetsManagerView: React.FC<AssetsManagerViewProps> = ({
  chapters,
  pages,
  images,
  crops,
  slotImageMetadata,
  batchNotice,
  onToggleChapter,
  onUpdateChapterNote,
  onBatchUpload,
  onUploadSingle,
  onRemoveImage,
  onJumpToSlot,
  onExportJson,
  onImportJson,
  onResetWorkspace,
}) => {
  const batchInputRef = useRef<HTMLInputElement | null>(null);
  const singleInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const targetSlotRef = useRef<string | null>(null);

  const totalSlots = pages.reduce(
    (acc, p) =>
      acc +
      resolvePageGeometry(p).imageSlots.filter((s) => s.spreadSpan?.part !== 'right').length,
    0
  );
  const mappedCount = Object.keys(images).filter((k) => !k.startsWith('bg:')).length;

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-8">
      {/* Header strip */}
      <div className="flex flex-col gap-4 border-b border-[#E2E2DE] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#18181B]">
            章节与素材编号映射
          </h1>
          <p className="mt-1.5 text-sm text-[#52525B]">
            共 {chapters.length} 个章节 · {pages.length} 页 · {totalSlots} 个编号占位符 · 已映射 {mappedCount} 张图片。素材编号由图位编号和图片序号组成，原图可保留自己的文件名。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => batchInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>按编号批量导入</span>
          </button>
          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4D0] bg-white px-3 py-2 text-xs font-medium text-[#18181B] hover:border-[#A1A1AA] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>备份配置</span>
          </button>
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4D0] bg-white px-3 py-2 text-xs font-medium text-[#18181B] hover:border-[#A1A1AA] transition-colors whitespace-nowrap shrink-0"
          >
            <span>恢复配置</span>
          </button>
          <button
            type="button"
            onClick={onResetWorkspace}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E2DE] bg-transparent px-3 py-2 text-xs font-medium text-[#71717A] hover:border-[#D4D4D0] hover:text-[#18181B] transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>重置结构</span>
          </button>
        </div>
      </div>

      {batchNotice && (
        <div className="mt-4 rounded-md border border-[#D4D4D0] bg-white px-4 py-2.5 text-sm text-[#18181B]">
          {batchNotice}
        </div>
      )}

      {/* Chapter sections */}
      <div className="mt-8 space-y-10">
        {chapters.map((chapter) => {
          const chPages = pages.filter((p) => p.chapterId === chapter.id);
          const chRows = chPages.flatMap((page) =>
            resolvePageGeometry(page)
              .imageSlots.filter((slot) => slot.spreadSpan?.part !== 'right')
              .map((slot) => ({
                page,
                slot,
                crop: crops[slot.id],
                assetId: slotImageMetadata?.[slot.id]?.[crops[slot.id]?.activeImageIndex ?? 0]?.assetId
                  || crops[slot.id]?.assetId
                  || createProjectAssetId(slot.id, (crops[slot.id]?.activeImageIndex ?? 0) + 1),
                src: images[slot.id],
              }))
          );

          return (
            <section key={chapter.id} className="space-y-4">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={chapter.selected}
                    onChange={() => onToggleChapter(chapter.id)}
                    className="h-4 w-4 accent-[#1D4ED8] rounded"
                    aria-label={`选择章节 ${chapter.name}`}
                  />
                  <h2 className="text-base font-semibold text-[#18181B]">
                    {chapter.number}. {chapter.name}
                  </h2>
                  <span className="text-xs text-[#71717A] tabular-nums">
                    {chPages.length} 页 · {chRows.length} 图位
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label className="inline-flex items-center gap-1.5 text-[#71717A]">
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span className="whitespace-nowrap">目录</span>
                    <input
                      type="text"
                      value={chapter.folderName}
                      onChange={(e) => onUpdateChapterNote(chapter.id, 'folderName', e.target.value)}
                      className="w-40 rounded border border-[#E2E2DE] bg-white px-2 py-1 font-mono text-xs text-[#18181B]"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[#71717A]">
                    <span className="whitespace-nowrap">参考页数</span>
                    <input
                      type="text"
                      value={chapter.referencePages}
                      onChange={(e) => onUpdateChapterNote(chapter.id, 'referencePages', e.target.value)}
                      className="w-28 rounded border border-[#E2E2DE] bg-white px-2 py-1 text-xs text-[#18181B]"
                    />
                  </label>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={chapter.referenceNote}
                  onChange={(e) => onUpdateChapterNote(chapter.id, 'referenceNote', e.target.value)}
                  placeholder="记录本章参考杂志 PDF 与版式备注…"
                  className="w-full rounded-md border border-[#E2E2DE] bg-white px-3 py-1.5 text-xs text-[#3F3F46] placeholder:text-[#A1A1AA]"
                />
              </div>

              <div className="overflow-x-auto rounded-lg border border-[#E2E2DE] bg-white">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E2DE] bg-[#F8F8F6] text-[#71717A]">
                      <th className="px-4 py-2.5 font-medium whitespace-nowrap">编号</th>
                      <th className="px-4 py-2.5 font-medium whitespace-nowrap">页面 / 角色</th>
                      <th className="px-4 py-2.5 font-medium whitespace-nowrap">框尺寸 (mm)</th>
                      <th className="px-4 py-2.5 font-medium whitespace-nowrap">素材文件</th>
                      <th className="px-4 py-2.5 font-medium whitespace-nowrap">裁切状态</th>
                      <th className="px-4 py-2.5 font-medium text-right whitespace-nowrap">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFEFEC]">
                    {chRows.map(({ page, slot, crop, assetId, src }) => (
                      <tr key={slot.id} className="hover:bg-[#FAFAF8]">
                        <td className="px-4 py-2.5 font-mono font-medium text-[#18181B] whitespace-nowrap">
                          {slot.id}
                        </td>
                        <td className="px-4 py-2.5 text-[#3F3F46]">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-[#71717A]">{page.code}</span>
                            <span className="truncate max-w-[260px]">{page.label}</span>
                            <span className="text-[#A1A1AA]">·</span>
                            <span className="text-[#71717A] whitespace-nowrap">{slot.role}</span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[#52525B] tabular-nums whitespace-nowrap">
                          {(slot.spreadSpan?.totalW ?? slot.w).toFixed(1)} × {(slot.spreadSpan?.totalH ?? slot.h).toFixed(1)}
                        </td>
                        <td className="px-4 py-2.5">
                          {src && crop ? (
                            <div className="flex items-center gap-2">
                              <img
                                src={src}
                                alt={slot.id}
                                className="h-7 w-7 rounded-sm object-cover border border-[#E2E2DE] shrink-0"
                                style={{ opacity: crop.opacity ?? 1 }}
                              />
                              <span className="truncate max-w-[180px] text-[#18181B]">
                                {crop.fileName}
                              </span>
                              <span className="rounded bg-[#EEF2FF] px-1.5 py-0.5 font-mono text-[10px] text-[#1D4ED8]">
                                {assetId}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[#A1A1AA]">待放入项目素材（编号 {assetId}）</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[#52525B] tabular-nums whitespace-nowrap">
                          {crop
                            ? `${Math.round(crop.scale * 100)}% (${crop.offsetX.toFixed(2)}, ${crop.offsetY.toFixed(2)})`
                            : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                targetSlotRef.current = slot.id;
                                singleInputRef.current?.click();
                              }}
                              className="rounded px-2 py-1 text-[#1D4ED8] hover:bg-[#1D4ED8]/8 transition-colors"
                            >
                              {src ? '替换' : '上传'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onJumpToSlot(page.id, slot.id)}
                              className="inline-flex items-center gap-0.5 rounded px-2 py-1 text-[#52525B] hover:bg-[#F3F3F1] hover:text-[#18181B] transition-colors"
                            >
                              <span>定位</span>
                              <ArrowUpRight className="h-3 w-3" />
                            </button>
                            {src && (
                              <button
                                type="button"
                                onClick={() => onRemoveImage(slot.id)}
                                className="rounded p-1 text-[#71717A] hover:bg-[#FEE2E2] hover:text-[#B91C1C] transition-colors"
                                aria-label={`移除 ${slot.id} 图片`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
      </div>

      {/* Hidden inputs */}
      <input
        ref={batchInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onBatchUpload(e.target.files);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={singleInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const slotId = targetSlotRef.current;
          if (file && slotId) {
            onUploadSingle(slotId, file);
          }
          e.target.value = '';
          targetSlotRef.current = null;
        }}
      />
      <input
        ref={jsonInputRef}
        type="file"
        accept="application/json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onImportJson(file);
          e.target.value = '';
        }}
      />
    </div>
  );
};
