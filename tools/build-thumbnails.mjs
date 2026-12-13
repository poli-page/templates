#!/usr/bin/env node
/**
 * Draws the gallery picture of every template: <coll>/templates/<tpl>/thumbnail.png,
 * and thumbnails/unknown.png, the picture of a template the gallery cannot identify.
 *
 *   node tools/build-thumbnails.mjs --poli-page <path to a poli-page checkout> [collection/template ...]
 *
 * The checkout must have its rendering engine built (`pnpm build:engine`):
 * the script renders page 1 of each template with
 * packages/rendering-engine/dist and drives Chromium with the puppeteer the
 * engine depends on. Set PUPPETEER_EXECUTABLE_PATH to use another Chromium.
 *
 * A picture is not a screenshot. It redraws page 1 as flat shapes, read from
 * the page Chromium laid out:
 *   - each background, border and image is a box of its colour (an image
 *     takes its average colour);
 *   - each line of text is a bar of its colour, lightened, centred on the glyphs;
 *   - each SVG shape keeps its geometry and colour, SVG text becomes one bar
 *     per character, turned with it.
 * The drawing is rasterised to a PNG of THUMBNAIL_WIDTH pixels.
 *
 * The structures collection is drawn as the editor's gallery draws its
 * layouts (STRUCTURE_ZONES): its header, main, sidebar and footer zones as
 * tinted blocks on a white page, since its pages hold almost nothing to redraw.
 * Run `node tools/build-template-manifests.mjs` afterwards: index.json lists
 * the pictures that exist.
 */

import { promises as fs, readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');

/** Width of a picture in pixels: above twice the width the gallery shows a page at. */
const THUMBNAIL_WIDTH = 240;
/** The collection drawn as layout diagrams. */
const STRUCTURES = 'structures';
/**
 * The zones of each structure, as the editor's create-template wizard draws
 * them: on a white page, a header, the main area and a footer stacked inside
 * a margin, and a sidebar beside the main area (`left` or `right`), or beside
 * all three with `fullHeight`. `blank` is the bare page.
 */
const STRUCTURE_ZONES = {
	blank: null,
	'header-main-footer': {},
	'header-sidebar-main-footer': { sidebar: 'left' },
	'header-main-sidebar-footer': { sidebar: 'right' },
	'sidebar-header-main-footer': { sidebar: 'left', fullHeight: true },
	'header-main-footer-sidebar': { sidebar: 'right', fullHeight: true },
};
const STRUCTURE_COLOURS = { page: '#ffffff', header: '#cad6f2', main: '#f1f1ee', footer: '#d4e7d4', sidebar: '#f2e6be' };
/** Sizes of the diagram, in parts of the page width. */
const STRUCTURE_SIZES = { margin: 0.065, gap: 0.037, band: 0.2, sidebar: 0.21, radius: 0.012 };
/** Share of white mixed into a text bar's colour. */
const TEXT_TINT = 0.45;
/** poli.generatedAt of every picture. */
const GENERATED_AT = '2026-06-21T12:00:00Z';
const UNKNOWN_SOURCE = path.join(__dirname, 'thumbnail-unknown.svg');
const UNKNOWN_TARGET = path.join(REPO, 'thumbnails', 'unknown.png');

function parseArgs(argv) {
	const at = argv.indexOf('--poli-page');
	if (at === -1 || !argv[at + 1]) {
		console.error('Usage: node tools/build-thumbnails.mjs --poli-page <poli-page checkout> [collection/template ...]');
		process.exit(1);
	}
	const only = argv.filter((a, i) => i !== at && i !== at + 1 && !a.startsWith('--'));
	return { poliPage: path.resolve(argv[at + 1]), only };
}

async function loadEngine(poliPage) {
	const engineDir = path.join(poliPage, 'packages', 'rendering-engine');
	const entry = path.join(engineDir, 'dist', 'index.js');
	try {
		await fs.access(entry);
	} catch {
		console.error(`${entry} is missing: run \`pnpm build:engine\` in ${poliPage}`);
		process.exit(1);
	}
	const engine = await import(pathToFileURL(entry).href);
	const puppeteer = createRequire(path.join(engineDir, 'package.json'))('puppeteer');
	return { engine, puppeteer };
}

/** Templates to draw, from index.json: [{ collection, name }]. */
async function listTemplates(only) {
	const index = JSON.parse(await fs.readFile(path.join(REPO, 'index.json'), 'utf-8'));
	const all = Object.entries(index.collections).flatMap(([collection, c]) => c.templates.map((t) => ({ collection, name: t.name })));
	if (only.length === 0) return all;
	const wanted = new Set(only);
	const unknown = only.filter((o) => !all.some((t) => `${t.collection}/${t.name}` === o));
	if (unknown.length) {
		console.error(`Unknown templates: ${unknown.join(', ')}`);
		process.exit(1);
	}
	return all.filter((t) => wanted.has(`${t.collection}/${t.name}`));
}

/** Page format of a manifest entry, as the engine's constant (A4_PORTRAIT…). */
function pageFormat(engine, entry) {
	const key = `${(entry.format ?? 'A4').toUpperCase()}_${(entry.orientation ?? 'portrait').toUpperCase()}`;
	const format = engine[key];
	if (!format) throw new Error(`No page format ${key}`);
	return format;
}

/**
 * Runs fn with `new Date()` and `Date.now()` at GENERATED_AT, so a template
 * that reads poli.generatedAt draws the same picture on every run.
 */
function atFixedDate(fn) {
	const RealDate = globalThis.Date;
	const fixed = RealDate.parse(GENERATED_AT);
	globalThis.Date = class extends RealDate {
		constructor(...args) {
			super(...(args.length ? args : [fixed]));
		}
		static now() {
			return fixed;
		}
	};
	try {
		return fn();
	} finally {
		globalThis.Date = RealDate;
	}
}

/** The paginated HTML of a template, as the CLI renders it with its sample data. */
async function renderTemplate(engine, collection, name) {
	const projectDir = path.join(REPO, collection);
	const manifest = JSON.parse(await fs.readFile(path.join(projectDir, 'poli-page.json'), 'utf-8'));
	const entry = manifest.templates.find((t) => t.name === name);
	if (!entry) throw new Error(`${collection}/poli-page.json does not list ${name}`);
	const format = pageFormat(engine, entry);
	const templateDir = path.join(projectDir, 'templates', name);
	const themeCss = (await readOrEmpty(path.join(projectDir, 'tailwind.css'))).trim() || undefined;
	const assetsDir = path.join(projectDir, 'assets');
	const assets = (src) => {
		const resolved = path.resolve(assetsDir, src);
		if (!resolved.startsWith(assetsDir + path.sep)) throw new Error(`Asset outside assets/: ${src}`);
		return readFileSync(resolved);
	};
	const mock = JSON.parse(await fs.readFile(path.join(templateDir, entry.mock), 'utf-8'));
	const wrapped = typeof mock.data === 'object' && mock.data !== null;
	const source = await fs.readFile(path.join(templateDir, entry.template), 'utf-8');
	const html = atFixedDate(() => new engine.TemplateCompiler().compile(
		source,
		wrapped ? mock.data : mock,
		{
			locale: (wrapped && mock.locale) || engine.DEFAULT_LOCALE,
			environment: wrapped ? mock.environment : undefined,
			organization: wrapped ? mock.organization : undefined,
			partialsResolver: (src) => readFileSync(path.resolve(projectDir, src), 'utf-8'),
			assetsResolver: assets,
		}
	));
	const fontCss = new engine.FontResolver(assets).resolve(manifest.fonts ?? []) || undefined;
	const measurer = new engine.PuppeteerMeasurer();
	let measured;
	let flipped;
	try {
		measured = await measurer.measure(html, format, fontCss, themeCss);
		if (html.includes('poli-landscape') || html.includes('poli-portrait')) {
			flipped = (await measurer.measure(html, engine.getFlippedFormat(format), fontCss, themeCss)).dimensions;
		}
	} finally {
		await measurer.close();
	}
	const plan = new engine.Paginator().paginate(html, measured.dimensions, format, manifest.engine?.paginationOptions, flipped);
	const paginated = new engine.HTMLGenerator().generate(plan, format, 'pdf', fontCss, measured.compiledCss, themeCss);
	return new engine.PageNumberInjector().inject(paginated, plan.totalPages);
}

/**
 * Runs in the page: the shapes of page 1, in page pixels.
 * Fills: { kind: 'bg' | 'border' | 'img', x, y, w, h, quad? (turned box), radius, color, gradient?, op }.
 * SVG: { kind: 'svg', d, m (matrix to the page), color, stroke?, op }.
 * Fills and SVG carry `order`, their place in the document.
 * Text: { color, fontSize, op, lines: [{ x, y, w, h }] } or, turned, { color, fontSize, op, quad }.
 */
function readLayout() {
	const page = document.querySelector('div[data-page-number="1"]') ?? document.querySelector('div[data-page-number]');
	const pr = page.getBoundingClientRect();
	const rel = (r) => ({ x: r.left - pr.left, y: r.top - pr.top, w: r.width, h: r.height });
	const onPage = (r) => r.right >= pr.left && r.left <= pr.right && r.bottom >= pr.top && r.top <= pr.bottom;
	const visible = (r) => r.width > 0.5 && r.height > 0.5 && onPage(r);
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = 1;
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	// Any CSS colour (oklch, rgb(… / 15%)…) as { color: 'rgb(r,g,b)', a: alpha }, or null when transparent.
	const paint = (c) => {
		ctx.clearRect(0, 0, 1, 1);
		ctx.fillStyle = '#000';
		ctx.fillStyle = c;
		ctx.fillRect(0, 0, 1, 1);
		const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
		return a < 5 ? null : { color: `rgb(${r},${g},${b})`, a: a / 255 };
	};
	// The stops of a gradient, a transparent one taking its neighbour's colour at alpha 0.
	const paintsIn = (s) => {
		const stops = (s.match(/(rgba?|oklch|oklab|lab|lch|hsla?|color)\([^()]*\)|\btransparent\b/g) ?? []).map(paint);
		const solid = stops.find(Boolean);
		if (!solid) return [];
		return stops.map((p, i) => p ?? { color: (stops[i - 1] ?? stops.slice(i).find(Boolean) ?? solid).color, a: 0 });
	};
	const style = new Map();
	const css = (el) => {
		if (!style.has(el)) style.set(el, getComputedStyle(el));
		return style.get(el);
	};
	const opacity = (el) => {
		let o = 1;
		for (let e = el; e && e !== page.parentElement; e = e.parentElement) o *= parseFloat(css(e).opacity);
		return o;
	};
	// The part of the page an element can paint on: its ancestors' overflow
	// clipping intersected, or null when `clip` hides it (as sr-only does).
	const clipCache = new Map();
	const clipOf = (el) => {
		if (!el || el === page.parentElement) return { l: -Infinity, t: -Infinity, r: Infinity, b: Infinity };
		if (clipCache.has(el)) return clipCache.get(el);
		let clip = clipOf(el.parentElement);
		const cs = css(el);
		if (clip && cs.clip && cs.clip !== 'auto') clip = null;
		if (clip && el instanceof HTMLElement && (cs.overflowX !== 'visible' || cs.overflowY !== 'visible' || cs.clipPath !== 'none')) {
			const r = el.getBoundingClientRect();
			clip = { l: Math.max(clip.l, r.left), t: Math.max(clip.t, r.top), r: Math.min(clip.r, r.right), b: Math.min(clip.b, r.bottom) };
		}
		clipCache.set(el, clip);
		return clip;
	};
	// Its own clipping applies to its children, not to its own box.
	const parentClip = (el) => clipOf(el.parentElement);
	const clipRect = (r, clip) => {
		if (!clip) return null;
		const [l, t, rr, b] = [Math.max(r.left, clip.l), Math.max(r.top, clip.t), Math.min(r.right, clip.r), Math.min(r.bottom, clip.b)];
		return rr - l > 0.5 && b - t > 0.5 ? { left: l, top: t, right: rr, bottom: b, width: rr - l, height: b - t } : null;
	};
	const turnedCache = new Map();
	// A transform other than a translation (transform, rotate or scale) turns
	// the box: its corners are read with four probes in its own coordinates.
	const turned = (el) => {
		if (!el || el === page) return false;
		if (turnedCache.has(el)) return turnedCache.get(el);
		const cs = css(el);
		const own = (cs.transform !== 'none' && !/^matrix\(1, 0, 0, 1,/.test(cs.transform)) || cs.rotate !== 'none' || cs.scale !== 'none';
		const result = own || turned(el.parentElement);
		turnedCache.set(el, result);
		return result;
	};
	// Page positions of points given in a box's border-box coordinates, read
	// with probes absolutely positioned in `host` at that box's offset.
	const probe = (host, dx, dy, points) => {
		const cs = css(host);
		const [bl, bt] = [parseFloat(cs.borderLeftWidth), parseFloat(cs.borderTopWidth)];
		const position = host.style.position;
		if (cs.position === 'static') host.style.position = 'relative';
		const read = points.map(([x, y]) => {
			const p = document.createElement('div');
			p.style.cssText = `position:absolute;left:${dx + x - bl}px;top:${dy + y - bt}px;width:0;height:0;margin:0;padding:0;border:0`;
			host.appendChild(p);
			const r = p.getBoundingClientRect();
			p.remove();
			return [r.left - pr.left, r.top - pr.top];
		});
		host.style.position = position;
		return read.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)) ? read : null;
	};
	const REPLACED = new Set(['IMG', 'CANVAS', 'VIDEO', 'IFRAME', 'INPUT', 'OBJECT', 'EMBED']);
	// The corners of a turned box, or null when they cannot be read.
	const corners = (el) => {
		if (el instanceof SVGSVGElement) {
			// The outer <svg>: its viewport through its CTM, which holds the CSS transforms around it.
			const m = el.getScreenCTM();
			const vb = el.viewBox.baseVal;
			const [x, y, w, h] = vb && vb.width > 0 ? [vb.x, vb.y, vb.width, vb.height] : [0, 0, el.width.baseVal.value, el.height.baseVal.value];
			if (!m) return null;
			return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([u, v]) => [m.a * u + m.c * v + m.e - pr.left, m.b * u + m.d * v + m.f - pr.top]);
		}
		if (!(el instanceof HTMLElement)) return null;
		const [w, h] = [el.offsetWidth, el.offsetHeight];
		const box = [[0, 0], [w, 0], [w, h], [0, h]];
		if (!REPLACED.has(el.tagName)) return probe(el, 0, 0, box);
		// A probe takes no box in a replaced element: place it in the offset
		// parent, which carries every turn but the element's own.
		const cs = css(el);
		const own = (cs.transform !== 'none' && !/^matrix\(1, 0, 0, 1,/.test(cs.transform)) || cs.rotate !== 'none' || cs.scale !== 'none';
		if (own || !el.offsetParent) return null;
		return probe(el.offsetParent, el.offsetLeft, el.offsetTop, box);
	};
	// A length of border-radius in pixels (a percentage is of the box).
	const radiusOf = (value, w, h) => Math.min(value.endsWith('%') ? (parseFloat(value) / 100) * Math.min(w, h) : parseFloat(value) || 0, w / 2, h / 2);
	// Average colour of the drawn pixels, and the share of the box they cover.
	const averageColor = (el) => {
		try {
			const c = document.createElement('canvas');
			c.width = c.height = 8;
			const x = c.getContext('2d');
			x.drawImage(el, 0, 0, 8, 8);
			const px = x.getImageData(0, 0, 8, 8).data;
			let r = 0, g = 0, b = 0, a = 0;
			for (let i = 0; i < px.length; i += 4) {
				const w = px[i + 3] / 255;
				r += px[i] * w;
				g += px[i + 1] * w;
				b += px[i + 2] * w;
				a += w;
			}
			if (a === 0) return null;
			return { color: `rgb(${Math.round(r / a)},${Math.round(g / a)},${Math.round(b / a)})`, a: a / (px.length / 4) };
		} catch {
			return { color: 'rgb(200,200,200)', a: 1 };
		}
	};
	// An SVG paint: a colour, or a gradient's middle stop for url(#gradient); a pattern is left out.
	const svgPaint = (value) => {
		if (value === 'none') return null;
		const ref = value.match(/^url\("?#([^")]+)"?\)/);
		if (!ref) return paint(value);
		const target = document.getElementById(ref[1]);
		if (!(target instanceof SVGGradientElement)) return null;
		const stops = [...target.querySelectorAll('stop')];
		const stop = stops[Math.floor(stops.length / 2)];
		if (!stop) return null;
		const sc = getComputedStyle(stop);
		const p = paint(sc.stopColor);
		return p && { color: p.color, a: p.a * parseFloat(sc.stopOpacity) };
	};
	const fills = [];
	const svg = [];
	let order = 0;
	for (const el of page.querySelectorAll('*')) {
		const cs = css(el);
		// Also false under an ancestor with display: none, or content-visibility: hidden.
		if (!el.checkVisibility({ visibilityProperty: true })) continue;
		const op = opacity(el);
		if (op < 0.02) continue;
		const r = el.getBoundingClientRect();
		const isSvgShape = el instanceof SVGGeometryElement || el instanceof SVGTextContentElement;
		if (!isSvgShape) {
			const isTurned = turned(el);
			const quad = isTurned ? corners(el) : null;
			// A turned box whose corners cannot be read is left out, not drawn upright.
			if (isTurned && !quad) continue;
			// An upright box is cut to its clip; a turned one is kept whole unless clipped away.
			const shown = quad ? (clipRect(r, parentClip(el)) && r) : clipRect(r, parentClip(el));
			if (!shown || !visible(shown)) continue;
			const box = { ...rel(shown), ...(quad && { quad }) };
			const radius = quad ? 0 : radiusOf(cs.borderTopLeftRadius, box.w, box.h);
			const bg = paint(cs.backgroundColor);
			if (bg) fills.push({ kind: 'bg', order: order++, ...box, radius, color: bg.color, op: op * bg.a });
			if (cs.backgroundImage.includes('gradient')) {
				const stops = paintsIn(cs.backgroundImage);
				if (stops.length === 1) fills.push({ kind: 'bg', order: order++, ...box, radius, color: stops[0].color, op: op * stops[0].a });
				if (stops.length > 1) fills.push({ kind: 'bg', order: order++, ...box, radius, color: stops[0].color, gradient: stops, op });
			}
			// Four equal borders of one colour on a rounded box: one outline that follows the rounding.
			const sides = ['Top', 'Bottom', 'Left', 'Right'];
			const ring = sides.map((side) => `${cs[`border${side}Width`]} ${cs[`border${side}Style`]} ${cs[`border${side}Color`]}`);
			const ringColor = paint(cs.borderTopColor);
			const ringWidth = parseFloat(cs.borderTopWidth);
			// A turned box's borders are drawn that way too, as the outline of its corners.
			const uniform = (quad || radius > 0.5) && ring.every((r) => r === ring[0]) && cs.borderTopStyle !== 'none' && ringWidth >= 1 && ringColor;
			if (uniform) {
				fills.push({ kind: 'border', order: order++, ...box, radius, outline: ringWidth, color: ringColor.color, op: op * ringColor.a });
			}
			for (const side of quad || uniform ? [] : sides) {
				const bw = parseFloat(cs[`border${side}Width`]);
				const color = paint(cs[`border${side}Color`]);
				if (bw < 1 || cs[`border${side}Style`] === 'none' || !color) continue;
				const edge =
					side === 'Top' ? { ...box, h: bw }
					: side === 'Bottom' ? { ...box, y: box.y + box.h - bw, h: bw }
					: side === 'Left' ? { ...box, w: bw }
					: { ...box, x: box.x + box.w - bw, w: bw };
				fills.push({ kind: 'border', order: order++, ...edge, radius: 0, color: color.color, op: op * color.a });
			}
			if (el.tagName === 'IMG' || el.tagName === 'CANVAS') {
				const average = averageColor(el);
				if (average) fills.push({ kind: 'img', order: order++, ...box, radius, color: average.color, op: op * average.a });
			}
			continue;
		}
		// An SVG shape keeps its geometry: a straight line has a box of no thickness.
		// It paints only inside its outermost <svg> (a hidden one, of no size, holds shapes for <use>).
		let root = el.ownerSVGElement;
		while (root?.ownerSVGElement) root = root.ownerSVGElement;
		const viewport = root && clipRect(root.getBoundingClientRect(), parentClip(root));
		const overlaps = (a, b) => a.right >= b.left && a.left <= b.right && a.bottom >= b.top && a.top <= b.bottom;
		if (!viewport || !onPage(r) || !overlaps(r, viewport)) continue;
		if (el.closest('defs,clipPath,mask,pattern,symbol,marker')) continue;
		const fill = svgPaint(cs.fill);
		const stroke = parseFloat(cs.strokeWidth) > 0 ? svgPaint(cs.stroke) : null;
		const ctm = el.getScreenCTM();
		if (!ctm) continue;
		const m = [ctm.a, ctm.b, ctm.c, ctm.d, ctm.e - pr.left, ctm.f - pr.top];
		const tag = el.tagName.toLowerCase();
		if (el instanceof SVGTextContentElement) {
			// <tspan> and <textPath> are read through their <text>.
			if (tag !== 'text' || !fill) continue;
			// The addressable characters are the text with its white space collapsed;
			// when that does not line up, every character gets a bar.
			const collapsed = /^pre/.test(cs.whiteSpace) ? el.textContent : el.textContent.replace(/\s+/g, ' ').trim();
			const count = el.getNumberOfChars();
			const chars = collapsed.length === count ? collapsed : null;
			let d = '';
			for (let i = 0; i < count; i++) {
				if (chars && !chars[i].trim()) continue;
				let b;
				try {
					b = el.getExtentOfChar(i);
				} catch {
					continue;
				}
				const a = (el.getRotationOfChar(i) * Math.PI) / 180;
				const [cx, cy, w, h] = [b.x + b.width / 2, b.y + b.height / 2, b.width * 0.8, b.height * 0.45];
				const points = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(
					([x, y]) => `${(cx + x * Math.cos(a) - y * Math.sin(a)).toFixed(2)} ${(cy + x * Math.sin(a) + y * Math.cos(a)).toFixed(2)}`
				);
				d += `M${points.join('L')}z`;
			}
			if (d) svg.push({ kind: 'svg', order: order++, d, m, color: fill.color, op: op * fill.a * parseFloat(cs.fillOpacity) });
			continue;
		}
		const v = (k) => el[k].baseVal.value;
		let d = null;
		if (tag === 'path') d = el.getAttribute('d');
		else if (tag === 'line') d = `M${v('x1')} ${v('y1')}L${v('x2')} ${v('y2')}`;
		else if (tag === 'rect') {
			const [x, y, w, h] = [v('x'), v('y'), v('width'), v('height')];
			const rx = Math.min(el.rx.baseVal.value || el.ry.baseVal.value, w / 2, h / 2);
			d = rx > 0
				? `M${x + rx} ${y}h${w - 2 * rx}a${rx} ${rx} 0 0 1 ${rx} ${rx}v${h - 2 * rx}a${rx} ${rx} 0 0 1 ${-rx} ${rx}h${2 * rx - w}a${rx} ${rx} 0 0 1 ${-rx} ${-rx}v${2 * rx - h}a${rx} ${rx} 0 0 1 ${rx} ${-rx}z`
				: `M${x} ${y}h${w}v${h}h${-w}z`;
		} else if (tag === 'circle' || tag === 'ellipse') {
			const [cx, cy] = [v('cx'), v('cy')];
			const [rx, ry] = tag === 'circle' ? [v('r'), v('r')] : [v('rx'), v('ry')];
			d = `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0z`;
		} else if (tag === 'polygon' || tag === 'polyline') {
			d = 'M' + [...el.points].map((p) => `${p.x} ${p.y}`).join('L') + (tag === 'polygon' ? 'z' : '');
		}
		if (!d) continue;
		if (fill && tag !== 'line' && tag !== 'polyline') svg.push({ kind: 'svg', order: order++, d, m, color: fill.color, op: op * fill.a * parseFloat(cs.fillOpacity) });
		if (stroke) svg.push({ kind: 'svg', order: order++, d, m, color: stroke.color, stroke: parseFloat(cs.strokeWidth), op: op * stroke.a * parseFloat(cs.strokeOpacity) });
	}
	const texts = [];
	const barred = new Set();
	const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
	for (let n = walker.nextNode(); n; n = walker.nextNode()) {
		if (!n.textContent.trim()) continue;
		const el = n.parentElement;
		const cs = css(el);
		const color = paint(cs.color);
		if (!el.checkVisibility({ visibilityProperty: true }) || el.closest('svg') || !color) continue;
		const clip = clipOf(el);
		const op = opacity(el) * color.a;
		const range = document.createRange();
		range.selectNodeContents(n);
		const rects = [...range.getClientRects()].map((r) => clipRect(r, clip)).filter((r) => r && visible(r));
		if (!rects.length) continue;
		const fontSize = parseFloat(cs.fontSize);
		if (turned(el)) {
			// Turned text: one bar per box that holds it, along the middle of
			// the box's inline axis, turned with it. The box is the nearest
			// one laid out as a block (an inline-block counts), never past the
			// element that turns.
			let box = el;
			while (box !== page && css(box).display === 'inline' && turned(box.parentElement)) box = box.parentElement;
			if (barred.has(box)) continue;
			barred.add(box);
			const quad = corners(box);
			if (!quad) continue;
			const vertical = /^vertical|^sideways/.test(css(box).writingMode);
			const [a, b, c, d] = vertical ? [quad[1], quad[2], quad[3], quad[0]] : quad;
			const mid = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
			const side = Math.hypot(d[0] - a[0], d[1] - a[1]);
			const t = Math.max(0, (side - fontSize * 0.55) / 2 / Math.max(side, 1e-6));
			texts.push({ color: color.color, fontSize, op, quad: [mid(a, d, t), mid(b, c, t), mid(b, c, 1 - t), mid(a, d, 1 - t)] });
			continue;
		}
		texts.push({ color: color.color, fontSize, op, lines: rects.map(rel) });
	}
	return { width: pr.width, height: pr.height, fills, svg, texts };
}

const n1 = (v) => +v.toFixed(1);
const n3 = (v) => +v.toFixed(3);
const alpha = (op) => (op < 0.99 ? ` opacity="${+op.toFixed(2)}"` : '');
const lighten = (color, t) => {
	const [r, g, b] = color.match(/\d+/g).map(Number);
	const m = (v) => Math.round(v + (255 - v) * t);
	return `rgb(${m(r)},${m(g)},${m(b)})`;
};

/** The SVG drawing of a layout. */
function draw(layout) {
	const { width: W, height: H } = layout;
	let defs = '';
	const shapes = [];
	// Paint order: backgrounds of a quarter of the page or more first, from the
	// largest (a watermark behind the flow comes after it in the document), then
	// every other box and shape in document order, then the text.
	const large = (f) => f.kind === 'bg' && !f.quad && f.w * f.h >= (W * H) / 4;
	const shapesInOrder = [
		...layout.fills.filter(large).sort((a, b) => b.w * b.h - a.w * a.h),
		...[...layout.fills.filter((f) => !large(f)), ...layout.svg].sort((a, b) => a.order - b.order),
	];
	for (const f of shapesInOrder) {
		if (f.kind === 'svg') {
			const paint = f.stroke ? `fill="none" stroke="${f.color}" stroke-width="${n3(f.stroke)}"` : `fill="${f.color}"`;
			shapes.push(`<path d="${f.d}" transform="matrix(${f.m.map(n3).join(' ')})" ${paint}${alpha(f.op)}/>`);
			continue;
		}
		if (f.outline && f.quad) {
			shapes.push(`<polygon points="${f.quad.map(([x, y]) => `${n1(x)},${n1(y)}`).join(' ')}" fill="none" stroke="${f.color}" stroke-width="${n1(f.outline)}"${alpha(f.op)}/>`);
			continue;
		}
		if (f.outline) {
			const inset = f.outline / 2;
			shapes.push(`<rect x="${n1(f.x + inset)}" y="${n1(f.y + inset)}" width="${n1(f.w - f.outline)}" height="${n1(f.h - f.outline)}" rx="${n1(Math.max(0, f.radius - inset))}" fill="none" stroke="${f.color}" stroke-width="${n1(f.outline)}"${alpha(f.op)}/>`);
			continue;
		}
		let paint = f.color;
		if (f.gradient?.length > 1) {
			const id = `g${defs.length}`;
			const vertical = f.h > f.w;
			const stops = f.gradient.map((c, i) => `<stop offset="${n3(i / (f.gradient.length - 1))}" stop-color="${c.color}"${c.a < 0.99 ? ` stop-opacity="${n3(c.a)}"` : ''}/>`).join('');
			defs += `<linearGradient id="${id}" x2="${vertical ? 0 : 1}" y2="${vertical ? 1 : 0}">${stops}</linearGradient>`;
			paint = `url(#${id})`;
		}
		shapes.push(
			f.quad
				? `<polygon points="${f.quad.map(([x, y]) => `${n1(x)},${n1(y)}`).join(' ')}" fill="${paint}"${alpha(f.op)}/>`
				: `<rect x="${n1(f.x)}" y="${n1(f.y)}" width="${n1(f.w)}" height="${n1(f.h)}"${f.radius > 0.5 ? ` rx="${n1(f.radius)}"` : ''} fill="${paint}"${alpha(f.op)}/>`
		);
	}
	for (const t of layout.texts) {
		const color = lighten(t.color, TEXT_TINT);
		if (t.quad) {
			shapes.push(`<polygon points="${t.quad.map(([x, y]) => `${n1(x)},${n1(y)}`).join(' ')}" fill="${color}"${alpha(t.op)}/>`);
			continue;
		}
		for (const r of t.lines) {
			const h = Math.max(2, Math.min(r.h, t.fontSize) * 0.55);
			shapes.push(`<rect x="${n1(r.x)}" y="${n1(r.y + (r.h - h) / 2)}" width="${n1(r.w)}" height="${n1(h)}" rx="1" fill="${color}"${alpha(t.op)}/>`);
		}
	}
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n1(W)} ${n1(H)}"><defs>${defs}</defs><rect width="100%" height="100%" fill="#fff"/>${shapes.join('')}</svg>`;
}

/** The layout diagram of a structure, on an A4 portrait page (its manifest's format). */
function drawStructure(name) {
	if (!(name in STRUCTURE_ZONES)) throw new Error(`No zones for structure ${name}: add it to STRUCTURE_ZONES`);
	const zones = STRUCTURE_ZONES[name];
	const [W, H] = [794, 1123];
	const [margin, gap, band, side, rx] = ['margin', 'gap', 'band', 'sidebar', 'radius'].map((k) => STRUCTURE_SIZES[k] * W);
	const c = STRUCTURE_COLOURS;
	const zone = (x, y, w, h, colour) =>
		`<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" rx="${n1(rx)}" fill="${colour}"/>`;
	const shapes = [];
	if (zones) {
		const [top, bottom] = [margin, H - margin];
		const sidebar = zones.sidebar ? side + gap : 0;
		// The column of header, main and footer: the inner width the sidebar leaves.
		const colX = margin + (zones.sidebar === 'left' && zones.fullHeight ? sidebar : 0);
		const colW = W - 2 * margin - (zones.fullHeight ? sidebar : 0);
		const mainTop = top + band + gap;
		const mainBottom = bottom - band - gap;
		shapes.push(zone(colX, top, colW, band, c.header), zone(colX, bottom - band, colW, band, c.footer));
		// The main area: beside the sidebar unless the sidebar spans the page.
		const mainX = colX + (zones.sidebar === 'left' && !zones.fullHeight ? sidebar : 0);
		const mainW = colW - (zones.sidebar && !zones.fullHeight ? sidebar : 0);
		shapes.push(zone(mainX, mainTop, mainW, mainBottom - mainTop, c.main));
		if (zones.sidebar) {
			const sideX = zones.sidebar === 'left' ? margin : W - margin - side;
			const [sideTop, sideBottom] = zones.fullHeight ? [top, bottom] : [mainTop, mainBottom];
			shapes.push(zone(sideX, sideTop, side, sideBottom - sideTop, c.sidebar));
		}
	}
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${c.page}"/>${shapes.join('')}</svg>`;
}

/** An SVG drawing as a PNG THUMBNAIL_WIDTH pixels wide. */
async function rasterise(page, svgText) {
	const [, vw, vh] = svgText.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/).map(Number);
	const width = THUMBNAIL_WIDTH;
	const height = Math.round((width * vh) / vw);
	await page.setViewport({ width, height, deviceScaleFactor: 1 });
	const src = `data:image/svg+xml;base64,${Buffer.from(svgText).toString('base64')}`;
	await page.setContent(`<body style="margin:0"><img src="${src}" style="display:block;width:${width}px;height:${height}px"></body>`, {
		waitUntil: 'load',
	});
	return page.screenshot({ type: 'png', clip: { x: 0, y: 0, width, height } });
}

async function main() {
	const { poliPage, only } = parseArgs(process.argv.slice(2));
	const { engine, puppeteer } = await loadEngine(poliPage);
	const templates = await listTemplates(only);
	const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
	try {
		const page = await browser.newPage();
		if (only.length === 0) {
			await fs.mkdir(path.dirname(UNKNOWN_TARGET), { recursive: true });
			await fs.writeFile(UNKNOWN_TARGET, await rasterise(page, await fs.readFile(UNKNOWN_SOURCE, 'utf-8')));
			console.log(`✓ ${path.relative(REPO, UNKNOWN_TARGET)}`);
		}
		for (const { collection, name } of templates) {
			const target = path.join(REPO, collection, 'templates', name, 'thumbnail.png');
			if (collection === STRUCTURES) {
				await fs.writeFile(target, await rasterise(page, drawStructure(name)));
				console.log(`✓ ${path.relative(REPO, target)} (layout diagram)`);
				continue;
			}
			const html = await renderTemplate(engine, collection, name);
			await page.setViewport({ width: 1600, height: 1600, deviceScaleFactor: 1 });
			await page.setContent(html, { waitUntil: 'load' });
			await page.evaluate(() => document.fonts.ready);
			const layout = await page.evaluate(readLayout);
			const png = await rasterise(page, draw(layout));
			await fs.writeFile(target, png);
			console.log(`✓ ${path.relative(REPO, target)} (${Math.round(png.length / 1024)} KB)`);
		}
	} finally {
		await browser.close();
	}
}

async function readOrEmpty(file) {
	try {
		return await fs.readFile(file, 'utf-8');
	} catch {
		return '';
	}
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
