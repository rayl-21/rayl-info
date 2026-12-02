export type Point2 = readonly [number, number];
export type Rng = () => number;

export const TEXT_WIDTH = 10;
export const GLOBE_RADIUS = 2.5;
export const SHELL_SHARE = 0.82;
const CYAN_SHARE = 0.3;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export interface Targets {
	count: number;
	text: Float32Array;
	star: Float32Array;
	globe: Float32Array;
	galaxy: Float32Array;
	rand: Float32Array;
	cyan: Float32Array;
}

export function normalizeTextPoints(
	points: readonly Point2[],
	width: number,
): Point2[] {
	if (points.length === 0)
		throw new Error("normalizeTextPoints: no text points");
	let x0 = Number.POSITIVE_INFINITY;
	let x1 = Number.NEGATIVE_INFINITY;
	let y0 = Number.POSITIVE_INFINITY;
	let y1 = Number.NEGATIVE_INFINITY;
	for (const [x, y] of points) {
		x0 = Math.min(x0, x);
		x1 = Math.max(x1, x);
		y0 = Math.min(y0, y);
		y1 = Math.max(y1, y);
	}
	const scale = width / Math.max(x1 - x0, 1e-9);
	const cx = (x0 + x1) / 2;
	const cy = (y0 + y1) / 2;
	return points.map(([x, y]) => [(x - cx) * scale, -(y - cy) * scale]);
}

function textTarget(out: Float32Array, i3: number, p: Point2, rng: Rng) {
	out[i3] = p[0] + (rng() - 0.5) * 0.03;
	out[i3 + 1] = p[1] + (rng() - 0.5) * 0.03;
	out[i3 + 2] = (rng() - 0.5) * 0.6;
}

function starTarget(out: Float32Array, i3: number, rng: Rng) {
	out[i3] = (rng() - 0.5) * 26;
	out[i3 + 1] = (rng() - 0.5) * 16;
	out[i3 + 2] = -rng() * 14 + 3;
}

function globeTarget(
	out: Float32Array,
	i3: number,
	i: number,
	shell: number,
	rng: Rng,
) {
	if (i < shell) {
		const y = shell > 1 ? 1 - (i / (shell - 1)) * 2 : 0;
		const ring = Math.sqrt(1 - y * y);
		const theta = GOLDEN_ANGLE * i;
		const r = GLOBE_RADIUS * (1 + (rng() - 0.5) * 0.02);
		out[i3] = Math.cos(theta) * ring * r;
		out[i3 + 1] = y * r;
		out[i3 + 2] = Math.sin(theta) * ring * r;
		return;
	}
	const a = rng() * Math.PI * 2;
	const r = GLOBE_RADIUS * (1.55 + rng() * 0.35);
	out[i3] = Math.cos(a) * r;
	out[i3 + 1] = (rng() - 0.5) * 0.06 + Math.sin(a) * r * 0.18;
	out[i3 + 2] = Math.sin(a) * r;
}

function galaxyTarget(out: Float32Array, i3: number, i: number, rng: Rng) {
	const arms = 4;
	const r = rng() ** 0.65 * 5.2;
	const arm = ((i % arms) / arms) * Math.PI * 2;
	const angle = arm + r * 1.1;
	const scatter = () =>
		rng() ** 3 * (rng() < 0.5 ? 1 : -1) * 0.55 * (0.4 + r * 0.25);
	out[i3] = Math.cos(angle) * r + scatter();
	out[i3 + 1] = scatter() * 0.5;
	out[i3 + 2] = Math.sin(angle) * r + scatter();
}

/** Precomputes where every particle sits in each scroll stage, so the shader only interpolates. */
export function buildTargets(
	count: number,
	textPoints: readonly Point2[],
	rng: Rng = Math.random,
): Targets {
	if (!Number.isInteger(count) || count <= 0) {
		throw new Error(
			`buildTargets: count must be a positive integer, got ${count}`,
		);
	}
	if (textPoints.length === 0) throw new Error("buildTargets: no text points");
	const t: Targets = {
		count,
		text: new Float32Array(count * 3),
		star: new Float32Array(count * 3),
		globe: new Float32Array(count * 3),
		galaxy: new Float32Array(count * 3),
		rand: new Float32Array(count),
		cyan: new Float32Array(count),
	};
	const shell = Math.floor(count * SHELL_SHARE);
	for (let i = 0; i < count; i++) {
		const i3 = i * 3;
		t.rand[i] = rng();
		t.cyan[i] = rng() < CYAN_SHARE ? 1 : 0;
		textTarget(
			t.text,
			i3,
			textPoints[Math.floor(rng() * textPoints.length)],
			rng,
		);
		starTarget(t.star, i3, rng);
		globeTarget(t.globe, i3, i, shell, rng);
		galaxyTarget(t.galaxy, i3, i, rng);
	}
	return t;
}
