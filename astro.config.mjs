import { defineConfig } from "astro/config";

import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import tailwind from "@astrojs/tailwind";

// https://astro.build/config
export default defineConfig({
	site: "https://rayl.info",
	// Base styles are imported by layouts/main.astro so the homepage does not load Tailwind.
	integrations: [tailwind({ applyBaseStyles: false }), sitemap(), mdx()],
});
