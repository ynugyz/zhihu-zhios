export function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    };
    return map[c] || c;
  });
}

export function pct(v: number, d = 1): string {
  return (v * 100).toFixed(d) + '%';
}

export function sgn(v: number, d = 2): string {
  const x = Math.abs(v) < 1e-9 ? 0 : v;
  return (x >= 0 ? '+' : '-') + Math.abs(x).toFixed(d);
}

export function svgPoint(svg: SVGSVGElement, evt: { clientX: number; clientY: number }): { x: number; y: number } {
  const pt = svg.createSVGPoint();
  pt.x = evt.clientX;
  pt.y = evt.clientY;
  const ctm = svg.getScreenCTM();
  return ctm ? pt.matrixTransform(ctm.inverse()) : { x: 0, y: 0 };
}

export function draggable(
  el: Element,
  svg: SVGSVGElement,
  onMove: (pt: { x: number; y: number }) => void,
  onKey?: (step: number, key: string) => void
): void {
  el.addEventListener('pointerdown', (ev) => {
    const e = ev as PointerEvent;
    e.preventDefault();
    try {
      (el as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer events
    }
    el.classList.add('is-dragging');
    if (el.hasAttribute('tabindex')) (el as HTMLElement).focus({ preventScroll: true });
    onMove(svgPoint(svg, e));

    const mv = (moveEv: Event) => onMove(svgPoint(svg, moveEv as PointerEvent));
    const up = (upEv: Event) => {
      el.removeEventListener('pointermove', mv);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.classList.remove('is-dragging');
      try {
        (el as HTMLElement).releasePointerCapture((upEv as PointerEvent).pointerId);
      } catch {
        // Ignore
      }
    };
    el.addEventListener('pointermove', mv);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  });

  if (onKey) {
    el.addEventListener('keydown', (ev) => {
      const e = ev as KeyboardEvent;
      const map: Record<string, number> = {
        ArrowLeft: -1,
        ArrowDown: -1,
        ArrowRight: 1,
        ArrowUp: 1,
        PageDown: -6,
        PageUp: 6
      };
      const k = map[e.key];
      if (k) {
        e.preventDefault();
        onKey(k * (e.shiftKey ? 5 : 1), e.key);
      }
    });
  }
}

export function pathOf(pts: Array<[number, number]>): string {
  return pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
}

export function vecArrow(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stroke: string,
  width = 3,
  sz = 9
): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const L = Math.hypot(dx, dy);
  if (L < 4) return '';
  const ux = dx / L;
  const uy = dy / L;
  const ex = L > 4 ? x2 - ux * 3.5 : x2;
  const ey = L > 4 ? y2 - uy * 3.5 : y2;
  const w = sz * 0.56;
  const bx = x2 - ux * sz;
  const by = y2 - uy * sz;
  return (
    `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"/>` +
    `<polygon points="${x2.toFixed(1)},${y2.toFixed(1)} ${(bx - uy * w).toFixed(1)},${(by + ux * w).toFixed(1)} ${(bx + uy * w).toFixed(1)},${(by - ux * w).toFixed(1)}" fill="${stroke}"/>`
  );
}

export function makeIsoFrame(
  X0: number,
  Y0: number,
  XW: number,
  YH: number,
  cxWorld: number,
  cyWorld: number,
  scale: number
) {
  const ox = X0 + XW / 2 - cxWorld * scale;
  const oy = Y0 + YH / 2 + cyWorld * scale;
  return {
    X0,
    Y0,
    XW,
    YH,
    scale,
    ox,
    oy,
    sx: (x: number) => ox + x * scale,
    sy: (y: number) => oy - y * scale,
    ux: (px: number) => (px - ox) / scale,
    uy: (py: number) => (oy - py) / scale
  };
}

function bondInt(F: number, c: number, Ti: number, y: number) {
  let P = 0;
  let mac = 0;
  let cv = 0;
  const C = F * c;
  const disc = 1 + y;
  for (let t = 1; t <= Ti; t++) {
    const cf = t === Ti ? F + C : C;
    const pv = cf / Math.pow(disc, t);
    P += pv;
    mac += t * pv;
    cv += t * (t + 1) * pv;
  }
  mac /= P;
  const mod = mac / disc;
  cv /= P * disc * disc;
  return { P, mac, mod, cv };
}

export function bondCalc(F: number, c: number, T: number, y: number) {
  const t0 = Math.max(1, Math.floor(T));
  const t1 = Math.max(1, Math.ceil(T));
  const fr = T - t0;
  const b0 = bondInt(F, c, t0, y);
  if (t0 === t1 || fr < 1e-6) return b0;
  const b1 = bondInt(F, c, t1, y);
  return {
    P: b0.P + (b1.P - b0.P) * fr,
    mac: b0.mac + (b1.mac - b0.mac) * fr,
    mod: b0.mod + (b1.mod - b0.mod) * fr,
    cv: b0.cv + (b1.cv - b0.cv) * fr
  };
}
