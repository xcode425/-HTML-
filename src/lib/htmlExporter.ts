import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  PortfolioDocumentState,
  TextFieldKey,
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

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getMotionRole(field: TextFieldKey): string {
  switch (field) {
    case 'displayNum':
      return 'display-num';
    case 'displayLine1':
    case 'displayLine2':
    case 'displayLine3':
      return 'display-vertical';
    case 'runningLeft':
    case 'runningRight':
    case 'creditLabel':
    case 'creditValue':
      return 'running-meta';
    case 'title':
      return 'heading';
    case 'body':
      return 'copy-primary';
    case 'secondary':
      return 'copy-secondary';
    case 'toc':
      return 'index-list';
    default:
      return 'meta';
  }
}

export interface HtmlExportOptions {
  /** Embed uploaded images directly as data URLs (portable single file) */
  embedDataUrls: boolean;
  /** Include subtle non-printing viewer toolbar (PDF print / single vs spread / motion preview) */
  includeToolbar?: boolean;
  /** Include semantic data-motion-role attributes and opt-in reveal CSS/JS for web motion handoff */
  includeMotionHooks?: boolean;
  /** Initial view layout inside exported HTML */
  initialSpreadMode?: 'single' | 'spread';
}

/**
 * Generates a standalone, semantic, motion-handoff-ready HTML portfolio document
 * for the selected chapters, preserving exact A4 mm geometry, print pagination,
 * rotated display typography, optical alignment, and image crops.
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
          includeMotionHooks: true,
          initialSpreadMode: state.settings.spreadMode,
        }
      : {
          includeToolbar: true,
          includeMotionHooks: true,
          initialSpreadMode: state.settings.spreadMode,
          ...embedDataUrlsOrOptions,
        };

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
          const w = Math.max(0.25, r.x2 - r.x1);
          const h = r.thicknessMm ?? 0.25;
          const bg = resolveRuleColor(r.color, lightInk);
          const motionAttr = options.includeMotionHooks ? ' data-motion-role="rule"' : '';
          return `<div class="rule"${motionAttr} data-mm="${r.x1},${r.y1},${w},${h}" style="left:${r.x1}mm;top:${r.y1}mm;width:${w}mm;height:${h}mm;background:${bg};"></div>`;
        })
        .join('\n        ');

      const imagesHtml = geo.imageSlots
        .map((slot) => {
          const crop = state.crops[slot.id];
          const extMatch = crop?.fileName?.match(/\.[^/.]+$/);
          const ext = extMatch ? extMatch[0] : '.jpg';
          const src =
            options.embedDataUrls && images[slot.id]
              ? images[slot.id]
              : `${basePath}/${folder}/${slot.id}${ext}`;
          const motionAttr = options.includeMotionHooks ? ' data-motion-role="media"' : '';
          const mmAttr = `data-mm="${slot.x},${slot.y},${slot.w},${slot.h}"`;

          const radiusStyle = slot.circular ? 'border-radius:50%;' : '';
          if (crop && (options.embedDataUrls ? images[slot.id] : true)) {
            const p = computeSlotImagePlacementMm(
              slot,
              crop.naturalWidth,
              crop.naturalHeight,
              crop.scale,
              crop.offsetX,
              crop.offsetY
            );
            return `<figure class="media-slot"${motionAttr} data-slot-id="${escapeHtml(slot.id)}" ${mmAttr} style="left:${slot.x}mm;top:${slot.y}mm;width:${slot.w}mm;height:${slot.h}mm;${radiusStyle}">
          <img src="${escapeHtml(src)}" alt="${escapeHtml(slot.id)}" style="left:${p.left.toFixed(3)}mm;top:${p.top.toFixed(3)}mm;width:${p.width.toFixed(3)}mm;height:${p.height.toFixed(3)}mm;" />
        </figure>`;
          }

          return `<figure class="media-slot media-slot--empty"${motionAttr} data-slot-id="${escapeHtml(slot.id)}" ${mmAttr} style="left:${slot.x}mm;top:${slot.y}mm;width:${slot.w}mm;height:${slot.h}mm;${radiusStyle}">
          <span>${escapeHtml(slot.id)} · ${escapeHtml(slot.role)}</span>
        </figure>`;
        })
        .join('\n        ');

      const textsHtml = geo.textFrames
        .map((tf) => {
          const raw = page.content[tf.field] ?? '';
          if (!raw.trim()) return '';
          const motionAttr = options.includeMotionHooks
            ? ` data-motion-role="${getMotionRole(tf.field)}"`
            : '';
          const mmAttr = `data-mm="${tf.x},${tf.y},${tf.w},${tf.h}"`;
          const textColor = resolveTextColor(tf.color, lightInk);
          const fontFamily = buildFontStackForField(effectiveFonts, tf.field);
          const extras = [
            `font-family:${fontFamily};`,
            tf.letterSpacing ? `letter-spacing:${tf.letterSpacing};` : '',
            tf.align === 'justify' ? 'text-align-last:left;' : '',
            tf.hyphenate ? 'hyphens:auto;-webkit-hyphens:auto;' : '',
            tf.allowOverflow ? 'overflow:visible;' : '',
            tf.singleLine ? 'white-space:nowrap;' : '',
            tf.singleLine && !tf.rotateDeg ? 'height:auto;' : `height:${tf.h}mm;`,
            tf.verticalRl ? 'writing-mode:vertical-rl;text-orientation:upright;' : '',
            tf.zIndex !== undefined ? `z-index:${tf.zIndex};` : '',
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
                      };">${escapeHtml(p)}</p>`
                  )
                  .join('')
              : escapeHtml(raw);
          return `<div class="text-block"${langAttr}${motionAttr} data-field="${tf.field}" ${mmAttr} style="left:${tf.x}mm;top:${tf.y}mm;width:${tf.w}mm;font-size:${tf.fontSizePt}pt;font-weight:${tf.fontWeight};line-height:${tf.lineHeight};text-align:${tf.align};color:${textColor};${extras}">${inner}</div>`;
        })
        .filter(Boolean)
        .join('\n        ');

      return `      <article class="portfolio-page" data-page-index="${pageIdx + 1}" data-page-code="${escapeHtml(page.code)}" data-chapter="${escapeHtml(folder)}" data-template="${escapeHtml(page.templateId)}" aria-label="${escapeHtml(page.label)}" style="background:${bgColor};">
        ${bgImageHtml}
        ${rulesHtml}
        ${imagesHtml}
        ${textsHtml}
      </article>`;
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
  const toolbarHtml = options.includeToolbar
    ? `
  <aside class="export-toolbar" aria-label="导出与预览控制">
    <span class="toolbar-title">A4 Portfolio HTML</span>
    <div class="toolbar-actions">
      <button type="button" id="btn-layout" data-mode="${initialMode}">切换单页/跨页</button>
      ${
        options.includeMotionHooks
          ? '<button type="button" id="btn-motion">预览基础动效</button>'
          : ''
      }
      <button type="button" id="btn-print" class="toolbar-primary">打印 / 导出 PDF</button>
    </div>
  </aside>`
    : '';

  const motionCss = options.includeMotionHooks
    ? `
    /* Motion handoff hooks: swap curves or bind GSAP / Framer Motion to [data-motion-role] */
    body.motion-enabled [data-motion-role] {
      opacity: 0;
      transition: opacity var(--motion-duration) var(--motion-ease), transform var(--motion-duration) var(--motion-ease);
    }
    body.motion-enabled [data-motion-role="heading"],
    body.motion-enabled [data-motion-role="copy-primary"],
    body.motion-enabled [data-motion-role="copy-secondary"],
    body.motion-enabled [data-motion-role="media"] {
      transform: translate3d(0, 12px, 0);
    }
    body.motion-enabled [data-motion-role="display-num"] {
      transform: translate3d(0, 18px, 0) scale(0.98);
    }
    body.motion-enabled [data-motion-role="rule"] {
      transform: scaleX(0);
      transform-origin: left center;
    }
    body.motion-enabled .portfolio-page.is-visible [data-motion-role] {
      opacity: 1;
      transform: none;
    }
    body.motion-enabled .portfolio-page.is-visible [data-motion-role="running-meta"] { transition-delay: 40ms; }
    body.motion-enabled .portfolio-page.is-visible [data-motion-role="heading"] { transition-delay: 90ms; }
    body.motion-enabled .portfolio-page.is-visible [data-motion-role="copy-primary"] { transition-delay: 140ms; }
    body.motion-enabled .portfolio-page.is-visible [data-motion-role="copy-secondary"] { transition-delay: 200ms; }
    body.motion-enabled .portfolio-page.is-visible [data-motion-role="media"] { transition-delay: 120ms; }
    body.motion-enabled .portfolio-page.is-visible [data-motion-role="display-vertical"] { transition-delay: 100ms; }
    body.motion-enabled .portfolio-page.is-visible [data-motion-role="display-num"] { transition-delay: 160ms; }
    @media (prefers-reduced-motion: reduce) {
      body.motion-enabled [data-motion-role] {
        opacity: 1 !important;
        transform: none !important;
        transition: none !important;
      }
    }`
    : '';

  const scriptHtml =
    options.includeToolbar || options.includeMotionHooks
      ? `
  <script>
    (function () {
      var body = document.body;
      var stage = document.querySelector('.portfolio-stage');
      var layoutBtn = document.getElementById('btn-layout');
      var motionBtn = document.getElementById('btn-motion');
      var printBtn = document.getElementById('btn-print');

      if (layoutBtn && stage) {
        layoutBtn.addEventListener('click', function () {
          var next = stage.classList.contains('is-spread') ? 'single' : 'spread';
          stage.classList.toggle('is-spread', next === 'spread');
          layoutBtn.setAttribute('data-mode', next);
        });
      }

      if (printBtn) {
        printBtn.addEventListener('click', function () {
          body.classList.remove('motion-enabled');
          window.print();
        });
      }

      var pages = Array.prototype.slice.call(document.querySelectorAll('.portfolio-page'));
      var observer = null;

      function observePages() {
        if (observer) observer.disconnect();
        pages.forEach(function (el) { el.classList.remove('is-visible'); });
        if (!('IntersectionObserver' in window)) {
          pages.forEach(function (el) { el.classList.add('is-visible'); });
          return;
        }
        observer = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-visible');
            }
          });
        }, { threshold: 0.15 });
        pages.forEach(function (el) { observer.observe(el); });
      }

      if (motionBtn) {
        motionBtn.addEventListener('click', function () {
          var active = body.classList.toggle('motion-enabled');
          motionBtn.textContent = active ? '关闭动效预览' : '预览基础动效';
          if (active) {
            requestAnimationFrame(observePages);
          } else {
            pages.forEach(function (el) { el.classList.add('is-visible'); });
          }
        });
      }
    })();
  </script>`
      : '';

  return `<!doctype html>
<html lang="zh-CN">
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
      --motion-duration: 720ms;
      --motion-ease: cubic-bezier(0.16, 1, 0.3, 1);
      --font-sans: "Manrope", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif;
    }
    @page { size: A4 portrait; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: var(--desk-bg);
      color: var(--ink);
      font-family: var(--font-sans);
      min-height: 100vh;
      padding: ${options.includeToolbar ? '68px' : '28px'} 20px 48px;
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
      background: rgba(255, 255, 255, 0.94);
      backdrop-filter: blur(8px);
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
    .toolbar-actions button {
      border: 1px solid #d4d4d0;
      background: #fff;
      color: var(--ink);
      font-family: inherit;
      font-size: 12px;
      font-weight: 500;
      padding: 6px 12px;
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
      gap: 28px;
    }
    .portfolio-chapter-group {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 28px;
    }
    .portfolio-stage.is-spread .portfolio-chapter-group {
      display: grid;
      grid-template-columns: repeat(2, var(--page-w));
      justify-content: center;
      column-gap: 2px;
      row-gap: 28px;
    }
    .portfolio-page {
      position: relative;
      width: var(--page-w);
      height: var(--page-h);
      background: var(--paper-bg);
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06), 0 10px 28px rgba(0, 0, 0, 0.07);
      overflow: hidden;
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
      height: 0.25mm;
      background: var(--rule);
      z-index: 5;
    }
    .media-slot {
      position: absolute;
      overflow: hidden;
      background: #f4f4f2;
    }
    .media-slot img {
      position: absolute;
      max-width: none;
      max-height: none;
      display: block;
    }
    .media-slot--empty {
      border: 0.3mm dashed #bdbdb7;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: ui-monospace, monospace;
      font-size: 8.5pt;
      color: #71717a;
    }
    .text-block {
      position: absolute;
      white-space: pre-wrap;
      word-break: break-word;
      overflow: hidden;
    }${motionCss}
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
        gap: 0 !important;
      }
      .portfolio-page {
        box-shadow: none !important;
        break-after: page;
        page-break-after: always;
      }
      .portfolio-chapter-group:last-child .portfolio-page:last-child {
        break-after: auto;
        page-break-after: auto;
      }
      [data-motion-role] {
        opacity: 1 !important;
        transform: none !important;
      }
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
