export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;

export type PageTemplateId =
  | 'editorial-opener-left'
  | 'editorial-opener-right'
  | 'editorial-opener3-left'
  | 'editorial-opener3-right'
  | 'editorial-feature-left'
  | 'editorial-feature-right'
  | 'editorial-interview-left'
  | 'editorial-interview-right'
  | 'editorial-gallery-left'
  | 'editorial-gallery-right'
  | 'editorial-panorama-left'
  | 'editorial-panorama-right'
  | 'editorial-tilted-left'
  | 'editorial-tilted-right'
  | 'editorial-specimen-left'
  | 'editorial-specimen-right'
  | 'editorial-brand-left'
  | 'editorial-brand-right'
  | 'editorial-expo-left'
  | 'editorial-expo-right'
  | 'editorial-workspace-left'
  | 'editorial-workspace-right'
  | 'editorial-archival-left'
  | 'editorial-archival-right'
  | 'editorial-identity-right'
  | 'editorial-vintage-left'
  | 'editorial-fullbleed-right'
  | 'editorial-qa-media-left'
  | 'editorial-qa-media-right'
  | 'editorial-contact-left'
  | 'editorial-pullquote-right'
  | 'editorial-photo-left'
  | 'editorial-trio-right'
  | 'editorial-brandmark-left'
  | 'editorial-toc3-right'
  | 'editorial-ui-case-left'
  | 'editorial-ui-case-right'
  | 'editorial-posters-left'
  | 'editorial-posters-right'
  | 'editorial-case-left'
  | 'editorial-case-right'
  | 'editorial-story-left'
  | 'editorial-story-right'
  | 'editorial-foldout-left'
  | 'editorial-foldout-right'
  | 'editorial-poster-left'
  | 'editorial-poster-right'
  | 'editorial-showcase-left'
  | 'editorial-showcase-right'
  | 'editorial-dialogue-left'
  | 'editorial-dialogue-right'
  | 'editorial-essay-right'
  | 'editorial-studio-left'
  | 'editorial-studio-right'
  | 'editorial-strip-left'
  | 'editorial-strip-right'
  | 'editorial-manifesto-left'
  | 'editorial-profile-right'
  | 'editorial-qa-left'
  | 'editorial-qa-right'
  | 'editorial-toc-left'
  | 'editorial-toc-right'
  | 'toc-index'
  | 'bio-profile'
  | 'hero-duo'
  | 'split-editorial'
  | 'grid-trio'
  | 'gallery-quad';

export interface MmRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ImageSlotDef extends MmRect {
  /** Stable unique ID across the whole portfolio, e.g. "02-01" */
  id: string;
  /** Short structural role hint for the placeholder, e.g. "主图", "附图 1" */
  role: string;
  /** Optional caption editable by user */
  caption: string;
  /** Optional circular clipping mask (e.g. for portrait avatars) */
  circular?: boolean;
  /** Optional cross-spread shared container mapping this clipped slice to a wider virtual image frame */
  spreadSpan?: {
    totalW: number;
    totalH: number;
    sliceX: number;
    sliceY: number;
    part: 'left' | 'right';
  };
}

export type TextFieldKey =
  | 'title'
  | 'meta'
  | 'body'
  | 'secondary'
  | 'toc'
  | 'runningLeft'
  | 'runningRight'
  | 'displayNum'
  | 'displayLine1'
  | 'displayLine2'
  | 'displayLine3'
  | 'creditLabel'
  | 'creditValue'
  | `custom:${string}`;

export interface TextFrameDef extends MmRect {
  id: string;
  /** Key identifying the logical field so switching templates keeps text intact */
  field: TextFieldKey;
  /** Hint shown only in editor guides when text is empty */
  hint: string;
  fontSizePt: number;
  fontWeight: 400 | 500 | 600 | 700 | 800;
  lineHeight: number;
  align: 'left' | 'right' | 'center' | 'justify';
  /** Enable automatic hyphenation (e.g. for justified English prose) */
  hyphenate?: boolean;
  color: string;
  /** Optional rotation around left-top origin in degrees (e.g. -90 for bottom-to-top vertical display type) */
  rotateDeg?: number;
  /** Optional CSS letter-spacing value (e.g. "-0.03em" or "0.06em") */
  letterSpacing?: string;
  /** Allow overflow past frame box for oversized editorial display numerals/letters */
  allowOverflow?: boolean;
  /** Optional paragraph spacing hint for multi-paragraph prose */
  paragraphGapMm?: number;
  /** Space between the top edge of the frame and the first line of text */
  paddingTopMm?: number;
  /** Use clean editorial single-line input instead of multi-line textarea when appropriate */
  singleLine?: boolean;
  /** Keep an explicit frame height in the editor while preserving single-line text */
  fixedHeight?: boolean;
  /** True upright vertical Chinese/CJK typesetting (writing-mode: vertical-rl) */
  verticalRl?: boolean;
  /** Optional subtle zIndex override for layered editorial spreads */
  zIndex?: number;
}

export interface PageContent {
  title: string;
  meta: string;
  body: string;
  secondary: string;
  toc: string;
  runningLeft?: string;
  runningRight?: string;
  displayNum?: string;
  displayLine1?: string;
  displayLine2?: string;
  displayLine3?: string;
  creditLabel?: string;
  creditValue?: string;
  /** Independent content for duplicated text frames */
  [field: string]: string | undefined;
}

export type TextFrameGeometryPatch = Partial<Pick<
  TextFrameDef,
  'x' | 'y' | 'w' | 'h' | 'lineHeight' | 'paragraphGapMm' | 'paddingTopMm'
>>;

export interface FontSettings {
  /** Primary Latin / English body & metadata font family name */
  latinFont: string;
  /** Optional display / heading font override (empty string = follow latinFont) */
  displayFont?: string;
  /** Primary CJK / Chinese font family name */
  cjkFont: string;
}

export type InkMode = 'auto' | 'dark' | 'light';

export interface PageBackgroundSettings {
  /** Hex background color, defaults to "#FFFFFF" */
  color: string;
  /** Optional background image opacity (0.05..1), defaults to 1 */
  imageOpacity?: number;
  /** Background image sizing mode, defaults to "cover" */
  imageFit?: 'cover' | 'contain';
  /** Original file name inside the active project asset directory. */
  imageFileName?: string;
  /** SHA-256 of the original image used to disambiguate duplicate file names. */
  imageSha256?: string;
  /** Workbench-generated asset number used by HTML and InDesign exports. */
  imageAssetId?: string;
  /** Ink/rule contrast adaptation mode, defaults to "auto" */
  inkMode?: InkMode;
}

export interface PortfolioPage {
  id: string;
  chapterId: string;
  /** Stable code like "P01" used internally in sidebar & JSX layer labels, not printed on page */
  code: string;
  label: string;
  templateId: PageTemplateId;
  /** Ordered slot IDs assigned to this page (preserved across template switches) */
  slotIds: string[];
  slotRoles: string[];
  content: PageContent;
  /** User captions keyed by slot ID */
  slotCaptions: Record<string, string>;
  /** Optional user-adjusted font size overrides in pt keyed by logical text field */
  fontSizeOverrides?: Partial<Record<TextFieldKey, number>>;
  /** Optional user-adjusted text colors keyed by logical text field */
  textColorOverrides?: Partial<Record<TextFieldKey, string>>;
  /** User-adjusted text frame geometry and spacing keyed by stable frame ID */
  textFrameGeometryOverrides?: Record<string, TextFrameGeometryPatch>;
  /** User-adjusted structural rule coordinates keyed by the template rule index */
  ruleGeometryOverrides?: Record<number, Partial<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  }>>;
  /** Independently editable duplicated text frames */
  customTextFrames?: TextFrameDef[];
  /** Template text-frame IDs intentionally omitted on this page */
  hiddenTextFrameIds?: string[];
  /** Optional per-page background color / image / ink adaptation settings */
  background?: PageBackgroundSettings;
  /** Optional per-page font overrides (merged on top of global StudioSettings.fonts) */
  fontOverrides?: Partial<FontSettings>;
}

export interface PortfolioChapter {
  id: string;
  number: string;
  name: string;
  /** Folder name corresponding to the user's asset directory */
  folderName: string;
  /** Reference note for PDF magazine tracking */
  referenceNote: string;
  /** Optional reference page count note */
  referencePages: string;
  /** Whether this chapter is included in current preview & PDF print export */
  selected: boolean;
}

export interface CropState {
  /** Zoom multiplier relative to cover fit. Values below 1 reveal the full image. */
  scale: number;
  /** Normalized pan offset X (-1..1 relative to available horizontal overflow, or mm offset). We store exact fraction of frame width/height for rock-solid CSS & JSX math. */
  offsetX: number;
  /** Normalized pan offset Y as fraction of frame height */
  offsetY: number;
  naturalWidth: number;
  naturalHeight: number;
  fileName: string;
  mimeType: string;
  updatedAt: number;
  /** Current image within the slot's ordered image collection. */
  activeImageIndex?: number;
  /** Workbench-generated stable image number, for example 02-18-01. */
  assetId?: string;
  /** SHA-256 of the original image used to disambiguate duplicate file names. */
  sourceHash?: string;
  /** Image opacity from 0 (transparent) to 1 (opaque). */
  opacity?: number;
}

export type SlotImageMetadata = Omit<CropState, 'activeImageIndex'>;

export interface StudioSettings {
  /** Show dashed frames, slot IDs, and empty text area hints in screen preview */
  showGuides: boolean;
  /** Show faint uncropped overflow image while actively dragging/zooming */
  showCropGhost: boolean;
  /** Include non-printing guides/IDs when printing PDF (default false for clean export) */
  printGuides: boolean;
  /** Show millimeter ruler ticks / margins on A4 sheet in screen preview */
  showMarginBox: boolean;
  /** Relative base folder path written into InDesign JSX links */
  jsxAssetsBasePath: string;
  /** Facing pages preference in InDesign JSX */
  jsxFacingPages: boolean;
  /** Include non-printing reference ID layer in InDesign JSX */
  jsxIncludeIdLayer: boolean;
  /** Include placeholder text hint frames in InDesign JSX */
  jsxIncludeEmptyFrames: boolean;
  /** Preview zoom scale on screen (0.45 - 1.25) */
  zoom: number;
  /** Single page vs spread preview mode */
  spreadMode: 'single' | 'spread';
  /** Global font scheme applied across pages unless overridden per page */
  fonts?: FontSettings;
}

export interface PortfolioDocumentState {
  chapters: PortfolioChapter[];
  pages: PortfolioPage[];
  crops: Record<string, CropState>;
  /** Metadata parallel to each slot's ordered image collection in IndexedDB. */
  slotImageMetadata?: Record<string, SlotImageMetadata[]>;
  settings: StudioSettings;
  version: number;
}

export type ActiveTab = 'preview' | 'assets' | 'crops' | 'jsx';
