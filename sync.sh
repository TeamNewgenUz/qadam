#!/usr/bin/env bash
# Foydalanish:
#   ./sync.sh pull            — remote'dan yangilikni olish (rebase bilan)
#   ./sync.sh push "xabar"    — hamma o'zgarishni commit qilib push qilish
#   ./sync.sh status          — holat + boshqalar oxirgi commitlari
set -euo pipefail
cd "$(dirname "$0")"

cmd="${1:-status}"

case "$cmd" in
  pull)
    git pull --rebase --autostash origin main
    echo "--- Oxirgi commitlar ---"
    git log --oneline -10
    ;;
  push)
    msg="${2:-yangilanish}"
    git add -A
    if git diff --cached --quiet; then
      echo "Commit qilinadigan o'zgarish yo'q."
    else
      git commit -m "$msg

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
    fi
    git pull --rebase --autostash origin main
    git push origin HEAD:main
    ;;
  status)
    git fetch origin
    git status -sb
    echo "--- Remote'da yangi commitlar ---"
    git log --oneline HEAD..origin/main || true
    echo "--- Oxirgi commitlar ---"
    git log --oneline -10 origin/main
    ;;
  *)
    echo "Noma'lum buyruq: $cmd"; exit 1;;
esac
