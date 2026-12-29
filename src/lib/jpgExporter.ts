import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  CropState,
  FontSettings,
  PortfolioPage,
} from '../types/portfolio';
import { computeSlotImagePlacementMm, resolvePageGeometry } from './templates';
import {
  buildFontStackForField,
  getPageBackgroundColor,
  getPageBackgroundImageKey,
  resolveEffectiveFonts,
  resolveInkIsLight,
  resolveRuleColor,
  resolveTextColor,
} from './appearance';
import { stripRichTags } from './richText';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

function isCjkChar(ch: string): boolean {
  return /[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/.test(ch);
}

/**
 * Wraps mixed Chinese + English text accurately on Canvas 2D:
 * CJK characters wrap naturally per character; Latin words keep whole words together.
 */
function wrapTextParagraph(
  ctx: CanvasRenderingContext2D,
  paragraph: string,
  maxWidth: number
): string[] {
  if (!paragraph) return [''];
  const tokens: string[] = [];
  let buf = '';
  for (const ch of paragraph) {
    if (isCjkChar(ch)) {
      if (buf) {
        tokens.push(buf);
        buf = '';
      }
      tokens.push(ch);
    } else if (ch === ' ') {
      if (buf) {
        tokens.push(buf);
        buf = '';
      }
      tokens.push(' ');
    } else {
      buf += ch;
    }
  }
  if (buf) tokens.push(buf);

  const lines: string[] = [];
  let current = '';
  for (const tok of tokens) {
    if (!current && tok === ' ') continue;
    const candidate = current + tok;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current.trimEnd());
      current = tok === ' ' ? '' : tok;
    }
  }
  if (current) lines.push(current.trimEnd());
  return lines;
}

function drawJustifiedLine(
  ctx: CanvasRenderingContext2D,
  line: string,
  maxWidth: number,
  y: number
) {
  const words = line.trim().split(/\s+/);
  if (words.length <= 1) {
    ctx.fillText(line, 0, y);
    return;
  }
  const wordWidths = words.map((w) => ctx.measureText(w).width);
  const totalWordsWidth = wordWidths.reduce((sum, w) => sum + w, 0);
  const spaceWidth = (maxWidth - totalWordsWidth) / (words.length - 1);
  if (spaceWidth <= 0) {
    ctx.fillText(line, 0, y);
    return;
  }
  let x = 0;
  for (let i = 0; i < words.length; i += 1) {
    ctx.fillText(words[i], x, y);
    x += wordWidths[i] + spaceWidth;
  }
}

function applyLetterSpacing(ctx: CanvasRenderingContext2D, letterSpacing: string | undefined, fontSizePx: number) {
  const ctxAny = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if (typeof ctxAny.letterSpacing !== 'string') return;
  if (!letterSpacing) {
    ctxAny.letterSpacing = '0px';
    return;
  }
  const emMatch = letterSpacing.match(/^(-?[\d.]+)em$/);
  if (emMatch) {
    ctxAny.letterSpacing = `${parseFloat(emMatch[1]) * fontSizePx}px`;
    return;
  }
  ctxAny.letterSpacing = letterSpacing;
}

export async function renderPageToJpgBlob(
  page: PortfolioPage,
  images: Record<string, string>,
  crops: Record<string, CropState>,
  options: {
    dpi?: 150 | 300;
    showGuides?: boolean;
    quality?: number;
    globalFonts?: FontSettings;
  } = {}
): Promise<Blob> {
  const dpi = options.dpi ?? 150;
  const quality = options.quality ?? 0.94;
  const showGuides = options.showGuides ?? false;
  const pxPerMm = dpi / 25.4;
  const pxPerPt = dpi / 72;

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(A4_WIDTH_MM * pxPerMm);
  canvas.height = Math.round(A4_HEIGHT_MM * pxPerMm);

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  const bgColor = getPageBackgroundColor(page);
  const bgImageSrc = images[getPageBackgroundImageKey(page.id)];
  const lightInk = resolveInkIsLight(page);
  const effectiveFonts = resolveEffectiveFonts(page, options.globalFonts);

  // Page background color
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Optional background image (cover or contain with opacity)
  if (bgImageSrc) {
    try {
      const bgImg = await loadImage(bgImageSrc);
      const fit = page.background?.imageFit ?? 'cover';
      const opacity = page.background?.imageOpacity ?? 1;
      const cw = canvas.width;
      const ch = canvas.height;
      const imgRatio = bgImg.naturalWidth / Math.max(1, bgImg.naturalHeight);
      const pageRatio = cw / ch;
      let dw = cw;
      let dh = ch;
      if (fit === 'cover') {
        if (imgRatio > pageRatio) {
          dh = ch;
          dw = ch * imgRatio;
        } else {
          dw = cw;
          dh = cw / imgRatio;
        }
      } else {
        if (imgRatio > pageRatio) {
          dw = cw;
          dh = cw / imgRatio;
        } else {
          dh = ch;
          dw = ch * imgRatio;
        }
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0.05, Math.min(1, opacity));
      ctx.drawImage(bgImg, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
      ctx.restore();
    } catch {
      // Ignore invalid background image gracefully
    }
  }

  const geo = resolvePageGeometry(page);

  // Structural hairline rules
  for (const r of geo.rules) {
    const isVertical = Math.abs(r.x2 - r.x1) < Math.abs(r.y2 - r.y1);
    const thickness = r.thicknessMm ?? 0.25;
    const x = Math.min(r.x1, r.x2);
    const y = Math.min(r.y1, r.y2);
    const w = isVertical ? thickness : Math.max(thickness, Math.abs(r.x2 - r.x1));
    const h = isVertical ? Math.max(thickness, Math.abs(r.y2 - r.y1)) : thickness;
    ctx.fillStyle = resolveRuleColor(r.color, lightInk);
    ctx.fillRect(
      x * pxPerMm,
      y * pxPerMm,
      Math.max(1, w * pxPerMm),
      Math.max(1, h * pxPerMm)
    );
  }

  // Image frames with exact crop coordinates
  for (const slot of geo.imageSlots) {
    const sx = slot.x * pxPerMm;
    const sy = slot.y * pxPerMm;
    const sw = slot.w * pxPerMm;
    const sh = slot.h * pxPerMm;
    const src = images[slot.id];
    const crop = crops[slot.id];

    if (src && crop) {
      try {
        const img = await loadImage(src);
        const placement = computeSlotImagePlacementMm(
          slot,
          crop.naturalWidth,
          crop.naturalHeight,
          crop.scale,
          crop.offsetX,
          crop.offsetY
        );
        ctx.save();
        ctx.beginPath();
        if (slot.circular) {
          ctx.arc(sx + sw / 2, sy + sh / 2, Math.min(sw, sh) / 2, 0, Math.PI * 2);
        } else {
          ctx.rect(sx, sy, sw, sh);
        }
        ctx.clip();
        ctx.globalAlpha = crop.opacity ?? 1;
        ctx.drawImage(
          img,
          (slot.x + placement.left) * pxPerMm,
          (slot.y + placement.top) * pxPerMm,
          placement.width * pxPerMm,
          placement.height * pxPerMm
        );
        ctx.restore();
      } catch {
        // Fallback placeholder if image fails to decode
        ctx.fillStyle = '#F4F4F2';
        ctx.beginPath();
        if (slot.circular) {
          ctx.arc(sx + sw / 2, sy + sh / 2, Math.min(sw, sh) / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(sx, sy, sw, sh);
        }
      }
    } else if (showGuides) {
      ctx.save();
      ctx.fillStyle = '#F4F4F2';
      ctx.strokeStyle = '#BDBDB7';
      ctx.lineWidth = Math.max(1, 0.3 * pxPerMm);
      ctx.setLineDash([4 * pxPerMm * 0.6, 3 * pxPerMm * 0.6]);
      if (slot.circular) {
        ctx.beginPath();
        ctx.arc(sx + sw / 2, sy + sh / 2, Math.min(sw, sh) / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillRect(sx, sy, sw, sh);
        ctx.strokeRect(sx, sy, sw, sh);
      }
      ctx.setLineDash([]);
      ctx.fillStyle = '#52525B';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `500 ${9 * pxPerPt}px ui-monospace, monospace`;
      ctx.fillText(`${slot.id} · ${slot.role}`, sx + sw / 2, sy + sh / 2);
      ctx.restore();
    }
  }

  // Text frames (including rotated -90deg display headlines & paragraph gaps)
  for (const tf of geo.textFrames) {
    const raw = stripRichTags(page.content[tf.field] ?? '');
    const isEmpty = raw.trim().length === 0;
    if (isEmpty && !showGuides) continue;

    const text = isEmpty ? tf.hint : raw;
    const fontSizePx = tf.fontSizePt * pxPerPt;
    const lineHeightPx = fontSizePx * tf.lineHeight;
    const halfLeadingPx = (lineHeightPx - fontSizePx) / 2;

    ctx.save();
    ctx.translate(tf.x * pxPerMm, tf.y * pxPerMm);
    if (tf.rotateDeg) {
      ctx.rotate((tf.rotateDeg * Math.PI) / 180);
    }

    const fontStack = buildFontStackForField(effectiveFonts, tf.field);
    ctx.font = `${tf.fontWeight} ${fontSizePx}px ${fontStack}`;
    applyLetterSpacing(ctx, tf.letterSpacing, fontSizePx);
    ctx.fillStyle = isEmpty ? '#A1A1AA' : resolveTextColor(tf.color, lightInk);
    ctx.textBaseline = 'top';
    ctx.textAlign = tf.align === 'justify' ? 'left' : tf.align;

    const frameW = tf.w * pxPerMm;
    const anchorX =
      tf.align === 'right' ? frameW : tf.align === 'center' ? frameW / 2 : 0;

    if (tf.verticalRl) {
      const cols = text.split(/\n+/);
      const frameW = tf.w * pxPerMm;
      const colStep = fontSizePx * tf.lineHeight;
      const charStep = fontSizePx * 1.12;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      cols.forEach((col, colIdx) => {
        const cx = frameW - fontSizePx * 0.55 - colIdx * colStep;
        let cy = 0;
        for (const ch of col) {
          ctx.fillText(ch, cx, cy);
          cy += charStep;
        }
      });
    } else if (tf.singleLine) {
      ctx.fillText(text, anchorX, halfLeadingPx);
    } else {
      const paragraphs = tf.paragraphGapMm ? text.split(/\n+/) : text.split('\n');
      const gapPx = (tf.paragraphGapMm ?? 0) * pxPerMm;
      let cursorY = halfLeadingPx;

      for (let pi = 0; pi < paragraphs.length; pi += 1) {
        const para = paragraphs[pi];
        if (!para.length) {
          cursorY += lineHeightPx;
          continue;
        }
        const lines = wrapTextParagraph(ctx, para, frameW);
        for (let li = 0; li < lines.length; li += 1) {
          const isLastLine = li === lines.length - 1;
          if (tf.align === 'justify' && !isLastLine) {
            drawJustifiedLine(ctx, lines[li], frameW, cursorY);
          } else {
            ctx.fillText(lines[li], anchorX, cursorY);
          }
          cursorY += lineHeightPx;
        }
        if (pi < paragraphs.length - 1) {
          cursorY += gapPx;
        }
      }
    }

    ctx.restore();
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('JPG 导出失败'));
      },
      'image/jpeg',
      quality
    );
  });
}

export async function downloadBlob(blob: Blob, filename: string): Promise<void> {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function sanitizeFilename(name: string): string {
  return name.replace(/[\\/:*?"<>|\s]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'page';
}
