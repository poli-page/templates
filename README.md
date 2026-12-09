# Templates

All official Poli Page templates

## Release notes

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
