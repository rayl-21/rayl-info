import { defineConfig, devices } from "@playwright/test";

const PORT = 4329;

export default defineConfig({
	testDir: "tests",
	fullyParallel: true,
	reporter: "list",
	use: {
		baseURL: `http://localhost:${PORT}`,
		launchOptions: {
			args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
		},
	},
	projects: [
		{ name: "unit", testDir: "tests/unit" },
		{
			name: "desktop",
			testDir: "tests/e2e",
			use: { viewport: { width: 1440, height: 900 } },
		},
		{
			name: "tablet",
			testDir: "tests/e2e",
			use: { ...devices["iPad Mini"], defaultBrowserType: "chromium" },
		},
		{ name: "phone", testDir: "tests/e2e", use: { ...devices["Pixel 7"] } },
	],
	webServer: {
		command: `pnpm exec astro preview --port ${PORT}`,
		port: PORT,
		reuseExistingServer: true,
	},
});
