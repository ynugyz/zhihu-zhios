import type { SwissTheme } from '../lib/share-hash.js';

export interface PosterRenderPayload {
  theme: SwissTheme;
  cartPill: string;
  questionTitle: string;
  rankText: string;
  betDisplay: string;
  truthDisplay: string;
  deltaDisplay: string;
  isGenius: boolean;
  punchline: string;
  attributionLine: string;
  kanshanImg: HTMLImageElement | null;
  kanshanEnabled: boolean;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 4
): number {
  const tokens = text.match(/[A-Za-z0-9.+%-]+|[，。！？；：、）》」】]|./g) || Array.from(text);
  const noLeadRe = /^[，。！？；：、）》」】%]/;
  const lines: string[] = [];
  let line = '';

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const testLine = line + tok;
    if (ctx.measureText(testLine).width > maxWidth && line.length > 0 && !noLeadRe.test(tok)) {
      lines.push(line);
      line = tok;
      if (lines.length >= maxLines - 1) {
        const rest = tok + tokens.slice(i + 1).join('');
        lines.push(ctx.measureText(rest).width > maxWidth ? `${rest.slice(0, 22)}…` : rest);
        line = '';
        break;
      }
    } else {
      line = testLine;
    }
  }
  if (line) lines.push(line);

  lines.slice(0, maxLines).forEach((ln, idx) => {
    ctx.fillText(ln, x, y + idx * lineHeight);
  });
  return Math.min(lines.length, maxLines);
}

function drawCrosshair(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, stroke: string): void {
  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(cx - size, cy);
  ctx.lineTo(cx + size, cy);
  ctx.moveTo(cx, cy - size);
  ctx.lineTo(cx, cy + size);
  ctx.stroke();
  ctx.restore();
}

function drawRule(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stroke: string,
  width = 1
): void {
  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

export function renderPopPosterCanvas(canvas: HTMLCanvasElement, p: PosterRenderPayload): string {
  const W = 900;
  const H = 1200;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const isInk = p.theme === 'swiss-ink';
  const pal = isInk
    ? {
        page: '#11100F',
        sheet: '#191816',
        band: '#22201D',
        specimenMat: '#EAE5DA',
        ink: '#F4F1EA',
        sub: '#BDB7AD',
        monument: '#45413B',
        line: '#2F2C28',
        gridFaint: 'rgba(244, 241, 234, 0.04)',
        cinnabar: '#E84738',
        cinnabarSoft: '#2D1917',
        pine: '#3EB07A',
        pineSoft: '#15281F',
        ochre: '#E09F3E',
        topBar: '#E84738',
        onTopBar: '#11100F'
      }
    : {
        page: '#F7F5F0',
        sheet: '#FCFBF8',
        band: '#EFECE4',
        specimenMat: '#F2EFE8',
        ink: '#11100F',
        sub: '#3E3A36',
        monument: '#1F1D1B',
        line: '#CCC6BA',
        gridFaint: 'rgba(17, 16, 15, 0.05)',
        cinnabar: '#D12B1E',
        cinnabarSoft: '#F9E6E4',
        pine: '#155D3E',
        pineSoft: '#E2EFE8',
        ochre: '#A86814',
        topBar: '#11100F',
        onTopBar: '#FCFBF8'
      };

  const SERIF = '"Noto Serif SC", "Source Han Serif SC", "Songti SC", Georgia, serif';
  const SANS = '"Inter", "Helvetica Neue", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
  const MONO = '"JetBrains Mono", ui-monospace, Consolas, monospace';

  // 0. 暖纸 / 深墨大底 + 60px 模数网格
  ctx.fillStyle = pal.page;
  ctx.fillRect(0, 0, W, H);

  for (let gx = 60; gx < W; gx += 60) {
    drawRule(ctx, gx, 0, gx, H, pal.gridFaint, 1);
  }
  for (let gy = 60; gy < H; gy += 60) {
    drawRule(ctx, 0, gy, W, gy, pal.gridFaint, 1);
  }

  // 四角套准十字标
  drawCrosshair(ctx, 24, 24, 8, pal.sub);
  drawCrosshair(ctx, W - 24, 24, 8, pal.sub);
  drawCrosshair(ctx, 24, H - 24, 8, pal.sub);
  drawCrosshair(ctx, W - 24, H - 24, 8, pal.sub);

  // 1. 锐利直角主版心 (x=44, y=44, w=812, h=1112, 零圆角)
  const SX = 44;
  const SY = 44;
  const SW = 812;
  const SH = 1112;

  ctx.fillStyle = pal.sheet;
  ctx.fillRect(SX, SY, SW, SH);
  ctx.strokeStyle = pal.monument;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(SX, SY, SW, SH);

  // 2. 顶部主色结构条 + 朱砂红副压条 (44..72)
  ctx.fillStyle = pal.topBar;
  ctx.fillRect(SX, SY, SW, 20);
  ctx.fillStyle = pal.cinnabar;
  ctx.fillRect(SX, SY + 20, SW, 6);

  // 3. 刊头区 (70..174)
  ctx.fillStyle = pal.cinnabar;
  ctx.fillRect(78, 92, 48, 48);
  ctx.fillStyle = '#FCFBF8';
  ctx.font = `800 28px ${SERIF}`;
  ctx.textAlign = 'center';
  ctx.fillText('悟', 102, 126);

  ctx.textAlign = 'left';
  ctx.fillStyle = pal.ink;
  ctx.font = `800 38px ${SANS}`;
  ctx.fillText('知悟 · ZhiOS', 142, 121);

  ctx.fillStyle = pal.sub;
  ctx.font = `600 16px ${SANS}`;
  ctx.fillText('知乎活真源上的 30 秒盲押验真 × 一句闭卷', 142, 148);

  ctx.textAlign = 'right';
  ctx.fillStyle = pal.cinnabar;
  ctx.font = `800 15px ${MONO}`;
  ctx.fillText('COGNITIVE AUDIT CARD', 822, 110);
  ctx.fillStyle = pal.sub;
  ctx.font = `700 13px ${SANS}`;
  ctx.fillText(isInk ? '知乎认知验真战报 · 深墨版' : '知乎认知验真战报 · 暖纸版', 822, 134);

  drawRule(ctx, SX, 174, SX + SW, 174, pal.monument, 2.5);

  // 4. 建筑索引号 + 议题题录区 (174..358)
  const slotMatch = p.cartPill.match(/0([1-5])/);
  const idxNum = slotMatch ? `0${slotMatch[1]}` : '01';

  ctx.textAlign = 'left';
  ctx.fillStyle = pal.cinnabar;
  ctx.font = `800 54px ${MONO}`;
  ctx.fillText(`${idxNum}/`, 78, 244);

  ctx.fillStyle = pal.ink;
  ctx.fillRect(192, 198, 252, 28);
  ctx.fillStyle = pal.sheet;
  ctx.font = `800 15px ${MONO}`;
  ctx.fillText(p.cartPill.toUpperCase(), 204, 217);

  ctx.fillStyle = pal.ink;
  ctx.font = `800 29px ${SERIF}`;
  wrapCanvasText(ctx, p.questionTitle, 78, 286, 744, 40, 2);

  drawRule(ctx, SX, 358, SX + SW, 358, pal.monument, 2.5);

  // 5. 超大 Δ 战报核心区 (358..592)
  ctx.fillStyle = pal.band;
  ctx.fillRect(SX + 1.5, 359.5, SW - 3, 231);

  const verdictColor = p.isGenius ? pal.pine : pal.cinnabar;
  ctx.fillStyle = verdictColor;
  ctx.fillRect(SX + 1.5, 359.5, 10, 231);

  // 左栏：定性裁决 (x=78..424)
  ctx.textAlign = 'left';
  ctx.fillStyle = pal.ink;
  ctx.font = `800 14px ${MONO}`;
  ctx.fillText('01 / EMPIRICAL VERDICT', 78, 402);

  ctx.fillStyle = verdictColor;
  ctx.font = `800 24px ${SERIF}`;
  wrapCanvasText(ctx, p.rankText, 78, 464, 342, 36, 2);

  ctx.fillStyle = pal.sub;
  ctx.font = `600 16px ${SANS}`;
  ctx.fillText('第一直觉盲押 vs 边界实测真值', 78, 548);

  // 中轴 2px 建筑分隔栏
  drawRule(ctx, 434, 358, 434, 592, pal.monument, 2);

  // 右栏：超大展示级 Δ 数字
  ctx.textAlign = 'right';
  ctx.fillStyle = pal.ink;
  ctx.font = `800 14px ${MONO}`;
  ctx.fillText('02 / INTUITION DELTA (Δ)', 822, 402);

  ctx.fillStyle = verdictColor;
  const deltaText = p.deltaDisplay;
  ctx.font = deltaText.length >= 7 ? `800 84px ${MONO}` : `800 98px ${MONO}`;
  ctx.fillText(deltaText, 822, 508);

  ctx.fillStyle = pal.sub;
  ctx.font = `700 13px ${MONO}`;
  ctx.fillText('MEASURED COGNITIVE DEVIATION', 822, 552);

  drawRule(ctx, SX, 592, SX + SW, 592, pal.monument, 2.5);

  // 6. 锐利直角三格精密对账栏 (592..768)
  const colW = SW / 3;
  const ledgerCols = [
    { code: '01 / BLIND BET', label: '我的直觉盲押', val: p.betDisplay, color: pal.ink },
    { code: '02 / EMPIRICAL TRUTH', label: '实验精确真值', val: p.truthDisplay, color: pal.pine },
    { code: '03 / DEVIATION Δ', label: '直觉偏差幅度', val: p.deltaDisplay, color: pal.cinnabar }
  ];

  ledgerCols.forEach((col, idx) => {
    const cx = SX + idx * colW;
    if (idx > 0) {
      drawRule(ctx, cx, 592, cx, 768, pal.monument, 1.5);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.sub;
    ctx.font = `800 13px ${MONO}`;
    ctx.fillText(col.code, cx + 26, 626);

    ctx.fillStyle = pal.ink;
    ctx.font = `700 17px ${SANS}`;
    ctx.fillText(col.label, cx + 26, 654);

    ctx.fillStyle = col.color;
    ctx.font = `800 48px ${MONO}`;
    ctx.fillText(col.val, cx + 26, 728);
  });

  drawRule(ctx, SX, 768, SX + SW, 768, pal.monument, 2.5);

  // 7. 证伪归因与看山标本观察窗 (768..1030)
  let textX = 78;
  let textW = 744;

  if (p.kanshanEnabled && p.kanshanImg && p.kanshanImg.complete && p.kanshanImg.naturalWidth > 0) {
    ctx.fillStyle = pal.page;
    ctx.fillRect(78, 796, 160, 192);
    ctx.strokeStyle = pal.monument;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(78, 796, 160, 192);

    ctx.fillStyle = pal.specimenMat;
    ctx.fillRect(92, 810, 132, 132);
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(92, 810, 132, 132);

    ctx.drawImage(p.kanshanImg, 104, 822, 108, 108);

    ctx.textAlign = 'center';
    ctx.fillStyle = pal.ink;
    ctx.font = `800 12px ${MONO}`;
    ctx.fillText('PLATE · K01', 158, 968);

    textX = 266;
    textW = 556;
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = pal.cinnabar;
  ctx.font = `800 14px ${MONO}`;
  ctx.fillText('03 / PREMISE ATTRIBUTION & FALSIFICATION', textX, 810);

  ctx.fillStyle = pal.ink;
  ctx.font = `700 21px ${SANS}`;
  const usedLines = wrapCanvasText(ctx, p.punchline, textX, 850, textW, 34, 4);

  ctx.fillStyle = pal.pine;
  ctx.font = `700 16px ${SANS}`;
  wrapCanvasText(ctx, p.attributionLine, textX, 862 + usedLines * 34, textW, 27, 2);

  drawRule(ctx, SX, 1030, SX + SW, 1030, pal.monument, 2.5);

  // 8. 底栏版记与「知悟 · ZhiOS」朱砂红方印 (1030..1156)
  ctx.textAlign = 'left';
  ctx.fillStyle = pal.ink;
  ctx.font = `800 20px ${SANS}`;
  ctx.fillText('知乎活真源盲押验真战报 · 30 秒亲手证伪直觉', 78, 1080);

  ctx.fillStyle = pal.sub;
  ctx.font = `600 15px ${SANS}`;
  ctx.fillText('实测直觉偏差 · 拒绝争议问答「赞同收藏 = 以为懂了」', 78, 1114);

  // 朱砂红直角方印
  const sealX = 636;
  const sealY = 1050;
  const sealW = 186;
  const sealH = 82;
  ctx.save();
  ctx.strokeStyle = pal.cinnabar;
  ctx.lineWidth = 3;
  ctx.strokeRect(sealX, sealY, sealW, sealH);

  ctx.fillStyle = pal.cinnabar;
  ctx.fillRect(sealX, sealY, sealW, 26);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FCFBF8';
  ctx.font = `800 12px ${SANS}`;
  ctx.fillText('VERIFIED · 验真', sealX + sealW / 2, sealY + 18);

  ctx.fillStyle = pal.cinnabar;
  ctx.font = `800 23px ${SERIF}`;
  ctx.fillText('知悟 · ZhiOS', sealX + sealW / 2, sealY + 62);
  ctx.restore();

  return canvas.toDataURL('image/png');
}
