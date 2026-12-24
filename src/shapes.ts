// Puppets made of little cubes, and the maths to spin them and cast their shadows.
export type V3 = [number, number, number];
export type Level = { name: string; cubes: V3[]; walls: 1 | 2; target: [number, number]; start: [number, number] };

const P = (s: string): V3[] => s.split(" ").map((t) => t.split(",").map(Number) as V3);

// Each puppet is a list of cube positions. The name is what the shadow turns into at the end.
const PUPPETS: { name: string; cubes: V3[]; walls: 1 | 2 }[] = [
  { name: "a signpost", cubes: P("0,0,0 0,1,0 0,2,0 1,2,0"), walls: 1 },
  { name: "a stool", cubes: P("0,0,0 2,0,0 0,1,0 1,1,0 2,1,0"), walls: 1 },
  { name: "a snake", cubes: P("0,0,0 1,0,0 1,0,1 2,0,1 2,1,1"), walls: 1 },
  { name: "a rocket", cubes: P("1,0,0 0,0,0 2,0,0 1,1,0 1,2,0 1,3,0"), walls: 1 },
  { name: "a duck", cubes: P("0,0,0 1,0,0 2,0,0 2,1,0 3,1,0 0,1,0"), walls: 1 },
  { name: "a lamp", cubes: P("0,0,0 1,0,0 1,1,0 1,2,0 1,2,1 1,1,1"), walls: 1 },
  { name: "a chair", cubes: P("0,0,0 0,0,1 1,0,0 1,0,1 0,1,1 1,1,1 0,2,1 1,2,1"), walls: 1 },
  { name: "a dog", cubes: P("0,0,0 2,0,0 0,1,0 1,1,0 2,1,0 3,1,0 3,2,0"), walls: 1 },
  { name: "a crane", cubes: P("0,0,0 0,1,0 0,2,0 0,3,0 1,3,0 2,3,0 2,2,1"), walls: 1 },
  { name: "a staircase", cubes: P("0,0,0 1,0,0 2,0,0 1,1,0 2,1,0 2,2,0 2,0,1"), walls: 2 },
  { name: "a little house", cubes: P("0,0,0 1,0,0 0,1,0 1,1,0 0,0,1 1,0,1 0,1,1 1,1,1 0,2,0 1,2,1"), walls: 2 },
  { name: "a robot", cubes: P("0,0,0 2,0,0 0,1,0 1,1,0 2,1,0 1,2,0 1,3,0 0,2,1"), walls: 2 },
  { name: "a giraffe", cubes: P("0,0,0 2,0,0 0,1,0 1,1,0 2,1,0 2,2,0 2,3,0 2,3,1"), walls: 2 },
  { name: "a windmill", cubes: P("1,0,0 1,1,0 1,2,0 0,3,0 2,3,0 1,3,1 1,4,0 1,2,1"), walls: 2 },
  { name: "a camel", cubes: P("0,0,0 3,0,0 0,1,0 1,1,0 2,1,0 3,1,0 1,2,0 3,2,1 3,3,1"), walls: 2 },
  { name: "a dragon", cubes: P("0,0,0 1,0,0 1,1,0 2,1,0 2,1,1 3,1,1 3,2,1 3,3,1 0,0,1"), walls: 2 },
];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export const LEVELS: Level[] = PUPPETS.map((p, i) => {
  const r = rng(77 + i * 131);
  const yaws = [30, 60, 120, 150, 210, 240, 300, 330];
  const pitches = i < 3 ? [0] : i < 8 ? [0, 30, -30] : [30, -30, 60, -60];
  const target: [number, number] = [yaws[Math.floor(r() * yaws.length)], pitches[Math.floor(r() * pitches.length)]];
  const start: [number, number] = [(target[0] + 90 + Math.floor(r() * 3) * 45) % 360, i < 3 ? 0 : -target[1]];
  return { ...p, target, start };
});

// Centre the puppet on the origin.
export function centred(cubes: V3[]): V3[] {
  const c = [0, 1, 2].map((k) => cubes.reduce((s, q) => s + q[k], 0) / cubes.length + 0.5);
  return cubes.map((q) => [q[0] - c[0], q[1] - c[1], q[2] - c[2]]);
}

// Turn a point: yaw about the vertical axis, then pitch about the sideways axis.
export function rot(p: V3, yaw: number, pitch: number): V3 {
  const a = (yaw * Math.PI) / 180, b = (pitch * Math.PI) / 180;
  const x = p[0] * Math.cos(a) + p[2] * Math.sin(a);
  const z = -p[0] * Math.sin(a) + p[2] * Math.cos(a);
  const y = p[1] * Math.cos(b) - z * Math.sin(b);
  const z2 = p[1] * Math.sin(b) + z * Math.cos(b);
  return [x, y, z2];
}

export const CORNERS: V3[] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];

// Convex hull of 2D points (monotone chain).
export function hull(pts: [number, number][]): [number, number][] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [], up: [number, number][] = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

// The shadow on a wall is the union of every cube's outline, seen straight along the light.
// wall 0: the back curtain (light from the front, drop z). wall 1: the side screen (light from the side, drop x).
export function shadow(cubes: V3[], yaw: number, pitch: number, wall: 0 | 1): [number, number][][] {
  return cubes.map((c) => hull(CORNERS.map((k) => {
    const q = rot([c[0] + k[0], c[1] + k[1], c[2] + k[2]], yaw, pitch);
    return wall === 0 ? [q[0], q[1]] : [q[2], q[1]];
  })));
}
