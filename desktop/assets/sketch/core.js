/* anidoodle 原型 · 核心工具层：种子随机 / 噪声 / 路径 / 笔杆（可变宽度笔触） */
"use strict";

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (const ch of String(str)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
/** 值噪声（撕边/颗粒用） */
function noise2(seed, x, y) {
  const h = (i, j) => {
    let n = (i * 374761393 + j * 668265263 + seed * 1442695041) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return h(xi, yi) * (1 - u) * (1 - v) + h(xi + 1, yi) * u * (1 - v) + h(xi, yi + 1) * (1 - u) * v + h(xi + 1, yi + 1) * u * v;
}

/* ---------------- 点集工具 ---------------- */
function jitter(pts, amp, rnd) {
  return pts.map((p) => [p[0] + (rnd() - 0.5) * amp, p[1] + (rnd() - 0.5) * amp]);
}
/** 路径：smooth=平滑曲线（山丘/树冠），smooth=false 直边（房/门/纸片） */
function tracePath(ctx, pts, closed = true, smooth = true) {
  if (pts.length < 2) return;
  ctx.beginPath();
  if (!smooth) {
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
    if (closed) ctx.closePath();
    return;
  }
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  if (closed) {
    const n = pts.length;
    let m = mid(pts[n - 1], pts[0]);
    ctx.moveTo(m[0], m[1]);
    for (let i = 0; i < n; i += 1) {
      const p = pts[i], mm = mid(p, pts[(i + 1) % n]);
      ctx.quadraticCurveTo(p[0], p[1], mm[0], mm[1]);
    }
    ctx.closePath();
  } else {
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i += 1) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
  }
}
function centroid(pts) {
  let x = 0, y = 0;
  for (const p of pts) { x += p[0]; y += p[1]; }
  return [x / pts.length, y / pts.length];
}
/** 多边形向质心收缩/偏移（水彩不填满轮廓用） */
function shrinkPoly(pts, k, dx = 0, dy = 0) {
  const [cx, cy] = centroid(pts);
  return pts.map((p) => [cx + (p[0] - cx) * k + dx, cy + (p[1] - cy) * k + dy]);
}
/** 撕边：细重采样 + 法向噪声咬边；grow 让白色纸芯外露 */
function tearEdge(pts, amp, seed, grow = 0) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n; i += 1) {
    const a = pts[i], b = pts[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    const nx = dy / len, ny = -dx / len;
    const steps = Math.max(2, Math.round(len / 7));
    for (let s = 0; s < steps; s += 1) {
      const t = s / steps, x = a[0] + dx * t, y = a[1] + dy * t;
      const d = (noise2(seed, x * 0.09, y * 0.09) - 0.5) * amp * 2.2 + grow;
      out.push([x + nx * d, y + ny * d]);
    }
  }
  return out;
}
/** 剪边：轻微手抖的干净边 */
function cutEdge(pts, seed) {
  const rnd = mulberry32(seed);
  return jitter(pts, 1.6, rnd);
}
/** 圆/椭圆点集 */
function ellipsePts(cx, cy, rx, ry, n = 26, phase = 0) {
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const a = phase + (Math.PI * 2 * i) / n;
    out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return out;
}
/** 瓣状轮廓（贴合多球树冠/灌木的波瓣边，替代光板椭圆） */
function lobedPts(cx, cy, r, lobes = 3, wob = 0.16, n = 36, phase = 0.6) {
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const a = (Math.PI * 2 * i) / n;
    const rr = r * (1 + wob * Math.cos(lobes * a + phase));
    out.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return out;
}
/** 多圆并集的极坐标轮廓（树冠一根贴合描边用） */
function unionOutline(circles, cx, cy, n = 52) {
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const a = (Math.PI * 2 * i) / n, ux = Math.cos(a), uy = Math.sin(a);
    let best = 0;
    for (const [bx, by, br] of circles) {
      const dx = bx - cx, dy = by - cy;
      const t = dx * ux + dy * uy;
      const d2 = dx * dx + dy * dy - t * t;
      if (d2 > br * br) continue;
      const exit = t + Math.sqrt(br * br - d2);
      if (exit > best) best = exit;
    }
    out.push([cx + ux * best, cy + uy * best]);
  }
  return out;
}
/** 山丘带：平滑脊线闭合到底边 */
function ridgePts(top, base) {
  const out = [...top];
  out.push([top[top.length - 1][0], base], [top[0][0], base]);
  return out;
}
function ridgeTop(x0, x1, y, amp, seed, n = 8) {
  const rnd = mulberry32(seed);
  const pts = [];
  for (let i = 0; i <= n; i += 1) {
    const t = i / n;
    pts.push([x0 + (x1 - x0) * t, y + Math.sin(t * Math.PI * (1.2 + rnd() * 0.6) + seed % 3) * amp * (0.6 + rnd() * 0.8)]);
  }
  return pts;
}

/* ---------------- 笔杆：可变宽度笔触（笔锋/压力/飞白） ---------------- */
/** 沿折线生成可变宽度带状多边形；widthFn(t) 返回半宽 */
function ribbonPoly(pts, widthFn) {
  const left = [], right = [];
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    const nx = dy / l, ny = -dx / l;
    const w = widthFn(i / (pts.length - 1));
    left.push([pts[i][0] + nx * w, pts[i][1] + ny * w]);
    right.push([pts[i][0] - nx * w, pts[i][1] - ny * w]);
  }
  return [...left, ...right.reverse()];
}
/** 铅笔/钢笔线：抖动折线细笔 */
function penStroke(ctx, pts, { w = 2, color = "#57514a", alpha = 0.5, wob = 2.2, seed = 1, closed = false, sharp = false }) {
  const rnd = mulberry32(seed);
  const j = pts.map((p) => [p[0] + (rnd() - 0.5) * wob, p[1] + (rnd() - 0.5) * wob]);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  tracePath(ctx, j, closed, !sharp);
  ctx.stroke();
  ctx.restore();
}
/** 毛笔一笔：起笔湿重 → 行笔 → 收笔飞白；慢处洇出墨晕 */
function brushStroke(ctx, pts, { w0 = 18, w1 = 4, color = "#2a2620", alpha = 0.9, seed = 1, bleed = true, flyingWhite = true }) {
  const rnd = mulberry32(seed);
  const j = pts.map((p) => [p[0] + (rnd() - 0.5) * 3, p[1] + (rnd() - 0.5) * 3]);
  const widthFn = (t) => {
    const press = 1 - t; // 起笔重
    return w1 + (w0 - w1) * Math.pow(press, 1.4) + Math.sin(t * 9 + seed) * w0 * 0.06;
  };
  if (bleed) {
    // 墨晕：起笔/收笔处放宽低透明叠一层
    const halo = ribbonPoly(j, (t) => widthFn(t) + 6 * Math.max(0.25, Math.abs(t - 0.15) < 0.2 ? 1 : 0.3));
    ctx.save();
    ctx.globalAlpha = alpha * 0.16;
    ctx.fillStyle = color;
    tracePath(ctx, halo, true);
    ctx.fill();
    ctx.restore();
  }
  const poly = ribbonPoly(j, widthFn);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  tracePath(ctx, poly, true);
  ctx.fill();
  // 飞白：尾段几道丝缕（露出纸面）
  if (flyingWhite) {
    const n = j.length;
    const tail = j.slice(Math.floor(n * 0.62));
    for (let k = 0; k < 3; k += 1) {
      const off = (k - 1) * w1 * 0.7;
      const streak = tail.map((p, i) => {
        const a = tail[Math.max(0, i - 1)], b = tail[Math.min(tail.length - 1, i + 1)];
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
        return [p[0] + (dy / l) * off, p[1] - (dx / l) * off];
      });
      ctx.globalAlpha = 0.18 + rnd() * 0.15;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1 + rnd() * 1.6;
      tracePath(ctx, streak, false);
      ctx.stroke();
    }
  }
  ctx.restore();
}
/** 重轮廓（马克漫画）：单根自信描边，背光侧加粗 */
function inkRibbon(ctx, pts, { base = 6, color = "#15122a", seed = 1, closed = true, light = [-0.6, -0.8], sharp = false }) {
  const j = jitter(pts, 2.2, mulberry32(seed));
  const widthFn = (t) => {
    const i = Math.round(t * (j.length - 1));
    const a = j[Math.max(0, i - 1)], b = j[Math.min(j.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    const nx = dy / l, ny = -dx / l; // 外法线（约）
    const away = Math.max(0, -(nx * light[0] + ny * light[1]));
    return base * (0.55 + 0.9 * away);
  };
  const poly = ribbonPoly(j, widthFn);
  ctx.save();
  ctx.fillStyle = color;
  tracePath(ctx, poly, true, !sharp);
  ctx.fill();
  ctx.restore();
}
/** 颗粒（纸纹/颜料沉淀）：clip 内撒点 */
function grain(ctx, bounds, { seed = 1, n = 500, color = "#000", alpha = 0.08, size = 1.6, clipPts = null, sideX = null }) {
  const rnd = mulberry32(seed);
  ctx.save();
  if (clipPts) { tracePath(ctx, clipPts, true); ctx.clip(); }
  for (let i = 0; i < n; i += 1) {
    const x = bounds.x0 + rnd() * (bounds.x1 - bounds.x0);
    const y = bounds.y0 + rnd() * (bounds.y1 - bounds.y0);
    if (sideX !== null && x < sideX) continue; // 只撒背光侧
    ctx.globalAlpha = alpha * (0.4 + rnd() * 0.9);
    ctx.fillStyle = rnd() < 0.75 ? color : "#fff";
    const s = size * (0.5 + rnd());
    ctx.fillRect(x, y, s, s);
  }
  ctx.restore();
}

/* ---------------- 共享场景模型（同一场景 · 五只手） ---------------- */
function makeScene(seed) {
  const r = mulberry32(seed);
  const rc = (a, b) => a + r() * (b - a);
  return {
    sun: { x: rc(0.72, 0.82), y: rc(0.15, 0.21), s: rc(0.085, 0.1) },
    hill1: { y: rc(0.46, 0.5), amp: rc(0.05, 0.08), seed: seed + 1 },
    hill2: { y: rc(0.59, 0.63), amp: rc(0.04, 0.06), seed: seed + 2 },
    groundY: rc(0.78, 0.81),
    house: { x: rc(0.27, 0.34), y: rc(0.59, 0.63), s: rc(0.19, 0.22) },
    tree: { x: rc(0.63, 0.7), y: rc(0.56, 0.6), s: rc(0.26, 0.3) },
    bushes: [
      { x: rc(0.1, 0.18), y: rc(0.85, 0.89), s: rc(0.06, 0.08) },
      { x: rc(0.8, 0.88), y: rc(0.85, 0.9), s: rc(0.06, 0.08) },
      { x: rc(0.42, 0.52), y: rc(0.89, 0.93), s: rc(0.05, 0.07) },
    ],
    birds: [
      { x: rc(0.12, 0.22), y: rc(0.16, 0.24), s: rc(0.03, 0.045) },
      { x: rc(0.26, 0.36), y: rc(0.22, 0.3), s: rc(0.024, 0.036) },
    ],
    seed,
  };
}
