# Migrating from v2 to v3

Version 3 is a complete rewrite: faster, sharper, and with simpler options.

**Before**

```yaml
- uses: PabloLec/website-to-gif@2.1.5
  with:
    url: https://example.com
    save_path: /docs/
    file_name: demo
    file_format: GIF
    window_width: 1280
    window_height: 720
    final_width: 800
    final_height: 450
```

**After**

```yaml
- uses: PabloLec/website-to-gif@3.0.0
  with:
    url: https://example.com
    output: docs/demo.gif
```

## Options

| v2                                        | v3                                              |
| ----------------------------------------- | ----------------------------------------------- |
| `save_path`, `file_name`, `file_format`   | `output`                                        |
| `window_width`, `window_height`           | `viewport`, such as `1920x1080`                 |
| `final_width`, `final_height`             | `width`, the height follows                     |
| `scroll_step`, `time_per_frame`           | `scroll_speed` and `fps`                        |
| `start_y`, `stop_y`                       | `start`, `stop`                                 |
| `start_delay`, in milliseconds            | `delay`, in seconds                             |
| `no_scoll`, which never worked            | `scroll: false`                                 |
| `number_of_frames`, `time_between_frames` | `duration` and `fps`                            |
| `resizing_filter`                         | Removed, pages are rendered at their final size |

## Other changes

- The default window is `1280x720` instead of `1920x1080`, and the default file is `800` pixels wide instead of `640`.
- Pages are rendered with Chrome instead of Firefox.
- Docker is no longer needed. A job running in a container needs Chrome or Chromium in its image.
- A page that cannot be loaded, or that answers with an error such as a 404, now makes the job fail.

Your step that commits the file still works. You can also replace it with the new `branch` option, which keeps your repository small.
