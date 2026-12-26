<h1 align="center">website-to-gif</h1>

<p align="center">
  <b>Show your website in your README. Always up to date.</b>
</p>

<p align="center">
  <img src="docs/images/scroll.gif" alt="The Vite website, scrolling" width="800">
</p>

<p align="center">
  <a href="https://github.com/PabloLec/website-to-gif/releases"><img src="https://img.shields.io/github/v/release/pablolec/website-to-gif" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/pablolec/website-to-gif" alt="License"></a>
</p>

A GitHub Action that turns any web page into a smooth GIF or WebP. Give it a URL, it does the rest.

## Quick start

**1.** Add `.github/workflows/demo.yml` to your repository:

```yaml
name: Update demo

on:
  workflow_dispatch:
  schedule:
    - cron: "0 6 1 * *" # Every month

jobs:
  demo:
    runs-on: ubuntu-latest
    permissions:
      contents: write
    steps:
      - uses: PabloLec/website-to-gif@v3
        with:
          url: https://example.com
          branch: website-to-gif
```

**2.** Run it from the **Actions** tab.

**3.** Add the image to your README:

```markdown
![Demo](https://github.com/OWNER/REPOSITORY/raw/website-to-gif/demo.gif)
```

That's it. The GIF lives on its own `website-to-gif` branch, which only keeps the latest version: your repository stays small.

## Recipes

### Show your product in action

Click, type, wait: the script is recorded as it runs.

```yaml
with:
  url: https://vite.dev/guide/
  scroll: false
  script: |
    await wait(1)
    await click(".VPNavBarSearchButton")
    await type("#localsearch-input", "plugin")
    await wait(1)
```

<img src="docs/images/script.gif" alt="A search typed on the Vite website" width="800">

`wait(seconds)`, `click(selector)` and `type(selector, text)` are built in, and any other JavaScript works too. If the page scrolls, the script runs before the capture instead.

### Hide cookie banners

```yaml
with:
  url: https://example.com
  hide: |
    #cookie-banner
    .newsletter-popup
```

### Match the reader's theme

Create one file per theme, and GitHub shows the right one.

```yaml
steps:
  - uses: PabloLec/website-to-gif@v3
    with:
      url: https://example.com
      output: light.gif
      branch: website-to-gif
  - uses: PabloLec/website-to-gif@v3
    with:
      url: https://example.com
      output: dark.gif
      color_scheme: dark
      branch: website-to-gif
```

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://github.com/OWNER/REPOSITORY/raw/website-to-gif/dark.gif">
  <img src="https://github.com/OWNER/REPOSITORY/raw/website-to-gif/light.gif" alt="Demo">
</picture>
```

### Capture a phone screen

```yaml
with:
  url: https://example.com
  viewport: 390x844
  width: 390
```

### Capture a site before it is online

```yaml
steps:
  - uses: actions/checkout@v7
  - run: npm ci && npm run build
  - run: npx serve dist --listen 3000 &
  - uses: PabloLec/website-to-gif@v3
    with:
      url: http://localhost:3000
      branch: website-to-gif
```

## Options

Only `url` is required.

| Page           |                                                | Default    |
| -------------- | ---------------------------------------------- | ---------- |
| `url`          | Page to capture                                |            |
| `viewport`     | Size of the browser window                     | `1280x720` |
| `color_scheme` | `light` or `dark`                              | `light`    |
| `hide`         | Elements to hide, one CSS selector per line    |            |
| `script`       | JavaScript to run in the page                  |            |
| `delay`        | Extra seconds to wait after the page is loaded | `0`        |

| Animation      |                                                   | Default            |
| -------------- | ------------------------------------------------- | ------------------ |
| `scroll`       | `false` records the page without scrolling        | `true`             |
| `scroll_speed` | Pixels per second                                 | `250`              |
| `duration`     | Length in seconds. When scrolling, sets the speed | automatic          |
| `start`        | Where to start, in pixels from the top            | `0`                |
| `stop`         | Where to stop scrolling, in pixels from the top   | bottom of the page |
| `fps`          | Frames per second, up to `30`                     | `10`               |

| File      |                                                 | Default          |
| --------- | ----------------------------------------------- | ---------------- |
| `output`  | Path of the file, ending with `.gif` or `.webp` | `demo.gif`       |
| `width`   | Width in pixels, the height follows             | `800`            |
| `quality` | WebP quality, from `1` to `100` (lossless)      | `80`             |
| `branch`  | Branch to publish the file to                   | not published    |
| `token`   | Token used to publish                           | token of the job |

Without `branch`, the file is only created in the workspace: commit it, upload it or deploy it as you like. The action returns its `path`, and its `url` once published.

## Good to know

- **The file is too large?** Use `.webp`, or lower `width`, `fps` or `duration`.
- **The page is too long?** Set `stop`, or raise `scroll_speed`.
- **Your branches are safe.** The action never writes to your default branch, nor to a branch that already has a history.
- **Your own runner?** It needs Chrome or Chromium.
- **`@v3` follows every 3.x release.** To choose when you update, use an exact version such as `@3.0.0`.
- **Nothing hidden inside.** The action has no dependencies: the code in this repository is all that runs.
- **Coming from v2?** Read the [migration guide](docs/migration-v3.md).

## Contributing

Ideas and bugs are welcome in the [issues](https://github.com/PabloLec/website-to-gif/issues). To work on the code, you only need Node.js 24 and Chrome: there is nothing to install, just run `npm test`.

A change to the action merged into `main` is tested, then released as the next patch. For a minor or major version, raise `version` in `package.json` in the same pull request.
