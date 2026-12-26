# website-to-gif [![GitHub release](https://img.shields.io/github/v/release/pablolec/website-to-gif)](https://github.com/PabloLec/website-to-gif/releases/) [![License](https://img.shields.io/github/license/pablolec/website-to-gif)](LICENSE)

<p align="center">
  <img src="docs/images/scroll.gif" alt="A web page scrolling from top to bottom">
</p>
<p align="center">
  <b>A GitHub Action that turns a web page into an animated GIF or WebP, to keep an up-to-date preview of your website in your README.</b>
</p>

- **Fast:** nothing to install, it uses the Chrome of the GitHub runner.
- **Clean:** waits for fonts and images, hides cookie banners, and fails rather than capturing an error page.
- **Light:** only stores what changes between two frames.

## Usage

Create `.github/workflows/demo.yml` in your repository, with the `url` of your website:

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
      - uses: actions/checkout@v7

      - uses: PabloLec/website-to-gif@3.0.0
        with:
          url: https://example.com
          output: docs/demo.gif

      - name: Commit the file if it changed
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add docs/demo.gif
          git diff --cached --quiet || git commit -m "Update demo"
          git push
```

Then show it in your README:

```markdown
![Demo](docs/demo.gif)
```

> [!TIP]
> Git keeps every version of the file forever. Prefer a schedule or a release to a run on each push, or your repository will grow quickly.

## Inputs

| Name           | Description                                                                  | Default                                  | Example               |
| -------------- | ---------------------------------------------------------------------------- | ---------------------------------------- | --------------------- |
| `url`          | **Required.** URL of the page to capture                                     |                                          | `https://example.com` |
| `output`       | File to create in the repository, .gif or .webp. Missing folders are created | `demo.gif`                               | `docs/demo.webp`      |
| `viewport`     | Size of the browser window, in pixels                                        | `1280x720`                               | `390x844`             |
| `width`        | Width of the file, in pixels. The height follows the shape of the viewport   | `640`                                    | `800`                 |
| `scroll`       | Scroll the page. Set to `false` to record its animations in place            | `true`                                   | `false`               |
| `scroll_speed` | Scroll speed, in pixels per second                                           | `250`                                    | `500`                 |
| `duration`     | Length of the animation, in seconds. When scrolling, replaces `scroll_speed` | from `scroll_speed`, or 5 without scroll | `8`                   |
| `fps`          | Frames per second, up to 30                                                  | `10`                                     | `20`                  |
| `start`        | Vertical position where the capture starts, in pixels                        | `0`                                      | `600`                 |
| `stop`         | Vertical position where the scroll stops, in pixels                          | bottom of the page                       | `2000`                |
| `delay`        | Extra time to wait once the page is loaded, in seconds                       | `0`                                      | `2`                   |
| `hide`         | CSS selectors of elements to hide, one per line                              |                                          | `.cookie-banner`      |
| `color_scheme` | Theme requested from the page, light or dark                                 | `light`                                  | `dark`                |
| `quality`      | WebP quality, from 1 to 100 (lossless). GIF files ignore it                  | `80`                                     | `100`                 |

The `path` output holds the path of the created file.

## Examples

### Record animations without scrolling

```yaml
with:
  url: https://github.com/features/copilot
  scroll: false
  start: 1500
  duration: 4
```

![An animated web page, recorded without scrolling](docs/images/animation.gif)

### Follow the theme of the reader

Capture the page twice, with `color_scheme: light` and `color_scheme: dark`, then let GitHub pick the right one:

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/demo-dark.gif">
  <img src="docs/demo-light.gif" alt="Demo">
</picture>
```

### Hide a cookie banner

```yaml
with:
  url: https://example.com
  hide: |
    #cookie-banner
    .newsletter-popup
```

### Capture a website built in the same job

```yaml
- run: npx serve dist --listen 3000 &
- uses: PabloLec/website-to-gif@3.0.0
  with:
    url: http://localhost:3000
```

## Tips

- **File too large?** Use WebP, or lower `width`, `fps` or `duration`.
- **Page too long?** Set `stop`, or a `duration` to scroll faster.
- **Not on `ubuntu-latest`?** The runner needs Chrome or Chromium, in its `PATH` or in the `CHROME_PATH` variable.

## Migrating from v2

| v2                                        | v3                                                           |
| ----------------------------------------- | ------------------------------------------------------------ |
| `save_path`, `file_name`, `file_format`   | `output: docs/demo.gif`                                      |
| `window_width`, `window_height`           | `viewport: 1920x1080`, now `1280x720` by default             |
| `final_width`, `final_height`             | `width`, the height is computed                              |
| `scroll_step`, `time_per_frame`           | `scroll_speed`, `fps`                                        |
| `start_y`, `stop_y`                       | `start`, `stop`                                              |
| `start_delay` in milliseconds             | `delay` in seconds                                           |
| `no_scoll`, which had no effect           | `scroll: false`                                              |
| `number_of_frames`, `time_between_frames` | `duration`, `fps`                                            |
| `resizing_filter`                         | Removed, the page is rendered directly at the requested size |

Pages are now rendered with Chrome instead of Firefox, and the action no longer uses Docker.

## Contributing

Feel free to open an [issue](https://github.com/PabloLec/website-to-gif/issues) or a pull request. The action has no dependencies: with Node.js 24 and Chrome installed, `npm test` is all you need.
