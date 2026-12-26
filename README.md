# website-to-gif [![GitHub release (latest by date)](https://img.shields.io/github/v/release/pablolec/website-to-gif)](https://github.com/PabloLec/website-to-gif/releases/) [![GitHub](https://img.shields.io/github/license/pablolec/website-to-gif)](https://github.com/PabloLec/website-to-gif/blob/main/LICENSE)


<p align="center">
    <img src="docs/images/ss_15_tps_80.gif">
</p>
<p align="center">
    <b>This GitHub Action automatically creates an animated GIF or WebP from a given web page to display on your project README (or anywhere else).</b>
</p>

## Usage


In your GitHub repo, create a workflow file such as `.github/workflows/gif.yml`. Change the `url` and add any other [input](#inputs) you need.

```yaml
name: Generate demo file

on:
  push:
    branches: [ main ]

jobs:
  generate-gif:
    runs-on: ubuntu-latest
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@v7
      - name: Website to file
        id: capture
        uses: PabloLec/website-to-gif@3.0.0
        with:
          url: "https://docs.github.com/en/get-started"
      - name: Commit file to GH repo
        env:
          FILE: ${{ steps.capture.outputs.path }}
        run: |
          git config user.name "PabloLec/website-to-gif"
          git config user.email "action@github.com"
          git add "$FILE"
          git diff --cached --quiet || git commit -m 'Update demo file'
          git push
```

See [official GitHub doc](https://docs.github.com/en/actions/reference/workflow-syntax-for-github-actions) to further customize your workflow.

### Requirements

The action runs directly on the runner, without Docker. It needs Python 3.10+ (with `venv`) and Google Chrome, both preinstalled on GitHub-hosted Ubuntu runners.

## Inputs

| Name                  | Description                                                                              | Default           | Example                          |
| --------------------- | ---------------------------------------------------------------------------------------- | ----------------- | -------------------------------- |
| `url`                 | **Required.** Web page URL to be captured                                                |                   | `url: "https://docs.github.com"` |
| `save_path`           | Folder to save the file in, relative to the workspace. Created if missing                | repo root         | `save_path: "docs/images"`       |
| `file_format`         | GIF or WebP                                                                              | GIF               | `file_format: "WebP"`            |
| `file_name`           | File name, without extension or path                                                     | demo              | `file_name: "ss_25_tps_100"`     |
| `window_width`        | Browser viewport width, in pixels                                                        | 1920              | `window_width: 1366`             |
| `window_height`       | Browser viewport height, in pixels                                                       | 1080              | `window_height: 768`             |
| `start_y`             | Position where the capture starts, in pixels                                             | 0                 | `start_y: 1024`                  |
| `stop_y`              | Position where the capture stops, in pixels. 0 for the bottom of the page                | bottom of page    | `stop_y: 800`                    |
| `final_width`         | Width of the generated file, in pixels                                                   | 640               | `final_width: 1024`              |
| `final_height`        | Height of the generated file, in pixels. Keeps the viewport aspect ratio by default      | from aspect ratio | `final_height: 576`              |
| `scroll_step`         | Number of pixels scrolled between two frames                                             | 25                | `scroll_step: 50`                |
| `time_per_frame`      | Display time of each frame, in milliseconds                                              | 100               | `time_per_frame: 200`            |
| `start_delay`         | Extra time to wait before the capture once the page is loaded, in milliseconds           | 0                 | `start_delay: 100`               |
| `no_scroll`           | Capture the page at start_y without scrolling                                            | false             | `no_scroll: true`                |
| `time_between_frames` | Time between two captures if no_scroll is true, in milliseconds                          | 100               | `time_between_frames: 200`       |
| `number_of_frames`    | Number of frames to capture if no_scroll is true                                         | 20                | `number_of_frames: 50`           |
| `resizing_filter`     | Pillow filter used to resize frames: NEAREST, BOX, BILINEAR, HAMMING, BICUBIC or LANCZOS | LANCZOS           | `resizing_filter: "BICUBIC"`     |

## Outputs

| Name   | Description                                          |
| ------ | ---------------------------------------------------- |
| `path` | Path of the generated file, relative to the workspace |

## Examples

Increase or decrease `scroll_step` and `time_per_frame` to modify file rendering and filesize.

#### `scroll_step: 15` `time_per_frame: 80`
![](/docs/images/ss_15_tps_80.gif)
#### `scroll_step: 25` `time_per_frame: 100`
![](/docs/images/ss_25_tps_100.gif)
#### `scroll_step: 50` `time_per_frame: 50`
![](/docs/images/ss_50_tps_50.gif)
#### `scroll_step: 50` `time_per_frame: 100`
![](/docs/images/ss_50_tps_100.gif)
#### `scroll_step: 50` `time_per_frame: 200`
![](/docs/images/ss_50_tps_200.gif)

You can also capture pages without scrolling

#### `no_scroll: true` `time_per_frame: 100` `time_between_frames: 100` `number_of_frames: 50`
![](/docs/images/animated_no_scroll.gif)

## WebP

WebP files are lossless, so colors are better than with GIF, but they take longer to generate.

## Migrating from v2

- The action no longer uses Docker: a job running in a container needs Python and Chrome in its image.
- Pages are rendered with Chrome instead of Firefox.
- `no_scoll` is now spelled `no_scroll`, and works.
- Scrolling stops as soon as the bottom of the page is visible. The last frame is then shown for one second.
- `final_height` follows the viewport aspect ratio unless you set it.
- `save_path` is created if it does not exist.

## Contributing

Feel free to contribute!
To suggest a new feature, report a bug or offer your help, simply open a new [issue](https://github.com/PabloLec/website-to-gif/issues).
