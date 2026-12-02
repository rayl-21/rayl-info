import type { SceneHandle } from "./scene";
import { initUi } from "./ui";

declare global {
	interface Window {
		__homeUi?: boolean;
	}
}

function afterLoad(fn: () => void) {
	const idle = () =>
		"requestIdleCallback" in window
			? requestIdleCallback(fn, { timeout: 600 })
			: setTimeout(fn, 50);
	if (document.readyState === "complete") idle();
	else addEventListener("load", idle, { once: true });
}

export function initHome() {
	const root = document.documentElement;
	const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
	let scene: SceneHandle | null = null;
	let stage = 0;

	initUi({
		reducedMotion,
		onStage: (s) => {
			stage = s;
			scene?.setStage(s);
		},
	});
	window.__homeUi = true;

	const canvas = document.getElementById("gl");
	// No WebGL probe here: creating a test context is slow on weak GPUs. startScene throws instead, and the catch below falls back.
	if (reducedMotion || !(canvas instanceof HTMLCanvasElement)) {
		root.dataset.gl = "off";
		return;
	}
	root.dataset.gl = "loading";

	// The 3D chunk loads only after the page has painted, so it never delays the first view.
	afterLoad(async () => {
		try {
			const phone = matchMedia("(max-width: 820px)").matches;
			const weak = (navigator.hardwareConcurrency ?? 8) <= 4;
			performance.mark("home:scene-start");
			const { startScene } = await import("./scene");
			performance.mark("home:scene-imported");
			scene = await startScene({
				canvas,
				count: phone || weak ? 12000 : 26000,
				pixelRatio: Math.min(devicePixelRatio, phone ? 1.5 : 2),
				initialStage: stage,
			});
			performance.mark("home:scene-ready");
			root.dataset.gl = "ready";
		} catch (e) {
			console.warn("3D scene disabled:", e);
			root.dataset.gl = "off";
		}
	});
}
