import { ImageSlotDef, PageTemplateId, PortfolioPage, TextFrameDef } from '../types/portfolio';

export interface TemplateMeta {
  id: PageTemplateId;
  name: string;
  summary: string;
  category: 'guide' | 'content';
}

export const LAYOUT_TEMPLATES: TemplateMeta[] = [
  {
    id: 'editorial-opener-left',
    name: '章节开篇 · 左页（竖排大标 + 大数字）',
    summary: '参考杂志 010 页结构：顶部页码与栏目标题，左侧 -90° 竖排双行英文大标题，右上巨幅章节数字',
    category: 'guide',
  },
  {
    id: 'editorial-opener-right',
    name: '章节开篇 · 右页（中英双语编排）',
    summary: '参考杂志 011 页结构：左题右文中文概述，大面积留白下方通栏英文译文',
    category: 'guide',
  },
  {
    id: 'hero-duo',
    name: '上主图 · 下双附图',
    summary: '顶部标题与信息区，中段通栏主图，底部双栏附图与留白正文',
    category: 'content',
  },
  {
    id: 'split-editorial',
    name: '左文右图 · 底部双图',
    summary: '左侧项目标题与正文栏，右侧竖幅主图，下方双图并置',
    category: 'content',
  },
  {
    id: 'grid-trio',
    name: '非对称三图 · 通栏文框',
    summary: '大比例主图搭配两幅小图，底部双栏说明区',
    category: 'content',
  },
  {
    id: 'gallery-quad',
    name: '四宫格图版',
    summary: '四幅均分图版组合，适合摄影与模型作品集中呈现',
    category: 'content',
  },
  {
    id: 'toc-index',
    name: '目录结构页',
    summary: '左侧章节索引预留栏，右侧单幅视觉占位框',
    category: 'guide',
  },
  {
    id: 'bio-profile',
    name: '个人介绍页',
    summary: '左侧竖幅占位框，右侧个人介绍文本区，下方横幅辅助图',
    category: 'guide',
  },
];

export interface ResolvedPageGeometry {
  textFrames: TextFrameDef[];
  imageSlots: ImageSlotDef[];
  /** Optional structural hairline rules in mm (only minimalist horizontal rules when template has structure) */
  rules: Array<{ x1: number; y1: number; x2: number; y2: number }>;
}

const M = 14; // 14mm margin => live width = 182mm, live height = 269mm
const LW = 210 - M * 2; // 182mm
const G = 5; // 5mm column gutter

function pickSlot(page: PortfolioPage, index: number): { id: string; role: string; caption: string } {
  const id = page.slotIds[index] ?? `${page.code}-0${index + 1}`;
  const role = page.slotRoles[index] ?? `图版 ${index + 1}`;
  const caption = page.slotCaptions[id] ?? '';
  return { id, role, caption };
}

/**
 * Single source of truth for A4 millimeter geometry.
 * Used identically by HTML preview, @media print PDF, and Adobe InDesign JSX export.
 */
export function resolvePageGeometry(page: PortfolioPage): ResolvedPageGeometry {
  const base = resolveBasePageGeometry(page);
  const overrides = page.fontSizeOverrides;
  if (!overrides || Object.keys(overrides).length === 0) return base;
  return {
    ...base,
    textFrames: base.textFrames.map((tf) => {
      const nextSize = overrides[tf.field];
      return typeof nextSize === 'number' && nextSize > 0
        ? { ...tf, fontSizePt: nextSize }
        : tf;
    }),
  };
}

function resolveBasePageGeometry(page: PortfolioPage): ResolvedPageGeometry {
  const t = page.templateId;

  if (t === 'editorial-opener-left') {
    return {
      textFrames: [
        {
          id: `${page.id}-runningLeft`,
          field: 'runningLeft',
          hint: '010',
          x: 11,
          y: 11,
          w: 30,
          h: 6,
          fontSizePt: 7.5,
          fontWeight: 700,
          lineHeight: 1.2,
          align: 'left',
          color: '#18181B',
          letterSpacing: '0.04em',
          singleLine: true,
        },
        {
          id: `${page.id}-runningRight`,
          field: 'runningRight',
          hint: 'PORTFOLIO',
          x: 155,
          y: 11,
          w: 43,
          h: 6,
          fontSizePt: 7.5,
          fontWeight: 700,
          lineHeight: 1.2,
          align: 'right',
          color: '#18181B',
          letterSpacing: '0.02em',
          singleLine: true,
        },
        {
          id: `${page.id}-displayNum`,
          field: 'displayNum',
          hint: '1',
          x: 108,
          y: 24,
          w: 88,
          h: 118,
          fontSizePt: 320,
          fontWeight: 400,
          lineHeight: 0.9,
          align: 'right',
          color: '#111111',
          letterSpacing: '-0.04em',
          allowOverflow: true,
          singleLine: true,
        },
        {
          id: `${page.id}-displayLine1`,
          field: 'displayLine1',
          hint: 'Curatorial',
          x: 14,
          y: 278,
          w: 235,
          h: 42,
          fontSizePt: 114,
          fontWeight: 800,
          lineHeight: 0.92,
          align: 'left',
          color: '#111111',
          rotateDeg: -90,
          letterSpacing: '-0.03em',
          allowOverflow: true,
          singleLine: true,
        },
        {
          id: `${page.id}-displayLine2`,
          field: 'displayLine2',
          hint: 'Events',
          x: 58,
          y: 278,
          w: 235,
          h: 42,
          fontSizePt: 114,
          fontWeight: 800,
          lineHeight: 0.92,
          align: 'left',
          color: '#111111',
          rotateDeg: -90,
          letterSpacing: '-0.03em',
          allowOverflow: true,
          singleLine: true,
        },
      ],
      imageSlots: [],
      rules: [],
    };
  }

  if (t === 'editorial-opener-right') {
    return {
      textFrames: [
        {
          id: `${page.id}-runningLeft`,
          field: 'runningLeft',
          hint: '011',
          x: 42,
          y: 11,
          w: 24,
          h: 6,
          fontSizePt: 7.5,
          fontWeight: 700,
          lineHeight: 1.2,
          align: 'left',
          color: '#18181B',
          letterSpacing: '0.04em',
          singleLine: true,
        },
        {
          id: `${page.id}-runningRight`,
          field: 'runningRight',
          hint: 'CURATORIAL EVENTS',
          x: 120,
          y: 11,
          w: 78,
          h: 6,
          fontSizePt: 7.5,
          fontWeight: 700,
          lineHeight: 1.2,
          align: 'right',
          color: '#18181B',
          letterSpacing: '0.05em',
          singleLine: true,
        },
        {
          id: `${page.id}-title`,
          field: 'title',
          hint: '章节中文标题',
          x: 12,
          y: 27.8,
          w: 58,
          h: 8,
          fontSizePt: 19,
          fontWeight: 700,
          lineHeight: 1.05,
          align: 'left',
          color: '#111111',
          letterSpacing: '0.02em',
          allowOverflow: true,
          singleLine: true,
        },
        {
          id: `${page.id}-body`,
          field: 'body',
          hint: '中文导语段落',
          x: 74,
          y: 27,
          w: 124,
          h: 90,
          fontSizePt: 9.6,
          fontWeight: 400,
          lineHeight: 1.68,
          align: 'left',
          color: '#27272A',
          paragraphGapMm: 2.0,
        },
        {
          id: `${page.id}-secondary`,
          field: 'secondary',
          hint: 'English curatorial essay',
          x: 12,
          y: 122,
          w: 186,
          h: 164,
          fontSizePt: 14.6,
          fontWeight: 400,
          lineHeight: 1.36,
          align: 'left',
          color: '#27272A',
          letterSpacing: '-0.005em',
          paragraphGapMm: 3.0,
        },
      ],
      imageSlots: [],
      rules: [],
    };
  }

  if (t === 'toc-index') {
    const s0 = pickSlot(page, 0);
    return {
      textFrames: [
        {
          id: `${page.id}-title`,
          field: 'title',
          hint: '目录标题',
          x: M,
          y: 22,
          w: 96,
          h: 22,
          fontSizePt: 26,
          fontWeight: 600,
          lineHeight: 1.2,
          align: 'left',
          color: '#18181B',
        },
        {
          id: `${page.id}-meta`,
          field: 'meta',
          hint: '补充信息（如年份 / 姓名，可留空）',
          x: M,
          y: 48,
          w: 96,
          h: 12,
          fontSizePt: 9,
          fontWeight: 400,
          lineHeight: 1.5,
          align: 'left',
          color: '#52525B',
        },
        {
          id: `${page.id}-toc`,
          field: 'toc',
          hint: '目录条目预留区（可编辑文本，按实际页数确定后补全）',
          x: M,
          y: 78,
          w: 96,
          h: 170,
          fontSizePt: 11,
          fontWeight: 400,
          lineHeight: 1.85,
          align: 'left',
          color: '#18181B',
        },
      ],
      imageSlots: [
        {
          id: s0.id,
          role: s0.role,
          caption: s0.caption,
          x: M + 104,
          y: 22,
          w: LW - 104,
          h: 226,
        },
      ],
      rules: [{ x1: M, y1: 66, x2: M + 96, y2: 66 }],
    };
  }

  if (t === 'bio-profile') {
    const s0 = pickSlot(page, 0);
    const s1 = pickSlot(page, 1);
    return {
      textFrames: [
        {
          id: `${page.id}-title`,
          field: 'title',
          hint: '个人介绍标题',
          x: M + 76,
          y: 22,
          w: LW - 76,
          h: 18,
          fontSizePt: 20,
          fontWeight: 600,
          lineHeight: 1.25,
          align: 'left',
          color: '#18181B',
        },
        {
          id: `${page.id}-meta`,
          field: 'meta',
          hint: '基本资料 / 联系方式 / 教育背景（预留）',
          x: M + 76,
          y: 44,
          w: LW - 76,
          h: 22,
          fontSizePt: 9,
          fontWeight: 400,
          lineHeight: 1.55,
          align: 'left',
          color: '#52525B',
        },
        {
          id: `${page.id}-body`,
          field: 'body',
          hint: '个人学习与实践经历概述（预留文本区）',
          x: M + 76,
          y: 74,
          w: LW - 76,
          h: 72,
          fontSizePt: 10,
          fontWeight: 400,
          lineHeight: 1.65,
          align: 'left',
          color: '#27272A',
        },
        {
          id: `${page.id}-secondary`,
          field: 'secondary',
          hint: '技能 / 经历 / 时间轴补充（预留文本区）',
          x: M,
          y: 162,
          w: 70,
          h: 108,
          fontSizePt: 9,
          fontWeight: 400,
          lineHeight: 1.65,
          align: 'left',
          color: '#3F3F46',
        },
      ],
      imageSlots: [
        {
          id: s0.id,
          role: s0.role,
          caption: s0.caption,
          x: M,
          y: 22,
          w: 68,
          h: 124,
        },
        {
          id: s1.id,
          role: s1.role,
          caption: s1.caption,
          x: M + 76,
          y: 162,
          w: LW - 76,
          h: 108,
        },
      ],
      rules: [{ x1: M, y1: 154, x2: M + LW, y2: 154 }],
    };
  }

  if (t === 'split-editorial') {
    const s0 = pickSlot(page, 0);
    const s1 = pickSlot(page, 1);
    const s2 = pickSlot(page, 2);
    const halfW = (LW - G) / 2;
    return {
      textFrames: [
        {
          id: `${page.id}-title`,
          field: 'title',
          hint: '项目名称',
          x: M,
          y: 20,
          w: 70,
          h: 28,
          fontSizePt: 18,
          fontWeight: 600,
          lineHeight: 1.3,
          align: 'left',
          color: '#18181B',
        },
        {
          id: `${page.id}-meta`,
          field: 'meta',
          hint: '时间 / 职责 / 类型（预留）',
          x: M,
          y: 52,
          w: 70,
          h: 20,
          fontSizePt: 8.5,
          fontWeight: 400,
          lineHeight: 1.55,
          align: 'left',
          color: '#52525B',
        },
        {
          id: `${page.id}-body`,
          field: 'body',
          hint: '项目背景、过程与成果（预留文本区）',
          x: M,
          y: 80,
          w: 70,
          h: 82,
          fontSizePt: 9.5,
          fontWeight: 400,
          lineHeight: 1.65,
          align: 'left',
          color: '#27272A',
        },
        {
          id: `${page.id}-secondary`,
          field: 'secondary',
          hint: '图注或补充说明（预留）',
          x: M,
          y: 256,
          w: LW,
          h: 18,
          fontSizePt: 8.5,
          fontWeight: 400,
          lineHeight: 1.5,
          align: 'left',
          color: '#52525B',
        },
      ],
      imageSlots: [
        {
          id: s0.id,
          role: s0.role,
          caption: s0.caption,
          x: M + 76,
          y: 20,
          w: LW - 76,
          h: 142,
        },
        {
          id: s1.id,
          role: s1.role,
          caption: s1.caption,
          x: M,
          y: 170,
          w: halfW,
          h: 80,
        },
        {
          id: s2.id,
          role: s2.role,
          caption: s2.caption,
          x: M + halfW + G,
          y: 170,
          w: halfW,
          h: 80,
        },
      ],
      rules: [{ x1: M, y1: 74, x2: M + 70, y2: 74 }],
    };
  }

  if (t === 'grid-trio') {
    const s0 = pickSlot(page, 0);
    const s1 = pickSlot(page, 1);
    const s2 = pickSlot(page, 2);
    const leftW = 114;
    const rightW = LW - leftW - G;
    const halfW = (LW - G) / 2;
    return {
      textFrames: [
        {
          id: `${page.id}-title`,
          field: 'title',
          hint: '项目名称',
          x: M,
          y: 18,
          w: 118,
          h: 18,
          fontSizePt: 18,
          fontWeight: 600,
          lineHeight: 1.25,
          align: 'left',
          color: '#18181B',
        },
        {
          id: `${page.id}-meta`,
          field: 'meta',
          hint: '时间 / 职责 / 类型（预留）',
          x: M + 122,
          y: 18,
          w: LW - 122,
          h: 18,
          fontSizePt: 8.5,
          fontWeight: 400,
          lineHeight: 1.5,
          align: 'right',
          color: '#52525B',
        },
        {
          id: `${page.id}-body`,
          field: 'body',
          hint: '项目背景与核心内容（预留文本区）',
          x: M,
          y: 204,
          w: halfW,
          h: 68,
          fontSizePt: 9.5,
          fontWeight: 400,
          lineHeight: 1.65,
          align: 'left',
          color: '#27272A',
        },
        {
          id: `${page.id}-secondary`,
          field: 'secondary',
          hint: '过程记录、成果或个人反思（预留文本区）',
          x: M + halfW + G,
          y: 204,
          w: halfW,
          h: 68,
          fontSizePt: 9.5,
          fontWeight: 400,
          lineHeight: 1.65,
          align: 'left',
          color: '#27272A',
        },
      ],
      imageSlots: [
        {
          id: s0.id,
          role: s0.role,
          caption: s0.caption,
          x: M,
          y: 44,
          w: leftW,
          h: 150,
        },
        {
          id: s1.id,
          role: s1.role,
          caption: s1.caption,
          x: M + leftW + G,
          y: 44,
          w: rightW,
          h: 72.5,
        },
        {
          id: s2.id,
          role: s2.role,
          caption: s2.caption,
          x: M + leftW + G,
          y: 44 + 72.5 + G,
          w: rightW,
          h: 72.5,
        },
      ],
      rules: [{ x1: M, y1: 38, x2: M + LW, y2: 38 }],
    };
  }

  if (t === 'gallery-quad') {
    const s0 = pickSlot(page, 0);
    const s1 = pickSlot(page, 1);
    const s2 = pickSlot(page, 2);
    const s3 = pickSlot(page, 3);
    const cellW = (LW - G) / 2;
    const cellH = 88;
    return {
      textFrames: [
        {
          id: `${page.id}-title`,
          field: 'title',
          hint: '作品组标题',
          x: M,
          y: 18,
          w: 112,
          h: 16,
          fontSizePt: 16,
          fontWeight: 600,
          lineHeight: 1.25,
          align: 'left',
          color: '#18181B',
        },
        {
          id: `${page.id}-meta`,
          field: 'meta',
          hint: '拍摄 / 制作年份与介质（预留）',
          x: M + 116,
          y: 18,
          w: LW - 116,
          h: 16,
          fontSizePt: 8.5,
          fontWeight: 400,
          lineHeight: 1.5,
          align: 'right',
          color: '#52525B',
        },
        {
          id: `${page.id}-body`,
          field: 'body',
          hint: '作品说明与编号图注（预留文本区）',
          x: M,
          y: 232,
          w: LW,
          h: 40,
          fontSizePt: 9,
          fontWeight: 400,
          lineHeight: 1.6,
          align: 'left',
          color: '#3F3F46',
        },
      ],
      imageSlots: [
        { id: s0.id, role: s0.role, caption: s0.caption, x: M, y: 42, w: cellW, h: cellH },
        { id: s1.id, role: s1.role, caption: s1.caption, x: M + cellW + G, y: 42, w: cellW, h: cellH },
        { id: s2.id, role: s2.role, caption: s2.caption, x: M, y: 42 + cellH + G, w: cellW, h: cellH },
        { id: s3.id, role: s3.role, caption: s3.caption, x: M + cellW + G, y: 42 + cellH + G, w: cellW, h: cellH },
      ],
      rules: [{ x1: M, y1: 36, x2: M + LW, y2: 36 }],
    };
  }

  // Default: hero-duo
  const s0 = pickSlot(page, 0);
  const s1 = pickSlot(page, 1);
  const s2 = pickSlot(page, 2);
  const halfW = (LW - G) / 2;
  return {
    textFrames: [
      {
        id: `${page.id}-title`,
        field: 'title',
        hint: '项目名称',
        x: M,
        y: 18,
        w: 118,
        h: 18,
        fontSizePt: 18,
        fontWeight: 600,
        lineHeight: 1.25,
        align: 'left',
        color: '#18181B',
      },
      {
        id: `${page.id}-meta`,
        field: 'meta',
        hint: '时间 / 职责 / 类型（预留）',
        x: M + 122,
        y: 18,
        w: LW - 122,
        h: 18,
        fontSizePt: 8.5,
        fontWeight: 400,
        lineHeight: 1.5,
        align: 'right',
        color: '#52525B',
      },
      {
        id: `${page.id}-body`,
        field: 'body',
        hint: '项目背景、问题与设计思路（预留文本区）',
        x: M,
        y: 230,
        w: halfW,
        h: 44,
        fontSizePt: 9,
        fontWeight: 400,
        lineHeight: 1.6,
        align: 'left',
        color: '#27272A',
      },
      {
        id: `${page.id}-secondary`,
        field: 'secondary',
        hint: '实践过程、成果与阶段收获（预留文本区）',
        x: M + halfW + G,
        y: 230,
        w: halfW,
        h: 44,
        fontSizePt: 9,
        fontWeight: 400,
        lineHeight: 1.6,
        align: 'left',
        color: '#27272A',
      },
    ],
    imageSlots: [
      { id: s0.id, role: s0.role, caption: s0.caption, x: M, y: 44, w: LW, h: 108 },
      { id: s1.id, role: s1.role, caption: s1.caption, x: M, y: 158, w: halfW, h: 64 },
      { id: s2.id, role: s2.role, caption: s2.caption, x: M + halfW + G, y: 158, w: halfW, h: 64 },
    ],
    rules: [{ x1: M, y1: 38, x2: M + LW, y2: 38 }],
  };
}

/**
 * Compute exact cover-fit image placement inside an image frame of size (frameW, frameH) in mm,
 * applying normalized pan offsets and zoom scale.
 * Returns rectangle in local frame coordinates (left, top, width, height in mm).
 */
export function computeImagePlacementMm(
  frameW: number,
  frameH: number,
  naturalW: number,
  naturalH: number,
  scale: number,
  offsetX: number,
  offsetY: number
): { left: number; top: number; width: number; height: number } {
  const safeScale = Math.max(1, scale || 1);
  if (!naturalW || !naturalH) {
    return { left: 0, top: 0, width: frameW * safeScale, height: frameH * safeScale };
  }
  const frameRatio = frameW / frameH;
  const imgRatio = naturalW / naturalH;

  let baseW = frameW;
  let baseH = frameH;
  if (imgRatio > frameRatio) {
    baseH = frameH;
    baseW = frameH * imgRatio;
  } else {
    baseW = frameW;
    baseH = frameW / imgRatio;
  }

  const width = baseW * safeScale;
  const height = baseH * safeScale;

  // Offset is fraction of frame dimensions relative to centered image
  const centeredLeft = (frameW - width) / 2;
  const centeredTop = (frameH - height) / 2;

  const maxPanX = Math.max(0, (width - frameW) / 2);
  const maxPanY = Math.max(0, (height - frameH) / 2);

  const deltaX = clamp(offsetX * frameW, -maxPanX, maxPanX);
  const deltaY = clamp(offsetY * frameH, -maxPanY, maxPanY);

  return {
    left: centeredLeft + deltaX,
    top: centeredTop + deltaY,
    width,
    height,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function clampOffsetsForCrop(
  frameW: number,
  frameH: number,
  naturalW: number,
  naturalH: number,
  scale: number,
  offsetX: number,
  offsetY: number
): { offsetX: number; offsetY: number } {
  if (!naturalW || !naturalH || !frameW || !frameH) {
    return { offsetX: 0, offsetY: 0 };
  }
  const frameRatio = frameW / frameH;
  const imgRatio = naturalW / naturalH;
  const baseW = imgRatio > frameRatio ? frameH * imgRatio : frameW;
  const baseH = imgRatio > frameRatio ? frameH : frameW / imgRatio;
  const width = baseW * Math.max(1, scale);
  const height = baseH * Math.max(1, scale);
  const maxNormX = Math.max(0, (width - frameW) / 2 / frameW);
  const maxNormY = Math.max(0, (height - frameH) / 2 / frameH);
  return {
    offsetX: clamp(offsetX, -maxNormX, maxNormX),
    offsetY: clamp(offsetY, -maxNormY, maxNormY),
  };
}
