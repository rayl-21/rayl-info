import { expect, test } from "@playwright/test";
import { stageLayout } from "../../src/lib/home/layout";

test.describe("stageLayout", () => {
	test("on a wide screen the globe sits right and the galaxy left of center", () => {
		const l = stageLayout(1440 / 900);
		expect(l.globe[0]).toBeGreaterThan(1);
		expect(l.galaxy[0]).toBeLessThan(-1);
	});

	test("on a portrait phone the globe and galaxy are centered horizontally", () => {
		const l = stageLayout(390 / 844);
		expect(l.globe[0]).toBeCloseTo(0, 5);
		expect(l.galaxy[0]).toBeCloseTo(0, 5);
	});

	test("on a portrait phone the globe moves up, above the stacked panel", () => {
		expect(stageLayout(390 / 844).globe[1]).toBeGreaterThan(0.5);
	});

	test("the name never grows past full size and shrinks on narrow screens", () => {
		expect(stageLayout(2.4).textScale).toBe(1);
		expect(stageLayout(390 / 844).textScale).toBeLessThan(0.5);
	});

	test("on a phone the globe fits in the top third, above the panel", () => {
		const l = stageLayout(390 / 844);
		const visibleH = 7.456;
		const top = l.globe[1] + 2.5 * l.objectScale;
		const bottom = l.globe[1] - 2.5 * l.objectScale;
		expect(top).toBeLessThan(visibleH / 2);
		expect(bottom).toBeGreaterThan(visibleH * 0.15);
	});

	test("objects shrink on portrait screens so they stay inside the viewport", () => {
		expect(stageLayout(390 / 844).objectScale).toBeLessThan(
			stageLayout(1.6).objectScale,
		);
	});

	test("rejects an aspect ratio that is not positive", () => {
		expect(() => stageLayout(0)).toThrow(/aspect/);
		expect(() => stageLayout(Number.NaN)).toThrow(/aspect/);
	});
});
