import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

export interface UiOptions {
	reducedMotion: boolean;
	onStage(stage: number): void;
}

const TYPEWRITER_WORDS = [
	"AI agents",
	"data products",
	"trucking software",
	"things that work",
];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function watchStages(onStage: (stage: number) => void) {
	for (const el of document.querySelectorAll<HTMLElement>("[data-stage]")) {
		const stage = Number(el.dataset.stage);
		ScrollTrigger.create({
			trigger: el,
			start: "top 55%",
			end: "bottom 45%",
			onEnter: () => onStage(stage),
			onEnterBack: () => onStage(stage),
		});
	}
}

/** The fixed nav blends by difference over the dark stages; over a paper sheet it switches to plain dark ink. */
function navOverPaper() {
	for (const el of document.querySelectorAll<HTMLElement>(".paper")) {
		ScrollTrigger.create({
			trigger: el,
			start: "top 40px",
			end: "bottom 40px",
			toggleClass: {
				targets: document.documentElement,
				className: "nav-on-paper",
			},
		});
	}
}

function smoothScroll() {
	const lenis = new Lenis({ lerp: 0.085 });
	lenis.on("scroll", ScrollTrigger.update);
	gsap.ticker.add((time) => lenis.raf(time * 1000));
	gsap.ticker.lagSmoothing(0);
	for (const a of document.querySelectorAll<HTMLAnchorElement>(
		'a[href^="#"]',
	)) {
		a.addEventListener("click", (e) => {
			const target = document.querySelector<HTMLElement>(
				a.getAttribute("href") || "",
			);
			if (!target) return;
			e.preventDefault();
			lenis.scrollTo(target, { duration: 1.6 });
		});
	}
}

function reveals() {
	for (const h of document.querySelectorAll(".split")) {
		gsap.to(h.querySelectorAll(".w > span"), {
			y: 0,
			duration: 1.1,
			ease: "expo.out",
			stagger: 0.035,
			scrollTrigger: { trigger: h, start: "top 80%", once: true },
		});
	}
	for (const el of gsap.utils.toArray<HTMLElement>(".reveal")) {
		gsap.to(el, {
			opacity: 1,
			y: 0,
			duration: 1.2,
			ease: "expo.out",
			scrollTrigger: { trigger: el, start: "top 90%", once: true },
		});
	}
	for (const el of document.querySelectorAll<HTMLElement>("[data-count]")) {
		const to = Number(el.dataset.count);
		const decimals = Number(el.dataset.decimals || 0);
		const o = { v: 0 };
		gsap.to(o, {
			v: to,
			duration: 1.8,
			ease: "expo.out",
			scrollTrigger: { trigger: el, start: "top 90%", once: true },
			onUpdate: () => {
				el.textContent = o.v.toFixed(decimals);
			},
		});
	}
}

async function typewriter(el: HTMLElement) {
	for (let w = 0; ; w = (w + 1) % TYPEWRITER_WORDS.length) {
		await sleep(2400);
		const current = TYPEWRITER_WORDS[w];
		for (let i = current.length; i >= 0; i--) {
			el.textContent = current.slice(0, i);
			await sleep(32);
		}
		const next = TYPEWRITER_WORDS[(w + 1) % TYPEWRITER_WORDS.length];
		for (let i = 1; i <= next.length; i++) {
			el.textContent = next.slice(0, i);
			await sleep(60);
		}
	}
}

function clock(el: HTMLElement) {
	const set = () => {
		el.textContent = `LA ${new Date().toLocaleTimeString("en-US", {
			hour: "2-digit",
			minute: "2-digit",
			hour12: false,
			timeZone: "America/Los_Angeles",
		})}`;
	};
	set();
	setInterval(set, 10000);
}

function cursor() {
	if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
	const root = document.querySelector<HTMLElement>(".cursor");
	if (!root) return;
	const dot = root.querySelector<HTMLElement>(".dot");
	const ring = root.querySelector<HTMLElement>(".ring");
	if (!dot || !ring) return;
	document.documentElement.classList.add("has-cursor");
	const p = { x: innerWidth / 2, y: innerHeight / 2 };
	const r = { ...p };
	addEventListener("pointermove", (e) => {
		p.x = e.clientX;
		p.y = e.clientY;
		dot.style.transform = `translate(${p.x}px,${p.y}px)`;
	});
	gsap.ticker.add(() => {
		r.x += (p.x - r.x) * 0.16;
		r.y += (p.y - r.y) * 0.16;
		ring.style.transform = `translate(${r.x}px,${r.y}px)`;
	});
	// The ring grows over controls and steps aside over reading text, where it would sit on the words.
	addEventListener("pointerover", (e) => {
		const t = e.target instanceof Element ? e.target : null;
		const control = !!t?.closest(".btn, .textlink, .all, header a, footer a");
		root.classList.toggle("hover", control);
		root.classList.toggle("text", !control && !!t?.closest("p, h2, h4, .post"));
	});
	for (const el of document.querySelectorAll<HTMLElement>(".magnetic")) {
		el.addEventListener("pointermove", (e) => {
			const b = el.getBoundingClientRect();
			gsap.to(el, {
				x: (e.clientX - b.left - b.width / 2) * 0.3,
				y: (e.clientY - b.top - b.height / 2) * 0.4,
				duration: 0.4,
				ease: "power3.out",
			});
		});
		el.addEventListener("pointerleave", () =>
			gsap.to(el, { x: 0, y: 0, duration: 0.8, ease: "elastic.out(1,.4)" }),
		);
	}
}

export function initUi({ reducedMotion, onStage }: UiOptions) {
	gsap.registerPlugin(ScrollTrigger);
	const clockEl = document.getElementById("clock");
	if (clockEl) clock(clockEl);
	watchStages(onStage);
	navOverPaper();
	if (reducedMotion) return;
	smoothScroll();
	reveals();
	cursor();
	const tw = document.getElementById("tw");
	if (tw) typewriter(tw);
}
