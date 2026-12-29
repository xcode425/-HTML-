import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  PortfolioDocumentState,
} from '../types/portfolio';
import {
  computeSlotImagePlacementMm,
  getOrderedSelectedPages,
  resolvePageGeometry,
} from './templates';
import {
  getPageBackgroundColor,
  parseHexRgb,
  resolveEffectiveFonts,
  resolveInkIsLight,
} from './appearance';
import { extractRichTextStyleRuns, stripRichTags } from './richText';
import { createProjectAssetId } from './projectAssets';

function escapeJsString(str: string): string {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r\n/g, '\\r')
    .replace(/\n/g, '\\r')
    .replace(/\r/g, '\\r');
}

function roundMm(val: number): string {
  return Number(val.toFixed(3)).toString();
}

export interface JsxMappingReport {
  pageCount: number;
  imageSlotCount: number;
  mappedImageCount: number;
  textFrameCount: number;
  chapterNames: string[];
  code: string;
}

/**
 * Generates Adobe InDesign ExtendScript (.jsx) using strict ES3 syntax
 * so it runs reliably in InDesign CS6 through CC 2025.
 * Uses the exact same A4 millimeter geometry and crop math as the HTML preview.
 */
export function generateInDesignJsx(state: PortfolioDocumentState): JsxMappingReport {
  const chapterById = new Map(state.chapters.map((c) => [c.id, c]));
  const selectedPages = getOrderedSelectedPages(state.chapters, state.pages);
  const selectedChapters = state.chapters.filter((ch) => ch.selected);

  const lines: string[] = [];
  let imageSlotCount = 0;
  let mappedImageCount = 0;
  let textFrameCount = 0;

  lines.push('// Adobe InDesign ExtendScript (ES3 compatible)');
  lines.push('// 由 A4 作品集 HTML 排版工作台依据当前版式与裁切参数生成');
  lines.push('// 运行方式：InDesign -> 窗口 -> 实用程序 -> 脚本 -> 双击本 .jsx 文件');
  lines.push('');
  lines.push('(function () {');
  lines.push('  var doc = app.documents.add();');
  lines.push('  doc.viewPreferences.horizontalMeasurementUnits = MeasurementUnits.MILLIMETERS;');
  lines.push('  doc.viewPreferences.verticalMeasurementUnits = MeasurementUnits.MILLIMETERS;');
  lines.push('  doc.viewPreferences.rulerOrigin = RulerOrigin.PAGE_ORIGIN;');
  lines.push('');
  lines.push('  doc.documentPreferences.pageWidth = "' + A4_WIDTH_MM + 'mm";');
  lines.push('  doc.documentPreferences.pageHeight = "' + A4_HEIGHT_MM + 'mm";');
  lines.push('  doc.documentPreferences.facingPages = ' + (state.settings.jsxFacingPages ? 'true' : 'false') + ';');
  lines.push('  doc.documentPreferences.pagesPerDocument = ' + Math.max(1, selectedPages.length) + ';');
  lines.push('  doc.documentPreferences.pageOrientation = PageOrientation.PORTRAIT;');
  lines.push('');
  lines.push('  // 素材依次从 JSX 配置目录和作品集项目素材目录查找');
  lines.push('  var scriptFile = File($.fileName);');
  lines.push('  var baseFolder = scriptFile.parent;');
  lines.push('  var ASSETS_REL_PATH = "' + escapeJsString(state.settings.jsxAssetsBasePath || './assets') + '";');
  lines.push('  var PROJECT_ROOT_PATH = "D:/XLstudio_Person/03_Project/02_当前工程/04_个人作品集/个人zine";');
  lines.push('  var PROJECT_DATA_PATH = PROJECT_ROOT_PATH + "/01-项目数据";');
  lines.push('  var PROJECT_ASSETS_PATH = PROJECT_ROOT_PATH + "/02-项目素材";');
  lines.push('  var PROJECT_ASSET_LINKS_PATH = PROJECT_DATA_PATH + "/素材链接";');
  lines.push('  var PROJECT_OUTPUT_PATH = PROJECT_ROOT_PATH + "/02-产出";');
  lines.push('  var projectAssetCache = {};');
  lines.push('  function findProjectAssetByName(folder, fileName) {');
  lines.push('    if (!folder.exists) return null;');
  lines.push('    var folderPath = folder.fsName.replace(/\\\\/g, "/").toLowerCase();');
  lines.push('    if (folderPath === PROJECT_DATA_PATH.toLowerCase() || folderPath.indexOf(PROJECT_DATA_PATH.toLowerCase() + "/") === 0) return null;');
  lines.push('    if (folderPath === PROJECT_OUTPUT_PATH.toLowerCase() || folderPath.indexOf(PROJECT_OUTPUT_PATH.toLowerCase() + "/") === 0) return null;');
  lines.push('    var entries = folder.getFiles();');
  lines.push('    for (var i = 0; i < entries.length; i++) {');
  lines.push('      if (entries[i] instanceof Folder) {');
  lines.push('        var nested = findProjectAssetByName(entries[i], fileName);');
  lines.push('        if (nested) return nested;');
  lines.push('      } else if (entries[i].name.toLowerCase() === fileName.toLowerCase()) return entries[i];');
  lines.push('    }');
  lines.push('    return null;');
  lines.push('  }');
  lines.push('');
  lines.push('  function resolveAssetFile(relPath, assetId) {');
  lines.push('    if (assetId) {');
  lines.push('      var aliasExtMatch = relPath.match(/\\.[^/.]+$/);');
  lines.push('      var aliasFile = new File(PROJECT_ASSET_LINKS_PATH + "/" + assetId + (aliasExtMatch ? aliasExtMatch[0] : ""));');
  lines.push('      if (aliasFile.exists) return aliasFile;');
  lines.push('    }');
  lines.push('    var fullPath = baseFolder.fsName + "/" + ASSETS_REL_PATH.replace(/^\\.\\//, "") + "/" + relPath;');
  lines.push('    var f = new File(fullPath);');
  lines.push('    if (f.exists) return f;');
  lines.push('    var projectPath = PROJECT_ASSETS_PATH + "/" + relPath;');
  lines.push('    f = new File(projectPath);');
  lines.push('    if (f.exists) return f;');
  lines.push('    var fileName = relPath.split(/[\\\\/]/).pop();');
  lines.push('    if (!projectAssetCache[fileName]) projectAssetCache[fileName] = findProjectAssetByName(new Folder(PROJECT_ROOT_PATH), fileName) || false;');
  lines.push('    return projectAssetCache[fileName] || null;');
  lines.push('  }');
  lines.push('');
  lines.push('  function ensureLayer(name, printable) {');
  lines.push('    var layer = doc.layers.itemByName(name);');
  lines.push('    if (!layer.isValid) {');
  lines.push('      layer = doc.layers.add({ name: name });');
  lines.push('    }');
  lines.push('    layer.printable = printable;');
  lines.push('    return layer;');
  lines.push('  }');
  lines.push('');
  lines.push('  var bgLayer = ensureLayer("背景色层", true);');
  lines.push('  var imageLayer = ensureLayer("图片框层", true);');
  lines.push('  var ruleLayer = ensureLayer("分隔线层", true);');
  lines.push('  var textLayer = ensureLayer("文字框层", true);');
  if (state.settings.jsxIncludeIdLayer) {
    lines.push('  var refLayer = ensureLayer("参考编号层（不打印）", false);');
  }
  lines.push('');
  lines.push('  function addColorIfMissing(name, rgb) {');
  lines.push('    var c = doc.colors.itemByName(name);');
  lines.push('    if (!c.isValid) {');
  lines.push('      c = doc.colors.add({ name: name, model: ColorModel.PROCESS, space: ColorSpace.RGB, colorValue: rgb });');
  lines.push('    }');
  lines.push('    return c;');
  lines.push('  }');
  lines.push('');
  lines.push('  var placeholderFill = addColorIfMissing("PlaceholderGray", [244, 244, 242]);');
  lines.push('  var placeholderStroke = addColorIfMissing("PlaceholderLine", [198, 198, 194]);');
  lines.push('  var ruleColor = addColorIfMissing("RuleInk", [212, 212, 208]);');
  lines.push('  var inkDark = addColorIfMissing("InkDark", [24, 24, 27]);');
  lines.push('  var inkMuted = addColorIfMissing("InkMuted", [82, 82, 91]);');
  lines.push('  var inkLight = addColorIfMissing("InkLight", [245, 245, 244]);');
  lines.push('  var inkLightMuted = addColorIfMissing("InkLightMuted", [212, 212, 216]);');
  lines.push('  var refColor = addColorIfMissing("RefCobalt", [29, 78, 216]);');
  lines.push('');
  lines.push('  var missingLinks = [];');
  lines.push('');

  selectedPages.forEach((page, pageIndex) => {
    const chapter = chapterById.get(page.chapterId);
    const folderName = chapter?.folderName ?? '未分类';
    const geo = resolvePageGeometry(page);

    lines.push('  // --- 第 ' + (pageIndex + 1) + ' 页: ' + escapeJsString(folderName) + ' / ' + escapeJsString(page.label) + ' (' + page.templateId + ') ---');
    lines.push('  (function () {');
    lines.push('    var page = doc.pages[' + pageIndex + '];');
    const bgColor = getPageBackgroundColor(page);
    const lightInk = resolveInkIsLight(page);
    const effectiveFonts = resolveEffectiveFonts(page, state.settings.fonts);

    lines.push('    page.marginPreferences.top = 14;');
    lines.push('    page.marginPreferences.bottom = 14;');
    lines.push('    page.marginPreferences.left = 14;');
    lines.push('    page.marginPreferences.right = 14;');
    lines.push('');

    if (bgColor !== '#FFFFFF') {
      const [br, bg, bb] = parseHexRgb(bgColor);
      const swatchName = `Bg_${bgColor.slice(1)}`;
      lines.push('    var pageBgSwatch = addColorIfMissing("' + swatchName + '", [' + br + ', ' + bg + ', ' + bb + ']);');
      lines.push('    page.rectangles.add(bgLayer, {');
      lines.push('      geometricBounds: [0, 0, ' + A4_HEIGHT_MM + ', ' + A4_WIDTH_MM + '],');
      lines.push('      fillColor: pageBgSwatch,');
      lines.push('      strokeWeight: 0,');
      lines.push('      label: "page-bg"');
      lines.push('    });');
      lines.push('');
    }

    // Structural hairline rules
    geo.rules.forEach((rule, ruleIdx) => {
      let strokeVar: string;
      const resolvedRuleHex = (rule.color ?? '#D4D4D0').toUpperCase();
      if (lightInk) {
        strokeVar =
          resolvedRuleHex === '#18181B' || resolvedRuleHex === '#111111'
            ? 'inkLight'
            : 'inkLightMuted';
      } else if (resolvedRuleHex === '#18181B' || resolvedRuleHex === '#111111') {
        strokeVar = 'inkDark';
      } else if (resolvedRuleHex === '#D4D4D0') {
        strokeVar = 'ruleColor';
      } else {
        const [rr, rg, rb] = parseHexRgb(resolvedRuleHex);
        const ruleSwatch = `ruleCustom_${ruleIdx}_${resolvedRuleHex.slice(1)}`;
        lines.push('    var ' + ruleSwatch + ' = addColorIfMissing("Rule_' + resolvedRuleHex.slice(1) + '", [' + rr + ', ' + rg + ', ' + rb + ']);');
        strokeVar = ruleSwatch;
      }
      lines.push('    var rLine = page.graphicLines.add(ruleLayer, {');
      lines.push('      geometricBounds: [' + roundMm(rule.y1) + ', ' + roundMm(rule.x1) + ', ' + roundMm(rule.y2) + ', ' + roundMm(rule.x2) + '],');
      lines.push('      strokeWeight: "' + roundMm(rule.thicknessMm ?? 0.25) + 'mm",');
      lines.push('      strokeColor: ' + strokeVar);
      lines.push('    });');
    });

    // Image frames + exact crop bounds
    geo.imageSlots.forEach((slot) => {
      imageSlotCount += 1;
      const crop = state.crops[slot.id];
      const activeImageIndex = crop?.activeImageIndex ?? 0;
      const activeMetadata = state.slotImageMetadata?.[slot.id]?.[activeImageIndex];
      const activeImageFileName = activeMetadata?.fileName || crop?.fileName;
      const activeAssetId = activeMetadata?.assetId || crop?.assetId || createProjectAssetId(slot.id, activeImageIndex + 1);
      const extMatch = activeImageFileName?.match(/\.[^/.]+$/);
      const ext = extMatch ? extMatch[0] : '.jpg';
      const relFile = folderName + '/' + slot.id + ext;
      const altRelFile = activeImageFileName ? folderName + '/' + activeImageFileName : relFile;

      const shapeFn = slot.circular ? 'page.ovals.add' : 'page.rectangles.add';
      lines.push('');
      lines.push('    // 图片框编号: ' + slot.id + ' (' + escapeJsString(slot.role) + ')');
      lines.push('    var rect = ' + shapeFn + '(imageLayer, {');
      lines.push('      geometricBounds: [' + roundMm(slot.y) + ', ' + roundMm(slot.x) + ', ' + roundMm(slot.y + slot.h) + ', ' + roundMm(slot.x + slot.w) + '],');
      lines.push('      fillColor: placeholderFill,');
      lines.push('      strokeColor: placeholderStroke,');
      lines.push('      strokeWeight: "0.25mm",');
      lines.push('      label: "' + escapeJsString(slot.id) + '"');
      lines.push('    });');
      lines.push('    rect.contentType = ContentType.GRAPHIC_TYPE;');

      if (crop) {
        mappedImageCount += 1;
        const placement = computeSlotImagePlacementMm(
          slot,
          crop.naturalWidth,
          crop.naturalHeight,
          crop.scale,
          crop.offsetX,
          crop.offsetY
        );
        const gx1 = slot.x + placement.left;
        const gy1 = slot.y + placement.top;
        const gx2 = gx1 + placement.width;
        const gy2 = gy1 + placement.height;

        lines.push('    var imgFile = resolveAssetFile("' + escapeJsString(relFile) + '", "' + escapeJsString(activeAssetId) + '") || resolveAssetFile("' + escapeJsString(altRelFile) + '", "' + escapeJsString(activeAssetId) + '");');
        lines.push('    if (imgFile) {');
        lines.push('      var placed = rect.place(imgFile)[0];');
        lines.push('      rect.fillColor = "None";');
        lines.push('      rect.strokeWeight = 0;');
        lines.push('      // 复现 HTML 裁切参数: scale=' + crop.scale.toFixed(3) + ', offsetX=' + crop.offsetX.toFixed(4) + ', offsetY=' + crop.offsetY.toFixed(4));
        lines.push('      placed.geometricBounds = [' + roundMm(gy1) + ', ' + roundMm(gx1) + ', ' + roundMm(gy2) + ', ' + roundMm(gx2) + '];');
        lines.push('    } else {');
        lines.push('      missingLinks.push("' + escapeJsString(slot.id + ' -> ' + relFile) + '");');
        lines.push('    }');
      } else {
        lines.push('    var tryFile = resolveAssetFile("' + escapeJsString(relFile) + '", "' + escapeJsString(activeAssetId) + '");');
        lines.push('    if (tryFile) {');
        lines.push('      rect.place(tryFile);');
        lines.push('      rect.fit(FitOptions.FILL_PROPORTIONALLY);');
        lines.push('      rect.fit(FitOptions.CENTER_CONTENT);');
        lines.push('      rect.fillColor = "None";');
        lines.push('      rect.strokeWeight = 0;');
        lines.push('    }');
      }

      if (['p-02-story-l', 'p-02-story-r'].includes(page.id) && slot.caption.trim()) {
        lines.push('    var caption = page.textFrames.add(textLayer, {');
        lines.push('      geometricBounds: [' + roundMm(slot.y + slot.h + 1) + ', ' + roundMm(slot.x) + ', ' + roundMm(slot.y + slot.h + 6) + ', ' + roundMm(slot.x + slot.w) + '],');
        lines.push('      contents: "' + escapeJsString(slot.caption) + '"');
        lines.push('    });');
        lines.push('    caption.parentStory.pointSize = 8;');
        lines.push('    caption.parentStory.paragraphs.everyItem().justification = Justification.RIGHT_ALIGN;');
      }

      if (state.settings.jsxIncludeIdLayer) {
        lines.push('    var tag = page.textFrames.add(refLayer, {');
        lines.push('      geometricBounds: [' + roundMm(slot.y + 2) + ', ' + roundMm(slot.x + 2) + ', ' + roundMm(slot.y + 10) + ', ' + roundMm(slot.x + Math.min(slot.w - 4, 48)) + '],');
        lines.push('      contents: "' + escapeJsString(slot.id + ' · ' + slot.role) + '"');
        lines.push('    });');
        lines.push('    tag.parentStory.pointSize = 8;');
        lines.push('    tag.parentStory.fillColor = refColor;');
      }
    });

    // Text frames
    geo.textFrames.forEach((tf) => {
      const rawValue = page.content[tf.field] ?? '';
      const value = stripRichTags(rawValue);
      const richStyleRuns = extractRichTextStyleRuns(rawValue);
      const hasText = value.trim().length > 0;
      if (!hasText && !state.settings.jsxIncludeEmptyFrames) return;
      textFrameCount += 1;

      const contentText = hasText ? value : '[预留: ' + tf.hint + ']';
      const justification =
        tf.align === 'right'
          ? 'Justification.RIGHT_ALIGN'
          : tf.align === 'center'
            ? 'Justification.CENTER_ALIGN'
            : tf.align === 'justify'
              ? 'Justification.LEFT_JUSTIFIED'
              : 'Justification.LEFT_ALIGN';

      lines.push('');
      lines.push('    // 文本框: ' + tf.field + (hasText ? '' : ' (空预留区)'));
      lines.push('    var tf = page.textFrames.add(textLayer, {');
      lines.push('      geometricBounds: [' + roundMm(tf.y) + ', ' + roundMm(tf.x) + ', ' + roundMm(tf.y + tf.h) + ', ' + roundMm(tf.x + tf.w) + '],');
      lines.push('      contents: "' + escapeJsString(contentText) + '",');
      lines.push('      label: "' + escapeJsString(page.code + '-' + tf.field) + '"');
      lines.push('    });');
      const isBodyText = tf.field === 'body' || tf.field === 'secondary';
      const framePointSize = isBodyText ? 10 : tf.fontSizePt;
      lines.push('    tf.parentStory.pointSize = ' + framePointSize + ';');
      lines.push('    tf.parentStory.leading = ' + Number((framePointSize * tf.lineHeight).toFixed(2)) + ';');
      if (tf.paddingTopMm) {
        const topInsetPt = Number((tf.paddingTopMm * 72 / 25.4).toFixed(2));
        lines.push('    tf.textFramePreferences.insetSpacing = [' + topInsetPt + ', 0, 0, 0];');
      }
      if (isBodyText && hasText) {
        lines.push('    for (var ci = 0; ci < tf.parentStory.characters.length; ci++) {');
        lines.push('      var cc = String(tf.parentStory.characters[ci].contents).charCodeAt(0);');
        lines.push('      var isCjk = (cc >= 0x2E80 && cc <= 0xA4CF) || (cc >= 0xF900 && cc <= 0xFAFF);');
        lines.push('      tf.parentStory.characters[ci].pointSize = isCjk ? 10 : 8.5;');
        lines.push('    }');
      }
      lines.push('    tf.parentStory.justification = ' + justification + ';');
      if (tf.hyphenate) {
        lines.push('    tf.parentStory.hyphenation = true;');
      }
      const tfHex = tf.color.toUpperCase();
      const isPrimaryDark = tfHex === '#18181B' || tfHex === '#111111';
      const isNeutralGray =
        isPrimaryDark ||
        tfHex === '#27272A' ||
        tfHex === '#3F3F46' ||
        tfHex === '#52525B' ||
        tfHex === '#71717A' ||
        tfHex === '#A1A1AA';
      let fillVar: string;
      if (lightInk && isNeutralGray) {
        fillVar = isPrimaryDark ? 'inkLight' : 'inkLightMuted';
      } else if (isNeutralGray) {
        fillVar = hasText && isPrimaryDark ? 'inkDark' : 'inkMuted';
      } else {
        const [tr, tg, tb] = parseHexRgb(tfHex);
        const swatchVar = `inkCustom_${tf.field}_${tfHex.slice(1)}`;
        lines.push('    var ' + swatchVar + ' = addColorIfMissing("Ink_' + tfHex.slice(1) + '", [' + tr + ', ' + tg + ', ' + tb + ']);');
        fillVar = swatchVar;
      }
      lines.push('    tf.parentStory.fillColor = ' + fillVar + ';');
      richStyleRuns.forEach((run, runIndex) => {
        const start = Math.max(0, run.start);
        const end = Math.min(contentText.length, run.end);
        if (end <= start) return;
        const characterRange = 'tf.parentStory.characters.itemByRange(' + start + ', ' + (end - 1) + ')';
        if (typeof run.fontSizePt === 'number' && run.fontSizePt > 0) {
          lines.push('    ' + characterRange + '.pointSize = ' + run.fontSizePt + ';');
        }
        if (run.color) {
          const [ir, ig, ib] = parseHexRgb(run.color);
          const inlineSwatch = `inlineInk_${tf.field}_${runIndex}_${run.color.slice(1)}`;
          lines.push('    var ' + inlineSwatch + ' = addColorIfMissing("Ink_' + run.color.slice(1) + '", [' + ir + ', ' + ig + ', ' + ib + ']);');
          lines.push('    ' + characterRange + '.fillColor = ' + inlineSwatch + ';');
        }
      });
      const isDisplay =
        tf.field === 'displayNum' ||
        tf.field === 'displayLine1' ||
        tf.field === 'displayLine2' ||
        tf.field === 'displayLine3' ||
        tf.field === 'title';
      const hasCjk = /[\u4e00-\u9fff]/.test(contentText);
      const preferredFont = hasCjk
        ? effectiveFonts.cjkFont
        : isDisplay && effectiveFonts.displayFont
          ? effectiveFonts.displayFont
          : effectiveFonts.latinFont;
      if (preferredFont) {
        lines.push('    try { tf.parentStory.appliedFont = app.fonts.itemByName("' + escapeJsString(preferredFont) + '" + String.fromCharCode(9) + "Regular"); } catch (e) {}');
      }
      if (tf.paragraphGapMm) {
        lines.push('    tf.parentStory.spaceAfter = ' + roundMm(tf.paragraphGapMm) + ';');
      }
      if (tf.verticalRl) {
        lines.push('    tf.parentStory.storyPreferences.storyOrientation = HorizontalOrVertical.VERTICAL;');
      }
      if (tf.rotateDeg) {
        const ccwAngle = -tf.rotateDeg;
        lines.push('    // 与 HTML transform-origin: left top; rotate(' + tf.rotateDeg + 'deg) 对应的逆时针旋转');
        lines.push('    tf.transform(CoordinateSpaces.PASTEBOARD_COORDINATES, AnchorPoint.TOP_LEFT_ANCHOR, app.transformationMatrices.add({ counterclockwiseRotationAngle: ' + ccwAngle + ' }));');
      }
    });

    lines.push('  })();');
    lines.push('');
  });

  lines.push('  // Ensure placeholder and auxiliary text frames use the workbench fonts.');
  lines.push('  var __latinFont = app.fonts.itemByName("Plus Jakarta Sans" + String.fromCharCode(9) + "Regular");');
  lines.push('  var __cjkFont = app.fonts.itemByName("Noto Sans SC" + String.fromCharCode(9) + "Regular");');
  lines.push('  for (var __fontFrameIndex = 0; __fontFrameIndex < doc.textFrames.length; __fontFrameIndex++) {');
  lines.push('    var __fontStory = doc.textFrames[__fontFrameIndex].parentStory;');
  lines.push('    if (!__fontStory.characters.length) continue;');
  lines.push('    var __fontName = __fontStory.characters[0].appliedFont.name;');
  lines.push('    if (__fontName.indexOf("Minion Pro") < 0) continue;');
  lines.push('    for (var __fontCharIndex = 0; __fontCharIndex < __fontStory.characters.length; __fontCharIndex++) {');
  lines.push('      var __fontCharCode = String(__fontStory.characters[__fontCharIndex].contents).charCodeAt(0);');
  lines.push('      var __fontIsCjk = (__fontCharCode >= 0x2E80 && __fontCharCode <= 0xA4CF) || (__fontCharCode >= 0xF900 && __fontCharCode <= 0xFAFF);');
  lines.push('      __fontStory.characters[__fontCharIndex].appliedFont = __fontIsCjk ? __cjkFont : __latinFont;');
  lines.push('    }');
  lines.push('  }');
  lines.push('  var __projectOutputFolder = new Folder(PROJECT_OUTPUT_PATH);');
  lines.push('  if (!__projectOutputFolder.exists) __projectOutputFolder.create();');
  lines.push('  function __twoDigits(value) { return value < 10 ? "0" + value : String(value); }');
  lines.push('  var __now = new Date();');
  lines.push('  var __inddName = "portfolio-a4-layout-" + __now.getFullYear() + __twoDigits(__now.getMonth() + 1) + __twoDigits(__now.getDate()) + "-" + __twoDigits(__now.getHours()) + __twoDigits(__now.getMinutes()) + __twoDigits(__now.getSeconds()) + ".indd";');
  lines.push('  doc.save(new File(__projectOutputFolder.fsName + "/" + __inddName));');
  lines.push('  if (missingLinks.length > 0) {');
  lines.push('    alert("已完成版式导入，并保存至项目产出目录，但有 " + missingLinks.length + " 张图片未在素材目录中找到：\\n" + missingLinks.slice(0, 12).join("\\n"));');
  lines.push('  } else {');
  lines.push('    alert("已完成 A4 作品集导入，共 ' + selectedPages.length + ' 页，并已保存至个人zine/02-产出。");');
  lines.push('  }');
  lines.push('})();');

  return {
    pageCount: selectedPages.length,
    imageSlotCount,
    mappedImageCount,
    textFrameCount,
    chapterNames: selectedChapters.map((c) => `${c.number} ${c.name}`),
    code: lines.join('\n'),
  };
}
