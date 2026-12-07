import { type Page, expect, test } from "@playwright/test";

function collectErrors(page: Page) {
	const errors: string[] = [];
	page.on("pageerror", (e) => errors.push(e.message));
	page.on("console", (m) => {
		if (m.type() === "error") errors.push(m.text());
	});
	return errors;
}

test("shows the name, the typewriter line and the nav at first paint", async ({
	page,
}) => {
	await page.goto("/");
	await expect(page.locator(".hero-name")).toBeVisible();
	await expect(page.locator("h1")).toHaveText(/Ray Li/);
	await expect(page.locator("#tw")).toHaveText(/\S/);
	await expect(page.locator("header .logo")).toBeVisible();
});

test("never scrolls sideways", async ({ page }) => {
	await page.goto("/");
	for (const y of [0, 0.25, 0.5, 0.75, 1]) {
		await page.evaluate(
			(f) => window.scrollTo(0, document.body.scrollHeight * f),
			y,
		);
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - window.innerWidth,
		);
		expect(overflow).toBeLessThanOrEqual(0);
	}
});

test("lists the five newest posts, each linking to its post page", async ({
	page,
}) => {
	await page.goto("/");
	const posts = page.locator(".post");
	await expect(posts).toHaveCount(5);
	await expect(posts.first()).toHaveAttribute(
		"href",
		"/post/jensen-huang-takedown-unverified-rumor",
	);
	for (const href of await posts.evaluateAll((els) =>
		els.map((e) => e.getAttribute("href")),
	)) {
		expect(href).toMatch(/^\/post\/[a-z0-9-]+$/);
	}
});

test("every internal link opens a real page", async ({ page, request }) => {
	await page.goto("/");
	const hrefs = await page
		.locator("a[href^='/']")
		.evaluateAll((els) => [
			...new Set(els.map((e) => e.getAttribute("href") as string)),
		]);
	expect(hrefs.length).toBeGreaterThan(5);
	for (const href of hrefs) {
		expect((await request.get(href)).status(), href).toBe(200);
	}
});

test("boots the 3D scene without errors", async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto("/");
	await expect(page.locator("html")).toHaveAttribute("data-gl", "ready", {
		timeout: 15000,
	});
	await page.mouse.wheel(0, 2000);
	await page.waitForTimeout(500);
	expect(errors).toEqual([]);
});

test("keeps the 3D library off the critical path", async ({ page }) => {
	const early: string[] = [];
	let loaded = false;
	page.on("request", (r) => {
		if (!loaded) early.push(r.url());
	});
	await page.goto("/", { waitUntil: "load" });
	loaded = true;
	expect(early.filter((u) => /scene\.[\w-]+\.js/.test(u))).toEqual([]);
});

test("with reduced motion, skips the 3D scene and shows all content", async ({
	browser,
}) => {
	const context = await browser.newContext({ reducedMotion: "reduce" });
	const page = await context.newPage();
	await page.goto("/");
	await expect(page.locator("html")).toHaveAttribute("data-gl", "off");
	await page.locator("#writing").scrollIntoViewIfNeeded();
	for (const el of await page.locator(".reveal").all()) {
		await expect(el).toHaveCSS("opacity", "1");
	}
	await context.close();
});

test("paints fast on a throttled phone connection", async ({ page }, info) => {
	test.skip(info.project.name !== "phone", "phone budget only");
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("Network.enable");
	await cdp.send("Network.emulateNetworkConditions", {
		offline: false,
		latency: 150,
		downloadThroughput: (9 * 1024 * 1024) / 8,
		uploadThroughput: (1.5 * 1024 * 1024) / 8,
	});
	await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
	await page.goto("/");
	const { fcp, lcp } = await page.evaluate(
		() =>
			new Promise<{ fcp: number; lcp: number }>((resolve) => {
				let lcp = 0;
				new PerformanceObserver((l) => {
					for (const e of l.getEntries()) lcp = e.startTime;
				}).observe({ type: "largest-contentful-paint", buffered: true });
				setTimeout(() => {
					const fcp =
						performance.getEntriesByName("first-contentful-paint")[0]
							?.startTime ?? -1;
					resolve({ fcp, lcp });
				}, 3000);
			}),
	);
	console.log(
		`throttled phone: FCP ${Math.round(fcp)} ms, LCP ${Math.round(lcp)} ms`,
	);
	expect(fcp).toBeGreaterThan(0);
	expect(fcp).toBeLessThan(1800);
	expect(lcp).toBeLessThan(2500);
});

test("the nav switches to dark ink while the manila writing sheet is under it", async ({
	page,
}) => {
	await page.goto("/");
	const header = page.locator("header");
	await expect(header).toHaveCSS("mix-blend-mode", "difference");
	await page.locator("#writing").evaluate((el) => el.scrollIntoView());
	await page.evaluate(() => window.scrollBy(0, 200));
	await expect(page.locator("html")).toHaveClass(/nav-on-paper/);
	await expect(header).toHaveCSS("mix-blend-mode", "normal");
	await page.evaluate(() => window.scrollTo(0, 0));
	await expect(page.locator("html")).not.toHaveClass(/nav-on-paper/);
});

test("the typed line and the bio sit inside the first screen, clear of its bottom edge", async ({
	page,
}) => {
	await page.goto("/");
	const vh = await page.evaluate(() => innerHeight);
	for (const sel of [".type", ".hero-meta p"]) {
		const box = await page.locator(sel).boundingBox();
		expect(box, sel).not.toBeNull();
		expect(
			vh - ((box?.y ?? 0) + (box?.height ?? 0)),
			sel,
		).toBeGreaterThanOrEqual(24);
	}
});
