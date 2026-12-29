import React, { useMemo, useState } from 'react';
import { Copy, Check, Download, FileCode2, ImageDown, Printer } from 'lucide-react';
import { PortfolioDocumentState, StudioSettings } from '../types/portfolio';
import { generateInDesignJsx } from '../lib/jsxGenerator';
import { generateStandaloneHtml } from '../lib/htmlExporter';
import { downloadBlob, renderPageToJpgBlob, sanitizeFilename } from '../lib/jpgExporter';
import { downloadTextFile } from '../lib/storage';
import { getOrderedSelectedPages } from '../lib/templates';
import { ensureProjectImageLinks, resolveImagesForExport } from '../lib/projectImages';
import { saveProjectOutput } from '../lib/projectOutput';

interface JsxExportViewProps {
  state: PortfolioDocumentState;
  images: Record<string, string>;
  onUpdateSettings: (patch: Partial<StudioSettings>) => void;
  onToggleChapter: (chapterId: string) => void;
}

export const JsxExportView: React.FC<JsxExportViewProps> = ({
  state,
  images,
  onUpdateSettings,
  onToggleChapter,
}) => {
  const [copied, setCopied] = useState(false);
  const [embedImagesInHtml, setEmbedImagesInHtml] = useState(true);
  const [includeHtmlToolbar, setIncludeHtmlToolbar] = useState(true);
  const [jpgDpi, setJpgDpi] = useState<150 | 300>(150);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [isExportingJpg, setIsExportingJpg] = useState(false);

  const report = useMemo(() => generateInDesignJsx(state), [state]);

  const selectedPages = useMemo(
    () => getOrderedSelectedPages(state.chapters, state.pages),
    [state.chapters, state.pages]
  );

  const handleCopyJsx = async () => {
    try {
      await navigator.clipboard.writeText(report.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored silently
    }
  };

  const handleDownloadJsx = async () => {
    const unlinkedImages = await ensureProjectImageLinks(state);
    const savedToProject = await saveProjectOutput(
      'portfolio-a4-layout.jsx',
      new Blob([report.code], { type: 'text/javascript;charset=utf-8' })
    );
    downloadTextFile('portfolio-a4-layout.jsx', report.code, 'text/javascript;charset=utf-8');
    setExportStatus(savedToProject
      ? unlinkedImages
        ? `已导出 InDesign JSX 并保存到个人zine/02-产出。有 ${unlinkedImages} 张图尚未关联项目原图。`
        : '已导出 InDesign JSX，并保存到个人zine/02-产出。'
      : 'JSX 已下载到浏览器。写入个人zine项目产出目录失败。');
  };

  const handleDownloadHtml = async () => {
    const resolved = await resolveImagesForExport(state, images);
    const html = generateStandaloneHtml(state, resolved.images, {
      embedDataUrls: embedImagesInHtml,
      includeToolbar: includeHtmlToolbar,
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
    setExportStatus(resolved.missingOriginals.length
      ? `HTML 已导出。有 ${resolved.missingOriginals.length} 张原图未在个人zine项目文件夹中匹配到，使用了预览图。${savedToProject ? ' 已写入项目产出目录。' : ''}`
      : savedToProject
        ? `已导出静态 A4 HTML 交付稿（共 ${selectedPages.length} 页），并保存到个人zine/02-产出。`
        : 'HTML 已下载到浏览器。写入个人zine项目产出目录失败。');
  };

  const handleExportAllJpg = async () => {
    if (selectedPages.length === 0 || isExportingJpg) return;
    setIsExportingJpg(true);
    try {
      const resolved = await resolveImagesForExport(state, images);
      let savedCount = 0;
      for (let i = 0; i < selectedPages.length; i += 1) {
        const page = selectedPages[i];
        setExportStatus(`正在渲染 JPG ${i + 1} / ${selectedPages.length}（${jpgDpi} DPI）…`);
        const blob = await renderPageToJpgBlob(page, resolved.images, state.crops, {
          dpi: jpgDpi,
          showGuides: state.settings.printGuides,
          globalFonts: state.settings.fonts,
        });
        const name = `${String(i + 1).padStart(2, '0')}-${sanitizeFilename(page.code)}-${sanitizeFilename(page.label)}.jpg`;
        if (await saveProjectOutput(name, blob)) savedCount += 1;
        await downloadBlob(blob, name);
      }
      setExportStatus(resolved.missingOriginals.length
        ? `JPG 已导出。有 ${resolved.missingOriginals.length} 张原图未在个人zine项目文件夹中匹配到，使用了预览图。已写入项目目录 ${savedCount}/${selectedPages.length} 张。`
        : `已按 ${jpgDpi} DPI 导出 ${selectedPages.length} 张 A4 JPG，项目目录已保存 ${savedCount} 张。`);
    } catch {
      setExportStatus('JPG 导出过程中出现异常，请重试或降低分辨率至 150 DPI。');
    } finally {
      setIsExportingJpg(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1280px] px-6 py-8">
      <div className="flex flex-col gap-4 border-b border-[#E2E2DE] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#18181B]">
            导出交付：HTML / PDF / JPG / InDesign JSX
          </h1>
          <p className="mt-1.5 text-sm text-[#52525B]">
            以当前 HTML 毫米版式（210 × 297 mm）为单一真源，可导出与预览一致的静态 HTML、生成 A4 JPG，或同步输出 InDesign JSX。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadHtml}
            disabled={selectedPages.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1D4ED8] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <FileCode2 className="h-3.5 w-3.5" />
            <span>导出 HTML</span>
          </button>
          <button
            type="button"
            onClick={handleExportAllJpg}
            disabled={selectedPages.length === 0 || isExportingJpg}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4D0] bg-white px-3.5 py-2 text-xs font-medium text-[#18181B] hover:border-[#A1A1AA] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <ImageDown className="h-3.5 w-3.5" />
            <span>{isExportingJpg ? '正在导出…' : `导出 JPG (${selectedPages.length})`}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={selectedPages.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4D0] bg-white px-3.5 py-2 text-xs font-medium text-[#18181B] hover:border-[#A1A1AA] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>导出 PDF</span>
          </button>
          <button
            type="button"
            onClick={handleCopyJsx}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4D0] bg-white px-3 py-2 text-xs font-medium text-[#18181B] hover:border-[#A1A1AA] transition-colors whitespace-nowrap"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#15803D]" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? '已复制' : '复制 JSX'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadJsx}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4D0] bg-white px-3 py-2 text-xs font-medium text-[#18181B] hover:border-[#A1A1AA] transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>下载 .jsx</span>
          </button>
        </div>
      </div>

      {exportStatus && (
        <div className="mt-4 rounded-md border border-[#D4D4D0] bg-white px-4 py-2.5 text-xs text-[#18181B]">
          {exportStatus}
        </div>
      )}

      {/* Summary metrics row */}
      <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="rounded-lg border border-[#E2E2DE] bg-white px-4 py-3.5">
          <div className="text-xs text-[#71717A]">导出章节</div>
          <div className="mt-1 text-xl font-semibold text-[#18181B] tabular-nums">
            {report.chapterNames.length} / {state.chapters.length}
          </div>
        </div>
        <div className="rounded-lg border border-[#E2E2DE] bg-white px-4 py-3.5">
          <div className="text-xs text-[#71717A]">导出页数 (A4)</div>
          <div className="mt-1 text-xl font-semibold text-[#18181B] tabular-nums">
            {report.pageCount}
          </div>
        </div>
        <div className="rounded-lg border border-[#E2E2DE] bg-white px-4 py-3.5">
          <div className="text-xs text-[#71717A]">图片框 / 已含裁切</div>
          <div className="mt-1 text-xl font-semibold text-[#18181B] tabular-nums">
            {report.imageSlotCount} / {report.mappedImageCount}
          </div>
        </div>
        <div className="rounded-lg border border-[#E2E2DE] bg-white px-4 py-3.5">
          <div className="text-xs text-[#71717A]">文本框数量</div>
          <div className="mt-1 text-xl font-semibold text-[#18181B] tabular-nums">
            {report.textFrameCount}
          </div>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left export options */}
        <div className="space-y-6 lg:col-span-4">
          <section className="rounded-lg border border-[#E2E2DE] bg-white p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#18181B]">导出范围（章节）</h2>
            <div className="space-y-2">
              {state.chapters.map((ch) => (
                <label
                  key={ch.id}
                  className="flex items-center justify-between gap-2 text-xs text-[#3F3F46] cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={ch.selected}
                      onChange={() => onToggleChapter(ch.id)}
                      className="h-3.5 w-3.5 accent-[#1D4ED8]"
                    />
                    <span className="truncate">
                      {ch.number}. {ch.name}
                    </span>
                  </span>
                  <span className="font-mono text-[11px] text-[#71717A] tabular-nums shrink-0">
                    {state.pages.filter((p) => p.chapterId === ch.id).length}p
                  </span>
                </label>
              ))}
            </div>
          </section>

          <section className="rounded-lg border border-[#E2E2DE] bg-white p-5 space-y-3 text-xs text-[#3F3F46]">
            <h2 className="text-sm font-semibold text-[#18181B]">HTML 交付与 JPG 选项</h2>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={embedImagesInHtml}
                onChange={(e) => setEmbedImagesInHtml(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#1D4ED8]"
              />
              <span>内嵌已上传图片（单文件便携交付）</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeHtmlToolbar}
                onChange={(e) => setIncludeHtmlToolbar(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#1D4ED8]"
              />
              <span>附带预览与打印 PDF 工具栏（打印隐藏）</span>
            </label>
            <p className="text-[11px] leading-relaxed text-[#71717A] pt-1">
              导出的 HTML 保持纯静态毫米级排版（无任何交互动效），所见即所得，与工作台预览一致。
            </p>

            <div className="border-t border-[#EFEFEC] pt-3 space-y-2">
              <div className="text-[#52525B] font-medium">JPG 输出分辨率</div>
              <div className="flex items-center gap-1 rounded-md bg-[#F3F3F1] p-1">
                {([150, 300] as const).map((dpi) => (
                  <button
                    key={dpi}
                    type="button"
                    onClick={() => setJpgDpi(dpi)}
                    className={`flex-1 rounded px-2 py-1 text-xs font-medium transition-colors tabular-nums ${
                      jpgDpi === dpi
                        ? 'bg-white text-[#18181B] shadow-xs'
                        : 'text-[#71717A] hover:text-[#18181B]'
                    }`}
                  >
                    {dpi} DPI{dpi === 150 ? '（网页）' : '（高清）'}
                  </button>
                ))}
              </div>
              <div className="font-mono text-[11px] text-[#71717A] tabular-nums">
                {jpgDpi === 150 ? '1240 × 1754 px / 页' : '2480 × 3508 px / 页'}
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-[#E2E2DE] bg-white p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#18181B]">InDesign JSX 选项</h2>

            <label className="block space-y-1.5 text-xs">
              <span className="text-[#52525B]">相对素材根目录</span>
              <input
                type="text"
                value={state.settings.jsxAssetsBasePath}
                onChange={(e) => onUpdateSettings({ jsxAssetsBasePath: e.target.value })}
                className="w-full rounded border border-[#D4D4D0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#18181B]"
              />
              <span className="block text-[11px] text-[#71717A]">
                脚本会按 <span className="font-mono">根目录/章节目录/编号.*</span> 自动查找原图链接。
              </span>
            </label>

            <div className="space-y-2.5 pt-1 text-xs text-[#3F3F46]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={state.settings.jsxFacingPages}
                  onChange={(e) => onUpdateSettings({ jsxFacingPages: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#1D4ED8]"
                />
                <span>启用对页（Facing Pages）</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={state.settings.jsxIncludeIdLayer}
                  onChange={(e) => onUpdateSettings({ jsxIncludeIdLayer: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#1D4ED8]"
                />
                <span>生成非打印参考编号层</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={state.settings.jsxIncludeEmptyFrames}
                  onChange={(e) => onUpdateSettings({ jsxIncludeEmptyFrames: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#1D4ED8]"
                />
                <span>保留空文本框位置占位</span>
              </label>
            </div>
          </section>

          <section className="rounded-lg border border-[#E2E2DE] bg-white p-5 space-y-2.5 text-xs">
            <h2 className="text-sm font-semibold text-[#18181B]">HTML 与 InDesign 映射边界</h2>
            <p className="text-[#52525B] leading-relaxed">
              可直接映射：A4 页面尺寸、毫米级图框/文本框坐标（<span className="font-mono">geometricBounds</span>）、编号标签、旋转角度、素材相对路径链接及裁切范围。
            </p>
            <p className="text-[#52525B] leading-relaxed">
              需在 InDesign 内复核：网页字体与本地授权字体度量差异、中文行距断行、多栏文字溢出以及后续补充的复杂视觉样式。
            </p>
          </section>
        </div>

        {/* Right code preview */}
        <div className="lg:col-span-8 overflow-hidden rounded-lg border border-[#27272A] bg-[#18181B]">
          <div className="flex items-center justify-between border-b border-[#27272A] px-4 py-2.5 text-xs text-[#A1A1AA]">
            <span className="font-mono">portfolio-a4-layout.jsx</span>
            <span className="font-mono tabular-nums">{report.code.split('\n').length} lines · ES3</span>
          </div>
          <pre className="max-h-[760px] overflow-auto p-4 font-mono text-[12px] leading-relaxed text-[#E4E4E7]">
            <code>{report.code}</code>
          </pre>
        </div>
      </div>
    </div>
  );
};
