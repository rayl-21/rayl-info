import { expect, test } from "@playwright/test";
import {
	GLOBE_RADIUS,
	SHELL_SHARE,
	buildTargets,
	normalizeTextPoints,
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
		expect(t.cyan.length).toBe(1000);
	});

	test("every coordinate is a finite number", () => {
		const t = buildTargets(2000, textPoints, seeded(2));
		for (const a of [t.text, t.star, t.globe, t.galaxy, t.rand, t.cyan]) {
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

	test("the remaining globe targets form a ring outside the shell", () => {
		const n = 2000;
		const t = buildTargets(n, textPoints, seeded(5));
		for (let i = Math.floor(n * SHELL_SHARE); i < n; i++) {
			const r = Math.hypot(t.globe[i * 3], t.globe[i * 3 + 2]);
			expect(r).toBeGreaterThan(GLOBE_RADIUS * 1.5);
		}
	});

	test("about 30 percent of particles are cyan, like the current site", () => {
		const t = buildTargets(20000, textPoints, seeded(6));
		const share = t.cyan.reduce((s, v) => s + v, 0) / 20000;
		expect(share).toBeGreaterThan(0.27);
		expect(share).toBeLessThan(0.33);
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
