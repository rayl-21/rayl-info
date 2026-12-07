export type Point2 = readonly [number, number];
export type Rng = () => number;

export const TEXT_WIDTH = 10;
export const GLOBE_RADIUS = 2.5;
/** Forward tilt of the globe, enough to bring North America to the middle of the disc. */
export const GLOBE_TILT = 0.62;
export const SHELL_SHARE = 0.82;
/** Particles are one neutral ink at three brightnesses; the accent never sits on a particle. */
export const TONE = { low: 0, mid: 0.5, high: 1 } as const;
const HIGH_SHARE = 0.05;
const MID_SHARE = 0.3;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export interface Targets {
	count: number;
	text: Float32Array;
	star: Float32Array;
	globe: Float32Array;
	galaxy: Float32Array;
	rand: Float32Array;
	tone: Float32Array;
	/** 1 where a globe shell particle sits on North America. */
	land: Float32Array;
}

type LonLat = readonly [number, number];

/** A coarse North America coastline (lon, lat), Alaska round to Panama. Coarse is enough at globe scale. */
const NORTH_AMERICA: LonLat[] = [
	[-168, 66],
	[-162, 70],
	[-150, 71],
	[-140, 70],
	[-128, 70],
	[-115, 68],
	[-100, 68],
	[-95, 72],
	[-80, 73],
	[-70, 67],
	[-62, 60],
	[-56, 52],
	[-60, 47],
	[-66, 44],
	[-70, 42],
	[-74, 40],
	[-76, 35],
	[-80, 32],
	[-81, 26],
	[-80, 25],
	[-82, 28],
	[-84, 30],
	[-89, 30],
	[-94, 29.5],
	[-97, 26],
	[-97.5, 22],
	[-96, 19],
	[-92, 18.5],
	[-90, 21],
	[-87, 21.5],
	[-88, 16],
	[-84, 15],
	[-83, 10],
	[-79.5, 8.5],
	[-83, 8],
	[-86, 11],
	[-92, 14.5],
	[-96, 15.7],
	[-101, 17.5],
	[-105, 20],
	[-105.5, 23],
	[-109, 26],
	[-112.5, 29],
	[-114.5, 31.5],
	[-112.5, 27],
	[-110, 23],
	[-114, 28],
	[-117, 32.5],
	[-120.5, 34.5],
	[-122.5, 37.5],
	[-124, 40.5],
	[-124, 46],
	[-124.5, 48.5],
	[-127, 50.5],
	[-131, 54],
	[-135, 57.5],
	[-140, 59.8],
	[-147, 60.5],
	[-152, 59],
	[-158, 56.5],
	[-164, 54.5],
	[-161, 58.5],
	[-166, 61.5],
	[-165, 64.5],
];
const HUDSON_BAY: LonLat[] = [
	[-95, 60],
	[-94, 57],
	[-88, 55],
	[-82, 52.5],
	[-79, 54],
	[-77, 60],
	[-78, 63],
	[-86, 64],
	[-94, 62],
];

function inPolygon(lon: number, lat: number, poly: readonly LonLat[]): boolean {
	let inside = false;
	for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
		const [xi, yi] = poly[i];
		const [xj, yj] = poly[j];
		if (
			yi > lat !== yj > lat &&
			lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
		)
			inside = !inside;
	}
	return inside;
}

export function isNorthAmerica(lat: number, lon: number): boolean {
	return inPolygon(lon, lat, NORTH_AMERICA) && !inPolygon(lon, lat, HUDSON_BAY);
}

/** Where a latitude and longitude sit on a globe of radius r. The scene places hubs with the same formula. */
export function globePoint(
	lat: number,
	lon: number,
	r: number,
): [number, number, number] {
	const phi = ((90 - lat) * Math.PI) / 180;
	const theta = ((lon + 180) * Math.PI) / 180;
	return [
		-r * Math.sin(phi) * Math.cos(theta),
		r * Math.cos(phi),
		r * Math.sin(phi) * Math.sin(theta),
	];
}

const LAND_BOX = { lat: [8, 73], lon: [-168, -55] } as const;
const LAND_FALLBACK: [number, number] = [39, -98];

/** An evenly spread random point on North America: rejection-sampled from its bounding box by area. */
function landPoint(rng: Rng): [number, number] {
	const [s0, s1] = LAND_BOX.lat.map((d) => Math.sin((d * Math.PI) / 180));
	for (let tries = 0; tries < 64; tries++) {
		const lat = (Math.asin(s0 + rng() * (s1 - s0)) * 180) / Math.PI;
		const lon = LAND_BOX.lon[0] + rng() * (LAND_BOX.lon[1] - LAND_BOX.lon[0]);
		if (isNorthAmerica(lat, lon)) return [lat, lon];
	}
	return LAND_FALLBACK;
}

/** Inverse of globePoint. */
function latLonOf(x: number, y: number, z: number): [number, number] {
	const r = Math.hypot(x, y, z);
	const lat = (Math.asin(y / r) * 180) / Math.PI;
	let lon = (Math.atan2(z, -x) * 180) / Math.PI - 180;
	if (lon < -180) lon += 360;
	return [lat, lon];
}

/**
 * Turns a rasterized glyph mask into particle homes. A pixel whose neighbours `inset` px away
 * in all four directions are also filled is inside the stroke and is listed twice, so the
 * letters get body and the edges stay fine.
 */
export function sampleMask(
	rgba: ArrayLike<number>,
	w: number,
	h: number,
	step: number,
	inset: number,
	rng: Rng = Math.random,
): Point2[] {
	const filled = (x: number, y: number) =>
		x >= 0 && y >= 0 && x < w && y < h && rgba[(y * w + x) * 4 + 3] > 128;
	const pts: Point2[] = [];
	for (let y = 0; y < h; y += step) {
		for (let x = 0; x < w; x += step) {
			if (!filled(x, y)) continue;
			const inside =
				filled(x - inset, y) &&
				filled(x + inset, y) &&
				filled(x, y - inset) &&
				filled(x, y + inset);
			for (let k = inside ? 2 : 1; k > 0; k--)
				pts.push([x + rng() * step, y + rng() * step]);
		}
	}
	return pts;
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
	const [lat, lon] = landPoint(rng);
	out.set(globePoint(lat, lon, GLOBE_RADIUS), i3);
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

function pickTone(r: number): number {
	if (r < HIGH_SHARE) return TONE.high;
	if (r < HIGH_SHARE + MID_SHARE) return TONE.mid;
	return TONE.low;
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
		tone: new Float32Array(count),
		land: new Float32Array(count),
	};
	const shell = Math.floor(count * SHELL_SHARE);
	for (let i = 0; i < count; i++) {
		const i3 = i * 3;
		t.rand[i] = rng();
		t.tone[i] = pickTone(rng());
		textTarget(
			t.text,
			i3,
			textPoints[Math.floor(rng() * textPoints.length)],
			rng,
		);
		starTarget(t.star, i3, rng);
		globeTarget(t.globe, i3, i, shell, rng);
		const [lat, lon] = latLonOf(t.globe[i3], t.globe[i3 + 1], t.globe[i3 + 2]);
		t.land[i] = i >= shell || isNorthAmerica(lat, lon) ? 1 : 0;
		galaxyTarget(t.galaxy, i3, i, rng);
	}
	return t;
}
