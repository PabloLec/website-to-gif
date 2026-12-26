#!/bin/bash
# Install the pinned dependencies in a virtual environment, then run the capture.
set -o errexit -o pipefail -o nounset

venv="${RUNNER_TEMP}/website-to-gif"

if [[ ! -f "${venv}/ready" ]]; then
    echo "::group::Install dependencies"
    python3 -m venv "${venv}"
    "${venv}/bin/pip" install --quiet --disable-pip-version-check --only-binary :all: \
        -r "${GITHUB_ACTION_PATH}/requirements.txt"
    touch "${venv}/ready"
    echo "::endgroup::"
fi

"${venv}/bin/python" "${GITHUB_ACTION_PATH}/scripts/website_to_gif.py"
