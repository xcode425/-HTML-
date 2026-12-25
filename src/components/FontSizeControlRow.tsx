import React, { useEffect, useState } from 'react';
import { PortfolioPage, TextFieldKey, TextFrameDef } from '../types/portfolio';

export function getTextFieldLabel(
  field: TextFieldKey,
  templateId: PortfolioPage['templateId']
): string {
  switch (field) {
    case 'runningLeft':
      return '页眉 / 页码';
    case 'runningRight':
      return '页眉 / 栏目';
    case 'displayNum':
      return '巨幅数字';
    case 'displayLine1':
      if (templateId === 'editorial-dialogue-right') return '中文副标题';
      return '主视觉大标 1';
    case 'displayLine2':
      return '主视觉大标 2';
    case 'displayLine3':
      return '主视觉大标 3';
    case 'title':
      if (templateId === 'editorial-manifesto-left') return '英文宣言大字';
      if (templateId === 'editorial-showcase-left') return '主视觉标题';
      if (templateId === 'editorial-dialogue-left') return '短线小标题';
      if (templateId === 'editorial-dialogue-right') return '英文主大标';
      return '标题';
    case 'meta':
      if (templateId === 'editorial-case-left') return '19家设计单位列表';
      if (templateId === 'editorial-opener-right') return '英文译名说明';
      if (templateId === 'editorial-manifesto-left') return '页脚网址 / 注释';
      if (templateId === 'editorial-profile-right') return '个人资料清单';
      if (templateId === 'editorial-qa-right') return '第 2 组英文问答';
      if (templateId === 'editorial-dialogue-right') return '底部英文右栏';
      if (
        templateId === 'editorial-story-left' ||
        templateId === 'editorial-poster-left' ||
        templateId === 'editorial-poster-right'
      ) {
        return '署名列表';
      }
      return '信息 / 署名';
    case 'body':
      if (
        templateId === 'editorial-opener-right' ||
        templateId === 'editorial-case-right' ||
        templateId === 'editorial-story-left' ||
        templateId === 'editorial-poster-left' ||
        templateId === 'editorial-poster-right' ||
        templateId === 'editorial-profile-right' ||
        templateId === 'editorial-qa-left' ||
        templateId === 'editorial-dialogue-left' ||
        templateId === 'editorial-dialogue-right'
      ) {
        return '中文正文';
      }
      if (templateId === 'editorial-qa-right') return '第 1 组中文问答';
      if (templateId === 'editorial-manifesto-left') return '中文译文';
      if (templateId === 'editorial-feature-right') return '竖排中文题';
      return '正文';
    case 'secondary':
      if (
        templateId === 'editorial-opener-right' ||
        templateId === 'editorial-case-left' ||
        templateId === 'editorial-feature-right' ||
        templateId === 'editorial-story-left' ||
        templateId === 'editorial-poster-left' ||
        templateId === 'editorial-poster-right' ||
        templateId === 'editorial-profile-right' ||
        templateId === 'editorial-qa-left' ||
        templateId === 'editorial-showcase-left' ||
        templateId === 'editorial-dialogue-left'
      ) {
        return '英文正文';
      }
      if (templateId === 'editorial-dialogue-right') return '底部英文左栏';
      if (templateId === 'editorial-qa-right') return '第 1 组英文问答';
      return '副文';
    case 'toc':
      if (templateId === 'editorial-qa-left') return '左侧索引列表';
      if (templateId === 'editorial-qa-right') return '第 2 组中文问答';
      return '目录';
    case 'creditLabel':
      if (templateId === 'editorial-showcase-left') return '左下署名注释';
      if (templateId === 'editorial-dialogue-right') return '左上编辑署名';
      return '署名标签';
    case 'creditValue':
      if (templateId === 'editorial-showcase-left') return '标题副署名';
      if (templateId === 'editorial-dialogue-left') return '图片底部署名';
      return '署名内容';
    default:
      return field;
  }
}

export function getTextFieldFontRange(tf: TextFrameDef): {
  min: number;
  max: number;
  step: number;
} {
  if (tf.field === 'displayNum') {
    return {
      min: 10,
      max: Math.max(420, Math.ceil(tf.fontSizePt * 1.4)),
      step: 1,
    };
  }
  if (
    tf.field === 'displayLine1' ||
    tf.field === 'displayLine2' ||
    tf.field === 'displayLine3'
  ) {
    return {
      min: 10,
      max: Math.max(180, Math.ceil(tf.fontSizePt * 1.5)),
      step: 0.5,
    };
  }
  if (tf.field === 'title') {
    return {
      min: 6,
      max: Math.max(60, Math.ceil(tf.fontSizePt * 1.6)),
      step: 0.5,
    };
  }
  if (
    tf.field === 'runningLeft' ||
    tf.field === 'runningRight' ||
    tf.field === 'creditLabel' ||
    tf.field === 'creditValue' ||
    tf.field === 'meta'
  ) {
    return {
      min: 4,
      max: Math.max(32, Math.ceil(tf.fontSizePt * 2)),
      step: 0.1,
    };
  }
  return {
    min: 4,
    max: Math.max(48, Math.ceil(tf.fontSizePt * 1.8)),
    step: 0.2,
  };
}

interface FontSizeControlRowProps {
  label: string;
  valuePt: number;
  min: number;
  max: number;
  step: number;
  isActive: boolean;
  isOverridden: boolean;
  onChange: (nextPt: number) => void;
  onFocusField: () => void;
}

export const FontSizeControlRow: React.FC<FontSizeControlRowProps> = ({
  label,
  valuePt,
  min,
  max,
  step,
  isActive,
  isOverridden,
  onChange,
  onFocusField,
}) => {
  const [draft, setDraft] = useState(valuePt.toFixed(1));
  const [isEditingInput, setIsEditingInput] = useState(false);

  useEffect(() => {
    if (!isEditingInput) {
      setDraft(valuePt.toFixed(1));
    }
  }, [valuePt, isEditingInput]);

  const effectiveMin = Math.min(min, Math.floor(valuePt));
  const effectiveMax = Math.max(max, Math.ceil(valuePt));

  const commitDraft = () => {
    const parsed = parseFloat(draft);
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 500) {
      onChange(Number(parsed.toFixed(1)));
      setDraft(parsed.toFixed(1));
    } else {
      setDraft(valuePt.toFixed(1));
    }
    setIsEditingInput(false);
  };

  return (
    <div
      onClick={onFocusField}
      className={`space-y-1.5 rounded px-2 py-1.5 -mx-2 transition-colors ${
        isActive ? 'bg-[#1D4ED8]/[0.06] ring-1 ring-[#1D4ED8]/25' : 'hover:bg-[#F8F8F6]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span
          className={`truncate ${
            isActive ? 'font-medium text-[#1D4ED8]' : 'text-[#52525B]'
          }`}
        >
          {label}
          {isOverridden ? (
            <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-[#1D4ED8] align-middle" />
          ) : null}
        </span>

        <label className="inline-flex items-center gap-1 shrink-0">
          <input
            type="number"
            min={1}
            max={500}
            step={step}
            value={isEditingInput ? draft : Number(valuePt.toFixed(1))}
            onFocus={(e) => {
              onFocusField();
              setIsEditingInput(true);
              setDraft(valuePt.toFixed(1));
              e.currentTarget.select();
            }}
            onChange={(e) => {
              const raw = e.target.value;
              setDraft(raw);
              const parsed = parseFloat(raw);
              if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 500) {
                onChange(Number(parsed.toFixed(1)));
              }
            }}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setDraft(valuePt.toFixed(1));
                setIsEditingInput(false);
                e.currentTarget.blur();
              }
            }}
            aria-label={`${label}字号输入框`}
            className="w-14 rounded border border-[#D4D4D0] bg-white px-1.5 py-0.5 text-right font-mono text-[11px] text-[#18181B] tabular-nums outline-none focus:border-[#1D4ED8]"
          />
          <span className="font-mono text-[10px] text-[#71717A]">pt</span>
        </label>
      </div>

      <input
        type="range"
        min={effectiveMin}
        max={effectiveMax}
        step={step}
        value={valuePt}
        onFocus={onFocusField}
        onChange={(e) => {
          const next = parseFloat(e.target.value);
          if (!Number.isNaN(next)) onChange(next);
        }}
        className="w-full accent-[#1D4ED8]"
        aria-label={`${label}字号滑块`}
      />
    </div>
  );
};
