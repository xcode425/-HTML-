import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  PortfolioDocumentState,
} from '../types/portfolio';
import {
  computeSlotImagePlacementMm,
  getOrderedSelectedPages,
  resolvePageGeometry,
} from './templates';
import {
  buildFontStackForField,
  buildGoogleFontsStylesheetUrl,
  getPageBackgroundColor,
  getPageBackgroundImageKey,
  resolveEffectiveFonts,
  resolveInkIsLight,
  resolveRuleColor,
  resolveTextColor,
} from './appearance';
import { formatRichTextForHtmlExport } from './richText';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface HtmlExportOptions {
  /** Embed uploaded images directly as data URLs (portable single file) */
  embedDataUrls: boolean;
  /** Include non-printing viewer toolbar (PDF print / single vs spread / zoom) */
  includeToolbar?: boolean;
  /** Initial view layout inside exported HTML */
  initialSpreadMode?: 'single' | 'spread';
  /** Show dashed empty slot frames & slot IDs in screen preview */
  showGuides?: boolean;
  /** Keep empty slot dashed frames & slot IDs when printing PDF */
  printGuides?: boolean;
  /** Initial preview scale (matches studio zoom in spread mode) */
  initialZoom?: number;
}

/**
 * Generates a standalone static HTML portfolio document for the selected chapters,
 * matching the workbench A4 mm geometry, typography, z-index layering, rotated headings,
 * and image crops 1:1 without any interactive motion scripts.
 */
export function generateStandaloneHtml(
  state: PortfolioDocumentState,
  images: Record<string, string>,
  embedDataUrlsOrOptions: boolean | HtmlExportOptions
): string {
  const options: HtmlExportOptions =
    typeof embedDataUrlsOrOptions === 'boolean'
      ? {
          embedDataUrls: embedDataUrlsOrOptions,
          includeToolbar: true,
          initialSpreadMode: state.settings.spreadMode,
          showGuides: state.settings.showGuides,
          printGuides: state.settings.printGuides,
          initialZoom: state.settings.zoom,
        }
      : {
          includeToolbar: true,
          initialSpreadMode: state.settings.spreadMode,
          showGuides: state.settings.showGuides,
          printGuides: state.settings.printGuides,
          initialZoom: state.settings.zoom,
          ...embedDataUrlsOrOptions,
        };

  const showGuides = Boolean(options.showGuides);
  const printGuides = Boolean(options.printGuides);
  const chapterById = new Map(state.chapters.map((c) => [c.id, c]));
  const pages = getOrderedSelectedPages(state.chapters, state.pages);
  const basePath = (state.settings.jsxAssetsBasePath || './assets').replace(/\/$/, '');

  const pagesHtml = pages
    .map((page, pageIdx) => {
      const ch = chapterById.get(page.chapterId);
      const folder = ch?.folderName ?? '未分类';
      const geo = resolvePageGeometry(page);
      const bgColor = getPageBackgroundColor(page);
      const bgImageSrc = options.embedDataUrls ? images[getPageBackgroundImageKey(page.id)] : undefined;
      const bgOpacity = page.background?.imageOpacity ?? 1;
      const bgFit = page.background?.imageFit ?? 'cover';
      const lightInk = resolveInkIsLight(page);
      const effectiveFonts = resolveEffectiveFonts(page, state.settings.fonts);

      const bgImageHtml = bgImageSrc
        ? `<img class="page-bg-img" src="${escapeHtml(bgImageSrc)}" alt="" aria-hidden="true" style="object-fit:${bgFit};opacity:${bgOpacity};" />`
        : '';

      const rulesHtml = geo.rules
        .map((r) => {
          const isVertical = Math.abs(r.x2 - r.x1) < Math.abs(r.y2 - r.y1);
          const thickness = r.thicknessMm ?? 0.25;
          const x = Math.min(r.x1, r.x2);
          const y = Math.min(r.y1, r.y2);
          const w = isVertical ? thickness : Math.max(thickness, Math.abs(r.x2 - r.x1));
          const h = isVertical ? Math.max(thickness, Math.abs(r.y2 - r.y1)) : thickness;
          const bg = resolveRuleColor(r.color, lightInk);
          return `<div class="rule" data-mm="${x},${y},${w},${h}" style="left:${x}mm;top:${y}mm;width:${w}mm;height:${h}mm;background:${bg};"></div>`;
        })
        .join('\n          ');

      const imagesHtml = geo.imageSlots
        .map((slot) => {
          const crop = state.crops[slot.id];
          const uploadedSrc = images[slot.id];
          const extMatch = crop?.fileName?.match(/\.[^/.]+$/);
          const ext = extMatch ? extMatch[0] : '.jpg';
          const src =
            options.embedDataUrls && uploadedSrc
              ? uploadedSrc
              : `${basePath}/${folder}/${slot.id}${ext}`;
          const mmAttr = `data-mm="${slot.x},${slot.y},${slot.w},${slot.h}"`;
          const radiusStyle = slot.circular ? 'border-radius:50%;' : '';
          const isSpanLeft = slot.spreadSpan?.part === 'left';
          const isSpanRight = slot.spreadSpan?.part === 'right';
          const hasRenderableImage = options.embedDataUrls
            ? Boolean(uploadedSrc)
            : Boolean(crop);

          if (hasRenderableImage) {
            if (crop) {
              const p = computeSlotImagePlacementMm(
                slot,
                crop.naturalWidth,
                crop.naturalHeight,
                crop.scale,
                crop.offsetX,
                crop.offsetY
              );
            return `<figure class="media-slot" data-slot-id="${escapeHtml(slot.id)}" ${mmAttr} style="left:${slot.x}mm;top:${slot.y}mm;width:${slot.w}mm;height:${slot.h}mm;${radiusStyle}">
            <img src="${escapeHtml(src)}" alt="${escapeHtml(slot.id)}" style="left:${p.left.toFixed(3)}mm;top:${p.top.toFixed(3)}mm;width:${p.width.toFixed(3)}mm;height:${p.height.toFixed(3)}mm;opacity:${crop.opacity ?? 1};" />
          </figure>`;
            }
            return `<figure class="media-slot" data-slot-id="${escapeHtml(slot.id)}" ${mmAttr} style="left:${slot.x}mm;top:${slot.y}mm;width:${slot.w}mm;height:${slot.h}mm;${radiusStyle}">
            <img src="${escapeHtml(src)}" alt="${escapeHtml(slot.id)}" style="inset:0;width:100%;height:100%;object-fit:cover;" />
          </figure>`;
          }

          const guideClasses = [
            'media-slot',
            'media-slot--empty',
            showGuides ? 'is-guided' : '',
            isSpanLeft ? 'is-span-left' : '',
            isSpanRight ? 'is-span-right' : '',
          ]
            .filter(Boolean)
            .join(' ');
          const labelHtml =
            showGuides && !isSpanLeft
              ? `<span>${escapeHtml(slot.id)} · ${escapeHtml(slot.role)}</span>`
              : '';
          return `<figure class="${guideClasses}" data-slot-id="${escapeHtml(slot.id)}" ${mmAttr} style="left:${slot.x}mm;top:${slot.y}mm;width:${slot.w}mm;height:${slot.h}mm;${radiusStyle}">${labelHtml}</figure>`;
        })
        .join('\n          ');

      const captionsHtml = ['p-02-story-l', 'p-02-story-r'].includes(page.id)
        ? geo.imageSlots.map((slot) => {
            const caption = slot.caption.trim();
            return caption ? `<div class="image-caption" style="left:${slot.x}mm;top:${slot.y + slot.h + 1}mm;width:${slot.w}mm;">${escapeHtml(caption)}</div>` : '';
          }).join('\n          ')
        : '';

      const textsHtml = geo.textFrames
        .map((tf) => {
          const raw = page.content[tf.field] ?? '';
          if (!raw.trim()) return '';
          const mmAttr = `data-mm="${tf.x},${tf.y},${tf.w},${tf.h}"`;
          const textColor = resolveTextColor(tf.color, lightInk);
          const languageSizes = tf.field === 'body' || tf.field === 'secondary'
            ? { cjk: 10, latin: 8.5 }
            : undefined;
          const frameFontSize = languageSizes ? 10 : tf.fontSizePt;
          const frameHasFixedHeight = !tf.singleLine || Boolean(tf.fixedHeight) ||
            Boolean(page.customTextFrames?.some((frame) => frame.id === tf.id)) ||
            typeof page.textFrameGeometryOverrides?.[tf.id]?.h === 'number';
          // Convert double quotes inside CSS font-family to single quotes so style="..." never breaks!
          const fontFamily = escapeHtml(
            buildFontStackForField(effectiveFonts, tf.field).replace(/"/g, "'")
          );
          const defaultZ = tf.singleLine && tf.rotateDeg ? 14 : 15;
          const extras = [
            `font-family:${fontFamily};`,
            tf.letterSpacing ? `letter-spacing:${tf.letterSpacing};` : '',
            tf.align === 'justify' ? 'text-align-last:left;' : '',
            tf.hyphenate ? 'hyphens:auto;-webkit-hyphens:auto;' : '',
            tf.allowOverflow ? 'overflow:visible;' : '',
            tf.paddingTopMm ? `padding-top:${tf.paddingTopMm}mm;` : '',
            tf.singleLine
              ? 'white-space:nowrap;'
              : !tf.paragraphGapMm
                ? 'white-space:pre-wrap;'
                : 'white-space:normal;',
            frameHasFixedHeight || tf.rotateDeg ? `height:${tf.h}mm;` : 'height:auto;',
            tf.verticalRl ? 'writing-mode:vertical-rl;text-orientation:upright;' : '',
            `z-index:${tf.zIndex ?? defaultZ};`,
            tf.rotateDeg
              ? `transform-origin:left top;transform:rotate(${tf.rotateDeg}deg);`
              : '',
          ].join('');
          const langAttr = tf.hyphenate ? ' lang="en"' : '';
          const inner =
            tf.paragraphGapMm && !tf.singleLine
              ? raw
                  .split(/\n+/)
                  .map(
                    (p, idx, arr) =>
                      `<p style="margin-top:0;margin-bottom:${
                        idx < arr.length - 1 ? `${tf.paragraphGapMm}mm` : '0'
                      };">${formatRichTextForHtmlExport(p, languageSizes)}</p>`
                  )
                  .join('')
              : formatRichTextForHtmlExport(raw, languageSizes);
          return `<div class="text-block"${langAttr} data-field="${tf.field}" ${mmAttr} style="left:${tf.x}mm;top:${tf.y}mm;width:${tf.w}mm;font-size:${frameFontSize}pt;font-weight:${tf.fontWeight};line-height:${tf.lineHeight};text-align:${tf.align};color:${textColor};${extras}">${inner}</div>`;
        })
        .filter(Boolean)
        .join('\n          ');

      return `        <div class="page-frame">
          <article class="portfolio-page" data-page-index="${pageIdx + 1}" data-page-code="${escapeHtml(page.code)}" data-chapter="${escapeHtml(folder)}" data-template="${escapeHtml(page.templateId)}" aria-label="${escapeHtml(page.label)}" style="background:${bgColor};">
          ${bgImageHtml}
          ${rulesHtml}
          ${imagesHtml}
          ${captionsHtml}
          ${textsHtml}
          </article>
        </div>`;
    });

  const chapterGroupsHtml = state.chapters
    .filter((c) => c.selected)
    .map((chapter) => {
      const items = pages
        .map((p, idx) => ({ p, html: pagesHtml[idx] }))
        .filter(({ p }) => p.chapterId === chapter.id)
        .map(({ html }) => html);
      if (items.length === 0) return '';
      return `    <section class="portfolio-chapter-group" data-chapter="${escapeHtml(chapter.folderName)}">\n${items.join('\n\n')}\n    </section>`;
    })
    .filter(Boolean)
    .join('\n\n');

  const googleFontsHref = buildGoogleFontsStylesheetUrl(pages, state.settings.fonts);

  const initialMode = options.initialSpreadMode === 'spread' ? 'spread' : 'single';
  const clampedZoom = Math.max(0.4, Math.min(1.25, options.initialZoom ?? 0.65));
  const initialScale = initialMode === 'spread' ? clampedZoom : Math.min(1, Math.max(0.65, clampedZoom));

  const toolbarHtml = options.includeToolbar
    ? `
  <aside class="export-toolbar" aria-label="导出与预览控制">
    <span class="toolbar-title">A4 Portfolio HTML</span>
    <div class="toolbar-actions">
      <button type="button" id="btn-layout" data-mode="${initialMode}">${initialMode === 'spread' ? '切换单页视图' : '切换跨页视图'}</button>
      <button type="button" id="btn-zoom-out" aria-label="缩小画布">－</button>
      <span id="zoom-readout" class="toolbar-zoom">${Math.round(initialScale * 100)}%</span>
      <button type="button" id="btn-zoom-in" aria-label="放大画布">＋</button>
      <button type="button" id="btn-print" class="toolbar-primary">打印 / 导出 PDF</button>
    </div>
  </aside>`
    : '';

  const scriptHtml = options.includeToolbar
    ? `
  <script>
    (function () {
      var root = document.documentElement;
      var stage = document.querySelector('.portfolio-stage');
      var layoutBtn = document.getElementById('btn-layout');
      var zoomOutBtn = document.getElementById('btn-zoom-out');
      var zoomInBtn = document.getElementById('btn-zoom-in');
      var zoomReadout = document.getElementById('zoom-readout');
      var printBtn = document.getElementById('btn-print');
      var currentScale = ${initialScale.toFixed(2)};

      function applyScale(next) {
        currentScale = Math.max(0.35, Math.min(1.25, Number(next.toFixed(2))));
        root.style.setProperty('--view-scale', String(currentScale));
        if (zoomReadout) zoomReadout.textContent = Math.round(currentScale * 100) + '%';
      }

      if (layoutBtn && stage) {
        layoutBtn.addEventListener('click', function () {
          var isSpread = !stage.classList.contains('is-spread');
          stage.classList.toggle('is-spread', isSpread);
          layoutBtn.setAttribute('data-mode', isSpread ? 'spread' : 'single');
          layoutBtn.textContent = isSpread ? '切换单页视图' : '切换跨页视图';
        });
      }

      if (zoomOutBtn) {
        zoomOutBtn.addEventListener('click', function () { applyScale(currentScale - 0.1); });
      }
      if (zoomInBtn) {
        zoomInBtn.addEventListener('click', function () { applyScale(currentScale + 0.1); });
      }
      if (printBtn) {
        printBtn.addEventListener('click', function () { window.print(); });
      }
    })();
  </script>`
    : '';

  const printGuideCss = printGuides
    ? ''
    : `
      .media-slot--empty {
        border: none !important;
        background: transparent !important;
      }
      .media-slot--empty span { display: none !important; }`;

  return `<!doctype html>
<html lang="zh-CN" style="--view-scale:${initialScale.toFixed(2)};">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>A4 作品集 HTML 交付稿</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="${googleFontsHref}" rel="stylesheet" />
  <style>
    :root {
      --page-w: ${A4_WIDTH_MM}mm;
      --page-h: ${A4_HEIGHT_MM}mm;
      --desk-bg: #efefec;
      --paper-bg: #ffffff;
      --ink: #18181b;
      --ink-muted: #52525b;
      --rule: #d4d4d0;
      --accent: #1d4ed8;
      --font-sans: "Manrope", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif;
    }
    @page { size: A4 portrait; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: var(--desk-bg);
      color: var(--ink);
      font-family: var(--font-sans);
      min-height: 100vh;
      padding: ${options.includeToolbar ? '68px' : '28px'} 24px 48px;
      -webkit-font-smoothing: antialiased;
    }
    .export-toolbar {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      z-index: 100;
      height: 50px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 0 20px;
      background: rgba(255, 255, 255, 0.95);
      border-bottom: 1px solid #e2e2de;
      font-size: 12px;
    }
    .toolbar-title {
      font-weight: 600;
      color: var(--ink);
      white-space: nowrap;
    }
    .toolbar-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .toolbar-zoom {
      min-width: 42px;
      text-align: center;
      font-family: ui-monospace, monospace;
      font-size: 11px;
      color: var(--ink);
      font-variant-numeric: tabular-nums;
    }
    .toolbar-actions button {
      border: 1px solid #d4d4d0;
      background: #fff;
      color: var(--ink);
      font-family: inherit;
      font-size: 12px;
      font-weight: 500;
      padding: 6px 11px;
      border-radius: 5px;
      cursor: pointer;
      white-space: nowrap;
    }
    .toolbar-actions button:hover { border-color: #a1a1aa; }
    .toolbar-actions button.toolbar-primary {
      background: var(--ink);
      border-color: var(--ink);
      color: #fff;
    }
    .portfolio-stage {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 36px;
      width: 100%;
      overflow-x: auto;
    }
    .portfolio-chapter-group {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 36px;
      margin: 0 auto;
    }
    .portfolio-stage.is-spread .portfolio-chapter-group {
      display: grid;
      grid-template-columns: repeat(2, calc(var(--page-w) * var(--view-scale)));
      width: fit-content;
      margin: 0 auto;
      column-gap: 2px;
      row-gap: 36px;
    }
    .page-frame {
      position: relative;
      width: calc(var(--page-w) * var(--view-scale));
      height: calc(var(--page-h) * var(--view-scale));
      flex-shrink: 0;
    }
    .portfolio-page {
      position: relative;
      width: var(--page-w);
      height: var(--page-h);
      background: var(--paper-bg);
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06), 0 10px 28px rgba(0, 0, 0, 0.07);
      overflow: hidden;
      transform: scale(var(--view-scale));
      transform-origin: top left;
    }
    .page-bg-img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: 0;
    }
    .rule {
      position: absolute;
      background: var(--rule);
      z-index: 5;
    }
    .media-slot {
      position: absolute;
      overflow: hidden;
      background: #f4f4f2;
      z-index: 10;
    }
    .image-caption { position: absolute; z-index: 15; font-size: 8pt; line-height: 1.2; text-align: right; color: #3f3f46; white-space: nowrap; overflow: hidden; }
    .media-slot img {
      position: absolute;
      max-width: none;
      max-height: none;
      display: block;
    }
    .media-slot--empty {
      display: flex;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 2mm;
      font-family: ui-monospace, monospace;
      font-size: 8.5pt;
      color: #71717a;
    }
    .media-slot--empty.is-guided {
      border: 0.3mm dashed #bdbdb7;
    }
    .media-slot--empty.is-guided.is-span-left {
      border-right: none;
    }
    .media-slot--empty.is-guided.is-span-right {
      border-left: none;
    }
    .text-block {
      position: absolute;
      white-space: normal;
      overflow-wrap: break-word;
      overflow: hidden;
      z-index: 15;
    }
    @media print {
      body {
        background: #fff !important;
        padding: 0 !important;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .export-toolbar { display: none !important; }
      .portfolio-stage,
      .portfolio-stage.is-spread,
      .portfolio-chapter-group,
      .portfolio-stage.is-spread .portfolio-chapter-group {
        display: block !important;
        width: auto !important;
        gap: 0 !important;
        overflow: visible !important;
      }
      .page-frame {
        width: var(--page-w) !important;
        height: var(--page-h) !important;
        break-after: page;
        page-break-after: always;
      }
      .portfolio-chapter-group:last-child .page-frame:last-child {
        break-after: auto;
        page-break-after: auto;
      }
      .portfolio-page {
        transform: none !important;
        box-shadow: none !important;
      }${printGuideCss}
    }
  </style>
</head>
<body>${toolbarHtml}
  <main class="portfolio-stage${initialMode === 'spread' ? ' is-spread' : ''}">
${chapterGroupsHtml}
  </main>${scriptHtml}
</body>
</html>
`;
}
