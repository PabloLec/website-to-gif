#!/bin/bash
set -o errexit -o pipefail -o nounset

# Pinned geckodriver release, verified by checksum.
GECKODRIVER_VERSION="v0.37.1"
GECKODRIVER_SHA256="e815130ea95983e162ae91843b48d3a3ce991735635fce83a647afde21e09f7e"
ARCHIVE="geckodriver-${GECKODRIVER_VERSION}-linux64.tar.gz"

curl -fsSL -o "${ARCHIVE}" "https://github.com/mozilla/geckodriver/releases/download/${GECKODRIVER_VERSION}/${ARCHIVE}"
echo "${GECKODRIVER_SHA256}  ${ARCHIVE}" | sha256sum -c -
tar -xzf "${ARCHIVE}"
rm "${ARCHIVE}"
chmod +x geckodriver
