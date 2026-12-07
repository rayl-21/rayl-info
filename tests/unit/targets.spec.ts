import { expect, test } from "@playwright/test";
import {
	GLOBE_RADIUS,
	type Point2,
	SHELL_SHARE,
	TONE,
	buildTargets,
	isNorthAmerica,
	normalizeTextPoints,
	sampleMask,
} from "../../src/lib/home/targets";

function seeded(seed: number) {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const square: [number, number][] = [];
for (let y = 0; y < 20; y++) for (let x = 0; x < 80; x++) square.push([x, y]);

test.describe("normalizeTextPoints", () => {
	test("centers the points and scales them to the requested width", () => {
		const pts = normalizeTextPoints(square, 10);
		const xs = pts.map((p) => p[0]);
		const ys = pts.map((p) => p[1]);
		expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(10, 5);
		expect((Math.max(...xs) + Math.min(...xs)) / 2).toBeCloseTo(0, 5);
		expect((Math.max(...ys) + Math.min(...ys)) / 2).toBeCloseTo(0, 5);
	});

	test("flips the y axis so canvas rows become world up", () => {
		const pts = normalizeTextPoints(
			[
				[0, 0],
				[10, 10],
			],
			2,
		);
		expect(pts[0][1]).toBeGreaterThan(pts[1][1]);
	});

	test("rejects an empty sample", () => {
		expect(() => normalizeTextPoints([], 10)).toThrow(/no text points/);
	});
});

test.describe("buildTargets", () => {
	const textPoints = normalizeTextPoints(square, 10);

	test("returns one target per particle for every stage", () => {
		const t = buildTargets(1000, textPoints, seeded(1));
		for (const a of [t.text, t.star, t.globe, t.galaxy]) {
			expect(a.length).toBe(3000);
		}
		expect(t.rand.length).toBe(1000);
		expect(t.tone.length).toBe(1000);
	});

	test("every coordinate is a finite number", () => {
		const t = buildTargets(2000, textPoints, seeded(2));
		for (const a of [t.text, t.star, t.globe, t.galaxy, t.rand, t.tone]) {
			expect(a.every(Number.isFinite)).toBe(true);
		}
	});

	test("text targets stay inside the word bounds plus jitter", () => {
		const t = buildTargets(2000, textPoints, seeded(3));
		for (let i = 0; i < 2000; i++) {
			expect(Math.abs(t.text[i * 3])).toBeLessThan(5.3);
		}
	});

	test("the shell share of globe targets sits on the globe radius", () => {
		const n = 2000;
		const t = buildTargets(n, textPoints, seeded(4));
		const shell = Math.floor(n * SHELL_SHARE);
		for (let i = 0; i < shell; i++) {
			const r = Math.hypot(
				t.globe[i * 3],
				t.globe[i * 3 + 1],
				t.globe[i * 3 + 2],
			);
			expect(Math.abs(r - GLOBE_RADIUS)).toBeLessThan(GLOBE_RADIUS * 0.02);
		}
	});

	test("the particles past the shell fill North America on the globe surface", () => {
		const n = 2000;
		const t = buildTargets(n, textPoints, seeded(5));
		for (let i = Math.floor(n * SHELL_SHARE); i < n; i++) {
			const [x, y, z] = [
				t.globe[i * 3],
				t.globe[i * 3 + 1],
				t.globe[i * 3 + 2],
			];
			expect(Math.abs(Math.hypot(x, y, z) - GLOBE_RADIUS)).toBeLessThan(0.01);
			expect(t.land[i]).toBe(1);
		}
	});

	test("particles split into low, mid and high tones of one neutral ink", () => {
		const n = 20000;
		const t = buildTargets(n, textPoints, seeded(6));
		const tally = (v: number) => t.tone.filter((x) => x === v).length;
		expect(tally(TONE.low) + tally(TONE.mid) + tally(TONE.high)).toBe(n);
		const count = (v: number) => tally(v) / n;
		expect(count(TONE.low)).toBeCloseTo(0.65, 1);
		expect(count(TONE.mid)).toBeCloseTo(0.3, 1);
		expect(count(TONE.high)).toBeGreaterThan(0.03);
		expect(count(TONE.high)).toBeLessThan(0.07);
	});

	test("the same seed gives the same targets", () => {
		const a = buildTargets(500, textPoints, seeded(7));
		const b = buildTargets(500, textPoints, seeded(7));
		expect(Array.from(a.galaxy)).toEqual(Array.from(b.galaxy));
	});

	test("rejects a particle count that is not a positive integer", () => {
		expect(() => buildTargets(0, textPoints)).toThrow(/count/);
		expect(() => buildTargets(1.5, textPoints)).toThrow(/count/);
	});
});

test.describe("sampleMask", () => {
	const w = 60;
	const h = 60;
	const alpha = new Uint8ClampedArray(w * h * 4);
	for (let y = 10; y < 50; y++)
		for (let x = 10; x < 50; x++) alpha[(y * w + x) * 4 + 3] = 255;
	const at = (pts: Point2[], x: number, y: number) =>
		pts.filter(([px, py]) => Math.floor(px) === x && Math.floor(py) === y)
			.length;

	test("keeps only filled pixels", () => {
		const pts = sampleMask(alpha, w, h, 2, 5, () => 0);
		expect(pts.every(([x, y]) => x >= 10 && x < 50 && y >= 10 && y < 50)).toBe(
			true,
		);
	});

	test("counts stroke interiors twice and stroke edges once, so letters get body", () => {
		const pts = sampleMask(alpha, w, h, 2, 5, () => 0);
		expect(at(pts, 30, 30)).toBe(2);
		expect(at(pts, 10, 30)).toBe(1);
		expect(at(pts, 30, 48)).toBe(1);
	});
});

test.describe("isNorthAmerica", () => {
	test("places major freight cities on land", () => {
		for (const [lat, lon] of [
			[34.05, -118.24],
			[41.88, -87.63],
			[32.78, -96.8],
			[40.71, -74.0],
			[47.61, -122.33],
			[19.43, -99.13],
			[61.2, -149.9],
		])
			expect(isNorthAmerica(lat, lon), `${lat},${lon}`).toBe(true);
	});

	test("leaves oceans, Hudson Bay and other continents out", () => {
		for (const [lat, lon] of [
			[30, -140],
			[35, -50],
			[25, -90],
			[59, -86],
			[48.85, 2.35],
			[-23.5, -46.6],
			[35.7, 139.7],
		])
			expect(isNorthAmerica(lat, lon), `${lat},${lon}`).toBe(false);
	});
});

test("marks the globe shell particles that fall on North America as land", () => {
	const n = 20000;
	const t = buildTargets(
		n,
		normalizeTextPoints(
			[
				[0, 0],
				[1, 1],
			],
			10,
		),
	);
	const shell = Math.floor(n * SHELL_SHARE);
	const share = t.land.subarray(0, shell).reduce((s, v) => s + v, 0) / shell;
	expect(share).toBeGreaterThan(0.02);
	expect(share).toBeLessThan(0.08);
});

test("still builds targets when the random source is constant", () => {
	const t = buildTargets(
		500,
		normalizeTextPoints(
			[
				[0, 0],
				[1, 1],
			],
			10,
		),
		() => 0.5,
	);
	expect(t.globe.every(Number.isFinite)).toBe(true);
});
