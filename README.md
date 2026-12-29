# Templates

All official Poli Page templates

## Release notes

### 0.14.0

- `structures`: the starter layouts are colour-coded with the roles of the Poli Page design system. The header is blue (`info`), the sidebar amber (`warning`) and the footer green (`success`), each a pale tint with an accent edge and a pill that names it. The colours are theme tokens in `structures/tailwind.css` and in each structure's `tailwind-additions.css`, so a template created from a structure gets them with it.
- `structures`: an HTML comment above each zone, `blank` included, says what the zone is and how it behaves across pages. The engine leaves comments out of the PDF.
- `structures`: the sample title is "JSON title" in place of "Untitled", which shows that it comes from the JSON data.
- `showcase/cerfa-15776`: the privacy opt-out box is drawn checked when `privacyOptOut` is true.
- `showcase/form-w9`: the mock SSN is `000000000`, in place of a realistic-looking number.
- `report` (`showcase` and `playground`) and lesson 03 of `getting-started`: `poli-landscape` and `poli-portrait` are used without `poli-break`, since an orientation class starts a new page on its own.

### 0.13.2

- The `.poli-page/settings.json` of each collection is no longer in the repository or the npm package: it holds the editor preferences of whoever opens the collection (zoom, indentation), and each collection's `.gitignore` now lists it. A template's default format stays in the collection's `poli-page.json`.

### 0.13.1

- `showcase`: every template sets its text in a font it ships, so the editor no longer warns that a font comes from this computer. The `font-mono` text of `invoice`, `pay-slip` and `delivery-note` uses JetBrains Mono, in place of the host's monospace font (Menlo, Consolas...). `cerfa-15776` uses Arimo in place of Helvetica Neue. The comb fields of `cerfa-15776` and `form-w9` use Cousine, which has the widths of Courier New, in place of Courier New.
- `crazy/car-inspection`: the digits under the VIN barcode use IBM Plex Mono (`[&_text]:font-mono`), in place of the `monospace` the barcode SVG names.
- `crazy/flipbook`: the arrow at the foot of the page is drawn in SVG, since IBM Plex Mono has no "→" glyph and the host font set it.
- `getting-started`: the `code` and `pre` of lessons 01 to 03 use JetBrains Mono, in place of the host's monospace font.
- Adds the JetBrains Mono and Cousine fonts (SIL Open Font License) to `showcase/assets/fonts`, and JetBrains Mono to `getting-started/assets/fonts`, with their copyright lines in `OFL.txt`.
- `structures`: every structure sets its text in Inter, shipped in `structures/assets/fonts` (variable, 100 to 900) and named `--font-sans` in its theme, in place of the host's system font (-apple-system, Segoe UI...). A template created from a structure imports Inter with it.
- `tools/build-template-manifests.mjs`: every template uses `font-sans`, which Tailwind's preflight gives html, and a template with `code`, `kbd`, `samp` or `pre` uses `font-mono`, which preflight gives them, so its manifest declares those fonts of the collection.

### 0.13.0

- `index.json`: each template gives its gallery picture as `thumbnail`, the path of `<collection>/templates/<template>/thumbnail.png` (240 px wide). `unknownThumbnail` (`thumbnails/unknown.png`) is the picture of a template the gallery cannot identify.
- A `structures` picture is the layout diagram the editor draws: its header, main, sidebar and footer zones as tinted blocks on a white page.
- Any other picture redraws page 1 as flat shapes in the template's colours (backgrounds, one bar per line of text, SVG shapes), from the page the rendering engine lays out. `tools/build-thumbnails.mjs` draws them from a poli-page checkout; `npm test` fails when a listed picture is over 200 KB, which the editor skips.

### 0.12.2

- `playground/invoice`: the mock gives the tax label the template reads (`"taxLabel": "Sales Tax"`), so the totals read "Sales Tax (8.0%)" instead of " (8.0%)".

### 0.12.1

- The `certificate` templates (`showcase` and `playground`) use a signature and a laurel wreath drawn for Poli Page: `signature-sample.png` and `laurel-wreath-sample.svg`, as in poli-page/poli-page. The handwritten signature and the stock laurel wreath, of unknown origin, are removed.

### 0.12.0

- New `crazy` collection: ten generative and odd templates (sunflower, cardioids, Sierpinski triangle, text vortex, Vasarely op art, car inspection, radial year, flipbook, synesthetic scores, Code City), each laid out for every page format, with five suggestions in `index.json`.
- The `crazy` templates are in English by default and in French under an `fr` locale: their labels sit in an `_` object at the top of each template, picked by `poli.locale`. Their sample data is in English and sets no locale.
- In `crazy`, every variable a template declares with `@let` starts with `_` (`_palette`, `_labels`…), so it never hides a field of the data; `_` alone holds the labels.
- Adds the IBM Plex Mono and Stardos Stencil fonts, used by `crazy`.
- Every fonts folder ships an `OFL.txt`: the SIL Open Font License, with the copyright line of each family.
- In `showcase`, `getting-started` and `playground`, every variable a template declares with `@let` starts with `_` (`_total`, `_rows`…), so it never hides a field of the data. Lesson 02 of `getting-started` teaches it.

### 0.11.0

Every template except the IRS Form W-9 and the Cerfa now lays out cleanly in every page format and orientation, from A6 to A3, Letter included.

- `index.json`: each template carries `suggestions`: five things to try in it.
- Showcase: invoice, contract, report, certificate, delivery note and pay slip scale their type and spacing to the page format; wide tables drop secondary columns on small pages instead of overflowing.
- Showcase: new `bulletin-de-paie`, a French pay slip written in French. `pay-slip` is a US pay statement in English.
- Showcase: `pay-slip` and `bulletin-de-paie` show a watermark under any locale but `en-US` and `fr-FR` respectively; `form-w9` and `cerfa-15776` show one off US Letter portrait and A4 portrait, or off their locale.
- Playground: the demos fit every format; `header-sidebar-main-footer` no longer puts `poli-flow` on its main column, which the editor rejects; new `lesson`, the invoice the playground Learn panel walks through.
- Structures: the layouts fit every format.
- Getting started: the three lessons are rewritten. Each shows its results live, fits one page in every format, and lesson 03 explains how a template adapts to the page format.

### 0.10.4

- The getting-started `welcome` template greets the `name` sent in the render data ("Welcome, <name>"), and falls back to "Welcome to Poli Page" when it is absent. Its mock now sends `{ "name": "SDK Demo" }`, as the SDK demos do.

### 0.10.3

- The structure starters (`blank`, `header-main-footer` and its sidebar variants) no longer set `locale` in their mock data, so their preview follows the project's or template's locale (#7).

### 0.10.2

- The npm package ships `index.json`, the catalog of collections and templates with their titles and descriptions, so tools can list the catalog from the installed package.

### 0.10.1

- The IRS Form W-9 showcase template ships its manifest and tailwind additions, and a check keeps every template's files in sync.

### 0.10.0

- The Getting Started starter uses the redesigned Poli Page logo, and its `primary` colour is the new brand blue `#3979ca` (was `#4869a4`).

### 0.9.0

- The `poli-page.json` manifests no longer carry `project.version` (nor `cloud.track`). Projects are published into environments, so the field is gone.
- Adds the IRS Form W-9 showcase template.
