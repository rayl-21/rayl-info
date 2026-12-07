import { GLOBE_RADIUS, TEXT_WIDTH } from "./targets";

export type Vec3 = [number, number, number];

export interface StageLayout {
	textScale: number;
	textY: number;
	footerY: number;
	objectScale: number;
	globe: Vec3;
	galaxy: Vec3;
}

export const CAMERA_Z = 9;
export const CAMERA_FOV = 45;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Places each 3D stage for the viewport shape: side by side with the panels when wide, stacked above them when portrait. */
export function stageLayout(aspect: number): StageLayout {
	if (!Number.isFinite(aspect) || aspect <= 0) {
		throw new Error(
			`stageLayout: aspect must be a positive number, got ${aspect}`,
		);
	}
	const visibleH = 2 * CAMERA_Z * Math.tan(((CAMERA_FOV / 2) * Math.PI) / 180);
	const visibleW = visibleH * aspect;
	const portrait = Math.min(1, Math.max(0, (1.2 - aspect) / 0.5));
	// Portrait screens stack the panel under the object, so the object gets the top third only.
	const objectScale = Math.min(
		1,
		(visibleW * mix(0.85, 0.6, portrait)) / (2 * GLOBE_RADIUS),
	);
	return {
		textScale: Math.min(1, (visibleW * 0.74) / TEXT_WIDTH),
		textY: mix(0.45, 0.9, portrait),
		footerY: mix(2.05, visibleH * 0.3, portrait),
		objectScale,
		globe: [
			mix(visibleW * 0.19, 0, portrait),
			mix(0, visibleH * 0.3, portrait),
			0,
		],
		galaxy: [
			mix(-visibleW * 0.22, 0, portrait),
			mix(-0.4, visibleH * 0.26, portrait),
			-1,
		],
	};
}
