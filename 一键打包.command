#!/bin/zsh -f
# Running this script never creates a tag or publishes to GitHub.
set -eu
cd -- "${0:A:h}"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
export PYTHONDONTWRITEBYTECODE=1
if ! command -v go >/dev/null || ! xcode-select -p >/dev/null 2>&1; then
  print -u2 '本机打包需要 Go 和 Xcode 命令行工具。也可通过 GitHub Actions 网页打包。'
  exit 1
fi
python=python3
if ! "$python" -c 'from PIL import Image; assert hasattr(Image, "Resampling")' 2>/dev/null; then
  python="$PWD/.desktop-cache/python/bin/python3"
  if [[ ! -x "$python" ]]; then
    python3 -m venv "$PWD/.desktop-cache/python"
  fi
  "$python" -m pip --disable-pip-version-check install --only-binary=:all: 'Pillow==11.3.0'
fi
"$python" desktop/release.py "$@"
if [[ -t 1 && $# == 0 && -z "${CI:-}" ]]; then
  /usr/bin/open "$PWD/dist"
fi
