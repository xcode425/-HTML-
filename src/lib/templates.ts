import {
  ImageSlotDef,
  PageTemplateId,
  PortfolioChapter,
  PortfolioPage,
  TextFrameDef,
} from '../types/portfolio';

/**
 * Group pages strictly in chapter order while preserving relative order inside each chapter.
 * Guarantees left navigation, right preview, PDF print, HTML, JPG, and JSX exports share identical order.
 */
export function normalizePagesByChapter(
  chapters: PortfolioChapter[],
  pages: PortfolioPage[]
): PortfolioPage[] {
  const knownIds = new Set(chapters.map((c) => c.id));
  const grouped = chapters.flatMap((c) => pages.filter((p) => p.chapterId === c.id));
  const orphans = pages.filter((p) => !knownIds.has(p.chapterId));
  return [...grouped, ...orphans];
}

/**
 * Return selected chapters' pages strictly matching the left sidebar chapter/page order.
 */
export function getOrderedSelectedPages(
  chapters: PortfolioChapter[],
  pages: PortfolioPage[]
): PortfolioPage[] {
  return chapters
    .filter((c) => c.selected)
    .flatMap((c) => pages.filter((p) => p.chapterId === c.id));
}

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
    id: 'editorial-feature-left',
    name: '专题跨页 · 左页（斜排大标 + 图版）',
    summary: '参考杂志 012 页结构：左上竖图、右上中文简介、斜排巨幅英文主标与左下英文简介',
    category: 'content',
  },
  {
    id: 'editorial-feature-right',
    name: '专题跨页 · 右页（长文 + 竖排中文题）',
    summary: '参考杂志 013 页结构：上半通栏英文正文，底部左署名短线、中大字标题与右侧竖排中文题',
    category: 'content',
  },
  {
    id: 'editorial-case-left',
    name: '案例展陈 · 左页（竖标 + 图文区 + 跨页出血图左）',
    summary: '参考杂志 014 页结构：浅灰底色，左侧竖排标题，左上单图搭配右侧与下方可编辑文本区、团队署名，右侧与 015 页合并为跨页大图',
    category: 'content',
  },
  {
    id: 'editorial-case-right',
    name: '案例展陈 · 右页（跨页出血图右 + 底部中文）',
    summary: '参考杂志 015 页结构：上部与 014 页合并为同一跨页大图容器（277×230mm），底部浅灰栏通栏中文说明',
    category: 'content',
  },
  {
    id: 'editorial-story-left',
    name: '项目叙事 · 左页（竖排双行大标 + 署名 + 主图 + 底部双语）',
    summary: '参考杂志 016 页结构：左侧 -90° 竖排双行大标与右对齐署名栏，右上竖幅主图，底部通栏中英双语说明',
    category: 'content',
  },
  {
    id: 'editorial-story-right',
    name: '项目叙事 · 右页（非对称三图画廊）',
    summary: '参考杂志 017 页结构：左上横图与右上右出血竖图并置，底部大面积宽幅图版',
    category: 'content',
  },
  {
    id: 'editorial-poster-left',
    name: '视觉专题 · 左页（上出血大图 + 跨界竖标 + 底部双语）',
    summary: '参考杂志 018 页结构：上半通栏满幅主图，下方左竖排标题跨过图缝，右小图与署名栏，底部中英双语',
    category: 'content',
  },
  {
    id: 'editorial-poster-right',
    name: '视觉专题 · 右页（竖排标题 + 四宫格图版 + 底部双语）',
    summary: '参考杂志 019 页结构：左上署名与竖排大标搭配 2×2 四宫格图版框，底部中英双语',
    category: 'content',
  },
  {
    id: 'editorial-manifesto-left',
    name: '导览宣言 · 左页（满版红底 + 金绿宣言 + 中文译文）',
    summary: '参考导览跨页左页：满版砖红底色搭配底部橄榄绿大字英文宣言、深色中文译文与页脚链接',
    category: 'guide',
  },
  {
    id: 'editorial-profile-right',
    name: '导览人物 · 右页（肖像 + 个人资料 + 双语栏）',
    summary: '参考导览跨页右页：左上署名与右上右对齐资料清单，居中竖幅肖像、醒目主标及下方英中双语专栏',
    category: 'guide',
  },
  {
    id: 'editorial-qa-left',
    name: '导览问答 · 左页（索引列表 + 细体大标 + 双语导语）',
    summary: '参考导览 005 页：薄荷浅底，左侧稀疏目录列表、细体英文大标与中文副标，右下英中双栏导语',
    category: 'guide',
  },
  {
    id: 'editorial-qa-right',
    name: '导览问答 · 右页（分割线 + 双语问答）',
    summary: '参考导览 006 页：薄荷浅底，左侧留白，右侧上下两组问答以细分割线隔开（英中双栏）',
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
  /** Optional structural hairline rules in mm */
  rules: Array<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    thicknessMm?: number;
    color?: string;
  }>;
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
          id: `${page.id}-meta`,
          field: 'meta',
          hint: '英文翻译说明',
          x: 12,
          y: 37.5,
          w: 58,
          h: 12,
          fontSizePt: 8.5,
          fontWeight: 400,
          lineHeight: 1.4,
          align: 'left',
          color: '#71717A',
          letterSpacing: '0.015em',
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
          lineHeight: 1.44,
          align: 'justify',
          hyphenate: true,
          color: '#27272A',
          letterSpacing: '-0.008em',
          paragraphGapMm: 3.6,
        },
      ],
      imageSlots: [],
      rules: [],
    };
  }

  if (t === 'editorial-feature-left') {
    const s0 = pickSlot(page, 0);
    return {
      textFrames: [
        {
          id: `${page.id}-runningLeft`,
          field: 'runningLeft',
          hint: '012',
          x: 10,
          y: 9,
          w: 30,
          h: 6,
          fontSizePt: 7,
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
          x: 158,
          y: 9,
          w: 42,
          h: 6,
          fontSizePt: 7,
          fontWeight: 700,
          lineHeight: 1.2,
          align: 'right',
          color: '#18181B',
          letterSpacing: '0.02em',
          singleLine: true,
        },
        {
          id: `${page.id}-body`,
          field: 'body',
          hint: '右上角中文项目简介',
          x: 147,
          y: 18,
          w: 52,
          h: 98,
          fontSizePt: 7.2,
          fontWeight: 400,
          lineHeight: 1.65,
          align: 'left',
          color: '#27272A',
          paragraphGapMm: 1.2,
          zIndex: 20,
        },
        {
          id: `${page.id}-displayNum`,
          field: 'displayNum',
          hint: '2025',
          x: 58,
          y: 105,
          w: 56,
          h: 16,
          fontSizePt: 34,
          fontWeight: 400,
          lineHeight: 1.0,
          align: 'left',
          color: '#111111',
          letterSpacing: '-0.02em',
          allowOverflow: true,
          singleLine: true,
          zIndex: 20,
        },
        {
          id: `${page.id}-title`,
          field: 'title',
          hint: '左下角小标题',
          x: 56,
          y: 140,
          w: 52,
          h: 6,
          fontSizePt: 7.5,
          fontWeight: 700,
          lineHeight: 1.2,
          align: 'left',
          color: '#111111',
          singleLine: true,
          zIndex: 20,
        },
        {
          id: `${page.id}-secondary`,
          field: 'secondary',
          hint: '左下角英文项目简介',
          x: 56,
          y: 148,
          w: 50,
          h: 112,
          fontSizePt: 7.0,
          fontWeight: 400,
          lineHeight: 1.54,
          align: 'justify',
          hyphenate: true,
          color: '#27272A',
          letterSpacing: '-0.005em',
          paragraphGapMm: 2.0,
          zIndex: 20,
        },
        {
          id: `${page.id}-displayLine1`,
          field: 'displayLine1',
          hint: 'Festival',
          x: 6,
          y: 288,
          w: 170,
          h: 34,
          fontSizePt: 82,
          fontWeight: 400,
          lineHeight: 0.92,
          align: 'left',
          color: '#111111',
          rotateDeg: -82,
          letterSpacing: '-0.02em',
          allowOverflow: true,
          singleLine: true,
          zIndex: 14,
        },
        {
          id: `${page.id}-displayLine2`,
          field: 'displayLine2',
          hint: 'GAOQI ART',
          x: 116,
          y: -4,
          w: 210,
          h: 34,
          fontSizePt: 76,
          fontWeight: 800,
          lineHeight: 0.9,
          align: 'left',
          color: '#111111',
          rotateDeg: 79,
          letterSpacing: '-0.02em',
          allowOverflow: true,
          singleLine: true,
          zIndex: 13,
        },
        {
          id: `${page.id}-displayLine3`,
          field: 'displayLine3',
          hint: 'SEASON',
          x: 152,
          y: 162,
          w: 160,
          h: 34,
          fontSizePt: 76,
          fontWeight: 800,
          lineHeight: 0.9,
          align: 'left',
          color: '#111111',
          rotateDeg: 79,
          letterSpacing: '-0.02em',
          allowOverflow: true,
          singleLine: true,
          zIndex: 13,
        },
      ],
      imageSlots: [
        {
          id: s0.id,
          role: s0.role,
          caption: s0.caption,
          x: 10,
          y: 17,
          w: 56,
          h: 84,
        },
      ],
      rules: [],
    };
  }

  if (t === 'editorial-feature-right') {
    return {
      textFrames: [
        {
          id: `${page.id}-runningLeft`,
          field: 'runningLeft',
          hint: '013',
          x: 42,
          y: 9,
          w: 24,
          h: 6,
          fontSizePt: 7,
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
          y: 9,
          w: 78,
          h: 6,
          fontSizePt: 7,
          fontWeight: 700,
          lineHeight: 1.2,
          align: 'right',
          color: '#18181B',
          letterSpacing: '0.05em',
          singleLine: true,
        },
        {
          id: `${page.id}-secondary`,
          field: 'secondary',
          hint: 'English project narrative',
          x: 12,
          y: 19,
          w: 186,
          h: 152,
          fontSizePt: 11.4,
          fontWeight: 400,
          lineHeight: 1.48,
          align: 'justify',
          hyphenate: true,
          color: '#27272A',
          letterSpacing: '-0.006em',
          paragraphGapMm: 3.2,
        },
        {
          id: `${page.id}-creditLabel`,
          field: 'creditLabel',
          hint: 'Role',
          x: 12,
          y: 204,
          w: 32,
          h: 5,
          fontSizePt: 7.5,
          fontWeight: 700,
          lineHeight: 1.2,
          align: 'left',
          color: '#18181B',
          singleLine: true,
        },
        {
          id: `${page.id}-creditValue`,
          field: 'creditValue',
          hint: '策划与现场统筹',
          x: 12,
          y: 209,
          w: 34,
          h: 6,
          fontSizePt: 7.5,
          fontWeight: 400,
          lineHeight: 1.25,
          align: 'left',
          color: '#52525B',
          singleLine: true,
        },
        {
          id: `${page.id}-title`,
          field: 'title',
          hint: '底部大字英文标题',
          x: 54,
          y: 203,
          w: 108,
          h: 74,
          fontSizePt: 31,
          fontWeight: 700,
          lineHeight: 1.12,
          align: 'left',
          color: '#111111',
          letterSpacing: '-0.025em',
        },
        {
          id: `${page.id}-body`,
          field: 'body',
          hint: '右侧竖排中文标题',
          x: 170,
          y: 203,
          w: 28,
          h: 78,
          fontSizePt: 13.5,
          fontWeight: 500,
          lineHeight: 1.45,
          align: 'left',
          color: '#18181B',
          letterSpacing: '0.12em',
          verticalRl: true,
        },
      ],
      imageSlots: [],
      rules: [{ x1: 12, y1: 217, x2: 24, y2: 217, thicknessMm: 0.6, color: '#18181B' }],
    };
  }

  if (t === 'editorial-case-left') {
    const thumbSlot = pickSlot(page, 0);
    const bleedSlot = pickSlot(page, 1);
    return {
      textFrames: [
        {
          id: `${page.id}-runningLeft`,
          field: 'runningLeft',
          hint: '014',
          x: 9,
          y: 10,
          w: 28,
          h: 5,
          fontSizePt: 7,
          fontWeight: 700,
          lineHeight: 1.2,
          align: 'left',
          color: '#18181B',
          letterSpacing: '0.04em',
          singleLine: true,
          zIndex: 20,
        },
        {
          id: `${page.id}-runningRight`,
          field: 'runningRight',
          hint: 'PORTFOLIO',
          x: 158,
          y: 10,
          w: 42,
          h: 5,
          fontSizePt: 7,
          fontWeight: 700,
          lineHeight: 1.2,
          align: 'right',
          color: '#18181B',
          letterSpacing: '0.02em',
          singleLine: true,
          zIndex: 25,
        },
        {
          id: `${page.id}-displayLine1`,
          field: 'displayLine1',
          hint: 'HAICANG LAKE ART',
          x: 7,
          y: 170,
          w: 152,
          h: 16,
          fontSizePt: 27,
          fontWeight: 800,
          lineHeight: 1.0,
          align: 'left',
          color: '#111111',
          rotateDeg: -90,
          letterSpacing: '0.02em',
          allowOverflow: true,
          singleLine: true,
          zIndex: 20,
        },
        {
          id: `${page.id}-title`,
          field: 'title',
          hint: '图旁标题 / 短说明',
          x: 84,
          y: 18,
          w: 44,
          h: 32,
          fontSizePt: 10.5,
          fontWeight: 700,
          lineHeight: 1.38,
          align: 'left',
          color: '#18181B',
          zIndex: 20,
        },
        {
          id: `${page.id}-body`,
          field: 'body',
          hint: '项目分点说明与策展正文（可编辑文本）',
          x: 35,
          y: 56.5,
          w: 93,
          h: 109,
          fontSizePt: 8.2,
          fontWeight: 400,
          lineHeight: 1.62,
          align: 'left',
          color: '#27272A',
          paragraphGapMm: 2.2,
          zIndex: 20,
        },
        {
          id: `${page.id}-toc`,
          field: 'toc',
          hint: '参展单位 · 左列（左对齐）',
          x: 35,
          y: 172,
          w: 47,
          h: 54,
          fontSizePt: 6.6,
          fontWeight: 400,
          lineHeight: 1.48,
          align: 'left',
          color: '#27272A',
          zIndex: 20,
        },
        {
          id: `${page.id}-meta`,
          field: 'meta',
          hint: '参展单位 · 右列（右对齐）',
          x: 89,
          y: 172,
          w: 47,
          h: 54,
          fontSizePt: 6.6,
          fontWeight: 400,
          lineHeight: 1.48,
          align: 'right',
          color: '#27272A',
          zIndex: 20,
        },
        {
          id: `${page.id}-secondary`,
          field: 'secondary',
          hint: '底部英文项目说明',
          x: 9,
          y: 241,
          w: 162,
          h: 48,
          fontSizePt: 8.4,
          fontWeight: 400,
          lineHeight: 1.58,
          align: 'justify',
          hyphenate: true,
          color: '#27272A',
          letterSpacing: '-0.004em',
          paragraphGapMm: 2.6,
          zIndex: 20,
        },
      ],
      imageSlots: [
        {
          id: thumbSlot.id,
          role: thumbSlot.role,
          caption: thumbSlot.caption,
          x: 35,
          y: 18,
          w: 44,
          h: 32,
        },
        {
          id: bleedSlot.id,
          role: bleedSlot.role,
          caption: bleedSlot.caption,
          x: 143,
          y: 0,
          w: 67,
          h: 230,
          spreadSpan: {
            totalW: 277,
            totalH: 230,
            sliceX: 0,
            sliceY: 0,
            part: 'left',
          },
        },
      ],
      rules: [],
    };
  }

  if (t === 'editorial-case-right') {
    const hero = pickSlot(page, 0);
    return {
      textFrames: [
        {
          id: `${page.id}-runningLeft`,
          field: 'runningLeft',
          hint: '015',
          x: 42,
          y: 10,
          w: 24,
          h: 5,
          fontSizePt: 7,
          fontWeight: 700,
          lineHeight: 1.2,
          align: 'left',
          color: '#18181B',
          letterSpacing: '0.04em',
          singleLine: true,
          zIndex: 25,
        },
        {
          id: `${page.id}-runningRight`,
          field: 'runningRight',
          hint: 'CURATORIAL EVENTS',
          x: 120,
          y: 10,
          w: 78,
          h: 5,
          fontSizePt: 7,
          fontWeight: 700,
          lineHeight: 1.2,
          align: 'right',
          color: '#18181B',
          letterSpacing: '0.05em',
          singleLine: true,
          zIndex: 25,
        },
        {
          id: `${page.id}-body`,
          field: 'body',
          hint: '底部中文项目说明',
          x: 14,
          y: 241,
          w: 180,
          h: 48,
          fontSizePt: 8.5,
          fontWeight: 400,
          lineHeight: 1.65,
          align: 'left',
          color: '#27272A',
          paragraphGapMm: 1.6,
          zIndex: 20,
        },
      ],
      imageSlots: [
        {
          id: hero.id,
          role: hero.role,
          caption: hero.caption,
          x: 0,
          y: 0,
          w: 210,
          h: 230,
          spreadSpan: {
            totalW: 277,
            totalH: 230,
            sliceX: 67,
            sliceY: 0,
            part: 'right',
          },
        },
      ],
      rules: [],
    };
  }

  if (t === 'editorial-story-left') {
    const hero = pickSlot(page, 0);
    return {
      textFrames: [
        {
          id: `${page.id}-runningLeft`,
          field: 'runningLeft',
          hint: '016',
          x: 11,
          y: 10,
          w: 28,
          h: 5,
          fontSizePt: 7,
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
          x: 158,
          y: 10,
          w: 42,
          h: 5,
          fontSizePt: 7,
          fontWeight: 700,
          lineHeight: 1.2,
          align: 'right',
          color: '#18181B',
          letterSpacing: '0.02em',
          singleLine: true,
        },
        {
          id: `${page.id}-displayLine1`,
          field: 'displayLine1',
          hint: '24H DESIGN-BUILD',
          x: 8.5,
          y: 173,
          w: 154,
          h: 14,
          fontSizePt: 28,
          fontWeight: 700,
          lineHeight: 1.0,
          align: 'left',
          color: '#111111',
          rotateDeg: -90,
          letterSpacing: '0.02em',
          allowOverflow: true,
          singleLine: true,
          zIndex: 20,
        },
        {
          id: `${page.id}-displayLine2`,
          field: 'displayLine2',
          hint: 'WORKSHOP',
          x: 20,
          y: 173,
          w: 154,
          h: 14,
          fontSizePt: 28,
          fontWeight: 700,
          lineHeight: 1.0,
          align: 'left',
          color: '#111111',
          rotateDeg: -90,
          letterSpacing: '0.02em',
          allowOverflow: true,
          singleLine: true,
          zIndex: 20,
        },
        {
          id: `${page.id}-meta`,
          field: 'meta',
          hint: '署名与项目信息（右对齐）',
          x: 32,
          y: 19,
          w: 27,
          h: 82,
          fontSizePt: 6.2,
          fontWeight: 400,
          lineHeight: 1.48,
          align: 'right',
          color: '#3F3F46',
          zIndex: 20,
        },
        {
          id: `${page.id}-body`,
          field: 'body',
          hint: '底部中文项目简介',
          x: 11,
          y: 196,
          w: 189,
          h: 39,
          fontSizePt: 7.4,
          fontWeight: 400,
          lineHeight: 1.72,
          align: 'left',
          color: '#27272A',
          paragraphGapMm: 1.4,
          zIndex: 20,
        },
        {
          id: `${page.id}-secondary`,
          field: 'secondary',
          hint: 'Bottom English project narrative',
          x: 11,
          y: 239,
          w: 189,
          h: 46,
          fontSizePt: 7.8,
          fontWeight: 400,
          lineHeight: 1.56,
          align: 'justify',
          hyphenate: true,
          color: '#27272A',
          letterSpacing: '-0.005em',
          paragraphGapMm: 2.2,
          zIndex: 20,
        },
      ],
      imageSlots: [
        {
          id: hero.id,
          role: hero.role,
          caption: hero.caption,
          x: 62,
          y: 19,
          w: 138,
          h: 154,
        },
      ],
      rules: [],
    };
  }

  if (t === 'editorial-story-right') {
    const s0 = pickSlot(page, 0);
    const s1 = pickSlot(page, 1);
    const s2 = pickSlot(page, 2);
    return {
      textFrames: [
        {
          id: `${page.id}-runningLeft`,
          field: 'runningLeft',
          hint: '017',
          x: 42,
          y: 10,
          w: 24,
          h: 5,
          fontSizePt: 7,
          fontWeight: 700,
          lineHeight: 1.2,
          align: 'left',
          color: '#18181B',
          letterSpacing: '0.04em',
          singleLine: true,
          zIndex: 25,
        },
        {
          id: `${page.id}-runningRight`,
          field: 'runningRight',
          hint: 'CURATORIAL EVENTS',
          x: 120,
          y: 10,
          w: 78,
          h: 5,
          fontSizePt: 7,
          fontWeight: 700,
          lineHeight: 1.2,
          align: 'right',
          color: '#18181B',
          letterSpacing: '0.05em',
          singleLine: true,
          zIndex: 25,
        },
      ],
      imageSlots: [
        {
          id: s0.id,
          role: s0.role,
          caption: s0.caption,
          x: 11,
          y: 38,
          w: 125,
          h: 72,
        },
        {
          id: s1.id,
          role: s1.role,
          caption: s1.caption,
          x: 154,
          y: 19,
          w: 56,
          h: 91,
        },
        {
          id: s2.id,
          role: s2.role,
          caption: s2.caption,
          x: 8,
          y: 130,
          w: 202,
          h: 150,
        },
      ],
      rules: [],
    };
  }

  if (t === 'editorial-poster-left') {
    const hero = pickSlot(page, 0);
    const detail = pickSlot(page, 1);
    return {
      textFrames: [
        {
          id: `${page.id}-runningLeft`,
          field: 'runningLeft',
          hint: '018',
          x: 11,
          y: 10,
          w: 28,
          h: 5,
          fontSizePt: 7,
          fontWeight: 700,
          lineHeight: 1.2,
          align: 'left',
          color: '#18181B',
          letterSpacing: '0.04em',
          singleLine: true,
          zIndex: 25,
        },
        {
          id: `${page.id}-runningRight`,
          field: 'runningRight',
          hint: 'PORTFOLIO',
          x: 158,
          y: 10,
          w: 42,
          h: 5,
          fontSizePt: 7,
          fontWeight: 700,
          lineHeight: 1.2,
          align: 'right',
          color: '#18181B',
          letterSpacing: '0.02em',
          singleLine: true,
          zIndex: 25,
        },
        {
          id: `${page.id}-displayLine1`,
          field: 'displayLine1',
          hint: '“EXHIBITION” ZINE',
          x: 8.5,
          y: 238,
          w: 132,
          h: 14,
          fontSizePt: 27,
          fontWeight: 700,
          lineHeight: 1.0,
          align: 'left',
          color: '#111111',
          rotateDeg: -90,
          letterSpacing: '0.03em',
          allowOverflow: true,
          singleLine: true,
          zIndex: 22,
        },
        {
          id: `${page.id}-meta`,
          field: 'meta',
          hint: '署名与年份（右对齐）',
          x: 79,
          y: 184,
          w: 30,
          h: 42,
          fontSizePt: 6.2,
          fontWeight: 400,
          lineHeight: 1.5,
          align: 'right',
          color: '#3F3F46',
          zIndex: 20,
        },
        {
          id: `${page.id}-body`,
          field: 'body',
          hint: '底部中文说明',
          x: 11,
          y: 245,
          w: 189,
          h: 17,
          fontSizePt: 7.2,
          fontWeight: 400,
          lineHeight: 1.65,
          align: 'left',
          color: '#27272A',
          paragraphGapMm: 1.2,
          zIndex: 20,
        },
        {
          id: `${page.id}-secondary`,
          field: 'secondary',
          hint: 'Bottom English caption',
          x: 11,
          y: 263,
          w: 189,
          h: 24,
          fontSizePt: 7.6,
          fontWeight: 400,
          lineHeight: 1.52,
          align: 'justify',
          hyphenate: true,
          color: '#27272A',
          letterSpacing: '-0.005em',
          paragraphGapMm: 1.6,
          zIndex: 20,
        },
      ],
      imageSlots: [
        {
          id: hero.id,
          role: hero.role,
          caption: hero.caption,
          x: 0,
          y: 0,
          w: 210,
          h: 147,
        },
        {
          id: detail.id,
          role: detail.role,
          caption: detail.caption,
          x: 113,
          y: 155,
          w: 87,
          h: 59,
        },
      ],
      rules: [],
    };
  }

  if (t === 'editorial-poster-right') {
    const s0 = pickSlot(page, 0);
    const s1 = pickSlot(page, 1);
    const s2 = pickSlot(page, 2);
    const s3 = pickSlot(page, 3);
    const gridGap = 4;
    const cellW = (153 - gridGap) / 2;
    const cellH = (193 - gridGap) / 2;
    return {
      textFrames: [
        {
          id: `${page.id}-runningLeft`,
          field: 'runningLeft',
          hint: '019',
          x: 42,
          y: 10,
          w: 24,
          h: 5,
          fontSizePt: 7,
          fontWeight: 700,
          lineHeight: 1.2,
          align: 'left',
          color: '#18181B',
          letterSpacing: '0.04em',
          singleLine: true,
          zIndex: 25,
        },
        {
          id: `${page.id}-runningRight`,
          field: 'runningRight',
          hint: 'CURATORIAL EVENTS',
          x: 120,
          y: 10,
          w: 78,
          h: 5,
          fontSizePt: 7,
          fontWeight: 700,
          lineHeight: 1.2,
          align: 'right',
          color: '#18181B',
          letterSpacing: '0.05em',
          singleLine: true,
          zIndex: 25,
        },
        {
          id: `${page.id}-meta`,
          field: 'meta',
          hint: '署名与年份（右对齐）',
          x: 12,
          y: 18,
          w: 27,
          h: 28,
          fontSizePt: 6.2,
          fontWeight: 400,
          lineHeight: 1.5,
          align: 'right',
          color: '#3F3F46',
          zIndex: 20,
        },
        {
          id: `${page.id}-displayLine1`,
          field: 'displayLine1',
          hint: 'BETWEEN THE WORDS',
          x: 15,
          y: 210,
          w: 154,
          h: 14,
          fontSizePt: 27,
          fontWeight: 700,
          lineHeight: 1.0,
          align: 'left',
          color: '#111111',
          rotateDeg: -90,
          letterSpacing: '0.02em',
          allowOverflow: true,
          singleLine: true,
          zIndex: 20,
        },
        {
          id: `${page.id}-body`,
          field: 'body',
          hint: '底部中文说明',
          x: 15,
          y: 222,
          w: 183,
          h: 24,
          fontSizePt: 7.4,
          fontWeight: 400,
          lineHeight: 1.68,
          align: 'left',
          color: '#27272A',
          paragraphGapMm: 1.2,
          zIndex: 20,
        },
        {
          id: `${page.id}-secondary`,
          field: 'secondary',
          hint: 'Bottom English project description',
          x: 15,
          y: 248,
          w: 183,
          h: 38,
          fontSizePt: 7.8,
          fontWeight: 400,
          lineHeight: 1.56,
          align: 'justify',
          hyphenate: true,
          color: '#27272A',
          letterSpacing: '-0.005em',
          paragraphGapMm: 2.0,
          zIndex: 20,
        },
      ],
      imageSlots: [
        {
          id: s0.id,
          role: s0.role,
          caption: s0.caption,
          x: 43,
          y: 17,
          w: cellW,
          h: cellH,
        },
        {
          id: s1.id,
          role: s1.role,
          caption: s1.caption,
          x: 43 + cellW + gridGap,
          y: 17,
          w: cellW,
          h: cellH,
        },
        {
          id: s2.id,
          role: s2.role,
          caption: s2.caption,
          x: 43,
          y: 17 + cellH + gridGap,
          w: cellW,
          h: cellH,
        },
        {
          id: s3.id,
          role: s3.role,
          caption: s3.caption,
          x: 43 + cellW + gridGap,
          y: 17 + cellH + gridGap,
          w: cellW,
          h: cellH,
        },
      ],
      rules: [],
    };
  }

  if (t === 'editorial-manifesto-left') {
    return {
      textFrames: [
        {
          id: `${page.id}-title`,
          field: 'title',
          hint: 'English manifesto quote',
          x: 11,
          y: 171,
          w: 186,
          h: 66,
          fontSizePt: 23.5,
          fontWeight: 700,
          lineHeight: 1.24,
          align: 'left',
          color: '#A3A87D',
          letterSpacing: '-0.015em',
          allowOverflow: true,
        },
        {
          id: `${page.id}-body`,
          field: 'body',
          hint: '中文宣言译文',
          x: 11,
          y: 244,
          w: 120,
          h: 22,
          fontSizePt: 8.6,
          fontWeight: 500,
          lineHeight: 1.62,
          align: 'left',
          color: '#1E1615',
          paragraphGapMm: 1.2,
        },
        {
          id: `${page.id}-meta`,
          field: 'meta',
          hint: 'portfolio.design',
          x: 11,
          y: 277,
          w: 90,
          h: 6,
          fontSizePt: 6.8,
          fontWeight: 400,
          lineHeight: 1.2,
          align: 'left',
          color: '#9FA782',
          singleLine: true,
        },
      ],
      imageSlots: [],
      rules: [],
    };
  }

  if (t === 'editorial-profile-right') {
    const portrait = pickSlot(page, 0);
    return {
      textFrames: [
        {
          id: `${page.id}-creditLabel`,
          field: 'creditLabel',
          hint: 'Editor / Role',
          x: 29,
          y: 17,
          w: 54,
          h: 14,
          fontSizePt: 6.6,
          fontWeight: 500,
          lineHeight: 1.6,
          align: 'left',
          color: '#3F3F46',
        },
        {
          id: `${page.id}-meta`,
          field: 'meta',
          hint: '个人资料 / 领域（右对齐）',
          x: 148,
          y: 17,
          w: 48,
          h: 110,
          fontSizePt: 6.6,
          fontWeight: 400,
          lineHeight: 1.68,
          align: 'right',
          color: '#3F3F46',
        },
        {
          id: `${page.id}-displayLine1`,
          field: 'displayLine1',
          hint: 'PORTFOLIO',
          x: 29,
          y: 147,
          w: 128,
          h: 16,
          fontSizePt: 34,
          fontWeight: 800,
          lineHeight: 1.0,
          align: 'left',
          color: '#18181B',
          letterSpacing: '-0.02em',
          allowOverflow: true,
          singleLine: true,
        },
        {
          id: `${page.id}-secondary`,
          field: 'secondary',
          hint: 'English profile / interview column',
          x: 29,
          y: 185,
          w: 100,
          h: 96,
          fontSizePt: 6.8,
          fontWeight: 400,
          lineHeight: 1.56,
          align: 'justify',
          hyphenate: true,
          color: '#27272A',
          letterSpacing: '-0.004em',
          paragraphGapMm: 2.6,
        },
        {
          id: `${page.id}-body`,
          field: 'body',
          hint: '中文简介 / 问答右栏',
          x: 134,
          y: 185,
          w: 62,
          h: 96,
          fontSizePt: 6.6,
          fontWeight: 400,
          lineHeight: 1.66,
          align: 'left',
          color: '#3F3F46',
          paragraphGapMm: 2.6,
        },
      ],
      imageSlots: [
        {
          id: portrait.id,
          role: portrait.role,
          caption: portrait.caption,
          x: 83,
          y: 36,
          w: 50,
          h: 72,
        },
      ],
      rules: [],
    };
  }

  if (t === 'editorial-qa-left') {
    return {
      textFrames: [
        {
          id: `${page.id}-runningRight`,
          field: 'runningRight',
          hint: 'PORTFOLIO',
          x: 132,
          y: 10,
          w: 60,
          h: 5,
          fontSizePt: 5.5,
          fontWeight: 500,
          lineHeight: 1.2,
          align: 'right',
          color: '#52525B',
          singleLine: true,
        },
        {
          id: `${page.id}-toc`,
          field: 'toc',
          hint: '关键词 / 访谈索引列表',
          x: 13,
          y: 22,
          w: 58,
          h: 120,
          fontSizePt: 7.4,
          fontWeight: 400,
          lineHeight: 2.35,
          align: 'left',
          color: '#27272A',
        },
        {
          id: `${page.id}-displayLine1`,
          field: 'displayLine1',
          hint: 'If I Were Not A Designer',
          x: 13,
          y: 162,
          w: 184,
          h: 16,
          fontSizePt: 27,
          fontWeight: 400,
          lineHeight: 1.05,
          align: 'left',
          color: '#27272A',
          letterSpacing: '-0.02em',
          allowOverflow: true,
          singleLine: true,
        },
        {
          id: `${page.id}-title`,
          field: 'title',
          hint: '中文副标题',
          x: 13,
          y: 183,
          w: 120,
          h: 10,
          fontSizePt: 13.5,
          fontWeight: 700,
          lineHeight: 1.25,
          align: 'left',
          color: '#18181B',
          letterSpacing: '0.04em',
          singleLine: true,
        },
        {
          id: `${page.id}-meta`,
          field: 'meta',
          hint: '编辑 / 署名说明',
          x: 13,
          y: 199,
          w: 68,
          h: 14,
          fontSizePt: 6.4,
          fontWeight: 400,
          lineHeight: 1.65,
          align: 'left',
          color: '#3F3F46',
        },
        {
          id: `${page.id}-secondary`,
          field: 'secondary',
          hint: 'English intro column',
          x: 72,
          y: 221,
          w: 60,
          h: 66,
          fontSizePt: 6.6,
          fontWeight: 400,
          lineHeight: 1.56,
          align: 'justify',
          hyphenate: true,
          color: '#27272A',
          letterSpacing: '-0.004em',
          paragraphGapMm: 1.8,
        },
        {
          id: `${page.id}-body`,
          field: 'body',
          hint: '中文导语右栏',
          x: 137,
          y: 221,
          w: 58,
          h: 66,
          fontSizePt: 6.6,
          fontWeight: 400,
          lineHeight: 1.68,
          align: 'left',
          color: '#3F3F46',
          paragraphGapMm: 1.8,
        },
      ],
      imageSlots: [],
      rules: [],
    };
  }

  if (t === 'editorial-qa-right') {
    return {
      textFrames: [
        {
          id: `${page.id}-runningLeft`,
          field: 'runningLeft',
          hint: 'If I Were Not A Designer',
          x: 42,
          y: 10,
          w: 72,
          h: 5,
          fontSizePt: 5.5,
          fontWeight: 500,
          lineHeight: 1.2,
          align: 'left',
          color: '#52525B',
          singleLine: true,
        },
        {
          id: `${page.id}-secondary`,
          field: 'secondary',
          hint: 'Row 1 English Q&A',
          x: 78,
          y: 22,
          w: 58,
          h: 90,
          fontSizePt: 6.5,
          fontWeight: 400,
          lineHeight: 1.54,
          align: 'justify',
          hyphenate: true,
          color: '#27272A',
          letterSpacing: '-0.004em',
          paragraphGapMm: 2.8,
        },
        {
          id: `${page.id}-body`,
          field: 'body',
          hint: '第 1 组中文问答',
          x: 141,
          y: 22,
          w: 56,
          h: 90,
          fontSizePt: 6.4,
          fontWeight: 400,
          lineHeight: 1.64,
          align: 'left',
          color: '#3F3F46',
          paragraphGapMm: 2.8,
        },
        {
          id: `${page.id}-meta`,
          field: 'meta',
          hint: 'Row 2 English Q&A',
          x: 78,
          y: 128,
          w: 58,
          h: 150,
          fontSizePt: 6.5,
          fontWeight: 400,
          lineHeight: 1.54,
          align: 'justify',
          hyphenate: true,
          color: '#27272A',
          letterSpacing: '-0.004em',
          paragraphGapMm: 2.8,
        },
        {
          id: `${page.id}-toc`,
          field: 'toc',
          hint: '第 2 组中文问答',
          x: 141,
          y: 128,
          w: 56,
          h: 150,
          fontSizePt: 6.4,
          fontWeight: 400,
          lineHeight: 1.64,
          align: 'left',
          color: '#3F3F46',
          paragraphGapMm: 2.8,
        },
        {
          id: `${page.id}-runningRight`,
          field: 'runningRight',
          hint: '006',
          x: 20,
          y: 284,
          w: 24,
          h: 5,
          fontSizePt: 5.5,
          fontWeight: 400,
          lineHeight: 1.2,
          align: 'left',
          color: '#71717A',
          singleLine: true,
        },
      ],
      imageSlots: [],
      rules: [{ x1: 20, y1: 118, x2: 210, y2: 118, thicknessMm: 0.35, color: '#AFC8C8' }],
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

/**
 * Compute image placement for a slot, supporting cross-spread shared containers
 * where multiple clipped page slices map onto one wider virtual image frame.
 */
export function computeSlotImagePlacementMm(
  slot: ImageSlotDef,
  naturalW: number,
  naturalH: number,
  scale: number,
  offsetX: number,
  offsetY: number
): { left: number; top: number; width: number; height: number } {
  if (!slot.spreadSpan) {
    return computeImagePlacementMm(slot.w, slot.h, naturalW, naturalH, scale, offsetX, offsetY);
  }
  const virtual = computeImagePlacementMm(
    slot.spreadSpan.totalW,
    slot.spreadSpan.totalH,
    naturalW,
    naturalH,
    scale,
    offsetX,
    offsetY
  );
  return {
    left: virtual.left - slot.spreadSpan.sliceX,
    top: virtual.top - slot.spreadSpan.sliceY,
    width: virtual.width,
    height: virtual.height,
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
