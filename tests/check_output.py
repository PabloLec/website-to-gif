"""Check the format, size and number of frames of a generated file.

Usage: check_output.py FILE FORMAT FRAMES
"""

import sys

from PIL import Image

path, expected_format, expected_frames = sys.argv[1:]

with Image.open(path) as image:
    actual = (image.format, image.size, image.n_frames)

expected = (expected_format.upper(), (640, 360), int(expected_frames))
print(f"{path}: {actual}")
if actual != expected:
    sys.exit(f"Expected {expected}")
