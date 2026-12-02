import { expect, test } from "@playwright/test";
import {
	formatPostDate,
	latestPosts,
	readingMinutes,
	toPosts,
} from "../../src/lib/posts";

const post = (slug: string, date: string) => ({
	slug,
	title: slug,
	body: "",
	pubDate: new Date(date),
});

test.describe("toPosts", () => {
	test("keeps entries that have a title and a date", () => {
		const out = toPosts([
			{
				slug: "a",
				body: "x",
				data: { title: "A", pubDate: new Date("2026-01-01") },
			},
		]);
		expect(out).toEqual([
			{ slug: "a", body: "x", title: "A", pubDate: new Date("2026-01-01") },
		]);
	});

	test("drops entries without a title or a date", () => {
		const out = toPosts([
			{ slug: "a", body: "", data: { pubDate: new Date() } },
			{ slug: "b", body: "", data: { title: "B" } },
		]);
		expect(out).toEqual([]);
	});
});

test.describe("latestPosts", () => {
	const now = new Date("2026-12-01T00:00:00Z");
	const all = [
		post("old", "2025-01-01"),
		post("new", "2026-11-16"),
		post("mid", "2026-08-04"),
		post("future", "2027-01-01"),
	];

	test("returns published posts, newest first", () => {
		expect(latestPosts(all, 5, now).map((p) => p.slug)).toEqual([
			"new",
			"mid",
			"old",
		]);
	});

	test("limits the result to the requested count", () => {
		expect(latestPosts(all, 2, now).map((p) => p.slug)).toEqual(["new", "mid"]);
	});

	test("does not change the input order", () => {
		latestPosts(all, 5, now);
		expect(all[0].slug).toBe("old");
	});
});

test.describe("readingMinutes", () => {
	test("rounds up at 230 words a minute", () => {
		expect(readingMinutes("word ".repeat(231))).toBe(2);
	});

	test("an empty body still reads as one minute", () => {
		expect(readingMinutes("   ")).toBe(1);
	});
});

test.describe("formatPostDate", () => {
	test("uses a two-digit day and a three-letter month", () => {
		expect(formatPostDate(new Date("2026-09-27T00:00:00Z"))).toBe(
			"27 Sep 2026",
		);
		expect(formatPostDate(new Date("2026-08-04T00:00:00Z"))).toBe(
			"04 Aug 2026",
		);
	});

	test("reads the date in UTC, so late-evening posts keep their day", () => {
		expect(formatPostDate(new Date("2026-11-16T23:30:00Z"))).toBe(
			"16 Nov 2026",
		);
	});
});
