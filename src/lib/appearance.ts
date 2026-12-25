import {
  FontSettings,
  InkMode,
  PortfolioPage,
  TextFieldKey,
} from '../types/portfolio';

export interface BackgroundPreset {
  name: string;
  color: string;
}

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  { name: '纯白', color: '#FFFFFF' },
  { name: '宣纸白', color: '#FAF9F6' },
  { name: '暖米纸', color: '#F5F2EB' },
  { name: '旧书纸', color: '#EFECE6' },
  { name: '冷灰纸', color: '#F1F2F4' },
  { name: '亚麻灰', color: '#E8E5DF' },
  { name: '墨黑', color: '#18181B' },
  { name: '曜黑', color: '#0F0F0E' },
];

export interface FontOption {
  family: string;
  label: string;
  /** Google Fonts CSS2 family parameter if hosted on Google Fonts */
  googleParam?: string;
}

export const DEFAULT_FONT_SETTINGS: FontSettings = {
  latinFont: 'Manrope',
  displayFont: '',
  cjkFont: 'Noto Sans SC',
};

export const LATIN_FONT_OPTIONS: FontOption[] = [
  { family: 'Manrope', label: 'Manrope（现代无衬线 · 默认）', googleParam: 'Manrope:wght@400;500;600;700;800' },
  { family: 'Inter', label: 'Inter（瑞士国际主义）', googleParam: 'Inter:wght@400;500;600;700;800' },
  { family: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans（建筑几何）', googleParam: 'Plus+Jakarta+Sans:wght@400;500;600;700;800' },
  { family: 'DM Sans', label: 'DM Sans（简洁导览）', googleParam: 'DM+Sans:wght@400;500;700' },
  { family: 'IBM Plex Sans', label: 'IBM Plex Sans（理性工程）', googleParam: 'IBM+Plex+Sans:wght@400;500;600;700' },
  { family: 'Space Grotesk', label: 'Space Grotesk（先锋标题）', googleParam: 'Space+Grotesk:wght@400;500;600;700' },
  { family: 'Cormorant Garamond', label: 'Cormorant Garamond（高对比衬线）', googleParam: 'Cormorant+Garamond:wght@400;500;600;700' },
  { family: 'Playfair Display', label: 'Playfair Display（画报衬线）', googleParam: 'Playfair+Display:wght@400;500;600;700;800' },
  { family: 'Newsreader', label: 'Newsreader（出版物衬线）', googleParam: 'Newsreader:wght@400;500;600;700' },
  { family: 'JetBrains Mono', label: 'JetBrains Mono（等宽标注）', googleParam: 'JetBrains+Mono:wght@400;500;700' },
];

export const CJK_FONT_OPTIONS: FontOption[] = [
  { family: 'Noto Sans SC', label: '思源黑体 Noto Sans SC（默认）', googleParam: 'Noto+Sans+SC:wght@400;500;700;900' },
  { family: 'Noto Serif SC', label: '思源宋体 Noto Serif SC', googleParam: 'Noto+Serif+SC:wght@400;500;600;700' },
  { family: 'ZCOOL XiaoWei', label: '站酷小薇体（文艺衬线）', googleParam: 'ZCOOL+XiaoWei' },
  { family: 'ZCOOL QingKe HuangYou', label: '站酷庆科黄油体（标题）', googleParam: 'ZCOOL+QingKe+HuangYou' },
  { family: 'Ma Shan Zheng', label: '马善政楷书（书法装饰）', googleParam: 'Ma+Shan+Zheng' },
];

const ALL_GOOGLE_PARAM_BY_FAMILY = new Map<string, string>();
for (const opt of [...LATIN_FONT_OPTIONS, ...CJK_FONT_OPTIONS]) {
  if (opt.googleParam) {
    ALL_GOOGLE_PARAM_BY_FAMILY.set(opt.family.toLowerCase(), opt.googleParam);
  }
}

const DISPLAY_FIELDS = new Set<TextFieldKey>([
  'displayNum',
  'displayLine1',
  'displayLine2',
  'displayLine3',
  'title',
]);

export function getPageBackgroundImageKey(pageId: string): string {
  return `bg:${pageId}`;
}

export function normalizeHexColor(value: string): string {
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return '#FFFFFF';
}

export function parseHexRgb(hex: string): [number, number, number] {
  const norm = normalizeHexColor(hex);
  return [
    parseInt(norm.slice(1, 3), 16),
    parseInt(norm.slice(3, 5), 16),
    parseInt(norm.slice(5, 7), 16),
  ];
}

export function isDarkColor(hex: string): boolean {
  const [r, g, b] = parseHexRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.45;
}

export function getPageBackgroundColor(page: PortfolioPage): string {
  return normalizeHexColor(page.background?.color || '#FFFFFF');
}

export function resolveInkIsLight(page: PortfolioPage): boolean {
  const mode: InkMode = page.background?.inkMode ?? 'auto';
  if (mode === 'light') return true;
  if (mode === 'dark') return false;
  return isDarkColor(getPageBackgroundColor(page));
}

/**
 * Adapts a frame's default ink hex color when light-on-dark mode is active.
 */
export function resolveTextColor(baseColor: string, lightInk: boolean): string {
  if (!lightInk) return baseColor;
  const upper = baseColor.toUpperCase();
  if (upper === '#111111' || upper === '#18181B') return '#F5F5F4';
  if (upper === '#27272A' || upper === '#3F3F46') return '#E4E4E7';
  if (upper === '#52525B') return '#D4D4D8';
  if (upper === '#71717A' || upper === '#A1A1AA') return '#A1A1AA';
  if (isDarkColor(baseColor)) return '#F5F5F4';
  return baseColor;
}

export function resolveRuleColor(baseColor: string | undefined, lightInk: boolean): string {
  const fallback = baseColor ?? '#D4D4D0';
  if (!lightInk) return fallback;
  const upper = fallback.toUpperCase();
  if (upper === '#18181B' || upper === '#111111') return '#E4E4E7';
  if (upper === '#D4D4D0') return '#52525B';
  return isDarkColor(fallback) ? '#A1A1AA' : fallback;
}

export function resolveEffectiveFonts(
  page: PortfolioPage,
  globalFonts?: FontSettings
): FontSettings {
  const base = globalFonts ?? DEFAULT_FONT_SETTINGS;
  const ov = page.fontOverrides;
  return {
    latinFont: (ov?.latinFont || base.latinFont || DEFAULT_FONT_SETTINGS.latinFont).trim(),
    displayFont: (ov?.displayFont !== undefined ? ov.displayFont : base.displayFont || '').trim(),
    cjkFont: (ov?.cjkFont || base.cjkFont || DEFAULT_FONT_SETTINGS.cjkFont).trim(),
  };
}

function quoteFont(name: string): string {
  const clean = name.trim().replace(/["']/g, '');
  if (!clean) return '';
  return clean.includes(' ') ? `"${clean}"` : `"${clean}"`;
}

export function buildFontStackForField(
  fonts: FontSettings,
  field: TextFieldKey
): string {
  const primaryLatin =
    DISPLAY_FIELDS.has(field) && fonts.displayFont
      ? fonts.displayFont
      : fonts.latinFont || DEFAULT_FONT_SETTINGS.latinFont;
  const cjk = fonts.cjkFont || DEFAULT_FONT_SETTINGS.cjkFont;

  const stack = [
    quoteFont(primaryLatin),
    quoteFont(cjk),
    '"PingFang SC"',
    '"Hiragino Sans GB"',
    '"Microsoft YaHei"',
    'system-ui',
    'sans-serif',
  ].filter(Boolean);

  // Deduplicate while keeping order
  return Array.from(new Set(stack)).join(', ');
}

export function collectUsedGoogleFontFamilies(
  pages: PortfolioPage[],
  globalFonts?: FontSettings
): string[] {
  const names = new Set<string>();
  const add = (n: string | undefined) => {
    const clean = n?.trim();
    if (!clean) return;
    if (ALL_GOOGLE_PARAM_BY_FAMILY.has(clean.toLowerCase())) {
      names.add(clean.toLowerCase());
    }
  };
  add(globalFonts?.latinFont ?? DEFAULT_FONT_SETTINGS.latinFont);
  add(globalFonts?.displayFont);
  add(globalFonts?.cjkFont ?? DEFAULT_FONT_SETTINGS.cjkFont);
  for (const page of pages) {
    add(page.fontOverrides?.latinFont);
    add(page.fontOverrides?.displayFont);
    add(page.fontOverrides?.cjkFont);
  }
  return Array.from(names)
    .map((key) => ALL_GOOGLE_PARAM_BY_FAMILY.get(key)!)
    .filter(Boolean);
}

export function buildGoogleFontsStylesheetUrl(
  pages: PortfolioPage[],
  globalFonts?: FontSettings
): string {
  const params = collectUsedGoogleFontFamilies(pages, globalFonts);
  if (params.length === 0) {
    params.push(
      'Manrope:wght@400;500;600;700;800',
      'Noto+Sans+SC:wght@400;500;700;900'
    );
  }
  return `https://fonts.googleapis.com/css2?${params
    .map((p) => `family=${p}`)
    .join('&')}&display=swap`;
}

const injectedFontLinks = new Set<string>();

/**
 * Dynamically injects a Google Fonts stylesheet link in the browser
 * when the user switches to a curated font not already preloaded in index.html.
 */
export function ensureGoogleFontLoaded(familyName: string | undefined): void {
  if (typeof document === 'undefined' || !familyName) return;
  const param = ALL_GOOGLE_PARAM_BY_FAMILY.get(familyName.trim().toLowerCase());
  if (!param || injectedFontLinks.has(param)) return;
  // Already preloaded in index.html
  if (
    param.startsWith('Manrope:') ||
    param.startsWith('Noto+Sans+SC:') ||
    param.startsWith('Noto+Serif+SC:') ||
    param.startsWith('JetBrains+Mono:')
  ) {
    injectedFontLinks.add(param);
    return;
  }
  injectedFontLinks.add(param);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${param}&display=swap`;
  link.dataset.portfolioFont = familyName;
  document.head.appendChild(link);
}
