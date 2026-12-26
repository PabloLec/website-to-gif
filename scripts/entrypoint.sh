#!/bin/bash
set -o errexit -o pipefail -o nounset

OUTPUT_FILE="${INPUT_FILE_NAME}.${INPUT_FILE_FORMAT,,}"

echo "_________ START CAPTURE _________"

# Firefox refuses to start if HOME is not owned by the current user.
if ! HOME=/root python3 /app/make_gif.py; then
    echo "_________ CAPTURE FAILED _________"
    cat /app/geckodriver.log || true
    exit 1
fi

echo "_________ FILE CREATED _________"

echo " - Saving file to ${INPUT_SAVE_PATH} as ${OUTPUT_FILE}"

cp "/app/${OUTPUT_FILE}" "/github/workspace${INPUT_SAVE_PATH}"
