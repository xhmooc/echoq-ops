/* motifs.js —— 每种画法自己的图案库（不再是通用表情包）
 * 引擎直接落笔：flat 形状 / pencil 铅笔线+淡彩 / marker cel+重墨 / sumi 毛笔 / paper 撕纸
 * 每个函数：draw(ctx,W,H,seed,A)  A=1 正常, A<1 底纹（压字用）
 * 另有整页底纹 lav(ctx,W,H,m,seed,A) 与标题笔画 titleMark(ctx,m,seed,X,Y,W,H) */
"use strict";

function mR(seed) { const r = mulberry32(seed); return { f: r, a: (x, y) => x + r() * (y - x), i: (x, y) => Math.floor(x + r() * (y - x + 1)) }; }

/* ---------- 平涂：成套几何 ---------- */
function mFlatHalf(ctx, W, H, seed, A) {
  ctx.save(); ctx.globalAlpha = A; ctx.fillStyle = "#E8623F";
  tracePath(ctx, [[0, H], [0, H * 0.44], [W, H * 0.24], [W, H]], true, false); ctx.fill(); ctx.restore();
}
function mFlatDots(ctx, W, H, seed, A) {
  const r = mR(seed); ctx.save(); ctx.globalAlpha = A;
  for (let i = 0; i < 16; i += 1) {
    ctx.fillStyle = i % 3 === 0 ? "#1F3A56" : i % 3 === 1 ? "#FFD400" : "#E8623F";
    const rr = Math.min(W, H) * r.a(0.025, 0.065);
    tracePath(ctx, ellipsePts(r.a(0.06, 0.94) * W, r.a(0.06, 0.94) * H, rr, rr, 14), true); ctx.fill();
  }
  ctx.restore();
}
function mFlatWave(ctx, W, H, seed, A) {
  const r = mR(seed), S = Math.min(W, H);
  ctx.save(); ctx.globalAlpha = A; ctx.lineWidth = S * 0.06; ctx.lineCap = "round";
  ctx.strokeStyle = ["#2F6B63", "#E8623F", "#1F3A56"][seed % 3];
  for (let k = 0; k < 3; k += 1) {
    const y = H * (0.3 + k * 0.2), pts = [];
    for (let i = 0; i <= 14; i += 1) pts.push([(W * i) / 14, y + Math.sin(i * 0.9 + k + seed) * H * 0.05]);
    tracePath(ctx, pts, false); ctx.stroke();
  }
  ctx.restore();
}
function mFlatTri(ctx, W, H, seed, A) {
  const r = mR(seed), C = ["#1F3A56", "#E8623F", "#FFD400", "#2F6B63", "#4F9A6F"];
  ctx.save(); ctx.globalAlpha = A;
  for (let i = 0; i < 3; i += 1) {
    ctx.fillStyle = C[(seed + i) % C.length];
    const s = Math.min(W, H) * r.a(0.2, 0.38), x = r.a(0, W - s), y = r.a(0, H - s);
    tracePath(ctx, i % 2 ? [[x, y], [x + s, y], [x, y + s]] : [[x, y + s], [x + s, y + s], [x + s, y]], true, false); ctx.fill();
  }
  ctx.restore();
}
function mFlatArch(ctx, W, H, seed, A) {
  const r = mR(seed), S = Math.min(W, H);
  ctx.save(); ctx.globalAlpha = A;
  ctx.fillStyle = seed % 2 ? "#FFD400" : "#E8623F";
  const hw = W * 0.26, hh = H * 0.24, cx = W * 0.5, y = H * 0.86;
  tracePath(ctx, [[cx - hw, y], [cx - hw, y - hh], ...ellipsePts(cx, y - hh, hw, hh * 0.55, 18, Math.PI).slice(0, 10), [cx + hw, y]], true); ctx.fill();
  ctx.fillStyle = "#1F3A56";
  for (let i = 0; i < 3; i += 1) { const rr = S * 0.02; tracePath(ctx, ellipsePts(cx + r.a(-hw, hw), y - r.a(0.02, 0.16) * H, rr, rr, 10), true); ctx.fill(); }
  ctx.restore();
}
function mFlatRing(ctx, W, H, seed, A) {
  const S = Math.min(W, H);
  ctx.save(); ctx.globalAlpha = A; ctx.lineWidth = S * 0.12;
  for (let i = 0; i < 2; i += 1) { ctx.strokeStyle = i ? "#FFD400" : "#2F6B63"; tracePath(ctx, ellipsePts(W * 0.5, H * 0.5, S * (0.36 - i * 0.12), S * (0.36 - i * 0.12), 28), true); ctx.stroke(); }
  ctx.restore();
}
function mFlatStripe(ctx, W, H, seed, A) {
  const r = mR(seed), C = ["#1F3A56", "#E8623F", "#FFD400"];
  ctx.save(); ctx.globalAlpha = A; ctx.translate(W / 2, H / 2); ctx.rotate(-0.28);
  for (let i = 0; i < 5; i += 1) { ctx.fillStyle = C[i % 3]; ctx.fillRect(-W * 0.7 + i * W * 0.2, -H * 0.5, W * 0.11, H); }
  ctx.restore();
}

/* ---------- 铅笔：花草 / 鸟 / 排线 ---------- */
function mkPencilLine(ctx, pts, W, H, { w = 2.2, alpha = 0.66, seed = 1 }) {
  penStroke(ctx, pts, { w, color: "#62594f", alpha, wob: 2.4, seed, sharp: true });
}
function mkPencilWash(ctx, pts, W, H, col, alpha) {
  ctx.save(); tracePath(ctx, shrinkPoly(pts, 0.86, -3, -2), true); ctx.clip();
  ctx.globalAlpha = alpha; ctx.fillStyle = col; ctx.fillRect(0, 0, W, H); ctx.restore();
}
function mPencilLeaf(ctx, W, H, seed, A) {
  ctx.save(); ctx.globalAlpha = A;
  const pts = [[0.12 * W, 0.97 * H], ...ellipsePts(W * 0.5, H * 0.5, W * 0.34, H * 0.42, 26)];
  mkPencilWash(ctx, pts, W, H, "#a9c593", 0.4);
  mkPencilLine(ctx, [[0.16 * W, 0.96 * H], [0.38 * W, 0.66 * H], [0.62 * W, 0.42 * H], [0.84 * W, 0.2 * H]], W, H, { w: 3, seed });
  const r = mR(seed);
  for (let i = 0; i < 6; i += 1) {
    const x = W * (0.3 + i * 0.09), y = H * (0.72 - i * 0.08);
    const p = ellipsePts(x, y, W * 0.1, H * 0.045, 14);
    mkPencilWash(ctx, p, W, H, i % 2 ? "#a9c593" : "#c96f52", 0.36);
    mkPencilLine(ctx, ellipsePts(x, y, W * 0.1, H * 0.045, 14), W, H, { w: 1.8, alpha: 0.5, seed: seed + i });
  }
  ctx.restore();
}
function mPencilFlower(ctx, W, H, seed, A) {
  const r = mR(seed); ctx.save(); ctx.globalAlpha = A;
  const S = Math.min(W, H);
  mkPencilLine(ctx, [[0.3 * W, 0.96 * H], [0.42 * W, 0.7 * H], [0.5 * W, 0.5 * H]], W, H, { w: 3, seed: seed + 1 });
  for (let i = 0; i < 2; i += 1) {
    const p = ellipsePts(W * 0.28, H * 0.78, W * 0.11, H * 0.055, 14);
    mkPencilWash(ctx, p, W, H, "#a9c593", 0.4);
    mkPencilLine(ctx, p, W, H, { w: 1.8, alpha: 0.5, seed: seed + 2 + i });
  }
  const cx = 0.52 * W, cy = 0.38 * H;
  for (let i = 0; i < 6; i += 1) {
    const a2 = (i / 6) * Math.PI * 2;
    const px = cx + Math.cos(a2) * S * 0.12, py = cy + Math.sin(a2) * S * 0.12;
    const p = ellipsePts(px, py, S * 0.075, S * 0.06, 14);
    mkPencilWash(ctx, p, W, H, "#c96f52", 0.45);
    mkPencilLine(ctx, p, W, H, { w: 2, alpha: 0.55, seed: seed + 10 + i });
  }
  mkPencilWash(ctx, ellipsePts(cx, cy, S * 0.05, S * 0.05, 12), W, H, "#f6c96b", 0.6);
  ctx.restore();
}
function mPencilHatch(ctx, W, H, seed, A) {
  const r = mR(seed), S = Math.min(W, H);
  ctx.save(); ctx.globalAlpha = A;
  const pts = ellipsePts(W * 0.5, H * 0.55, W * 0.36, H * 0.3, 6, 0.4);
  for (let i = 0; i < 26; i += 1) {
    const x = r.a(0, W), y = r.a(0, H);
    if (Math.hypot((x - W * 0.5) / (W * 0.4), (y - H * 0.55) / (H * 0.34)) > 1) continue;
    mkPencilLine(ctx, [[x, y], [x + S * 0.07, y + S * 0.045]], W, H, { w: 1.5, alpha: 0.2, seed: seed + i });
  }
  for (const c of ["#c96f52", "#a9c593"]) { mkPencilWash(ctx, pts, W, H, c, 0.35); break; }
  mkPencilLine(ctx, pts, W, H, { w: 2.2, alpha: 0.45, seed: seed + 40 });
  ctx.restore();
}

/* ---------- 马克漫画：速度线 / 网点 / 爆炸 / 气泡 / 箭头 ---------- */
const MK_INK = "#15122A";
function mMarkerLines(ctx, W, H, seed, A) {
  const r = mR(seed); ctx.save(); ctx.globalAlpha = A;
  for (let i = 0; i < 13; i += 1) {
    const x = W * (0.05 + i * 0.075), y0 = H * r.a(0.02, 0.24), len = H * r.a(0.35, 0.72);
    ctx.fillStyle = i % 4 === 0 ? "#EC4A22" : MK_INK;
    tracePath(ctx, [[x, y0 + H * 0.13], [x + W * 0.012, y0 + H * 0.13], [x + W * 0.012, y0 + len], [x, y0 + len]], true, false); ctx.fill();
  }
  ctx.restore();
}
function mMarkerDots(ctx, W, H, seed, A) {
  const r = mR(seed); ctx.save(); ctx.globalAlpha = A * 0.8; ctx.fillStyle = MK_INK;
  // 局部网点块：上密下疏，不铺满整页
  for (let row = 0; row < 7; row += 1) {
    const y = H * (0.1 + row * 0.12);
    for (let col = 0; col < 8; col += 1) {
      const x = W * (0.14 + col * 0.1) + (row % 2 ? W * 0.03 : 0);
      const rr = Math.min(W, H) * (0.014 - row * 0.0016) * (1 - col * 0.02);
      if (rr <= 0) continue;
      tracePath(ctx, ellipsePts(x, y, rr, rr, 8), true); ctx.fill();
    }
  }
  ctx.restore();
}
function mMarkerStar(ctx, W, H, seed, A) {
  const r = mR(seed); ctx.save(); ctx.globalAlpha = A;
  const cx0 = W * 0.5, cy0 = H * 0.5, R = Math.min(W, H) * 0.48;
  for (let i = 0; i < 14; i += 1) {
    const a2 = (i / 14) * Math.PI * 2 + seed * 0.1, r1 = R * 0.55, r2 = R * (i % 2 ? 0.9 : 1);
    ctx.fillStyle = i % 2 ? "#FFD23E" : "#EC4A22";
    tracePath(ctx, [[cx0 + Math.cos(a2 - 0.18) * r1, cy0 + Math.sin(a2 - 0.18) * r1], [cx0 + Math.cos(a2) * r2, cy0 + Math.sin(a2) * r2], [cx0 + Math.cos(a2 + 0.18) * r1, cy0 + Math.sin(a2 + 0.18) * r1]], true, false); ctx.fill();
  }
  ctx.fillStyle = "#FFF8E7"; tracePath(ctx, ellipsePts(cx0, cy0, R * 0.42, R * 0.42, 20), true); ctx.fill();
  inkRibbon(ctx, ellipsePts(cx0, cy0, R * 0.42, R * 0.42, 20), { base: 4, color: MK_INK, seed });
  ctx.restore();
}
function mMarkerBubble(ctx, W, H, seed, A) {
  const r = mR(seed); ctx.save(); ctx.globalAlpha = A;
  const body = (bx, by, bw, bh, tail) => {
    const pts = [[bx, by], [bx + bw, by], [bx + bw, by + bh], [bx + bw * 0.34, by + bh], tail, [bx + bw * 0.3, by + bh], [bx, by + bh]];
    ctx.fillStyle = "#FFFDF6"; tracePath(ctx, pts, true, false); ctx.fill();
    inkRibbon(ctx, pts, { base: 3.6, color: MK_INK, seed, sharp: true });
  };
  const bw = W * 0.66, bh = H * 0.32, bx = W * 0.12, by = H * 0.14;
  body(bx, by, bw, bh, [bx + bw * 0.18, by + bh + H * 0.14]);
  ctx.fillStyle = MK_INK;
  for (let i = 0; i < 3; i += 1) { tracePath(ctx, ellipsePts(bx + bw * (0.24 + i * 0.2), by + bh * 0.55, W * 0.026, W * 0.026, 10), true); ctx.fill(); }
  // 小回气气泡
  const sx = W * 0.78, sy = H * 0.62;
  ctx.fillStyle = "#FFD23E"; tracePath(ctx, ellipsePts(sx, sy, W * 0.12, H * 0.09, 16), true); ctx.fill();
  inkRibbon(ctx, ellipsePts(sx, sy, W * 0.12, H * 0.09, 16), { base: 3.4, color: MK_INK, seed: seed + 1 });
  ctx.fillStyle = MK_INK;
  for (let i = 0; i < 3; i += 1) { tracePath(ctx, ellipsePts(sx - W * 0.05 + i * W * 0.05, sy, W * 0.014, W * 0.014, 8), true); ctx.fill(); }
  ctx.restore();
}
function mMarkerArrow(ctx, W, H, seed, A) {
  ctx.save(); ctx.globalAlpha = A;
  const pts = [[0.08 * W, 0.84 * H], [0.34 * W, 0.64 * H], [0.52 * W, 0.74 * H], [0.9 * W, 0.3 * H]];
  inkRibbon(ctx, pts, { base: 7, color: MK_INK, closed: false, seed });
  const e = pts[3], d = pts[2];
  const ang = Math.atan2(e[1] - d[1], e[0] - d[0]);
  ctx.fillStyle = "#EC4A22";
  const head = [[e[0] + Math.cos(ang) * W * 0.05, e[1] + Math.sin(ang) * W * 0.05], [e[0] + Math.cos(ang + 2.4) * W * 0.1, e[1] + Math.sin(ang + 2.4) * W * 0.1], [e[0] + Math.cos(ang - 2.4) * W * 0.1, e[1] + Math.sin(ang - 2.4) * W * 0.1]];
  tracePath(ctx, head, true, false); ctx.fill();
  ctx.restore();
}

/* ---------- 水墨：竹 / 山 / 印 / 云纹 / 扇 ---------- */
const SM_J = "#1c1914", SM_N = "#2e2a22", SM_Z = "#4c463a", SM_D = "#8a8272";
function smLeaf(ctx, x0, y0, ang, len, maxW, color, alpha, sd) {
  const r = mR(sd); const sag = len * (0.12 + r.f() * 0.1) * (r.f() < 0.5 ? 1 : -1);
  const pts = [];
  for (let i = 0; i <= 9; i += 1) {
    const t = i / 9, b = Math.sin(Math.PI * t) * sag;
    pts.push([x0 + Math.cos(ang) * len * t - Math.sin(ang) * b, y0 + Math.sin(ang) * len * t + Math.cos(ang) * b]);
  }
  ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = color;
  tracePath(ctx, ribbonPoly(pts, (t) => Math.max(0.35, maxW * Math.pow(Math.sin(Math.PI * t), 0.72))), true, true); ctx.fill(); ctx.restore();
}
function smBamboo(ctx, x0, y0, h, lean, k, ink, sd) {
  brushStroke(ctx, [[x0, y0], [x0 + lean * h * 0.5, y0 - h * 0.5], [x0 + lean * h, y0 - h]], { w0: 24 * k, w1: 9 * k, color: ink, alpha: 0.92, seed: sd, bleed: true, flyingWhite: true });
  brushStroke(ctx, [[x0 - 15 * k, y0 - h * 0.42], [x0 + 13 * k, y0 - h * 0.42]], { w0: 5 * k, w1: 3, color: SM_J, alpha: 0.7, seed: sd + 1, bleed: false, flyingWhite: false });
  const r = mR(sd + 3);
  const angles = [Math.PI / 2 - 0.95, Math.PI / 2 - 0.3, Math.PI / 2 + 0.3, Math.PI / 2 + 0.95];
  for (let i = 0; i < 4; i += 1) {
    const bx = x0 + lean * h * ((i + 0.7) / 4.4), by = y0 - h * ((i + 0.7) / 4.4);
    smLeaf(ctx, bx, by, angles[i] + (r.f() - 0.5) * 0.2, h * (0.3 + r.f() * 0.1), h * 0.045, ink, 0.85, sd + i);
  }
}
function mSumiBamboo(ctx, W, H, seed, A) {
  ctx.save(); ctx.globalAlpha = A;
  smBamboo(ctx, W * 0.34, H * 1.0, H * 0.94, -0.08, 1, SM_N, seed + 1);
  ctx.globalAlpha = A * 0.55;
  smBamboo(ctx, W * 0.78, H * 1.0, H * 0.66, 0.14, 0.7, SM_Z, seed + 2);
  ctx.restore();
}
function mSumiMountains(ctx, W, H, seed, A) {
  ctx.save(); ctx.globalAlpha = A;
  for (let i = 0; i < 2; i += 1) {
    const y = H * (0.62 + i * 0.14), top = ridgeTop(W * -0.06, W * 1.06, y, H * (0.1 - i * 0.03), seed + i);
    ctx.save(); ctx.globalAlpha = (0.3 - i * 0.08) * A; ctx.fillStyle = i ? SM_D : SM_Z;
    tracePath(ctx, ridgePts(top, H * 1.1), true); ctx.fill(); ctx.restore();
    brushStroke(ctx, top, { w0: 10, w1: 4, color: i ? SM_Z : SM_N, alpha: 0.75, seed: seed + 10 + i, bleed: true, flyingWhite: true });
  }
  ctx.restore();
}
function mSumiSeal(ctx, W, H, seed, A) {
  ctx.save(); ctx.globalAlpha = A;
  const s = Math.min(W, H) * 0.6, x = W * 0.2, y = H * 0.2;
  ctx.fillStyle = "#B23A2E"; tracePath(ctx, cutEdge([[x, y], [x + s, y], [x + s, y + s], [x, y + s]], seed), true, false); ctx.fill();
  ctx.strokeStyle = "#F3EDE0"; ctx.lineWidth = s * 0.06; ctx.strokeRect(x + s * 0.14, y + s * 0.14, s * 0.72, s * 0.72);
  ctx.fillStyle = "#F3EDE0";
  ctx.fillRect(x + s * 0.32, y + s * 0.32, s * 0.12, s * 0.36); ctx.fillRect(x + s * 0.32, y + s * 0.48, s * 0.24, s * 0.12);
  ctx.fillRect(x + s * 0.56, y + s * 0.32, s * 0.12, s * 0.36);
  ctx.restore();
}
function mSumiCloud(ctx, W, H, seed, A) {
  ctx.save(); ctx.globalAlpha = A; const S = Math.min(W, H);
  for (let i = 0; i < 3; i += 1) {
    const cx0 = W * (0.3 + i * 0.2), cy0 = H * (0.3 + (i % 2) * 0.32), r0 = S * 0.14;
    brushStroke(ctx, ellipsePts(cx0, cy0, r0, r0 * 0.62, 18), { w0: 9, w1: 5, color: i ? SM_Z : SM_N, alpha: 0.6, seed: seed + i, bleed: true, flyingWhite: true });
    brushStroke(ctx, ellipsePts(cx0 + r0 * 0.5, cy0 + r0 * 0.3, r0 * 0.7, r0 * 0.42, 16), { w0: 7, w1: 4, color: SM_D, alpha: 0.5, seed: seed + 10 + i, bleed: true, flyingWhite: false });
  }
  ctx.restore();
}
function mSumiFan(ctx, W, H, seed, A) {
  ctx.save(); ctx.globalAlpha = A; const S = Math.min(W, H);
  const cx0 = W * 0.5, cy0 = H * 0.86, R = S * 0.48;
  const arc = []; for (let i = 0; i <= 18; i += 1) { const a2 = Math.PI + (i / 18) * Math.PI; arc.push([cx0 + Math.cos(a2) * R, cy0 + Math.sin(a2) * R]); }
  // 扇面：淡墨铺底
  ctx.save(); ctx.globalAlpha = A * 0.5; ctx.fillStyle = "#E8E2D2";
  tracePath(ctx, [[cx0, cy0], ...arc], true); ctx.fill(); ctx.restore();
  for (let i = 0; i <= 7; i += 1) {
    const a2 = Math.PI + (i / 7) * Math.PI;
    brushStroke(ctx, [[cx0 + Math.cos(a2) * R * 0.16, cy0 + Math.sin(a2) * R * 0.16], [cx0 + Math.cos(a2) * R * 0.98, cy0 + Math.sin(a2) * R * 0.98]], { w0: 4.5, w1: 1.6, color: SM_Z, alpha: 0.55, seed: seed + i, bleed: false, flyingWhite: true });
  }
  brushStroke(ctx, arc, { w0: 8, w1: 4, color: SM_J, alpha: 0.8, seed: seed + 20, bleed: true, flyingWhite: true });
  brushStroke(ctx, [[cx0, cy0], [cx0, cy0 + S * 0.14]], { w0: 7, w1: 4, color: SM_J, alpha: 0.8, seed: seed + 21, bleed: false, flyingWhite: true });
  smLeaf(ctx, cx0 + R * 0.4, cy0 - R * 0.52, -1.05, R * 0.3, S * 0.04, SM_Z, 0.5, seed + 30);
  ctx.restore();
}

/* ---------- 剪纸：灯笼 / 窗花 / 福 / 兔 / 鱼 / 元宝 ---------- */
const PA_R = "#C73A2E", PA_O = "#B4472C", PA_G = "#E8B64C", PA_C = "#4E7D58", PA_CORE = "#FBF5E6";
function paPiece(ctx, pts, color, torn, sd) {
  const shape = torn ? tearEdge(pts, torn, sd) : cutEdge(pts, sd);
  ctx.save(); ctx.filter = "blur(5px)"; ctx.fillStyle = "rgba(60,40,20,0.28)";
  tracePath(ctx, shape.map((p) => [p[0] + 3, p[1] + 5]), true); ctx.fill(); ctx.filter = "none";
  if (torn) { ctx.fillStyle = PA_CORE; tracePath(ctx, tearEdge(pts, torn, sd, 3), true); ctx.fill(); }
  ctx.fillStyle = color; tracePath(ctx, shape, true); ctx.fill(); ctx.restore();
}
function mPaperLantern(ctx, W, H, seed, A) {
  ctx.save(); ctx.globalAlpha = A;
  const x = W * 0.5, cy0 = H * 0.48, rx = W * 0.32, ry = H * 0.24;
  ctx.strokeStyle = "#7A6653"; ctx.lineWidth = Math.max(1, W * 0.012);
  ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, cy0 - ry); ctx.stroke();
  paPiece(ctx, [[x - rx * 0.6, cy0 - ry], [x + rx * 0.6, cy0 - ry], [x + rx * 0.6, cy0 + ry], [x - rx * 0.6, cy0 + ry]], PA_R, 0, seed);
  ctx.save(); ctx.globalAlpha = A * 0.95; ctx.fillStyle = PA_R;
  tracePath(ctx, ellipsePts(x, cy0, rx, ry, 20), true); ctx.fill(); ctx.restore();
  ctx.fillStyle = PA_G;
  for (let i = -2; i <= 2; i += 1) {
    const pts = [];
    for (let j = 0; j <= 10; j += 1) { const t = j / 10; pts.push([x + i * rx * 0.34 + Math.cos(t * Math.PI) * rx * 0.05 * (1 - Math.abs(i) * 0.2), cy0 - ry + t * ry * 2]); }
    ctx.save(); ctx.fillStyle = i % 2 ? PA_G : "#F0CE7B";
    tracePath(ctx, ribbonPoly(pts, () => W * 0.006), true); ctx.fill(); ctx.restore();
  }
  ctx.fillStyle = PA_G; ctx.fillRect(x - rx * 0.7, cy0 - ry - H * 0.03, rx * 1.4, H * 0.045);
  ctx.fillRect(x - rx * 0.7, cy0 + ry - H * 0.015, rx * 1.4, H * 0.045);
  ctx.strokeStyle = PA_G; ctx.lineWidth = Math.max(1, W * 0.01);
  for (let i = -2; i <= 2; i += 1) { ctx.beginPath(); ctx.moveTo(x + i * rx * 0.26, cy0 + ry + H * 0.03); ctx.lineTo(x + i * rx * 0.26, cy0 + ry + H * 0.18); ctx.stroke(); }
  ctx.restore();
}
function mPaperWindow(ctx, W, H, seed, A) {
  ctx.save(); ctx.globalAlpha = A; const S = Math.min(W, H), R = S * 0.44;
  const cx0 = W * 0.5, cy0 = H * 0.5;
  paPiece(ctx, ellipsePts(cx0, cy0, R, R, 22), PA_R, 2, seed);
  ctx.fillStyle = PA_CORE;
  for (let i = 0; i < 8; i += 1) {
    const a2 = (i / 8) * Math.PI * 2, px = cx0 + Math.cos(a2) * R * 0.55, py = cy0 + Math.sin(a2) * R * 0.55;
    tracePath(ctx, ellipsePts(px, py, R * 0.12, R * 0.07, 10), true); ctx.fill();
  }
  ctx.fillStyle = PA_G;
  tracePath(ctx, ellipsePts(cx0, cy0, R * 0.24, R * 0.16, 14), true); ctx.fill();
  ctx.strokeStyle = PA_CORE; ctx.lineWidth = S * 0.03;
  for (let i = 0; i < 6; i += 1) { const a2 = (i / 6) * Math.PI; ctx.beginPath(); ctx.moveTo(cx0 - Math.cos(a2) * R * 0.8, cy0 - Math.sin(a2) * R * 0.8); ctx.lineTo(cx0 + Math.cos(a2) * R * 0.8, cy0 + Math.sin(a2) * R * 0.8); ctx.stroke(); }
  ctx.restore();
}
function mPaperFu(ctx, W, H, seed, A) {
  ctx.save(); ctx.globalAlpha = A; const s = Math.min(W, H) * 0.86;
  const x = W * 0.5 - s / 2, y = H * 0.5 - s / 2;
  ctx.save(); ctx.translate(W * 0.5, H * 0.5); ctx.rotate(Math.PI / 4);
  const q = s * 0.34;
  paPiece(ctx, [[-q, -q], [q, -q], [q, q], [-q, q]], PA_R, 0, seed);
  ctx.restore();
  ctx.fillStyle = PA_CORE; ctx.font = `${Math.round(s * 0.42)}px "MaShanZheng","KaiTi",serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("福", W * 0.5, H * 0.5 + s * 0.02);
  ctx.restore();
}
function mPaperRabbit(ctx, W, H, seed, A) {
  ctx.save(); ctx.globalAlpha = A; const S = Math.min(W, H), cx0 = W * 0.5, cy0 = H * 0.6, k = S / 300;
  ctx.save(); ctx.translate(cx0, cy0);
  paPiece(ctx, [[-46 * k, 16 * k], [46 * k, 16 * k], [40 * k, 70 * k], [-40 * k, 70 * k]], PA_R, 1, seed);
  for (const sx of [-1, 1]) paPiece(ctx, [[sx * 22 * k, 14 * k], [sx * 34 * k, -52 * k], [sx * 12 * k, -58 * k], [sx * 4 * k, 6 * k]], PA_R, 1, seed + sx + 3);
  ctx.fillStyle = PA_CORE; tracePath(ctx, ellipsePts(0, 8 * k, 44 * k, 30 * k, 16), true); ctx.fill();
  ctx.restore();
  ctx.fillStyle = "#3A2418"; tracePath(ctx, ellipsePts(cx0 - 14 * k, cy0 - 6 * k, 3.4 * k, 3.4 * k, 8), true); ctx.fill();
  tracePath(ctx, ellipsePts(cx0 + 14 * k, cy0 - 6 * k, 3.4 * k, 3.4 * k, 8), true); ctx.fill();
  ctx.fillStyle = "#B23A2E"; tracePath(ctx, ellipsePts(cx0, cy0 + 8 * k, 5 * k, 3.6 * k, 8), true); ctx.fill();
  ctx.restore();
}
function mPaperFish(ctx, W, H, seed, A) {
  ctx.save(); ctx.globalAlpha = A; const S = Math.min(W, H), k = S / 300;
  ctx.translate(W * 0.5, H * 0.5); ctx.rotate(-0.14);
  paPiece(ctx, [[-64 * k, 0], [-20 * k, -40 * k], [40 * k, -26 * k], [62 * k, 0], [40 * k, 26 * k], [-20 * k, 40 * k]], PA_R, 2, seed);
  paPiece(ctx, [[-58 * k, 0], [-88 * k, -28 * k], [-84 * k, 0], [-88 * k, 28 * k]], PA_O, 0, seed + 1);
  ctx.fillStyle = PA_CORE; tracePath(ctx, ellipsePts(40 * k, 0, 9 * k, 9 * k, 10), true); ctx.fill();
  ctx.fillStyle = "#3A2418"; tracePath(ctx, ellipsePts(42 * k, 0, 4 * k, 4 * k, 8), true); ctx.fill();
  ctx.strokeStyle = PA_CORE; ctx.lineWidth = 3 * k;
  for (let i = 0; i < 4; i += 1) { ctx.beginPath(); ctx.moveTo((-36 + i * 18) * k, -28 * k); ctx.quadraticCurveTo((-30 + i * 18) * k, 0, (-36 + i * 18) * k, 28 * k); ctx.stroke(); }
  ctx.fillStyle = PA_G; tracePath(ctx, ellipsePts(-18 * k, -30 * k, 13 * k, 6 * k, 10), true); ctx.fill();
  ctx.restore();
}
function mPaperIngot(ctx, W, H, seed, A) {
  ctx.save(); ctx.globalAlpha = A; const S = Math.min(W, H), k = S / 300;
  ctx.translate(W * 0.5, H * 0.56);
  paPiece(ctx, [[-60 * k, 18 * k], [60 * k, 18 * k], [76 * k, 46 * k], [-76 * k, 46 * k]], PA_G, 0, seed);
  paPiece(ctx, [[-70 * k, 14 * k], [-42 * k, -26 * k], [0, -40 * k], [42 * k, -26 * k], [70 * k, 14 * k], [40 * k, 20 * k], [-40 * k, 20 * k]], PA_O, 1, seed + 1);
  ctx.restore();
}

/* ---------- 注册表：每类画法自己的图案（w/h 是相对画面尺寸的占比） ---------- */
const MOTIFS = {
  flat: {
    half: [mFlatHalf, 0.86, 1.0], dots: [mFlatDots, 0.5, 0.5], wave: [mFlatWave, 0.7, 0.34],
    tri: [mFlatTri, 0.5, 0.5], arch: [mFlatArch, 0.6, 0.38], ring: [mFlatRing, 0.46, 0.46], stripe: [mFlatStripe, 0.58, 0.72],
  },
  pencil: {
    leaf: [mPencilLeaf, 0.78, 0.66], flower: [mPencilFlower, 0.62, 0.56], hatch: [mPencilHatch, 0.5, 0.4],
  },
  marker: {
    lines: [mMarkerLines, 0.9, 0.62], dots: [mMarkerDots, 0.52, 0.5], star: [mMarkerStar, 0.5, 0.5],
    bubble: [mMarkerBubble, 0.62, 0.5], arrow: [mMarkerArrow, 0.66, 0.42],
  },
  sumi: {
    bamboo: [mSumiBamboo, 0.6, 0.86], mountains: [mSumiMountains, 0.94, 0.4], seal: [mSumiSeal, 0.2, 0.24],
    fan: [mSumiFan, 0.5, 0.44],
  },
  paper: {
    lantern: [mPaperLantern, 0.5, 0.62], window: [mPaperWindow, 0.44, 0.42], fu: [mPaperFu, 0.32, 0.34],
    rabbit: [mPaperRabbit, 0.46, 0.44], fish: [mPaperFish, 0.56, 0.34], ingot: [mPaperIngot, 0.42, 0.32],
  },
};

/* 封面只挑能独立成画的图案：国风用扇+印，边上另有竹子 */
const COVER_POOL = {
  flat: ["half", "dots", "wave", "tri", "arch", "ring", "stripe"],
  pencil: ["leaf", "flower"],
  marker: ["lines", "dots", "star", "bubble", "arrow"],
  sumi: ["fan", "seal"],
  paper: ["lantern", "window", "fu", "rabbit", "fish", "ingot"],
};

/** 把图案画到画布坐标 (cx,cy) 附近，旋转由种子决定 */
function drawMotif(ctx, m, name, cx, cy, w, h, seed, A) {
  const def = MOTIFS[m] && MOTIFS[m][name];
  if (!def) return;
  const r = mulberry32(seed);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((r() - 0.5) * 0.16);
  ctx.translate(-w / 2, -h / 2);
  def[0](ctx, w, h, seed, A);
  ctx.restore();
}
function motifSize(m, name, base) {
  const def = MOTIFS[m] && MOTIFS[m][name];
  return def ? [def[1] * base, def[2] * base] : [base * 0.4, base * 0.4];
}

/* 版式区（画布坐标）：用来看装饰该往哪放、字压不压图 */
const COVER_BANDS = {
  top: { title: [236, 774], art: [880, 1120] },
  center: { title: [356, 886], art: [10, 300] },
  bottom: { title: [872, 1390], art: [22, 796] },
};
const CONTENT_ZONES = {
  right: { titleY: 120, x: 64, maxW: 590, artX: 700, artW: 300, artYs: [360, 730, 1060] },
  left: { titleY: 120, x: 430, maxW: 590, artX: 24, artW: 330, artYs: [360, 730, 1060] },
  under: { titleY: 120, x: 64, maxW: 930, artX: 540, artW: 760, artYs: [440, 810, 1160], watermark: true },
};

/* ---------- 整页底纹（压字层，先画它再画字） ---------- */
function lav(ctx, W, H, m, seed, A) {
  ctx.save(); ctx.globalAlpha = A;
  if (m === "flat") {
    const k = Math.min(W, H);
    ctx.fillStyle = "#E8623F"; ctx.beginPath(); ctx.arc(W * 0.96, H * 0.03, k * 0.42, 0, 7); ctx.fill();
    ctx.fillStyle = "#FFD400"; ctx.beginPath(); ctx.arc(W * 0.03, H * 0.54, k * 0.12, 0, 7); ctx.fill();
  } else if (m === "pencil") {
    mkPencilWash(ctx, ellipsePts(W * 0.9, H * 0.16, W * 0.4, H * 0.26, 20), W, H, "#a9c593", 0.5);
    mkPencilWash(ctx, ellipsePts(W * 0.06, H * 0.7, W * 0.3, H * 0.22, 18), W, H, "#c96f52", 0.4);
    const r = mR(seed);
    for (let i = 0; i < 18; i += 1) mkPencilLine(ctx, [[r.a(0, W), r.a(0, H)], [r.a(0, W), r.a(0, H)]], W, H, { w: 1.2, alpha: 0.08, seed: seed + i });
  } else if (m === "marker") {
    ctx.fillStyle = "#FFD23E"; ctx.globalAlpha = A * 0.35;
    ctx.save(); ctx.rotate(-0.5); ctx.fillRect(W * 0.62, -H * 0.1, W * 0.18, H * 0.5); ctx.restore();
  } else if (m === "sumi") {
    ctx.save(); ctx.globalAlpha = A * 0.5;
    ctx.fillStyle = SM_D; tracePath(ctx, ellipsePts(W * 0.92, H * 0.08, W * 0.34, H * 0.2, 22), true); ctx.fill();
    ctx.restore();
    smBamboo(ctx, W * 0.94, H * 1.02, H * 0.55, 0.1, 0.6, SM_D, seed + 5);
  } else if (m === "paper") {
    paPiece(ctx, [[-W * 0.08, -H * 0.06], [W * 0.4, -H * 0.06], [W * 0.4, H * 0.2], [-W * 0.08, H * 0.2]], PA_R, 8, seed);
    paPiece(ctx, [[W * 0.66, H * 0.86], [W * 1.08, H * 0.86], [W * 1.08, H * 1.08], [W * 0.66, H * 1.08]], PA_G, 0, seed + 2);
  }
  ctx.restore();
}
