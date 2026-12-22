#!/bin/bash
# Put the committed public/ folder on the gh-pages branch, which GitHub Pages serves.
set -e
cd "$(dirname "$0")/.."
git fetch -q origin gh-pages 2>/dev/null && parent=(-p FETCH_HEAD) || parent=()
commit=$(git commit-tree "$(git rev-parse HEAD:public)" "${parent[@]}" -m "Publish site")
git push -q origin "${commit}:refs/heads/gh-pages"
