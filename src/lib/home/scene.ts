import {
	AdditiveBlending,
	BufferAttribute,
	BufferGeometry,
	Clock,
	Float32BufferAttribute,
	Group,
	Line,
	PerspectiveCamera,
	Plane,
	Points,
	QuadraticBezierCurve3,
	Raycaster,
	Scene,
	ShaderMaterial,
	Vector2,
	Vector3,
	WebGLRenderer,
} from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { CAMERA_FOV, CAMERA_Z, stageLayout } from "./layout";
import { particleFragment, particleVertex } from "./shaders";
import {
	GLOBE_RADIUS,
	type Point2,
	TEXT_WIDTH,
	buildTargets,
	normalizeTextPoints,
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
	const d = g.getImageData(0, 0, w, h).data;
	const pts: Point2[] = [];
	for (let y = 0; y < h; y += 2) {
		for (let x = 0; x < w; x += 2) {
			if (d[(y * w + x) * 4 + 3] > 128)
				pts.push([x + Math.random() * 2, y + Math.random() * 2]);
		}
	}
	return pts;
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
	const phi = ((90 - lat) * Math.PI) / 180;
	const theta = ((lon + 180) * Math.PI) / 180;
	return new Vector3(
		-r * Math.sin(phi) * Math.cos(theta),
		r * Math.cos(phi),
		r * Math.sin(phi) * Math.sin(theta),
	);
}

function buildRoutes(time: { value: number }, pixelRatio: { value: number }) {
	const group = new Group();
	const vis = { value: 0 };
	const arcMat = new ShaderMaterial({
		uniforms: { uTime: time, uVis: vis },
		transparent: true,
		depthWrite: false,
		blending: AdditiveBlending,
		vertexShader:
			"attribute float aT; attribute float aOff; varying float vT; varying float vOff;" +
			"void main(){ vT=aT; vOff=aOff; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
		fragmentShader:
			"uniform float uTime, uVis; varying float vT; varying float vOff;" +
			"void main(){ float head=fract(uTime*.22+vOff); float tail=smoothstep(head-.28,head,vT)*step(vT,head);" +
			"gl_FragColor=vec4(vec3(.13,.83,.93)*(1.+tail*1.5),(.28+tail*1.2)*uVis); }",
	});
	ROUTES.forEach(([a, b], k) => {
		const A = latLon(...HUBS[a], GLOBE_RADIUS);
		const B = latLon(...HUBS[b], GLOBE_RADIUS);
		const mid = A.clone()
			.add(B)
			.multiplyScalar(0.5)
			.normalize()
			.multiplyScalar(GLOBE_RADIUS + A.distanceTo(B) * 0.45);
		const pts = new QuadraticBezierCurve3(A, mid, B).getPoints(80);
		const g = new BufferGeometry().setFromPoints(pts);
		g.setAttribute(
			"aT",
			new BufferAttribute(new Float32Array(pts.map((_, j) => j / 80)), 1),
		);
		g.setAttribute(
			"aOff",
			new BufferAttribute(new Float32Array(pts.length).fill(k * 0.137), 1),
		);
		group.add(new Line(g, arcMat));
	});
	const hubGeo = new BufferGeometry();
	hubGeo.setAttribute(
		"position",
		new Float32BufferAttribute(
			HUBS.flatMap((h) => latLon(...h, GLOBE_RADIUS * 1.005).toArray()),
			3,
		),
	);
	const hubMat = new ShaderMaterial({
		uniforms: { uOp: vis, uTime: time, uPR: pixelRatio },
		transparent: true,
		depthWrite: false,
		blending: AdditiveBlending,
		vertexShader:
			"uniform float uTime, uPR; varying float vP; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.);" +
			"gl_Position=projectionMatrix*mv; vP=.5+.5*sin(uTime*2.+position.x*9.); gl_PointSize=(90.+vP*50.)*uPR/-mv.z; }",
		fragmentShader:
			"uniform float uOp; varying float vP; void main(){ float d=length(gl_PointCoord-.5);" +
			"float core=smoothstep(.12,.0,d); float ring=smoothstep(.04,.0,abs(d-.18-vP*.2))*(1.-vP);" +
			"gl_FragColor=vec4(vec3(.65,.95,1.),(core+ring*.8)*uOp); }",
	});
	group.add(new Points(hubGeo, hubMat));
	return { group, vis };
}

const LENS_SHADER = {
	uniforms: { tDiffuse: { value: null }, uAb: { value: 0.0016 } },
	vertexShader:
		"varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
	fragmentShader:
		"uniform sampler2D tDiffuse; uniform float uAb; varying vec2 vUv;" +
		"void main(){ vec2 d=vUv-.5; float k=dot(d,d)*8.*uAb;" +
		"gl_FragColor=vec4(texture2D(tDiffuse,vUv+d*k).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv-d*k).b,1.); }",
};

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
	renderer.setClearColor(0x070605, 1);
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
	geo.setAttribute("aCyan", new BufferAttribute(t.cyan, 1));

	const u = {
		uTime: { value: 0 },
		uMorph: { value: 1 },
		uRot: { value: 0 },
		uSpin: { value: 0 },
		uMouse: { value: new Vector3(99, 99, 0) },
		uMouseStrength: { value: 0 },
		uPR: { value: opts.pixelRatio },
		uSize: { value: 30 },
		uTextScale: { value: 1 },
		uTextY: { value: 0.45 },
		uFooterY: { value: 2.55 },
		uObj: { value: 1 },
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
			blending: AdditiveBlending,
		}),
	);
	points.frustumCulled = false;
	scene.add(points);

	const routes = buildRoutes(u.uTime, u.uPR);
	routes.group.rotation.x = 0.32;
	scene.add(routes.group);

	const composer = new EffectComposer(renderer);
	composer.setPixelRatio(opts.pixelRatio);
	composer.addPass(new RenderPass(scene, camera));
	const bloom = new UnrealBloomPass(new Vector2(256, 256), 0.55, 0.18, 0.42);
	composer.addPass(bloom);
	composer.addPass(new ShaderPass(LENS_SHADER));

	function fit() {
		const w = window.innerWidth;
		const h = window.innerHeight;
		camera.aspect = w / h;
		camera.updateProjectionMatrix();
		renderer.setSize(w, h, false);
		composer.setSize(w, h);
		bloom.setSize(w / 2, h / 2);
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
		u.uRot.value = Math.sin(time * 0.16) * 0.75 - 0.12;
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
		composer.render();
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
