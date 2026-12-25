import React, { useRef, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import {
  FontSettings,
  InkMode,
  PageBackgroundSettings,
  PortfolioPage,
} from '../types/portfolio';
import {
  BACKGROUND_PRESETS,
  CJK_FONT_OPTIONS,
  DEFAULT_FONT_SETTINGS,
  ensureGoogleFontLoaded,
  getPageBackgroundColor,
  LATIN_FONT_OPTIONS,
  normalizeHexColor,
} from '../lib/appearance';

interface AppearanceControlsProps {
  page: PortfolioPage;
  hasBackgroundImage: boolean;
  globalFonts: FontSettings;
  onUpdatePageBackground: (pageId: string, patch: Partial<PageBackgroundSettings>) => void;
  onResetPageBackground: (pageId: string) => void;
  onApplyBackgroundToSpread: (pageId: string) => void;
  onApplyBackgroundToAll: (pageId: string) => void;
  onUploadBackgroundImage: (pageId: string, file: File) => void;
  onRemoveBackgroundImage: (pageId: string) => void;
  onUpdateGlobalFonts: (patch: Partial<FontSettings>) => void;
  onUpdatePageFonts: (pageId: string, patch: Partial<FontSettings>) => void;
  onResetPageFonts: (pageId: string) => void;
}

const CUSTOM_VALUE = '__custom__';

interface FontSelectRowProps {
  label: string;
  value: string;
  options: Array<{ family: string; label: string }>;
  allowFollowGlobal?: boolean;
  allowEmptyLabel?: string;
  onChange: (nextFamily: string) => void;
}

const FontSelectRow: React.FC<FontSelectRowProps> = ({
  label,
  value,
  options,
  allowFollowGlobal,
  allowEmptyLabel,
  onChange,
}) => {
  const isKnown = value === '' || options.some((o) => o.family === value);
  const [customDraft, setCustomDraft] = useState(!isKnown ? value : '');
  const [usingCustom, setUsingCustom] = useState(!isKnown);

  const selectValue = usingCustom ? CUSTOM_VALUE : value;

  return (
    <div className="space-y-1">
      <label className="block text-[11px] text-[#52525B]">{label}</label>
      <select
        value={selectValue}
        onChange={(e) => {
          const val = e.target.value;
          if (val === CUSTOM_VALUE) {
            setUsingCustom(true);
            setCustomDraft(isKnown ? '' : value);
            return;
          }
          setUsingCustom(false);
          if (val) ensureGoogleFontLoaded(val);
          onChange(val);
        }}
        className="w-full rounded border border-[#D4D4D0] bg-white px-2 py-1.5 text-xs text-[#18181B]"
      >
        {allowFollowGlobal && (
          <option value="">{allowEmptyLabel ?? '跟随英文字体'}</option>
        )}
        {options.map((opt) => (
          <option key={opt.family} value={opt.family}>
            {opt.label}
          </option>
        ))}
        <option value={CUSTOM_VALUE}>自定义字体名…</option>
      </select>
      {usingCustom && (
        <input
          type="text"
          value={customDraft}
          onChange={(e) => {
            const next = e.target.value;
            setCustomDraft(next);
            onChange(next.trim());
          }}
          placeholder="如：PingFang SC / Songti SC / Futura"
          className="w-full rounded border border-[#D4D4D0] bg-white px-2 py-1 text-[11px] text-[#18181B]"
        />
      )}
    </div>
  );
};

export const AppearanceControls: React.FC<AppearanceControlsProps> = ({
  page,
  hasBackgroundImage,
  globalFonts,
  onUpdatePageBackground,
  onResetPageBackground,
  onApplyBackgroundToSpread,
  onApplyBackgroundToAll,
  onUploadBackgroundImage,
  onRemoveBackgroundImage,
  onUpdateGlobalFonts,
  onUpdatePageFonts,
  onResetPageFonts,
}) => {
  const bgFileRef = useRef<HTMLInputElement | null>(null);
  const [fontScope, setFontScope] = useState<'global' | 'page'>('global');
  const [fontResetTick, setFontResetTick] = useState(0);
  const [hexDraft, setHexDraft] = useState<string | null>(null);

  const bgColor = getPageBackgroundColor(page);
  const inkMode: InkMode = page.background?.inkMode ?? 'auto';
  const imageOpacity = page.background?.imageOpacity ?? 1;
  const imageFit = page.background?.imageFit ?? 'cover';
  const isDefaultBg =
    bgColor === '#FFFFFF' && !hasBackgroundImage && inkMode === 'auto';

  const hasPageFontOverrides = Boolean(
    page.fontOverrides &&
      (page.fontOverrides.latinFont ||
        page.fontOverrides.displayFont ||
        page.fontOverrides.cjkFont)
  );

  const activeLatin =
    fontScope === 'page'
      ? page.fontOverrides?.latinFont ?? globalFonts.latinFont ?? DEFAULT_FONT_SETTINGS.latinFont
      : globalFonts.latinFont ?? DEFAULT_FONT_SETTINGS.latinFont;

  const activeDisplay =
    fontScope === 'page'
      ? page.fontOverrides?.displayFont ?? globalFonts.displayFont ?? ''
      : globalFonts.displayFont ?? '';

  const activeCjk =
    fontScope === 'page'
      ? page.fontOverrides?.cjkFont ?? globalFonts.cjkFont ?? DEFAULT_FONT_SETTINGS.cjkFont
      : globalFonts.cjkFont ?? DEFAULT_FONT_SETTINGS.cjkFont;

  const handleFontChange = (field: keyof FontSettings, val: string) => {
    if (fontScope === 'page') {
      onUpdatePageFonts(page.id, { [field]: val });
    } else {
      onUpdateGlobalFonts({ [field]: val });
    }
  };

  return (
    <>
      {/* Page background editor */}
      <div className="border-b border-[#E2E2DE] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-[#18181B]">
            页面背景 · {page.code}
          </h2>
          {!isDefaultBg && (
            <button
              type="button"
              onClick={() => {
                setHexDraft(null);
                onResetPageBackground(page.id);
              }}
              className="text-[11px] text-[#71717A] hover:text-[#18181B]"
            >
              重置
            </button>
          )}
        </div>

        {/* Curated paper tone swatches */}
        <div className="grid grid-cols-4 gap-1.5">
          {BACKGROUND_PRESETS.map((preset) => {
            const active = bgColor === preset.color.toUpperCase();
            return (
              <button
                key={preset.color}
                type="button"
                title={`${preset.name} ${preset.color}`}
                onClick={() => {
                  setHexDraft(null);
                  onUpdatePageBackground(page.id, { color: preset.color });
                }}
                className={`group flex flex-col items-center gap-1 rounded border p-1 transition-colors ${
                  active
                    ? 'border-[#1D4ED8] bg-[#1D4ED8]/[0.04]'
                    : 'border-[#E2E2DE] hover:border-[#BDBDB7]'
                }`}
              >
                <span
                  className="block h-4 w-full rounded-[2px] ring-1 ring-black/10"
                  style={{ backgroundColor: preset.color }}
                />
                <span className="text-[10px] leading-none text-[#52525B]">
                  {preset.name}
                </span>
              </button>
            );
          })}
        </div>

        {/* Custom color picker + hex input */}
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={bgColor}
            onChange={(e) => {
              setHexDraft(null);
              onUpdatePageBackground(page.id, {
                color: e.target.value.toUpperCase(),
              });
            }}
            aria-label="自定义背景色"
            className="h-7 w-9 shrink-0 cursor-pointer rounded border border-[#D4D4D0] bg-white p-0.5"
          />
          <input
            type="text"
            value={hexDraft ?? bgColor}
            onChange={(e) => {
              const raw = e.target.value;
              setHexDraft(raw);
              if (/^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
                onUpdatePageBackground(page.id, {
                  color: normalizeHexColor(raw),
                });
              }
            }}
            onBlur={() => setHexDraft(null)}
            aria-label="背景色值"
            className="w-full rounded border border-[#D4D4D0] bg-white px-2 py-1 font-mono text-[11px] uppercase text-[#18181B]"
          />
        </div>

        {/* Ink contrast mode */}
        <div className="space-y-1">
          <div className="text-[11px] text-[#52525B]">文字配色适配</div>
          <div className="grid grid-cols-3 gap-1 rounded bg-[#F3F3F1] p-0.5 text-[11px]">
            {(
              [
                { id: 'auto', label: '自动' },
                { id: 'dark', label: '深色字' },
                { id: 'light', label: '浅色字' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onUpdatePageBackground(page.id, { inkMode: opt.id })
                }
                className={`rounded py-1 font-medium transition-colors ${
                  inkMode === opt.id
                    ? 'bg-white text-[#18181B] shadow-xs'
                    : 'text-[#71717A] hover:text-[#18181B]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Optional background image */}
        <div className="space-y-2 border-t border-[#EFEFEC] pt-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => bgFileRef.current?.click()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded border border-[#D4D4D0] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#18181B] hover:border-[#1D4ED8] hover:text-[#1D4ED8] transition-colors"
            >
              <Upload className="h-3 w-3" />
              <span>{hasBackgroundImage ? '更换背景图' : '上传背景图'}</span>
            </button>
            {hasBackgroundImage && (
              <button
                type="button"
                onClick={() => onRemoveBackgroundImage(page.id)}
                className="rounded border border-[#E2E2DE] p-1.5 text-[#71717A] hover:border-[#FCA5A5] hover:text-[#B91C1C]"
                title="移除背景图"
                aria-label="移除背景图"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>

          {hasBackgroundImage && (
            <div className="space-y-2">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#52525B]">背景图不透明度</span>
                  <span className="font-mono text-[#18181B] tabular-nums">
                    {Math.round(imageOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={imageOpacity}
                  onChange={(e) =>
                    onUpdatePageBackground(page.id, {
                      imageOpacity: parseFloat(e.target.value),
                    })
                  }
                  className="w-full accent-[#1D4ED8]"
                  aria-label="背景图不透明度"
                />
              </div>
              <div className="grid grid-cols-2 gap-1 rounded bg-[#F3F3F1] p-0.5 text-[11px]">
                {(
                  [
                    { id: 'cover', label: '裁切铺满' },
                    { id: 'contain', label: '完整居中' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdatePageBackground(page.id, { imageFit: opt.id })
                    }
                    className={`rounded py-1 font-medium transition-colors ${
                      imageFit === opt.id
                        ? 'bg-white text-[#18181B] shadow-xs'
                        : 'text-[#71717A] hover:text-[#18181B]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <input
            ref={bgFileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadBackgroundImage(page.id, file);
              e.target.value = '';
            }}
          />
        </div>

        {/* Batch apply background */}
        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => onApplyBackgroundToSpread(page.id)}
            className="rounded border border-[#E2E2DE] bg-[#F8F8F6] px-2 py-1 text-[11px] text-[#3F3F46] hover:border-[#D4D4D0] hover:text-[#18181B] transition-colors"
          >
            应用到跨页
          </button>
          <button
            type="button"
            onClick={() => onApplyBackgroundToAll(page.id)}
            className="rounded border border-[#E2E2DE] bg-[#F8F8F6] px-2 py-1 text-[11px] text-[#3F3F46] hover:border-[#D4D4D0] hover:text-[#18181B] transition-colors"
          >
            应用到全部
          </button>
        </div>
      </div>

      {/* Font replacement editor */}
      <div className="border-b border-[#E2E2DE] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-[#18181B]">字体替换</h2>
          {fontScope === 'page' && hasPageFontOverrides && (
            <button
              type="button"
              onClick={() => {
                setFontResetTick((n) => n + 1);
                onResetPageFonts(page.id);
              }}
              className="text-[11px] text-[#71717A] hover:text-[#18181B]"
            >
              恢复全书
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1 rounded bg-[#F3F3F1] p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setFontScope('global')}
            className={`rounded py-1 font-medium transition-colors ${
              fontScope === 'global'
                ? 'bg-white text-[#18181B] shadow-xs'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            全书字体
          </button>
          <button
            type="button"
            onClick={() => setFontScope('page')}
            className={`rounded py-1 font-medium transition-colors ${
              fontScope === 'page'
                ? 'bg-white text-[#18181B] shadow-xs'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            当前页{hasPageFontOverrides ? ' · 已覆盖' : ''}
          </button>
        </div>

        <div className="space-y-2.5">
          <FontSelectRow
            key={`${fontScope}-${page.id}-${fontResetTick}-latin`}
            label="英文字体（正文 / 眉脚）"
            value={activeLatin}
            options={LATIN_FONT_OPTIONS}
            onChange={(val) => handleFontChange('latinFont', val)}
          />
          <FontSelectRow
            key={`${fontScope}-${page.id}-${fontResetTick}-display`}
            label="大标题英文字体"
            value={activeDisplay}
            options={LATIN_FONT_OPTIONS}
            allowFollowGlobal
            allowEmptyLabel="跟随英文字体"
            onChange={(val) => handleFontChange('displayFont', val)}
          />
          <FontSelectRow
            key={`${fontScope}-${page.id}-${fontResetTick}-cjk`}
            label="中文字体（标题 / 正文 / 竖排）"
            value={activeCjk}
            options={CJK_FONT_OPTIONS}
            onChange={(val) => handleFontChange('cjkFont', val)}
          />
        </div>

        <p className="text-[11px] leading-relaxed text-[#71717A]">
          支持直接切换预设网页字体或输入本机已安装字体名，同步生效于预览、PDF、HTML、JPG 与 InDesign JSX。
        </p>
      </div>
    </>
  );
};
