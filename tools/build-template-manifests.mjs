#!/usr/bin/env node
/**
 * Generates the CLI-import surface of the templates repo:
 *   - <repo>/index.json (root discovery, always regenerated)
 *   - <coll>/templates/<tpl>/manifest.json (per-template manifest)
 *   - <coll>/templates/<tpl>/tailwind-additions.css (per-template tailwind block)
 *
 *   node tools/build-template-manifests.mjs           # bootstrap-friendly:
 *                                                    # skips manifest.json
 *                                                    # and tailwind-additions.css
 *                                                    # if they already exist
 *   node tools/build-template-manifests.mjs --force   # overwrite everything
 *                                                    # (use to re-bootstrap)
 *   node tools/build-template-manifests.mjs --check   # write nothing; exit 1
 *                                                    # when index.json or a
 *                                                    # template's files are
 *                                                    # out of sync (npm test, CI)
 *
 * The default behavior preserves manual refines: once a contributor has
 * trimmed fonts to the actually-used set or scoped a tailwind-additions
 * block to template-specific tokens, future runs will not clobber that
 * work. Add --force to regenerate from scratch.
 *
 * The collection-level poli-page.json and tailwind.css remain the source
 * of truth; this script derives the per-template files from them.
 *
 * index.json gives a template's picture as `thumbnail` when
 * <coll>/templates/<tpl>/thumbnail.png exists, and the picture of a template
 * it cannot identify as `unknownThumbnail` (thumbnails/unknown.png).
 * tools/build-thumbnails.mjs draws them.
 *
 * A CONFIG template entry is its description, or { description, suggestions }:
 * `suggestions` are short things to try in the template (the editor and the
 * playground show them to guide a first experiment).
 */

import { promises as fs, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');
const FORCE = process.argv.includes('--force');
const CHECK = process.argv.includes('--check');

const CONFIG = {
	collections: {
		showcase: {
			title: 'Showcase',
			description: 'Production-grade templates',
			templates: {
				invoice: {
					description: 'Modern invoice with brand accent stripe',
					suggestions: [
						'Add lines to invoice.items: the table flows onto the next page and its header row repeats there.',
						'Switch to A6 portrait: the table keeps the description and the amount, with the quantity and unit price on a second line.',
						'Change taxRate to 0.2: the tax and the total due are recomputed from the lines.',
						'Give a line a new group name: a group heading appears above it and never stays alone at the bottom of a page.',
						'Set the locale to fr-FR and the currency to EUR: dates and amounts follow the French conventions.',
					],
				},
				contract: {
					description: 'Formal contract with signature block',
					suggestions: [
						'Add a paragraph to an article: the text flows onto the next page and an article title never ends a page.',
						'Remove contract.annexes: the annexes page disappears and the signatures follow the last article.',
						'Switch to A6 portrait: the header, the party cards and the signature blocks stack in one column.',
						'Change contract.date: the effective date is written out in full in the document language.',
						'Rename a party in provider or client: the party card, the signature block and the footer all follow.',
					],
				},
				report: {
					description: 'Multi-page business report',
					suggestions: [
						'Render in A4 portrait: the regional table gets a landscape page of its own, then the conclusions go back to portrait.',
						'Raise a product\'s q2 above the others: the chart rescales so the longest bar still fills the row.',
						'Lower a product\'s q2 below its q1: its bars turn red and its change turns negative.',
						'Switch to A6 portrait: the KPI cards go two by two and the regional table keeps its key columns.',
						'Add a region to report.regions: the table grows and its header row repeats if it runs onto a new page.',
					],
				},
				certificate: {
					description: 'Achievement certificates, one per landscape page or two per A4 portrait page',
					suggestions: [
						'Switch to A4 portrait: two certificates share each page, ready to cut into A5 sheets.',
						'Add a certificate to certificates: with an odd count, the last one keeps its half-page size in A4 portrait.',
						'Change a certificate\'s color: its title and both frames follow.',
						'Pick another icon name from Material Symbols for a certificate: it shows faintly behind the signature.',
						'Put a line break (\\n) in a subtitle to choose where the title wraps.',
					],
				},
				'delivery-note': {
					description: 'Delivery note with itemized table',
					suggestions: [
						'Set a backorder on a line: an amber badge marks it and the totals under the table follow.',
						'Add lines to delivery.items: the table continues on the next page under a slim running header.',
						'Add a term to delivery.terms: the dark side column flows on its own, apart from the table.',
						'Switch to A6 portrait: the terms move under the signatures and the SKU goes under each description.',
						'Remove recipient.contact: the "Attn" line disappears from the ship-to block.',
					],
				},
				'pay-slip': {
					description: 'US pay statement with earnings, deductions and year-to-date totals',
					suggestions: [
						'Add an earning to payslip.earnings: gross pay, net pay and the summary card all follow.',
						'Add a deduction with a new category: a category row appears above it, with the icon set in deductionCategories.',
						'Switch to A6 portrait: the cards stack and the hours and rate move under each earning.',
						'Compare A4 and Letter: the statement keeps to one page in both.',
						'Set the locale to fr-FR: a watermark warns that this US statement expects en-US.',
					],
				},
				'bulletin-de-paie': {
					description: 'French pay slip (bulletin de paie), written in French',
					suggestions: [
						'Change the hours of the first line in remuneration: gross pay, net pay and total cost follow.',
						'Add a contribution with a new rubrique: a heading row appears above it and the totals follow.',
						'Change impot.taux: the withholding tax and the net paid are computed again.',
						'Switch to A6 portrait: bases and rates fold away, the amounts stay readable.',
						'Set the locale to en-US: a watermark warns that this French pay slip expects fr-FR.',
					],
				},
				'cerfa-15776': {
					description: 'Official French CERFA 15776 form, A4 portrait, in French',
					suggestions: [
						'Change the vehicle registration number in the data: each character lands in its own box.',
						'Look at page 2: the same form, marked as the new owner’s copy.',
						'Change the seller’s name and address: both copies follow.',
						'Switch to Letter: a watermark warns that the form is drawn for A4 portrait.',
						'Set the locale to en-US: the watermark appears on every format.',
					],
				},
				'form-w9': {
					description: 'IRS Form W-9 replica, US Letter portrait, six pages',
					suggestions: [
						'Change the taxpayer identification number: each digit lands in its own box.',
						'Change the name and the address in the data: the form fills in as typed.',
						'Scroll to pages 2 to 6: the IRS instructions follow the form, as on the official PDF.',
						'Switch to A4: a watermark warns that the form is drawn for US Letter portrait.',
						'Set the locale to fr-FR: the watermark appears on every format.',
					],
				},
			},
		},
		structures: {
			title: 'Layouts',
			description: 'Empty structural layouts ready to fill in',
			templates: {
				blank: {
					description: 'Empty page: start from scratch',
					suggestions: [
						'Replace the title in the data panel, then use {{ title }} anywhere in the page.',
						'Paste a few long paragraphs: the text flows onto as many pages as it needs.',
						'Add <div class="poli-break"></div> between two blocks to start a new page there.',
						'Add <header class="poli-header">…</header> at the top: it repeats on every page.',
						'Switch to A6 portrait, then A3 landscape: the text sizes and paddings follow the page format.',
					],
				},
				'header-main-footer': {
					description: 'Header, main content and footer, repeated on every page',
					suggestions: [
						'Paste a few long paragraphs in main: the header and the footer repeat on every new page.',
						'Add the class poli-first to the header: it only shows on the first page.',
						'Put <poli-page-numbers /> anywhere in the footer to show "Page 1 of 3".',
						'Add an @for loop over a list in the data to fill main with a table.',
						'Switch to A6 portrait, then A3 landscape: the text sizes and paddings follow the page format.',
					],
				},
				'header-main-footer-sidebar': {
					description: 'Header, main and footer, with a full-height sidebar on the right',
					suggestions: [
						'Paste a few long paragraphs in main: the sidebar repeats beside every page.',
						'Change w-1/4 on the aside to w-1/3 to widen the sidebar.',
						'Put contact details or a summary in the sidebar: it stays the same on every page.',
						'Add a6-portrait:hidden to the aside to drop the sidebar on the smallest pages.',
						'Switch to A6 portrait, then A3 landscape: the text sizes and paddings follow the page format.',
					],
				},
				'header-main-sidebar-footer': {
					description: 'Header and footer, with main and a sidebar on the right between them',
					suggestions: [
						'Paste a few long paragraphs in main: the header, the sidebar and the footer repeat on every page.',
						'Change w-1/4 on the aside to w-1/3 to widen the sidebar.',
						'Move the aside before main to put the sidebar on the left.',
						'Add a6-portrait:hidden to the aside to drop the sidebar on the smallest pages.',
						'Switch to A6 portrait, then A3 landscape: the text sizes and paddings follow the page format.',
					],
				},
				'header-sidebar-main-footer': {
					description: 'Header and footer, with a sidebar on the left and main between them',
					suggestions: [
						'Paste a few long paragraphs in main: the header, the sidebar and the footer repeat on every page.',
						'Change w-1/4 on the aside to w-1/3 to widen the sidebar.',
						'Use the sidebar for a table of contents or key figures that stay beside the text.',
						'Add a6-portrait:hidden to the aside to drop the sidebar on the smallest pages.',
						'Switch to A6 portrait, then A3 landscape: the text sizes and paddings follow the page format.',
					],
				},
				'sidebar-header-main-footer': {
					description: 'Full-height sidebar on the left, with header, main and footer beside it',
					suggestions: [
						'Paste a few long paragraphs in main: the sidebar runs down the left of every page.',
						'Put a logo and contact details in the sidebar, like a letterhead.',
						'Change w-1/4 on the aside to w-1/3 to widen the sidebar.',
						'Add a6-portrait:hidden to the aside to drop the sidebar on the smallest pages.',
						'Switch to A6 portrait, then A3 landscape: the text sizes and paddings follow the page format.',
					],
				},
			},
		},
		playground: {
			title: 'Playground',
			description: 'Quick demos for the online playground',
			templates: {
				empty: {
					description: 'Minimal starting point',
					suggestions: [
						'Change title in the data panel: the heading updates on the next render.',
						'Add class="text-teal-600" to the heading: any Tailwind class works.',
						'Duplicate the paragraph twenty times: the text flows onto a second page on its own.',
						'Wrap the heading in <header class="poli-header">: it repeats at the top of every page.',
						'Write {{ formatDate(\'2026-04-15\', \'long\') }}, then set the locale to fr-FR.',
					],
				},
				invoice: {
					description: 'Invoice demo',
					suggestions: [
						'Add lines to invoice.items: the table flows onto the next page and its header row repeats there.',
						'Switch to A6 portrait: the table keeps the description and the amount, with the quantity and unit price on a second line.',
						'Change taxRate to 0.2: the tax and the total due are recomputed from the lines.',
						'Give a line a new group name: a group heading appears above it and never stays alone at the bottom of a page.',
						'Set the locale to fr-FR and the currency to EUR: dates and amounts follow the French conventions.',
					],
				},
				report: {
					description: 'Report demo',
					suggestions: [
						'Render in A4 portrait: the regional table gets a landscape page of its own, then the conclusions go back to portrait.',
						'Raise a product\'s q2 above the others: the chart rescales so the longest bar still fills the row.',
						'Lower a product\'s q2 below its q1: its bars turn red and its change turns negative.',
						'Switch to A6 portrait: the KPI cards go two by two and the regional table keeps its key columns.',
						'Add a region to report.regions: the table grows and its header row repeats if it runs onto a new page.',
					],
				},
				certificate: {
					description: 'Certificate demo',
					suggestions: [
						'Switch to A4 portrait: two certificates share each page, ready to cut into A5 sheets.',
						'Add a certificate to certificates: with an odd count, the last one keeps its half-page size in A4 portrait.',
						'Change a certificate\'s color: its title and both frames follow.',
						'Pick another icon name from Material Symbols for a certificate: it shows faintly behind the signature.',
						'Put a line break (\\n) in a subtitle to choose where the title wraps.',
					],
				},
				'header-sidebar-main-footer': {
					description: 'Layout demo with sidebar',
					suggestions: [
						'Add a section to sections: the main column flows onto a new page while the header, sidebar and footer repeat.',
						'Switch to A6 portrait: the sidebar narrows so the main column keeps room to read.',
						'Add an item to sidebarItems: the Quick Stats panel lists it on every page.',
						'Change the sidebar\'s bg-sky-50 to bg-amber-50: the new colour repeats on every page.',
						'Change report.date: the year in the footer and the date follow.',
					],
				},
				lesson: {
					description: 'Invoice used by the playground Learn panel, with a marker for each step',
					suggestions: [
						'Follow the Learn panel: each step tells you which line to change.',
						'Replace the step 3 comment with a poli-watermark element: it shows on every page.',
						'Add an item to a group in invoice.groups: a new row appears in the table.',
						'Switch to Letter: the invoice keeps its layout.',
						'Set paid to true in the data: a PAID stamp appears on the first page.',
					],
				},
			},
		},
		'getting-started': {
			title: 'Getting Started',
			description: 'Tutorial sequence for newcomers',
			templates: {
				welcome: {
					description: 'Welcome page: start here',
					suggestions: [
						'Change name in the data panel: the heading greets you by that name.',
						'Delete name from the data: the heading falls back to "Welcome to Poli Page".',
						'Switch to A6 portrait: the page stays on one sheet, every size scaled down.',
						'Switch to A5 landscape: the welcome text and the QR code sit side by side.',
						'Change the value of <poli-qr> to your own URL: the QR code follows.',
					],
				},
				'01-layout-essentials': {
					description: 'Lesson 1: headers, footers, page conditionals, icons and assets',
					suggestions: [
						'Look at the sidebar on each page: the highlighted part changes with poli-first, poli-not-first and poli-last.',
						'Add poli-last to a box on page 2: it disappears, because page 2 is not the last page.',
						'Change the name of a <poli-icon>, for example to rocket_launch.',
						'Remove poli-break from section D: it follows section C on the same page when there is room.',
						'Switch to A6 landscape: the parts take more pages, the headers and the sidebar follow.',
					],
				},
				'02-data-and-content': {
					description: 'Lesson 2: data, loops, conditions, tables and formatting helpers',
					suggestions: [
						'Change customer.name in the data panel: the Interpolation output follows.',
						'Copy a few items in the data: the table runs onto the next page and its header row repeats.',
						'Set "discount": 0.15 on an item: it gets a badge in the conditions example and in the table.',
						'Set status to "paid", then "overdue": the badge changes colour and label.',
						'Set the locale to fr-FR: every amount, date and percentage switches to French formatting.',
					],
				},
				'03-multi-format-and-flow': {
					description: 'Lesson 3: format prefixes, orientation changes and page breaks',
					suggestions: [
						'Switch the format: the dashed box on page 1 names the page it is printed on.',
						'Switch between A3, A4 and A6: the scale in tailwind.css keeps every page in proportion.',
						'Remove poli-landscape from part 3: the format table stays in the document orientation, right after part 2.',
						'Add a6-portrait:hidden to the COMMON USE column cells and header: the table narrows on A6.',
						'Add rows to formats in the data: the landscape table runs onto a second page with its header.',
					],
				},
			},
		},
		crazy: {
			title: 'Crazy',
			description: 'Generative art and oddities that show how far Poli Page can go',
			templates: {
				'pg-tournesol': {
					description: 'Sunflower: 1,400 seeds placed by the golden angle',
					suggestions: [
						'Change 137.508 in the template to 137.6: the spirals fall apart.',
						'Change range(1400) to range(400): a young flower with fewer seeds.',
						'Switch to landscape: the caption moves beside the flower.',
						'Switch to A6, then A3: the flower fills the page in both.',
						'Change 0.27 in the seed colour: the rainbow tightens or spreads out.',
					],
				},
				'pg-cardioides': {
					description: 'Multiplication tables on a circle: twelve drawings in CSS alone',
					suggestions: [
						'Change range(2, 14) to range(14, 26): twelve new drawings.',
						'Change range(200) to range(60): fewer chords, the figures open up.',
						'Switch to landscape: the grid turns from 3 x 4 to 4 x 3.',
						'Switch to A6 portrait: the drawings flow onto more pages, one row at a time.',
						'Change the 31 in the hue: the colour sequence changes.',
					],
				},
				'pg-sierpinski': {
					description: "Pascal's triangle mod 2: a Sierpinski triangle, cell by cell",
					suggestions: [
						'Change range(64) to range(32): a smaller triangle with bigger cells.',
						'Switch to landscape: the triangle still fits the page whole.',
						'Switch to A6, then A3: the composition fills the page in both.',
						'Change 250 in the cell colour: the fractal changes hue.',
						'Read the rule under the triangle: carry-free binary sums draw the fractal.',
					],
				},
				'pg-vortex': {
					description: 'Rings of text that shrink towards the centre, Poli Page in the eye',
					suggestions: [
						'Change phrase in the template: every ring repeats your words.',
						'Switch to A6, then A3: the page shows 6 rings, then 12.',
						'Switch to landscape: the vortex stays centred on the page.',
						'Change 0.84 to 0.9 in radius: the rings come closer together.',
						'Change 22 in the ring colour: the hues spread differently from ring to ring.',
					],
				},
				'pg-vasarely': {
					description: 'Op art after Vasarely: a swelling checkerboard of 529 cells',
					suggestions: [
						'Change cx and cy: the lens moves across the board.',
						'Change n to 15: fewer, bigger cells.',
						'Change 6.8 to 10: the bulge grows.',
						'Switch to landscape: the caption moves beside the board.',
						'Switch to A6, then A3: the board scales with the page.',
					],
				},
				'car-inspection': {
					description: 'Car inspection report: the car drawn from above, part by part',
					suggestions: [
						'Set a part\'s status to repair in parts: it turns red on the car and in the table.',
						'Set options.mode to wear: the car becomes a heat map of the wear values.',
						'Set options.xray to false, then options.callouts to false: the drawing gets simpler.',
						'Add a line to notes: it shows under the table.',
						'Switch to A6 portrait: the car and the table split over the pages.',
					],
				},
				'radial-year': {
					description: 'A year on a circle: days, Moon phases and events around a wheel',
					suggestions: [
						'Add an event to events with a date and a colour: it lands on its day.',
						'Change year to 2028: the leap day appears and the Moon phases move.',
						'Render the PDF today: an arrow points at today on the wheel.',
						'Switch to landscape: the wheel moves left and the legend right.',
						'Switch to A6 portrait: the legend and notes move to a second page.',
					],
				},
				flipbook: {
					description: 'Flipbook: cut the cards, stack them, flip a bouncing ball',
					suggestions: [
						'Change frames to 36: a smoother animation on more cards.',
						'Change bounces to 5: the ball bounces more often.',
						'Change ball and sky: the colours of every card follow.',
						'Switch to A3 landscape: 8 cards per sheet.',
						'Switch to A6 portrait: one card per page, ready to print.',
					],
				},
				synesthesia: {
					description: 'Synesthetic scores: each note gets a colour, then a piano roll',
					suggestions: [
						'Change a hue in palette: every note of that name changes colour.',
						'Add a measure to a piece: the staff and the piano roll grow.',
						'Add a piece to pieces: it starts on a new page.',
						'Switch to A6 portrait: two measures per row, the notes stay readable.',
						'Switch to landscape: six measures per row.',
					],
				},
				'code-city': {
					description: 'Code City: a night city where every floor is a barcode',
					suggestions: [
						'Add a building to buildings with a name, a code and a height: it joins the skyline.',
						'Change a roof to spire, peak, step or flat.',
						'Change moon to your own URL: the QR code moon follows.',
						'Change stars: the sky gets more crowded or emptier.',
						'Switch to portrait, then A6: the city fills the page in every format.',
					],
				},
			},
		},
	},
};

/** A template's picture in the gallery, next to its HTML. */
const THUMBNAIL_FILE = 'thumbnail.png';
/** The picture of a template the gallery cannot identify. */
const UNKNOWN_THUMBNAIL = 'thumbnails/unknown.png';
/** Largest picture the editor downloads (MAX_THUMBNAIL_BYTES in its template fetcher). */
const MAX_THUMBNAIL_BYTES = 200 * 1024;

const IMAGE_EXT = /\.(png|jpe?g|gif|svg|webp)$/i;

const warnings = [];

async function main() {
	if (CHECK) return check();
	await writeIndex();
	for (const [collName, coll] of Object.entries(CONFIG.collections)) {
		await processCollection(collName, coll);
	}
	if (warnings.length > 0) {
		console.warn('\n⚠ Warnings:');
		for (const w of warnings) console.warn('  - ' + w);
	}
	console.log('\n✓ Manifests generated');
}

/**
 * `--check`: writes nothing, exits 1 when the committed files are out of sync
 * with CONFIG. index.json must be what writeIndex() produces (so a template
 * listed there by hand, without a CONFIG entry, fails), and every template
 * must have the files the editor and the CLI import.
 */
async function check() {
	const problems = [];
	const expected = JSON.stringify(buildIndex(), null, 2) + '\n';
	const actual = await readOrEmpty(path.join(REPO, 'index.json'));
	if (actual !== expected) {
		problems.push('index.json differs from CONFIG: add the template to CONFIG in this script, then run it');
	}
	for (const [collName, coll] of Object.entries(CONFIG.collections)) {
		for (const tName of Object.keys(coll.templates)) {
			const dir = path.join(REPO, collName, 'templates', tName);
			for (const file of ['manifest.json', 'tailwind-additions.css', `${tName}.html`, `${tName}.json`]) {
				try {
					await fs.access(path.join(dir, file));
				} catch {
					problems.push(`${collName}/${tName}: ${file} is missing`);
				}
			}
		}
	}
	const index = buildIndex();
	const pictures = [index.unknownThumbnail, ...Object.values(index.collections).flatMap((c) => c.templates.map((t) => t.thumbnail))];
	for (const picture of pictures.filter(Boolean)) {
		const size = statSync(path.join(REPO, picture)).size;
		if (size > MAX_THUMBNAIL_BYTES) {
			problems.push(`${picture}: ${size} bytes, the editor skips a picture over ${MAX_THUMBNAIL_BYTES}`);
		}
	}
	if (problems.length > 0) {
		console.error('✗ Templates out of sync:');
		for (const p of problems) console.error('  - ' + p);
		process.exit(1);
	}
	console.log('✓ index.json and every template manifest are in sync');
}

function buildIndex() {
	const collections = {};
	for (const [name, coll] of Object.entries(CONFIG.collections)) {
		collections[name] = {
			title: coll.title,
			description: coll.description,
			templates: Object.entries(coll.templates).map(([tName, entry]) => {
				const { description, suggestions } = typeof entry === 'string' ? { description: entry } : entry;
				const thumbnail = `${name}/templates/${tName}/${THUMBNAIL_FILE}`;
				return {
					name: tName,
					description,
					...(suggestions && { suggestions }),
					...(existsSync(path.join(REPO, thumbnail)) && { thumbnail }),
				};
			}),
		};
	}
	return {
		$schema: 'poli-page/templates/v1',
		...(existsSync(path.join(REPO, UNKNOWN_THUMBNAIL)) && { unknownThumbnail: UNKNOWN_THUMBNAIL }),
		collections,
	};
}

async function writeIndex() {
	const index = buildIndex();
	const target = path.join(REPO, 'index.json');
	await fs.writeFile(target, JSON.stringify(index, null, 2) + '\n', 'utf-8');
	console.log(`✓ ${path.relative(REPO, target)}`);
}

async function processCollection(collName, coll) {
	const collDir = path.join(REPO, collName);
	const collManifestPath = path.join(collDir, 'poli-page.json');
	const collTailwindPath = path.join(collDir, 'tailwind.css');

	const collManifest = JSON.parse(await fs.readFile(collManifestPath, 'utf-8'));
	const collTailwind = await readOrEmpty(collTailwindPath);
	const fontTokenToFamily = parseFontTokens(collTailwind);
	const availableImages = await listAssetsIn(collDir, 'images');

	for (const tplName of Object.keys(coll.templates)) {
		const tplDir = path.join(collDir, 'templates', tplName);
		const htmlPath = path.join(tplDir, `${tplName}.html`);

		let html;
		try {
			html = await fs.readFile(htmlPath, 'utf-8');
		} catch {
			warnings.push(`${collName}/${tplName}: ${tplName}.html not found — skipping`);
			continue;
		}

		const entry = collManifest.templates?.find((t) => t.name === tplName);
		if (!entry) {
			warnings.push(`${collName}/${tplName}: not declared in <coll>/poli-page.json — skipping`);
			continue;
		}

		// Match font-<name> tokens used in the template against the
		// collection's @theme mapping; declare every matching family in
		// the manifest, regardless of whether the .woff2 file is on disk
		// (the contributor may add it later, or the user may rely on a
		// system font with that name).
		const tplTailwind = await readOrEmpty(path.join(tplDir, 'tailwind-additions.css'));
		const usedTokens = collectFontTokens(html + '\n' + tplTailwind);
		const usedFamilies = new Set();
		for (const tok of usedTokens) {
			const family = fontTokenToFamily.get(tok);
			if (family) usedFamilies.add(family);
		}
		const fonts = (collManifest.fonts ?? []).filter((f) =>
			usedFamilies.has(f.family)
		);

		const images = extractImageBasenames(html).filter((img) => {
			if (availableImages.has(img)) return true;
			warnings.push(
				`${collName}/${tplName}: referenced image "${img}" is missing on disk — excluded from manifest`
			);
			return false;
		});

		const manifest = {
			template: {
				name: entry.name,
				template: entry.template,
				mock: entry.mock,
				...(entry.format && { format: entry.format }),
				...(entry.orientation && { orientation: entry.orientation }),
			},
			images,
			fonts,
		};

		const manifestPath = path.join(tplDir, 'manifest.json');
		const tailwindPath = path.join(tplDir, 'tailwind-additions.css');
		const tailwindBootstrap =
			collTailwind ||
			'/* No collection-level tailwind tokens. Add template-specific @theme directives here if needed. */\n';

		// manifest.json is rewritten on --force (it is mechanically derivable
		// from the HTML + collection manifest + tailwind-additions, so a
		// regen is safe). tailwind-additions.css is bootstrap-only: once it
		// exists, contributors hand-tune it down to template-only tokens, and
		// the script must never clobber that work — even with --force.
		const wroteManifest = await writeIfForced(
			manifestPath,
			JSON.stringify(manifest, null, 2) + '\n'
		);
		const wroteTailwind = await writeIfMissing(tailwindPath, tailwindBootstrap);

		const flags = [
			wroteManifest ? 'manifest' : 'manifest skipped (exists)',
			wroteTailwind ? 'tailwind-additions bootstrapped' : 'tailwind-additions left intact',
		];
		console.log(
			`✓ ${collName}/${tplName} (${images.length} image(s), ${fonts.length} font(s)) — ${flags.join(', ')}`
		);
	}
}

async function writeIfForced(filePath, content) {
	if (!FORCE) {
		try {
			await fs.access(filePath);
			return false;
		} catch {
			// doesn't exist — proceed
		}
	}
	await fs.writeFile(filePath, content, 'utf-8');
	return true;
}

async function writeIfMissing(filePath, content) {
	try {
		await fs.access(filePath);
		return false;
	} catch {
		await fs.writeFile(filePath, content, 'utf-8');
		return true;
	}
}

function parseFontTokens(css) {
	const map = new Map();
	for (const m of css.matchAll(/--font-([a-z0-9-]+)\s*:\s*['"]([^'"]+)['"]/g)) {
		map.set(`font-${m[1]}`, m[2]);
	}
	return map;
}

function collectFontTokens(text) {
	const found = new Set();
	for (const m of text.matchAll(/\bfont-[a-z0-9-]+\b/g)) {
		found.add(m[0]);
	}
	// Tailwind's preflight sets html in the theme's --font-sans, and code,
	// kbd, samp and pre in its --font-mono, with no class in the template.
	found.add('font-sans');
	if (/<(code|kbd|samp|pre)\b/i.test(text)) found.add('font-mono');
	return found;
}

async function listAssetsIn(collDir, subdir) {
	const dir = path.join(collDir, 'assets', subdir);
	try {
		const entries = await fs.readdir(dir);
		return new Set(entries);
	} catch {
		return new Set();
	}
}

function extractImageBasenames(html) {
	const found = new Set();
	const patterns = [
		/poli-asset=["']([^"']+)["']/g,
		/<img[^>]+src=["']([^"']+)["']/g,
		/<image[^>]+(?:href|xlink:href)=["']([^"']+)["']/g,
		/url\(\s*["']?([^"')]+)["']?\s*\)/g,
		/<source[^>]+srcset=["']([^"']+)["']/g,
	];
	for (const re of patterns) {
		for (const m of html.matchAll(re)) {
			const src = m[1];
			if (!src || src.startsWith('data:') || /^https?:\/\//.test(src)) continue;
			const basename = path.basename(src);
			if (IMAGE_EXT.test(basename)) {
				found.add(basename);
			}
		}
	}
	return [...found].sort();
}

async function readOrEmpty(filepath) {
	try {
		return await fs.readFile(filepath, 'utf-8');
	} catch {
		return '';
	}
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
