"""Capture a web page with headless Chrome and save it as an animated GIF or WebP."""

import os
import sys
import time
from base64 import b64decode
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path

from PIL import Image
from selenium import webdriver
from selenium.common.exceptions import WebDriverException

# How long the last frame stays visible once the bottom of the page is reached.
END_PAUSE_MS = 1000

# Number of frames used to build the palette shared by all GIF frames.
PALETTE_SAMPLES = 16

# Resolves once fonts are loaded and no resource was fetched for 500 ms, or after 5 s.
WAIT_UNTIL_SETTLED = """
const done = arguments[0];
const start = performance.now();
let count = -1, lastChange = start;
document.fonts.ready.then(function check() {
  const now = performance.now();
  const current = performance.getEntriesByType("resource").length;
  if (current !== count) { count = current; lastChange = now; }
  if (now - lastChange >= 500 || now - start >= 5000) done();
  else setTimeout(check, 50);
});
"""


class InputError(ValueError):
    """Invalid action input."""


def read_input(name: str) -> str:
    return os.environ.get(f"INPUT_{name.upper()}", "").strip()


def read_int(name: str, minimum: int = 0) -> int:
    value = read_input(name)
    try:
        number = int(value)
    except ValueError:
        raise InputError(f"{name} must be an integer, got {value!r}") from None
    if number < minimum:
        raise InputError(f"{name} must be at least {minimum}, got {number}")
    return number


def read_choice(name: str, choices: list[str]) -> str:
    value = read_input(name).upper()
    if value not in choices:
        raise InputError(f"{name} must be one of {', '.join(choices)}, got {value!r}")
    return value


@dataclass(frozen=True)
class Config:
    url: str
    output: Path
    file_format: str
    window: tuple[int, int]
    final: tuple[int, int]
    start_y: int
    stop_y: int
    scroll_step: int
    time_per_frame: int
    start_delay: int
    no_scroll: bool
    time_between_frames: int
    number_of_frames: int
    resizing_filter: Image.Resampling

    @classmethod
    def from_env(cls) -> "Config":
        url = read_input("url")
        if not url:
            raise InputError("url is required")

        file_format = read_choice("file_format", ["GIF", "WEBP"])
        workspace = Path(os.environ["GITHUB_WORKSPACE"])
        folder = workspace / read_input("save_path").lstrip("/")
        file_name = read_input("file_name")
        if not file_name:
            raise InputError("file_name must not be empty")

        window = (read_int("window_width", 1), read_int("window_height", 1))
        final_width = read_int("final_width", 1)
        if read_input("final_height"):
            final_height = read_int("final_height", 1)
        else:
            final_height = max(1, round(final_width * window[1] / window[0]))

        filters = [item.name for item in Image.Resampling]
        return cls(
            url=url,
            output=folder / f"{file_name}.{file_format.lower()}",
            file_format=file_format,
            window=window,
            final=(final_width, final_height),
            start_y=read_int("start_y"),
            stop_y=read_int("stop_y"),
            scroll_step=read_int("scroll_step", 1),
            time_per_frame=read_int("time_per_frame", 1),
            start_delay=read_int("start_delay"),
            no_scroll=read_choice("no_scroll", ["TRUE", "FALSE"]) == "TRUE",
            time_between_frames=read_int("time_between_frames"),
            number_of_frames=read_int("number_of_frames", 1),
            resizing_filter=Image.Resampling[read_choice("resizing_filter", filters)],
        )


def start_browser(config: Config) -> webdriver.Chrome:
    options = webdriver.ChromeOptions()
    options.add_argument("--headless=new")
    options.add_argument("--hide-scrollbars")
    if os.geteuid() == 0:
        # Chrome refuses to run sandboxed as root, e.g. in a container job.
        options.add_argument("--no-sandbox")
    driver = webdriver.Chrome(options=options)
    # Sets the exact viewport size, whatever the size of the browser window.
    driver.execute_cdp_cmd(
        "Emulation.setDeviceMetricsOverride",
        {
            "width": config.window[0],
            "height": config.window[1],
            "deviceScaleFactor": 1,
            "mobile": False,
        },
    )
    return driver


def open_page(driver: webdriver.Chrome, config: Config) -> None:
    driver.get(config.url)
    driver.execute_async_script(WAIT_UNTIL_SETTLED)
    time.sleep(config.start_delay / 1000)


def scroll_to(driver: webdriver.Chrome, y: int) -> None:
    # "instant" overrides pages that enable smooth scrolling in CSS.
    driver.execute_script(
        "window.scrollTo({top: arguments[0], behavior: 'instant'})", y
    )


class Recorder:
    """Take screenshots, and resize them in threads while the browser moves on."""

    def __init__(self, driver: webdriver.Chrome, config: Config) -> None:
        self.driver = driver
        self.config = config
        self.executor = ThreadPoolExecutor(max_workers=2)
        self.pending: list[Future[Image.Image]] = []

    def take_frame(self) -> None:
        screenshot = self.driver.execute_cdp_cmd(
            "Page.captureScreenshot", {"format": "png", "optimizeForSpeed": True}
        )
        self.pending.append(self.executor.submit(self.process, screenshot["data"]))

    def process(self, data: str) -> Image.Image:
        with Image.open(BytesIO(b64decode(data))) as image:
            return image.convert("RGB").resize(
                self.config.final, self.config.resizing_filter
            )

    def frames(self) -> list[Image.Image]:
        with self.executor:
            return [frame.result() for frame in self.pending]


def scroll_positions(start: int, stop: int, step: int) -> list[int]:
    """Every scroll position from start to stop, both included."""
    return [*range(start, stop, step), max(start, stop)]


def capture_scroll(recorder: Recorder) -> bool:
    """Capture the page while scrolling, and tell if its bottom was reached."""
    driver, config = recorder.driver, recorder.config
    page_height = driver.execute_script("return document.documentElement.scrollHeight")
    bottom = max(0, page_height - config.window[1])
    stop = min(config.stop_y or bottom, bottom)
    for y in scroll_positions(min(config.start_y, bottom), stop, config.scroll_step):
        scroll_to(driver, y)
        recorder.take_frame()
    return stop == bottom


def capture_still(recorder: Recorder) -> None:
    """Capture the page at start_y, at regular intervals."""
    config = recorder.config
    scroll_to(recorder.driver, config.start_y)
    start = time.monotonic()
    for number in range(config.number_of_frames):
        next_frame = start + number * config.time_between_frames / 1000
        time.sleep(max(0, next_frame - time.monotonic()))
        recorder.take_frame()


def share_palette(frames: list[Image.Image]) -> list[Image.Image]:
    """Reduce all frames to a common palette: faster and lighter than one per frame."""
    samples = frames[:: max(1, len(frames) // PALETTE_SAMPLES)]
    width, height = frames[0].size
    sheet = Image.new("RGB", (width, height * len(samples)))
    for index, sample in enumerate(samples):
        sheet.paste(sample, (0, height * index))
    # One color is left free for the transparency used to encode unchanged pixels.
    palette = sheet.quantize(255)
    return [frame.quantize(palette=palette) for frame in frames]


def save(frames: list[Image.Image], durations: list[int], config: Config) -> None:
    options = {}
    if config.file_format == "GIF":
        frames = share_palette(frames)
    else:
        options = {"lossless": True, "method": 2}
    config.output.parent.mkdir(parents=True, exist_ok=True)
    frames[0].save(
        config.output,
        format=config.file_format,
        save_all=True,
        append_images=frames[1:],
        duration=durations,
        loop=0,
        **options,
    )


def main() -> None:
    config = Config.from_env()
    started = time.monotonic()

    driver = start_browser(config)
    try:
        open_page(driver, config)
        recorder = Recorder(driver, config)
        reached_bottom = False
        if config.no_scroll:
            capture_still(recorder)
        else:
            reached_bottom = capture_scroll(recorder)
        frames = recorder.frames()
    finally:
        driver.quit()
    captured = time.monotonic()
    print(f"Captured {len(frames)} frames in {captured - started:.1f} s")

    durations = [config.time_per_frame] * len(frames)
    if reached_bottom:
        durations[-1] = max(END_PAUSE_MS, config.time_per_frame)
    save(frames, durations, config)

    path = config.output.relative_to(os.environ["GITHUB_WORKSPACE"])
    size = config.output.stat().st_size / 1024
    print(f"Saved {path} ({size:.0f} KB) in {time.monotonic() - captured:.1f} s")
    if output_file := os.environ.get("GITHUB_OUTPUT"):
        with open(output_file, "a", encoding="utf-8") as file:
            file.write(f"path={path}\n")


if __name__ == "__main__":
    try:
        main()
    except (InputError, WebDriverException) as error:
        message = str(getattr(error, "msg", None) or error).splitlines()[0]
        sys.exit(f"::error title=website-to-gif::{message}")
