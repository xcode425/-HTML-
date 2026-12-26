import React from 'react';

export interface InlineStylePatch {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  fontSizePt?: number;
  color?: string;
  clear?: boolean;
}

export interface SelectionStyleState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  fontSizePt: number;
  color: string;
}

export interface TextOffsets {
  start: number;
  end: number;
}

const RICH_TAG_PATTERN = /<\/?(?:b|strong|i|em|u|span|br)\b[^>]*>/i;

const ALLOWED_WEIGHTS = new Set(['normal', 'bold', '400', '500', '600', '700', '800', '900']);
const ALLOWED_STYLES = new Set(['normal', 'italic']);
const ALLOWED_DECORATIONS = new Set(['none', 'underline']);

function escapeAttrText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapePlainText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function clampFontSizePt(val: number): number {
  if (!Number.isFinite(val)) return 10;
  return Math.min(240, Math.max(4, Math.round(val * 2) / 2));
}

function parseStyleDeclarations(styleAttr: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!styleAttr) return out;

  const parts = styleAttr.split(';');
  for (const rawPart of parts) {
    const idx = rawPart.indexOf(':');
    if (idx === -1) continue;
    const prop = rawPart.slice(0, idx).trim().toLowerCase();
    const val = rawPart.slice(idx + 1).trim().toLowerCase();

    if (prop === 'font-weight' && ALLOWED_WEIGHTS.has(val)) {
      out['font-weight'] = val === 'bold' ? '700' : val === 'normal' ? '400' : val;
    } else if (prop === 'font-style' && ALLOWED_STYLES.has(val)) {
      out['font-style'] = val;
    } else if (prop === 'text-decoration' || prop === 'text-decoration-line') {
      const clean = val.split(/\s+/)[0];
      if (ALLOWED_DECORATIONS.has(clean)) {
        out['text-decoration'] = clean;
      }
    } else if (prop === 'font-size') {
      const ptMatch = val.match(/^(\d+(?:\.\d+)?)pt$/);
      if (ptMatch) {
        out['font-size'] = `${clampFontSizePt(parseFloat(ptMatch[1]))}pt`;
      } else {
        const pxMatch = val.match(/^(\d+(?:\.\d+)?)px$/);
        if (pxMatch) {
          out['font-size'] = `${clampFontSizePt((parseFloat(pxMatch[1]) * 72) / 96)}pt`;
        }
      }
    } else if (prop === 'color' && /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(val)) {
      const short = val.length === 4 ? `#${val[1]}${val[1]}${val[2]}${val[2]}${val[3]}${val[3]}` : val;
      out.color = short.toUpperCase();
    }
  }
  return out;
}

function serializeStyleMap(map: Record<string, string>): string {
  const entries = Object.entries(map).filter(([, v]) => Boolean(v));
  if (entries.length === 0) return '';
  return entries.map(([k, v]) => `${k}:${v}`).join(';');
}

function styleMapToReactStyle(map: Record<string, string>): React.CSSProperties {
  const style: React.CSSProperties = {};
  if (map['font-weight']) {
    style.fontWeight = Number(map['font-weight']) || (map['font-weight'] as React.CSSProperties['fontWeight']);
  }
  if (map['font-style']) {
    style.fontStyle = map['font-style'] as React.CSSProperties['fontStyle'];
  }
  if (map['text-decoration']) {
    style.textDecoration = map['text-decoration'];
  }
  if (map['font-size']) {
    style.fontSize = map['font-size'];
  }
  if (map.color) {
    style.color = map.color;
  }
  return style;
}

export function hasRichMarkup(value: string): boolean {
  return RICH_TAG_PATTERN.test(value);
}

/**
 * Strip all allowlisted rich-text tags and return clean plain text for Canvas/InDesign exports.
 */
export function stripRichTags(value: string): string {
  if (!value) return '';
  if (!hasRichMarkup(value)) return value;
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${value}</div>`, 'text/html');
  const root = doc.body.firstChild as HTMLElement | null;
  if (!root) return value;

  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      parts.push(node.textContent ?? '');
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === 'br') {
      parts.push('\n');
      return;
    }
    for (const child of Array.from(el.childNodes)) {
      walk(child);
    }
  };
  walk(root);
  return parts.join('');
}

export interface RichTextStyleRun {
  start: number;
  end: number;
  fontSizePt?: number;
  color?: string;
}

export function extractRichTextStyleRuns(value: string): RichTextStyleRun[] {
  if (!value || !hasRichMarkup(value)) return [];
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${value}</div>`, 'text/html');
  const root = doc.body.firstChild as HTMLElement | null;
  if (!root) return [];
  const runs: RichTextStyleRun[] = [];
  let offset = 0;
  const visit = (node: Node, inherited: Pick<RichTextStyleRun, 'fontSizePt' | 'color'>) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const length = (node.textContent ?? '').length;
      if (length && (inherited.fontSizePt || inherited.color)) {
        runs.push({ start: offset, end: offset + length, ...inherited });
      }
      offset += length;
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === 'br') {
      offset += 1;
      return;
    }
    if (tag === 'script' || tag === 'style' || tag === 'iframe' || tag === 'object') return;
    const styles = tag === 'span' ? parseStyleDeclarations(el.getAttribute('style') ?? '') : {};
    const next = {
      fontSizePt: styles['font-size'] ? parseFloat(styles['font-size']) : inherited.fontSizePt,
      color: styles.color ?? inherited.color,
    };
    for (const child of Array.from(el.childNodes)) visit(child, next);
  };
  for (const child of Array.from(root.childNodes)) visit(child, {});
  return runs;
}

function serializeDomNode(node: Node, singleLine: boolean): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const raw = node.textContent ?? '';
    return escapePlainText(singleLine ? raw.replace(/\r?\n/g, ' ') : raw);
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === 'script' || tag === 'style' || tag === 'iframe' || tag === 'object') {
    return '';
  }

  if (tag === 'br') {
    return singleLine ? ' ' : '\n';
  }

  let inner = '';
  const children = Array.from(el.childNodes);
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (
      !singleLine &&
      child.nodeType === Node.ELEMENT_NODE &&
      ['div', 'p'].includes((child as HTMLElement).tagName.toLowerCase())
    ) {
      if (inner.length > 0 && !inner.endsWith('\n')) {
        inner += '\n';
      }
      const blockContent = serializeDomNode(child, singleLine);
      inner += blockContent;
    } else {
      inner += serializeDomNode(child, singleLine);
    }
  }

  if (!inner) return '';

  if (tag === 'b' || tag === 'strong') {
    return `<b>${inner}</b>`;
  }
  if (tag === 'i' || tag === 'em') {
    return `<i>${inner}</i>`;
  }
  if (tag === 'u') {
    return `<u>${inner}</u>`;
  }
  if (tag === 'span') {
    const styles = parseStyleDeclarations(el.getAttribute('style') ?? '');
    const css = serializeStyleMap(styles);
    if (!css) return inner;
    return `<span style="${escapeAttrText(css)}">${inner}</span>`;
  }

  return inner;
}

/**
 * Strictly sanitize HTML markup to our allowlist (b, i, u, span with safe CSS props, \n line breaks).
 */
export function sanitizeRichHtml(input: string, singleLine = false): string {
  if (!input) return '';
  if (!hasRichMarkup(input)) {
    const clean = singleLine ? input.replace(/\r?\n/g, ' ') : input;
    return clean;
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${input}</div>`, 'text/html');
  const root = doc.body.firstChild as HTMLElement | null;
  if (!root) return '';
  const out = serializeDomNode(root, singleLine);
  // Decode entities only if string has no tags so plain text fields stay plain text (e.g. "A & B")
  if (!hasRichMarkup(out)) {
    const tmp = doc.createElement('textarea');
    tmp.textContent = '';
    const dec = parser.parseFromString(`<span>${out}</span>`, 'text/html');
    return dec.body.textContent ?? '';
  }
  return out;
}

/**
 * Serialize a live contentEditable root element into strictly sanitized markup with \n newlines.
 */
export function serializeEditableElement(root: HTMLElement, singleLine = false): string {
  const raw = serializeDomNode(root, singleLine);
  // Drop a single trailing newline browsers often inject for empty <br> inside contentEditable
  const cleaned = singleLine ? raw.replace(/\r?\n/g, ' ') : raw;
  if (!hasRichMarkup(cleaned)) {
    const parser = new DOMParser();
    const dec = parser.parseFromString(`<span>${cleaned}</span>`, 'text/html');
    return dec.body.textContent ?? '';
  }
  return cleaned;
}

/**
 * Build a safe HTML fragment string for static HTML export (`htmlExporter.ts`).
 * Escapes all non-allowlisted content and converts `\n` to `<br>`.
 */
export interface LanguageFontSizes { cjk: number; latin: number }

const CJK_CHAR = /[\u2E80-\u2EFF\u2F00-\u2FDF\u3000-\u303F\u3040-\u30FF\u3100-\u312F\u3130-\u318F\u31A0-\u31BF\u31F0-\u31FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;

function applyLanguageSizes(root: HTMLElement, sizes: LanguageFontSizes): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let node = walker.nextNode();
  while (node) { if ((node.textContent ?? '').length) nodes.push(node as Text); node = walker.nextNode(); }
  for (const textNode of nodes) {
    let ancestor = textNode.parentElement;
    let hasExplicitSize = false;
    while (ancestor && ancestor !== root) {
      if (parseStyleDeclarations(ancestor.getAttribute('style') ?? '')['font-size']) {
        hasExplicitSize = true;
        break;
      }
      ancestor = ancestor.parentElement;
    }
    if (hasExplicitSize) continue;
    const fragment = document.createDocumentFragment();
    let run = '';
    let runIsCjk: boolean | null = null;
    const flush = () => {
      if (!run) return;
      const span = document.createElement('span');
      span.style.fontSize = `${runIsCjk ? sizes.cjk : sizes.latin}pt`;
      span.textContent = run;
      fragment.appendChild(span);
      run = '';
    };
    for (const char of textNode.textContent ?? '') {
      const isCjk = CJK_CHAR.test(char);
      if (runIsCjk !== null && runIsCjk !== isCjk) flush();
      runIsCjk = isCjk;
      run += char;
    }
    flush();
    textNode.parentNode?.replaceChild(fragment, textNode);
  }
}

export function formatRichTextForHtmlExport(input: string, languageSizes?: LanguageFontSizes): string {
  if (!input) return '';
  if (!languageSizes && !hasRichMarkup(input)) {
    return escapePlainText(input).replace(/\n/g, '<br>');
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div></div>`, 'text/html');
  const root = doc.body.firstChild as HTMLElement | null;
  if (!root) return escapePlainText(input).replace(/\n/g, '<br>');
  if (hasRichMarkup(input)) root.innerHTML = input;
  else root.textContent = input;
  if (languageSizes) applyLanguageSizes(root, languageSizes);
  return serializeDomNode(root, false).replace(/\n/g, '<br>');
}

/**
 * Safely parse allowlisted rich-text markup into pure React nodes (no dangerouslySetInnerHTML).
 */
export function renderRichTextNodes(
  input: string,
  keyPrefix = 'rt',
  languageSizes?: LanguageFontSizes
): React.ReactNode {
  if (!input) return null;
  if (!languageSizes && !hasRichMarkup(input)) return input;

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div></div>`, 'text/html');
  const root = doc.body.firstChild as HTMLElement | null;
  if (!root) return input;
  if (hasRichMarkup(input)) root.innerHTML = input;
  else root.textContent = input;
  if (languageSizes) applyLanguageSizes(root, languageSizes);

  const buildNode = (node: Node, key: string): React.ReactNode => {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent ?? '';
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === 'br') {
      return React.createElement('br', { key });
    }
    if (tag === 'script' || tag === 'style' || tag === 'iframe' || tag === 'object') {
      return null;
    }

    const children = Array.from(el.childNodes).map((child, idx) =>
      buildNode(child, `${key}-${idx}`)
    );

    if (tag === 'b' || tag === 'strong') {
      return React.createElement('b', { key }, children);
    }
    if (tag === 'i' || tag === 'em') {
      return React.createElement('i', { key }, children);
    }
    if (tag === 'u') {
      return React.createElement('u', { key }, children);
    }
    if (tag === 'span') {
      const styleMap = parseStyleDeclarations(el.getAttribute('style') ?? '');
      const style = styleMapToReactStyle(styleMap);
      if (Object.keys(style).length === 0) {
        return React.createElement(React.Fragment, { key }, children);
      }
      return React.createElement('span', { key, style }, children);
    }
    return React.createElement(React.Fragment, { key }, children);
  };

  return Array.from(root.childNodes).map((child, idx) =>
    buildNode(child, `${keyPrefix}-${idx}`)
  );
}

/**
 * Populate a contentEditable container safely via DOM nodes (never assigns untrusted innerHTML).
 */
export function populateContentEditable(
  el: HTMLElement,
  value: string,
  singleLine = false,
  languageSizes?: LanguageFontSizes
): void {
  el.replaceChildren();
  if (!value) return;

  if (!hasRichMarkup(value)) {
    const lines = singleLine ? [value.replace(/\r?\n/g, ' ')] : value.split('\n');
    lines.forEach((line, idx) => {
      if (line) {
        el.appendChild(document.createTextNode(line));
      }
      if (idx < lines.length - 1) {
        el.appendChild(document.createElement('br'));
      }
    });
    if (languageSizes) applyLanguageSizes(el, languageSizes);
    return;
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${value}</div>`, 'text/html');
  const root = doc.body.firstChild as HTMLElement | null;
  if (!root) return;

  const appendSafe = (src: Node, target: HTMLElement) => {
    if (src.nodeType === Node.TEXT_NODE) {
      const raw = src.textContent ?? '';
      const lines = singleLine ? [raw.replace(/\r?\n/g, ' ')] : raw.split('\n');
      lines.forEach((line, idx) => {
        if (line) {
          target.appendChild(document.createTextNode(line));
        }
        if (idx < lines.length - 1) {
          target.appendChild(document.createElement('br'));
        }
      });
      return;
    }
    if (src.nodeType !== Node.ELEMENT_NODE) return;
    const srcEl = src as HTMLElement;
    const tag = srcEl.tagName.toLowerCase();

    if (tag === 'script' || tag === 'style' || tag === 'iframe' || tag === 'object') {
      return;
    }
    if (tag === 'br') {
      target.appendChild(singleLine ? document.createTextNode(' ') : document.createElement('br'));
      return;
    }

    let container: HTMLElement = target;
    if (tag === 'b' || tag === 'strong') {
      container = document.createElement('b');
      target.appendChild(container);
    } else if (tag === 'i' || tag === 'em') {
      container = document.createElement('i');
      target.appendChild(container);
    } else if (tag === 'u') {
      container = document.createElement('u');
      target.appendChild(container);
    } else if (tag === 'span') {
      const styleMap = parseStyleDeclarations(srcEl.getAttribute('style') ?? '');
      const css = serializeStyleMap(styleMap);
      if (css) {
        container = document.createElement('span');
        container.setAttribute('style', css);
        target.appendChild(container);
      }
    }

    for (const child of Array.from(srcEl.childNodes)) {
      appendSafe(child, container);
    }
  };

  for (const child of Array.from(root.childNodes)) {
    appendSafe(child, el);
  }
  if (languageSizes) applyLanguageSizes(el, languageSizes);
}

/**
 * Measure character offsets of a Range within a contentEditable root (treating <br> as 1 char).
 */
export function getSelectionOffsets(root: HTMLElement, range: Range): TextOffsets | null {
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) {
    return null;
  }

  let charIndex = 0;
  let start = -1;
  let end = -1;

  const visit = (node: Node) => {
    if (start !== -1 && end !== -1) return;

    if (node === range.startContainer && node.nodeType === Node.TEXT_NODE) {
      start = charIndex + range.startOffset;
    }
    if (node === range.endContainer && node.nodeType === Node.TEXT_NODE) {
      end = charIndex + range.endOffset;
    }

    if (node.nodeType === Node.TEXT_NODE) {
      charIndex += (node.textContent ?? '').length;
      return;
    }

    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      if (el.tagName.toLowerCase() === 'br') {
        if (el === range.startContainer) start = charIndex;
        if (el === range.endContainer) end = charIndex;
        charIndex += 1;
        return;
      }
      const children = Array.from(el.childNodes);
      for (let i = 0; i < children.length; i++) {
        if (el === range.startContainer && i === range.startOffset) {
          start = charIndex;
        }
        if (el === range.endContainer && i === range.endOffset) {
          end = charIndex;
        }
        visit(children[i]);
      }
      if (el === range.startContainer && range.startOffset === children.length) {
        start = charIndex;
      }
      if (el === range.endContainer && range.endOffset === children.length) {
        end = charIndex;
      }
    }
  };

  visit(root);
  if (start === -1 || end === -1 || start > end) return null;
  return { start, end };
}

/**
 * Restore a DOM Range inside `root` from previously saved character offsets.
 */
export function restoreRangeFromOffsets(root: HTMLElement, offsets: TextOffsets): Range | null {
  let charIndex = 0;
  let startNode: Node | null = null;
  let startOff = 0;
  let endNode: Node | null = null;
  let endOff = 0;

  const visit = (node: Node) => {
    if (startNode && endNode) return;
    if (node.nodeType === Node.TEXT_NODE) {
      const len = (node.textContent ?? '').length;
      if (!startNode && offsets.start <= charIndex + len) {
        startNode = node;
        startOff = Math.max(0, offsets.start - charIndex);
      }
      if (!endNode && offsets.end <= charIndex + len) {
        endNode = node;
        endOff = Math.max(0, offsets.end - charIndex);
      }
      charIndex += len;
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      if (el.tagName.toLowerCase() === 'br') {
        const parent = el.parentNode;
        const idx = parent ? Array.from(parent.childNodes).indexOf(el) : 0;
        if (!startNode && offsets.start <= charIndex) {
          startNode = parent;
          startOff = idx;
        }
        if (!endNode && offsets.end <= charIndex + 1) {
          endNode = parent;
          endOff = idx + 1;
        }
        charIndex += 1;
        return;
      }
      for (const child of Array.from(el.childNodes)) {
        visit(child);
      }
    }
  };

  visit(root);
  if (!startNode || !endNode) return null;

  const range = document.createRange();
  try {
    range.setStart(startNode, startOff);
    range.setEnd(endNode, endOff);
  } catch {
    return null;
  }
  return range;
}

/**
 * Read computed inline formatting state for a live Range inside the canvas.
 */
export function inspectSelectionStyle(range: Range, fallbackFontSizePt: number): SelectionStyleState {
  const container =
    range.startContainer.nodeType === Node.ELEMENT_NODE
      ? (range.startContainer as HTMLElement)
      : range.startContainer.parentElement;

  if (!container) {
    return { bold: false, italic: false, underline: false, fontSizePt: fallbackFontSizePt, color: '#18181B' };
  }

  // If the range begins directly on a parent element child offset, inspect the first selected child
  let targetEl: HTMLElement = container;
  if (range.startContainer.nodeType === Node.ELEMENT_NODE) {
    const child = range.startContainer.childNodes[range.startOffset];
    if (child && child.nodeType === Node.ELEMENT_NODE) {
      targetEl = child as HTMLElement;
    }
  }

  const cs = window.getComputedStyle(targetEl);
  const weightNum = parseInt(cs.fontWeight, 10);
  const bold = cs.fontWeight === 'bold' || (Number.isFinite(weightNum) && weightNum >= 600);
  const italic = cs.fontStyle === 'italic' || cs.fontStyle === 'oblique';

  // Check ancestors up to contentEditable root for underline since text-decoration isn't always inherited in computedStyle text
  let underline = cs.textDecorationLine.includes('underline');
  if (!underline) {
    let cur: HTMLElement | null = targetEl;
    while (cur && cur.getAttribute('contenteditable') !== 'true') {
      if (window.getComputedStyle(cur).textDecorationLine.includes('underline')) {
        underline = true;
        break;
      }
      cur = cur.parentElement;
    }
  }

  const fontSizePx = parseFloat(cs.fontSize);
  const fontSizePt = Number.isFinite(fontSizePx)
    ? clampFontSizePt((fontSizePx * 72) / 96)
    : fallbackFontSizePt;
  const rgb = cs.color.match(/\d+/g)?.slice(0, 3).map(Number);
  const color = rgb?.length === 3
    ? `#${rgb.map((part) => part.toString(16).padStart(2, '0')).join('')}`.toUpperCase()
    : '#18181B';

  return { bold, italic, underline, fontSizePt, color };
}

/**
 * Apply bold, italic, underline, fontSizePt, or clear formatting strictly to the sliced text nodes in `range`.
 * Returns the updated sanitized markup string.
 */
export function applyInlineStyleToSelection(
  root: HTMLElement,
  offsets: TextOffsets,
  patch: InlineStylePatch,
  singleLine = false
): string {
  const range = restoreRangeFromOffsets(root, offsets);
  if (!range || range.collapsed) {
    return serializeEditableElement(root, singleLine);
  }

  // Gather intersecting text nodes before mutating DOM
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
  const rawNodes: Text[] = [];
  let node = walker.nextNode();
  while (node) {
    const textNode = node as Text;
    if ((textNode.textContent ?? '').length > 0 && range.intersectsNode(textNode)) {
      rawNodes.push(textNode);
    }
    node = walker.nextNode();
  }

  // Slice boundary text nodes so we only wrap the exact selected range
  const slicedNodes: Text[] = [];
  for (const textNode of rawNodes) {
    let target = textNode;
    const isStart = textNode === range.startContainer;
    const isEnd = textNode === range.endContainer;
    const startIdx = isStart ? range.startOffset : 0;
    const endIdx = isEnd ? range.endOffset : (textNode.textContent ?? '').length;

    if (endIdx <= startIdx) continue;

    if (endIdx < (target.textContent ?? '').length) {
      target.splitText(endIdx);
    }
    if (startIdx > 0) {
      target = target.splitText(startIdx);
    }
    slicedNodes.push(target);
  }

  for (const textNode of slicedNodes) {
    const parent = textNode.parentElement;
    if (!parent) continue;

    if (patch.clear) {
      // Unwrap formatting ancestors up to root by replacing ancestor inline style with explicit reset if needed
      let cur: HTMLElement | null = parent;
      while (cur && cur !== root) {
        const tag = cur.tagName.toLowerCase();
        const isOnlyChild = cur.childNodes.length === 1;
        if (isOnlyChild && (tag === 'b' || tag === 'strong' || tag === 'i' || tag === 'em' || tag === 'u' || tag === 'span')) {
          const grand: ParentNode | null = cur.parentNode;
          if (!grand) break;
          while (cur.firstChild) {
            grand.insertBefore(cur.firstChild, cur);
          }
          grand.removeChild(cur);
          cur = grand instanceof HTMLElement ? grand : null;
        } else {
          break;
        }
      }
      continue;
    }

    const canReuseParent =
      parent !== root &&
      parent.tagName.toLowerCase() === 'span' &&
      parent.childNodes.length === 1;

    const span = canReuseParent ? parent : document.createElement('span');
    const currentStyles = canReuseParent
      ? parseStyleDeclarations(span.getAttribute('style') ?? '')
      : {};

    if (patch.bold !== undefined) {
      currentStyles['font-weight'] = patch.bold ? '700' : '400';
    }
    if (patch.italic !== undefined) {
      currentStyles['font-style'] = patch.italic ? 'italic' : 'normal';
    }
    if (patch.underline !== undefined) {
      currentStyles['text-decoration'] = patch.underline ? 'underline' : 'none';
    }
    if (patch.fontSizePt !== undefined) {
      currentStyles['font-size'] = `${clampFontSizePt(patch.fontSizePt)}pt`;
    }
    if (patch.color !== undefined && /^#[0-9a-f]{6}$/i.test(patch.color)) {
      currentStyles.color = patch.color.toUpperCase();
    }

    const css = serializeStyleMap(currentStyles);
    if (css) {
      span.setAttribute('style', css);
    }

    if (!canReuseParent) {
      parent.insertBefore(span, textNode);
      span.appendChild(textNode);
    }
  }

  // Restore visual selection cleanly over the updated slice
  const updatedRange = restoreRangeFromOffsets(root, offsets);
  if (updatedRange) {
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(updatedRange);
    }
  }

  return serializeEditableElement(root, singleLine);
}
