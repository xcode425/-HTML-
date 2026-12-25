import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  CropState,
  PortfolioPage,
} from '../types/portfolio';
import { computeImagePlacementMm, resolvePageGeometry } from './templates';

const FONT_STACK =
  '"Manrope", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif';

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
  options: { dpi?: 150 | 300; showGuides?: boolean; quality?: number } = {}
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

  // Crisp pure white A4 paper background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const geo = resolvePageGeometry(page);

  // Structural hairline rules
  for (const r of geo.rules) {
    ctx.fillStyle = '#D4D4D0';
    ctx.fillRect(
      r.x1 * pxPerMm,
      r.y1 * pxPerMm,
      Math.max(0.25, r.x2 - r.x1) * pxPerMm,
      Math.max(1, 0.25 * pxPerMm)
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
        const placement = computeImagePlacementMm(
          slot.w,
          slot.h,
          crop.naturalWidth,
          crop.naturalHeight,
          crop.scale,
          crop.offsetX,
          crop.offsetY
        );
        ctx.save();
        ctx.beginPath();
        ctx.rect(sx, sy, sw, sh);
        ctx.clip();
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
        ctx.fillRect(sx, sy, sw, sh);
      }
    } else if (showGuides) {
      ctx.save();
      ctx.fillStyle = '#F4F4F2';
      ctx.fillRect(sx, sy, sw, sh);
      ctx.strokeStyle = '#BDBDB7';
      ctx.lineWidth = Math.max(1, 0.3 * pxPerMm);
      ctx.setLineDash([4 * pxPerMm * 0.6, 3 * pxPerMm * 0.6]);
      ctx.strokeRect(sx, sy, sw, sh);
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
    const raw = page.content[tf.field] ?? '';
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

    ctx.font = `${tf.fontWeight} ${fontSizePx}px ${FONT_STACK}`;
    applyLetterSpacing(ctx, tf.letterSpacing, fontSizePx);
    ctx.fillStyle = isEmpty ? '#A1A1AA' : tf.color;
    ctx.textBaseline = 'top';
    ctx.textAlign = tf.align;

    const frameW = tf.w * pxPerMm;
    const anchorX =
      tf.align === 'right' ? frameW : tf.align === 'center' ? frameW / 2 : 0;

    if (tf.singleLine) {
      ctx.fillText(text, anchorX, halfLeadingPx);
    } else {
      const paragraphs = text.split(/\n+/);
      const gapPx = (tf.paragraphGapMm ?? 0) * pxPerMm;
      let cursorY = halfLeadingPx;

      for (let pi = 0; pi < paragraphs.length; pi += 1) {
        const lines = wrapTextParagraph(ctx, paragraphs[pi], frameW);
        for (const line of lines) {
          ctx.fillText(line, anchorX, cursorY);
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
