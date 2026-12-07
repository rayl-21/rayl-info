import {
	BufferAttribute,
	BufferGeometry,
	Clock,
	Color,
	Float32BufferAttribute,
	Group,
	NormalBlending,
	PerspectiveCamera,
	Plane,
	Points,
	QuadraticBezierCurve3,
	Raycaster,
	SRGBColorSpace,
	Scene,
	ShaderMaterial,
	Vector2,
	Vector3,
	WebGLRenderer,
} from "three";
import { CAMERA_FOV, CAMERA_Z, stageLayout } from "./layout";
import { particleFragment, particleVertex } from "./shaders";
import {
	GLOBE_RADIUS,
	GLOBE_TILT,
	type Point2,
	TEXT_WIDTH,
	buildTargets,
	globePoint,
	normalizeTextPoints,
	sampleMask,
} from "./targets";

export interface SceneOptions {
	canvas: HTMLCanvasElement;
	count: number;
	pixelRatio: number;
	initialStage: number;
}

export interface SceneHandle {
	setStage(stage: number): void;
}

const MORPH_SECONDS = 2.2;
const LAST_STAGE = 4;

/** Rasterizes the name in the display face and keeps the filled pixels as particle homes. */
async function sampleName(text: string): Promise<Point2[]> {
	await document.fonts.load('400 200px "Bebas Neue"');
	const w = 1024;
	const h = 256;
	const c = document.createElement("canvas");
	c.width = w;
	c.height = h;
	const g = c.getContext("2d", { willReadFrequently: true });
	if (!g) throw new Error("sampleName: 2D canvas is not available");
	g.fillStyle = "#fff";
	g.textAlign = "center";
	g.textBaseline = "middle";
	g.font = '400 215px "Bebas Neue", Impact, sans-serif';
	g.fillText(text, w / 2, h / 2 + 8);
	return sampleMask(g.getImageData(0, 0, w, h).data, w, h, 2, 5);
}

const easeInOutCubic = (t: number) =>
	t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

const HUBS: [number, number][] = [
	[34.05, -118.24],
	[41.88, -87.63],
	[32.78, -96.8],
	[33.75, -84.39],
	[40.71, -74.0],
	[47.61, -122.33],
	[39.74, -104.99],
	[29.76, -95.37],
	[35.15, -90.05],
	[25.76, -80.19],
	[39.1, -94.58],
	[33.45, -112.07],
	[43.65, -79.38],
	[19.43, -99.13],
];
const ROUTES: [number, number][] = [
	[0, 2],
	[0, 1],
	[1, 4],
	[2, 3],
	[3, 9],
	[5, 0],
	[6, 1],
	[7, 8],
	[8, 3],
	[10, 1],
	[11, 2],
	[12, 4],
	[13, 7],
	[6, 11],
	[1, 12],
	[2, 10],
];

function latLon(lat: number, lon: number, r: number) {
	return new Vector3(...globePoint(lat, lon, r));
}

/** The one lane drawn in the accent: Los Angeles to Dallas, the home hub's busiest freight corridor. */
const FEATURED_ROUTE = 0;
const HOME_HUB = 0;

interface Palette {
	paper: Color;
	ink: Color;
	accent: Color;
	low: Color;
	mid: Color;
	high: Color;
}

/** Reads a colour token from CSS, so the palette is decided once, in the stylesheet. */
function cssColor(probe: CanvasRenderingContext2D, name: string): Color {
	const value = getComputedStyle(document.documentElement)
		.getPropertyValue(name)
		.trim();
	if (!value) throw new Error(`cssColor: ${name} is not set`);
	probe.clearRect(0, 0, 1, 1);
	probe.fillStyle = value;
	probe.fillRect(0, 0, 1, 1);
	const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
	return new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);
}

function readPalette(): Palette {
	const probe = document
		.createElement("canvas")
		.getContext("2d", { willReadFrequently: true });
	if (!probe) throw new Error("readPalette: 2D canvas is not available");
	const read = (name: string) => cssColor(probe, name);
	return {
		paper: read("--paper"),
		ink: read("--ink"),
		accent: read("--accent"),
		low: read("--point-low"),
		mid: read("--point-mid"),
		high: read("--point-high"),
	};
}

/** Shaders get the sRGB triple as written: the renderer applies no colour transform to raw shader output. */
function srgb(c: Color): Vector3 {
	const o = { r: 0, g: 0, b: 0 };
	c.getRGB(o, SRGBColorSpace);
	return new Vector3(o.r, o.g, o.b);
}

function routePoints(a: number, b: number, n: number): Vector3[] {
	const A = latLon(...HUBS[a], GLOBE_RADIUS);
	const B = latLon(...HUBS[b], GLOBE_RADIUS);
	const mid = A.clone()
		.add(B)
		.multiplyScalar(0.5)
		.normalize()
		.multiplyScalar(GLOBE_RADIUS + A.distanceTo(B) * 0.45);
	return new QuadraticBezierCurve3(A, mid, B).getPoints(n - 1);
}

/** Routes are drawn as particles too: faint ink lanes, and one dense accent lane with a travelling head. */
function buildRoutes(
	palette: Palette,
	time: { value: number },
	pixelRatio: { value: number },
) {
	const group = new Group();
	const vis = { value: 0 };
	const pos: number[] = [];
	const along: number[] = [];
	const featured: number[] = [];
	ROUTES.forEach(([a, b], k) => {
		const isFeatured = k === FEATURED_ROUTE ? 1 : 0;
		const pts = routePoints(a, b, isFeatured ? 220 : 90);
		pts.forEach((p, j) => {
			pos.push(p.x, p.y, p.z);
			along.push(j / (pts.length - 1));
			featured.push(isFeatured);
		});
	});
	HUBS.forEach((h, i) => {
		const p = latLon(...h, GLOBE_RADIUS * 1.005);
		pos.push(p.x, p.y, p.z);
		along.push(-1);
		featured.push(i === HOME_HUB ? 1 : 0);
	});
	const geo = new BufferGeometry();
	geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
	geo.setAttribute("aT", new Float32BufferAttribute(along, 1));
	geo.setAttribute("aFeat", new Float32BufferAttribute(featured, 1));
	const mat = new ShaderMaterial({
		uniforms: {
			uTime: time,
			uVis: vis,
			uPR: pixelRatio,
			uInk: { value: srgb(palette.ink) },
			uAccent: { value: srgb(palette.accent) },
		},
		transparent: true,
		depthWrite: false,
		blending: NormalBlending,
		vertexShader: /* glsl */ `
attribute float aT; attribute float aFeat;
uniform float uTime, uPR; varying float vFeat; varying float vA;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.);
  gl_Position = projectionMatrix * mv;
  vFeat = aFeat;
  bool hub = aT < 0.;
  float head = fract(uTime * .12);
  float trail = aFeat * smoothstep(head - .25, head, aT) * step(aT, head);
  float size = hub ? (aFeat > .5 ? 34. : 20.) : (aFeat > .5 ? 18. + trail * 8. : 10.);
  vec4 centre = modelViewMatrix * vec4(0., 0., 0., 1.);
  float rear = step(mv.z, centre.z);
  gl_PointSize = size * uPR / -mv.z;
  vA = (hub ? 1. : (aFeat > .5 ? .85 + trail * .15 : .35)) * mix(1., .3, rear);
}`,
		fragmentShader: /* glsl */ `
uniform float uVis; uniform vec3 uInk, uAccent; varying float vFeat; varying float vA;
void main(){
  float a = smoothstep(.5, .36, length(gl_PointCoord - .5));
  gl_FragColor = vec4(mix(uInk, uAccent, vFeat), a * vA * uVis);
}`,
	});
	group.add(new Points(geo, mat));
	return { group, vis };
}

export async function startScene(opts: SceneOptions): Promise<SceneHandle> {
	const textPoints = normalizeTextPoints(
		await sampleName("RAY LI"),
		TEXT_WIDTH,
	);
	performance.mark("home:name-sampled");
	const t = buildTargets(opts.count, textPoints);
	performance.mark("home:targets-built");

	const renderer = new WebGLRenderer({
		canvas: opts.canvas,
		antialias: false,
		powerPreference: "high-performance",
	});
	renderer.setPixelRatio(opts.pixelRatio);
	const palette = readPalette();
	renderer.setClearColor(palette.paper, 1);
	const scene = new Scene();
	const camera = new PerspectiveCamera(CAMERA_FOV, 1, 0.1, 100);
	camera.position.set(0, 0, CAMERA_Z);

	const geo = new BufferGeometry();
	geo.setAttribute("position", new BufferAttribute(t.text.slice(), 3));
	geo.setAttribute("aText", new BufferAttribute(t.text, 3));
	geo.setAttribute("aStar", new BufferAttribute(t.star, 3));
	geo.setAttribute("aGlobe", new BufferAttribute(t.globe, 3));
	geo.setAttribute("aGalaxy", new BufferAttribute(t.galaxy, 3));
	geo.setAttribute("aRand", new BufferAttribute(t.rand, 1));
	geo.setAttribute("aTone", new BufferAttribute(t.tone, 1));
	geo.setAttribute("aLand", new BufferAttribute(t.land, 1));

	const u = {
		uTime: { value: 0 },
		uMorph: { value: 1 },
		uRot: { value: 0 },
		uSpin: { value: 0 },
		uMouse: { value: new Vector3(99, 99, 0) },
		uMouseStrength: { value: 0 },
		uPR: { value: opts.pixelRatio },
		uSize: { value: 30 },
		uLow: { value: srgb(palette.low) },
		uMid: { value: srgb(palette.mid) },
		uHigh: { value: srgb(palette.high) },
		uTextScale: { value: 1 },
		uTextY: { value: 0.45 },
		uFooterY: { value: 2.55 },
		uObj: { value: 1 },
		uTilt: { value: GLOBE_TILT },
		uGlobeOff: { value: new Vector3() },
		uGalaxyOff: { value: new Vector3() },
	};
	const points = new Points(
		geo,
		new ShaderMaterial({
			uniforms: u,
			vertexShader: particleVertex,
			fragmentShader: particleFragment,
			transparent: true,
			depthWrite: false,
			blending: NormalBlending,
		}),
	);
	points.frustumCulled = false;
	scene.add(points);

	const routes = buildRoutes(palette, u.uTime, u.uPR);
	routes.group.rotation.x = GLOBE_TILT;
	scene.add(routes.group);

	function fit() {
		const w = window.innerWidth;
		const h = window.innerHeight;
		camera.aspect = w / h;
		camera.updateProjectionMatrix();
		renderer.setSize(w, h, false);
		const l = stageLayout(w / h);
		u.uTextScale.value = l.textScale;
		u.uTextY.value = l.textY;
		u.uFooterY.value = l.footerY;
		u.uObj.value = l.objectScale;
		u.uGlobeOff.value.set(...l.globe);
		u.uGalaxyOff.value.set(...l.galaxy);
		routes.group.position.set(...l.globe);
		routes.group.scale.setScalar(l.objectScale);
	}
	fit();
	window.addEventListener("resize", fit);

	const ndc = new Vector2(9, 9);
	const ray = new Raycaster();
	const plane = new Plane(new Vector3(0, 0, 1), 0);
	const hit = new Vector3();
	let mouseActive = 0;
	window.addEventListener("pointermove", (e) => {
		if (e.pointerType !== "mouse") return;
		ndc.set(
			(e.clientX / window.innerWidth) * 2 - 1,
			-(e.clientY / window.innerHeight) * 2 + 1,
		);
		mouseActive = 1;
	});
	document.documentElement.addEventListener("pointerleave", () => {
		mouseActive = 0;
	});

	const morph = { from: 1, to: opts.initialStage, start: 0 };
	const clock = new Clock();
	const camTarget = new Vector3();

	function tick() {
		const time = clock.getElapsedTime();
		u.uTime.value = time;
		u.uRot.value = Math.sin(time * 0.16) * 0.3 - 0.05;
		u.uSpin.value = time * 0.07;
		const p = Math.min(1, (time - morph.start) / MORPH_SECONDS);
		u.uMorph.value =
			morph.from + (morph.to - morph.from) * easeInOutCubic(Math.max(0, p));

		ray.setFromCamera(ndc, camera);
		if (ray.ray.intersectPlane(plane, hit)) u.uMouse.value.lerp(hit, 0.18);
		u.uMouseStrength.value += (mouseActive - u.uMouseStrength.value) * 0.08;

		routes.vis.value = Math.max(0, 1 - Math.abs(u.uMorph.value - 2) * 1.6);
		for (const c of routes.group.children) c.rotation.y = u.uRot.value;

		const m = Math.min(u.uMorph.value, LAST_STAGE);
		const parallax = mouseActive ? 1 : 0;
		camTarget.set(
			ndc.x * 0.35 * parallax,
			ndc.y * 0.22 * parallax,
			CAMERA_Z - Math.sin((m / LAST_STAGE) * Math.PI) * 0.8,
		);
		camera.position.lerp(camTarget, 0.04);
		camera.lookAt(0, 0, 0);
		renderer.render(scene, camera);
		requestAnimationFrame(tick);
	}
	requestAnimationFrame(tick);

	return {
		setStage(stage: number) {
			if (stage === morph.to) return;
			morph.from = u.uMorph.value;
			morph.to = stage;
			morph.start = clock.getElapsedTime();
		},
	};
}
