# website-to-gif [![GitHub release](https://img.shields.io/github/v/release/pablolec/website-to-gif)](https://github.com/PabloLec/website-to-gif/releases/) [![License](https://img.shields.io/github/license/pablolec/website-to-gif)](LICENSE)

<p align="center">
  <img src="docs/images/scroll.gif" alt="A web page scrolling from top to bottom">
</p>
<p align="center">
  <b>A GitHub Action that turns a web page into an animated GIF or WebP, to keep an up-to-date preview of your website in your README.</b>
</p>

- **Fast:** nothing to install, it uses the Chrome of the GitHub runner.
- **Faithful:** waits for fonts and images, plays animations and videos at their real speed, and fails rather than capturing an error page.
- **Interactive:** can click, type and run your own script, to show what your website does.
- **Tidy:** can publish to a separate branch, so that your repository does not grow with each update.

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
      - uses: PabloLec/website-to-gif@3.0.0
        with:
          url: https://example.com
          output: demo.gif
          branch: website-to-gif
```

Run it once from the **Actions** tab, then show the file in your README:

```markdown
![Demo](https://github.com/OWNER/REPOSITORY/raw/website-to-gif/demo.gif)
```

The `website-to-gif` branch is created for you. It only holds the latest version of your files, in a single commit that is replaced each time. The action refuses to touch your default branch, or any branch that already has a history.

<details>
<summary>Commit the file next to your code instead</summary>

Without `branch`, the action only creates the file, and you can do what you want with it. Git keeps every version of a file forever, so avoid doing this on each push.

```yaml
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

</details>

## Inputs

| Name           | Description                                                                  | Default                                    | Example                |
| -------------- | ---------------------------------------------------------------------------- | ------------------------------------------ | ---------------------- |
| `url`          | **Required.** URL of the page to capture                                     |                                            | `https://example.com`  |
| `output`       | File to create in the repository, .gif or .webp. Missing folders are created | `demo.gif`                                 | `docs/demo.webp`       |
| `viewport`     | Size of the browser window, in pixels                                        | `1280x720`                                 | `390x844`              |
| `width`        | Width of the file, in pixels. The height follows the shape of the viewport   | `800`                                      | `1200`                 |
| `scroll`       | Scroll the page. Set to `false` to record its animations in place            | `true`                                     | `false`                |
| `scroll_speed` | Scroll speed, in pixels per second. Starts and stops smoothly                | `250`                                      | `500`                  |
| `duration`     | Length of the animation, in seconds. When scrolling, replaces `scroll_speed` | from `scroll_speed`, or the `script`, or 5 | `8`                    |
| `fps`          | Frames per second, up to 30                                                  | `10`                                       | `20`                   |
| `start`        | Vertical position where the capture starts, in pixels                        | `0`                                        | `600`                  |
| `stop`         | Vertical position where the scroll stops, in pixels                          | bottom of the page                         | `2000`                 |
| `delay`        | Extra time to wait once the page is loaded, in seconds                       | `0`                                        | `2`                    |
| `hide`         | CSS selectors of elements to hide, one per line                              |                                            | `.cookie-banner`       |
| `script`       | JavaScript to run in the page, see [below](#show-your-website-in-action)     |                                            | `await click('#menu')` |
| `color_scheme` | Theme requested from the page, light or dark                                 | `light`                                    | `dark`                 |
| `quality`      | WebP quality, from 1 to 100 (lossless). GIF files ignore it                  | `80`                                       | `100`                  |
| `branch`       | Branch to publish the file to, separate from your code                       | not published                              | `website-to-gif`       |
| `token`        | Token used to publish the file                                               | the token of the job                       |                        |

## Outputs

| Name   | Description                                             |
| ------ | ------------------------------------------------------- |
| `path` | Path of the created file, relative to the repository    |
| `url`  | URL of the published file, if `branch` is set           |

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

### Show your website in action

```yaml
with:
  url: https://example.com
  scroll: false
  script: |
    await wait(1)
    await click("#search")
    await type("#search input", "hello")
    await wait(2)
```

The script is recorded until it ends, plus one second. When scrolling, it runs before the capture instead, for example to sign in or open a menu. It can use the whole JavaScript of the page, and three helpers:

- `wait(seconds)`
- `click(selector)` waits for the element to exist, then clicks on it
- `type(selector, text)` types some text in a field, like a person would

### Follow the theme of the reader

Capture the page twice, with `color_scheme: light` and `color_scheme: dark`, then let GitHub pick the right one:

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://github.com/OWNER/REPOSITORY/raw/website-to-gif/dark.gif">
  <img src="https://github.com/OWNER/REPOSITORY/raw/website-to-gif/light.gif" alt="Demo">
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
| `final_width`, `final_height`             | `width`, now `800` by default, the height is computed                     |
| `scroll_step`, `time_per_frame`           | `scroll_speed`, `fps`                                        |
| `start_y`, `stop_y`                       | `start`, `stop`                                              |
| `start_delay` in milliseconds             | `delay` in seconds                                           |
| `no_scoll`, which had no effect           | `scroll: false`                                              |
| `number_of_frames`, `time_between_frames` | `duration`, `fps`                                            |
| `resizing_filter`                         | Removed, the page is rendered directly at the requested size |

Pages are now rendered with Chrome instead of Firefox, and the action no longer uses Docker.

## Contributing

Feel free to open an [issue](https://github.com/PabloLec/website-to-gif/issues) or a pull request. The action has no dependencies: with Node.js 24 and Chrome installed, `npm test` is all you need.
