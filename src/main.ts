import { LEVELS, centred, rot, shadow, CORNERS, type V3 } from "./shapes";
import { store } from "./store";
import { sfx, unlockAudio, isMuted, setMuted } from "./sound";
import { buzz } from "./fx";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const cv = $("cv") as HTMLCanvasElement;
const g = cv.getContext("2d")!;
const WIN_AT = 0.93;

let best: Record<number, number> = store.get("best", {}); // act -> stars
let idx = 0;
let cubes: V3[] = [];
let yaw = 0, pitch = 0;
let mode: "menu" | "play" | "paused" | "won" = "menu";
let time = 0;
let wonAt = 0;
let match = [0, 0];
let lastNear = false;
let hinted = false;

const level = () => LEVELS[idx];
const unlocked = () => Math.min(LEVELS.length - 1, Object.keys(best).length);
const totalStars = () => Object.values(best).reduce((a, b) => a + b, 0);
const starsFor = (t: number) => (t < 40 ? 3 : t < 90 ? 2 : 1);

function show(id: "start" | "game" | "list") { for (const s of ["start", "game", "list"]) $(s).hidden = s !== id; }

// ---------- Shadow matching, on a small grid ----------
const off = document.createElement("canvas");
off.width = off.height = 72;
const og = off.getContext("2d", { willReadFrequently: true })!;
function mask(yw: number, pt: number, wall: 0 | 1) {
  og.setTransform(1, 0, 0, 1, 0, 0);
  og.clearRect(0, 0, 72, 72);
  og.setTransform(9, 0, 0, -9, 36, 36);
  og.fillStyle = "#000";
  for (const h of shadow(cubes, yw, pt, wall)) { og.beginPath(); h.forEach(([x, y], i) => (i ? og.lineTo(x, y) : og.moveTo(x, y))); og.closePath(); og.fill(); }
  const d = og.getImageData(0, 0, 72, 72).data;
  const m = new Uint8Array(72 * 72);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 127 ? 1 : 0;
  return m;
}
function iou(a: Uint8Array, b: Uint8Array) {
  let i = 0, u = 0;
  for (let k = 0; k < a.length; k++) { i += a[k] & b[k]; u += a[k] | b[k]; }
  return u ? i / u : 0;
}
let targetMasks: Uint8Array[] = [];
function measure() {
  const walls = level().walls;
  for (let w = 0; w < 2; w++) match[w] = w < walls ? iou(mask(yaw, pitch, w as 0 | 1), targetMasks[w]) : 1;
}

// ---------- Levels ----------
function load(i: number) {
  idx = i;
  const L = level();
  cubes = centred(L.cubes);
  targetMasks = [mask(L.target[0], L.target[1], 0), mask(L.target[0], L.target[1], 1)];
  [yaw, pitch] = L.start;
  measure();
  // start somewhere clearly wrong: if the set start is too close, pick the furthest nearby angle
  if (Math.min(match[0], match[1]) > 0.55) {
    let bestM = 2, by = yaw, bp = pitch;
    for (let k = 1; k < 8; k++) for (const dp of [-45, 0, 45]) {
      yaw = (L.start[0] + k * 45) % 360; pitch = Math.max(-60, Math.min(60, L.start[1] + dp)); measure();
      const m = Math.min(match[0], match[1]);
      if (m < bestM) { bestM = m; by = yaw; bp = pitch; }
    }
    yaw = by; pitch = bp; measure();
  }
  time = 0; wonAt = 0; mode = "play"; lastNear = false;
  $("win").hidden = true; $("pause").hidden = true;
  $("h-act").textContent = `Act ${i + 1} · ${L.walls === 2 ? "Two candles" : "One candle"}`;
  show("game");
  resize();
  $("hint").classList.toggle("gone", hinted);
  sfx.curtain();
}

function turn(dy: number, dp: number) {
  if (mode !== "play") return;
  yaw = (yaw + dy + 360) % 360;
  pitch = Math.max(-90, Math.min(90, pitch + dp));
  measure();
  check();
}

function check() {
  const m = Math.min(match[0], match[1]);
  const near = m > 0.8;
  if (near && !lastNear) { sfx.near(); buzz(8); }
  lastNear = near;
  if (m >= WIN_AT) win();
}

function win() {
  mode = "won";
  wonAt = performance.now();
  const s = starsFor(time);
  const first = best[idx] === undefined;
  if (!best[idx] || s > best[idx]) { best[idx] = s; store.set("best", best); }
  sfx.solved();
  buzz([20, 40, 30, 40, 60]);
  $("w-title").textContent = `It's ${level().name}!`;
  $("w-stars").textContent = "★".repeat(s) + "☆".repeat(3 - s);
  $("w-line").textContent = `${Math.round(time)} seconds${first ? " · new act unlocked" : ""}${s < 3 ? " · under 40 s for three stars" : ""}`;
  ($("btn-next") as HTMLButtonElement).hidden = idx >= LEVELS.length - 1;
  setTimeout(() => { if (mode === "won") $("win").hidden = false; }, 700);
}

// ---------- Drawing ----------
let W = 0, H = 0, dpr = 1;
function resize() {
  const r = cv.getBoundingClientRect();
  dpr = Math.min(2, window.devicePixelRatio || 1);
  W = r.width; H = r.height;
  cv.width = Math.max(1, Math.round(W * dpr));
  cv.height = Math.max(1, Math.round(H * dpr));
}
addEventListener("resize", resize);
new ResizeObserver(resize).observe(cv);

const VIEW_YAW = -32, VIEW_PITCH = 22;
const FACES: [number[], V3][] = [
  [[0, 1, 3, 2], [0, 0, -1]], [[4, 6, 7, 5], [0, 0, 1]], [[0, 4, 5, 1], [0, -1, 0]],
  [[2, 3, 7, 6], [0, 1, 0]], [[0, 2, 6, 4], [-1, 0, 0]], [[1, 5, 7, 3], [1, 0, 0]],
];

function drawPuppet(cx: number, cy: number, s: number, t: number) {
  const set = new Set(cubes.map((c) => c.map((v) => Math.round(v * 2)).join(",")));
  const polys: { pts: [number, number][]; z: number; shade: number }[] = [];
  for (const c of cubes) {
    for (const [idxs, n] of FACES) {
      const nb = [c[0] + n[0], c[1] + n[1], c[2] + n[2]].map((v) => Math.round(v * 2)).join(",");
      if (set.has(nb)) continue;
      const nr = rot(rot(n, yaw, pitch), VIEW_YAW, VIEW_PITCH);
      if (nr[2] > 0) continue; // facing away from us (we look along +z)
      const pts = idxs.map((k) => rot(rot([c[0] + CORNERS[k][0], c[1] + CORNERS[k][1], c[2] + CORNERS[k][2]], yaw, pitch), VIEW_YAW, VIEW_PITCH));
      const z = pts.reduce((a, p) => a + p[2], 0) / 4;
      const light = Math.max(0, -nr[0] * 0.35 + nr[1] * 0.6 - nr[2] * 0.5);
      polys.push({ pts: pts.map((p) => [cx + p[0] * s, cy - p[1] * s]), z, shade: 0.45 + light * 0.6 });
    }
  }
  polys.sort((a, b) => b.z - a.z);
  for (const p of polys) {
    const k = p.shade;
    g.fillStyle = `rgb(${Math.round(196 * k)},${Math.round(132 * k)},${Math.round(78 * k)})`;
    g.strokeStyle = "rgba(60,30,14,0.55)"; g.lineWidth = 1.2;
    g.beginPath(); p.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.stroke();
  }
  void t;
}

function shadowPath(cx: number, cy: number, s: number, yw: number, pt: number, wall: 0 | 1, hop = 0) {
  g.beginPath();
  for (const h of shadow(cubes, yw, pt, wall)) h.forEach(([x, y], i) => (i ? g.lineTo(cx + x * s, cy - y * s - hop) : g.moveTo(cx + x * s, cy - y * s - hop)));
}

function drawScreen(x: number, y: number, w: number, h: number, wall: 0 | 1, t: number, label: string) {
  const L = level();
  // candlelit cloth
  const flick = 0.92 + Math.sin(t * 9.1) * 0.03 + Math.sin(t * 23.7) * 0.02;
  const rg = g.createRadialGradient(x + w / 2, y + h * 0.65, 10, x + w / 2, y + h / 2, Math.max(w, h) * 0.75);
  rg.addColorStop(0, `rgba(255,236,190,${flick})`); rg.addColorStop(1, "#b98a52");
  g.fillStyle = rg; g.fillRect(x, y, w, h);
  g.strokeStyle = "#5a3a1c"; g.lineWidth = 4; g.strokeRect(x, y, w, h);
  const s = Math.min(w, h) / 7.2;
  const cx = x + w / 2, cy = y + h / 2;
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  // target outline: a painted gold line that glows brighter as you get close
  const m = match[wall];
  const glow = mode === "won" ? 1 : Math.max(0, (m - 0.5) / 0.5);
  g.save();
  g.shadowColor = `rgba(255,190,60,${0.3 + glow * 0.7})`; g.shadowBlur = 6 + glow * 18;
  shadowPath(cx, cy, s, L.target[0], L.target[1], wall);
  g.fillStyle = `rgba(160,110,40,${0.10 + glow * 0.08})`; g.fill();
  g.restore();
  // the puppet's real shadow
  const hop = mode === "won" ? Math.abs(Math.sin((performance.now() - wonAt) / 180)) * s * 0.35 : 0;
  g.save();
  g.shadowColor = "rgba(30,14,6,0.6)"; g.shadowBlur = 6;
  shadowPath(cx, cy, s, yaw, pitch, wall, hop);
  g.fillStyle = mode === "won" ? "rgba(40,18,8,0.92)" : "rgba(42,22,12,0.78)"; g.fill();
  g.restore();
  // dashed edge of the target on top so it's never lost
  outline(cx, cy, s, L.target[0], L.target[1], wall, `rgba(255,${190 + glow * 50},${80 + glow * 90},${0.6 + glow * 0.4})`);
  g.restore();
  g.font = `600 ${Math.max(10, Math.min(13, w / 22))}px "Avenir Next", system-ui, sans-serif`;
  g.fillStyle = "rgba(90,58,28,0.85)"; g.textAlign = "left";
  g.fillText(`${label} · ${Math.round(match[wall] * 100)}%`, x + 8, y + 16);
}

// The outline of the target shape: fill the shape a few pixels bigger in gold, then cut the shape itself out.
const ocv = document.createElement("canvas");
const ocg = ocv.getContext("2d")!;
function outline(cx: number, cy: number, s: number, yw: number, pt: number, wall: 0 | 1, color: string) {
  const w = Math.ceil(s * 7.4 * dpr) + 16;
  if (ocv.width !== w) { ocv.width = w; ocv.height = w; }
  ocg.setTransform(1, 0, 0, 1, 0, 0);
  ocg.clearRect(0, 0, w, w);
  const hulls = shadow(cubes, yw, pt, wall);
  const fill = (ox: number, oy: number) => {
    ocg.setTransform(s * dpr, 0, 0, -s * dpr, w / 2 + ox, w / 2 + oy);
    ocg.beginPath();
    for (const h of hulls) h.forEach(([x, y], i) => (i ? ocg.lineTo(x, y) : ocg.moveTo(x, y)));
    ocg.fill();
  };
  const r = 2.2 * dpr;
  ocg.fillStyle = color;
  for (let a = 0; a < 8; a++) fill(Math.cos((a * Math.PI) / 4) * r, Math.sin((a * Math.PI) / 4) * r);
  ocg.globalCompositeOperation = "destination-out";
  ocg.fillStyle = "#000";
  fill(0, 0);
  ocg.globalCompositeOperation = "source-over";
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(ocv, cx * dpr - w / 2, cy * dpr - w / 2);
  g.restore();
}

function drawCurtains(t: number) {
  const sway = Math.sin(t * 0.8) * 3;
  for (const side of [0, 1]) {
    const x0 = side ? W : 0, dir = side ? -1 : 1;
    const cw = Math.max(26, W * 0.08);
    const grd = g.createLinearGradient(x0, 0, x0 + dir * cw, 0);
    grd.addColorStop(0, "#3a0710"); grd.addColorStop(0.5, "#a3162a"); grd.addColorStop(1, "#5a0b16");
    g.fillStyle = grd;
    g.beginPath(); g.moveTo(x0, 0); g.lineTo(x0 + dir * cw, 0);
    g.quadraticCurveTo(x0 + dir * (cw * 0.6 + sway), H * 0.5, x0 + dir * (cw * 1.15), H); g.lineTo(x0, H); g.fill();
    g.strokeStyle = "rgba(0,0,0,0.25)"; g.lineWidth = 2;
    for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(x0 + dir * cw * k / 4, 0); g.quadraticCurveTo(x0 + dir * (cw * k / 4 * 0.8 + sway), H * 0.5, x0 + dir * cw * k / 4 * 1.1, H); g.stroke(); }
  }
  // valance
  g.fillStyle = "#7d0f1d"; g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, 14);
  for (let x = W; x >= 0; x -= 28) g.quadraticCurveTo(x - 14, 26, x - 28, 14);
  g.fill();
}

function candle(x: number, y: number, t: number, s: number) {
  g.fillStyle = "#f3e6c8"; g.fillRect(x - s * 0.18, y - s, s * 0.36, s);
  const f = 1 + Math.sin(t * 13 + x) * 0.12;
  const rg = g.createRadialGradient(x, y - s * 1.2, 1, x, y - s * 1.2, s * 1.8);
  rg.addColorStop(0, "rgba(255,210,120,0.55)"); rg.addColorStop(1, "rgba(255,180,80,0)");
  g.fillStyle = rg; g.beginPath(); g.arc(x, y - s * 1.2, s * 1.8, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#ffcf6b"; g.beginPath(); g.ellipse(x, y - s * 1.22, s * 0.13, s * 0.28 * f, 0, 0, Math.PI * 2); g.fill();
}

function frame(now: number) {
  const t = now / 1000;
  if (!$("game").hidden) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#1f0609"); bg.addColorStop(1, "#0c0304");
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const L = level();
    const portrait = H > W * 0.9;
    const two = L.walls === 2;
    // screens across the top, puppet below on a little stage
    const top = 22, areaH = portrait ? H * 0.52 : H * 0.62;
    const gap = 12, margin = Math.max(30, W * 0.1);
    const sw = two ? Math.min((W - margin * 2 - gap) / 2, areaH * 1.15) : Math.min(W - margin * 2, areaH * 1.35);
    const sh = Math.min(areaH - 10, sw / (two ? 1.05 : 1.25));
    const total = two ? sw * 2 + gap : sw;
    const sx = (W - total) / 2;
    drawScreen(sx, top, sw, sh, 0, t, two ? "Front candle" : "Curtain");
    if (two) drawScreen(sx + sw + gap, top, sw, sh, 1, t, "Side candle");
    // stage floor
    const floorY = H - 12;
    const fg = g.createLinearGradient(0, top + sh, 0, H);
    fg.addColorStop(0, "#2a1208"); fg.addColorStop(1, "#4a2412");
    g.fillStyle = fg; g.fillRect(0, top + sh + 6, W, H);
    for (let x = -40; x < W + 40; x += 34) { g.strokeStyle = "rgba(0,0,0,0.25)"; g.beginPath(); g.moveTo(W / 2 + (x - W / 2) * 0.4, top + sh + 6); g.lineTo(x, H); g.stroke(); }
    // puppet
    const py = top + sh + (floorY - top - sh) * 0.52;
    const ps = Math.min((floorY - top - sh) / 5.2, W / 10);
    candle(W / 2 - ps * 3.4, floorY - 6, t, ps * 0.9);
    if (two) candle(W / 2 + ps * 3.4, floorY - 6, t + 1.3, ps * 0.9);
    g.fillStyle = "rgba(0,0,0,0.35)"; g.beginPath(); g.ellipse(W / 2, py + ps * 2.4, ps * 2.6, ps * 0.5, 0, 0, Math.PI * 2); g.fill();
    drawPuppet(W / 2, py, ps, t);
    drawCurtains(t);
    if (mode === "play") {
      time += Math.min(0.1, (now - lastT) / 1000);
      $("h-time").textContent = `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, "0")} · ${best[idx] ? "★".repeat(best[idx]) : "first try"}`;
    }
    const m = Math.min(match[0], match[1]);
    ($("m-fill") as HTMLElement).style.width = `${Math.round(m * 100)}%`;
    $("m-pct").textContent = `${Math.round(m * 100)}%`;
  }
  lastT = now;
  requestAnimationFrame(frame);
}
let lastT = performance.now();
requestAnimationFrame(frame);

// ---------- Input ----------
let drag: { x: number; y: number } | null = null;
cv.addEventListener("pointerdown", (e) => {
  if (mode !== "play") return;
  unlockAudio();
  cv.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY };
  if (!hinted) { hinted = true; $("hint").classList.add("gone"); }
});
let turnTick = 0;
cv.addEventListener("pointermove", (e) => {
  if (!drag || mode !== "play") return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag = { x: e.clientX, y: e.clientY };
  turn(dx * 0.7, -dy * 0.6);
  turnTick += Math.abs(dx) + Math.abs(dy);
  if (turnTick > 40) { turnTick = 0; sfx.turn(); }
});
const up = () => { drag = null; };
cv.addEventListener("pointerup", up);
cv.addEventListener("pointercancel", up);

document.querySelectorAll<HTMLButtonElement>("[data-turn]").forEach((b) => b.addEventListener("click", () => {
  unlockAudio();
  const [k, v] = b.dataset.turn!.split(":");
  animateTurn(k === "yaw" ? Number(v) : 0, k === "pitch" ? Number(v) : 0);
}));
function animateTurn(dy: number, dp: number) {
  if (mode !== "play") return;
  sfx.turn();
  const steps = 6;
  let n = 0;
  const go = () => { if (mode !== "play") return; turn(dy / steps, dp / steps); if (++n < steps) requestAnimationFrame(go); };
  go();
}
$("btn-snap").addEventListener("click", () => {
  unlockAudio(); sfx.click();
  const sy = Math.round(yaw / 15) * 15, sp = Math.round(pitch / 15) * 15;
  animateTurn(((sy - yaw + 540) % 360) - 180, sp - pitch);
});
addEventListener("keydown", (e) => {
  if (e.key === "p" || e.key === "P" || e.key === "Escape") { if (mode === "play") pause(true); else if (mode === "paused") pause(false); return; }
  if (mode !== "play") return;
  const map: Record<string, [number, number]> = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, 15], ArrowDown: [0, -15] };
  if (map[e.key]) { e.preventDefault(); animateTurn(...map[e.key]); }
  if (e.key === " ") { e.preventDefault(); $("btn-snap").click(); }
});

// ---------- Screens ----------
function pause(on: boolean) {
  if (on && mode === "play") { mode = "paused"; $("pause").hidden = false; $("p-line").textContent = `Act ${idx + 1} · ${Math.round(time)} s so far · ${Math.round(Math.min(match[0], match[1]) * 100)}% match`; }
  else if (!on && mode === "paused") { mode = "play"; $("pause").hidden = true; }
}
$("btn-pause").onclick = () => pause(true);
$("btn-resume").onclick = () => pause(false);
$("btn-restart").onclick = () => load(idx);
$("btn-quit").onclick = () => openList();
$("btn-levels").onclick = () => openList();
$("btn-next").onclick = () => { sfx.click(); load(Math.min(idx + 1, LEVELS.length - 1)); };
$("btn-again").onclick = () => { sfx.click(); load(idx); };
$("btn-list").onclick = () => openList();
$("btn-play").onclick = () => { unlockAudio(); load(unlocked()); };
$("btn-open-list").onclick = () => { unlockAudio(); openList(); };
$("btn-list-back").onclick = () => { mode = "menu"; show("start"); note(); };
addEventListener("blur", () => pause(true));
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(true); });

function openList() {
  mode = "menu";
  $("pause").hidden = true;
  const grid = $("list-grid"); grid.innerHTML = "";
  LEVELS.forEach((L, i) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "act";
    const locked = i > unlocked();
    b.disabled = locked;
    b.innerHTML = `<small>Act ${i + 1} · ${L.walls === 2 ? "two candles" : "one candle"}</small><b>${best[i] ? L.name[0].toUpperCase() + L.name.slice(1) : locked ? "Locked" : "???"}</b><span class="st">${best[i] ? "★".repeat(best[i]) + "☆".repeat(3 - best[i]) : locked ? "🔒" : "☆☆☆"}</span>`;
    b.onclick = () => { sfx.click(); load(i); };
    grid.appendChild(b);
  });
  $("list-stars").textContent = `★ ${totalStars()} / ${LEVELS.length * 3}`;
  show("list");
}

const mutes = document.querySelectorAll<HTMLButtonElement>(".mute");
const paintMute = () => mutes.forEach((m) => { m.textContent = isMuted() ? "🔇" : "🔊"; m.setAttribute("aria-label", isMuted() ? "Sound off" : "Sound on"); });
mutes.forEach((m) => (m.onclick = () => { unlockAudio(); setMuted(!isMuted()); paintMute(); }));
paintMute();
function note() { $("play-note").textContent = Object.keys(best).length ? `· Act ${unlocked() + 1}` : ""; }
note();

declare global { interface Window { __game: unknown } }
window.__game = {
  get mode() { return mode; }, get match() { return match; }, get idx() { return idx; },
  load, solve() { [yaw, pitch] = level().target; measure(); check(); },
  set(y: number, p: number) { yaw = y; pitch = p; measure(); },
};
