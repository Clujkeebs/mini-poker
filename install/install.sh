#!/bin/sh
# Mini Poker installer for macOS & Linux. No admin password needed.
#   curl -fsSL https://mini-poker.up.railway.app/install | sh
# Installs into ~/.mini-poker (Node.js too, if you don't have it) and adds the
# commands `mini poker`, `minipoker` and `mini-poker`.
set -e
export npm_config_update_notifier=false npm_config_fund=false

ROOT="$HOME/.mini-poker"
APP="$ROOT/app"
BIN="$ROOT/bin"
NODE_VERSION="v22.12.0"
PKG="${MINI_POKER_PKG:-https://mini-poker.up.railway.app/mini-poker.tgz}"
GOLD="$(printf '\033[1;33m')"; DIM="$(printf '\033[2m')"; GREEN="$(printf '\033[32m')"; RED="$(printf '\033[31m')"; RESET="$(printf '\033[0m')"

say() { printf '%s\n' "$*"; }
fail() { say "${RED}✗ $*${RESET}"; exit 1; }

say ""
say "${GOLD}  ♠ ♥  MINI POKER  ♦ ♣${RESET}"
say "${DIM}  Installing Texas Hold'em & Blackjack for your terminal…${RESET}"
say ""

mkdir -p "$ROOT" "$APP" "$BIN"

# ── Node.js: use the system one if it's new enough, otherwise a private copy ──
NODE=""
if command -v node >/dev/null 2>&1; then
  MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
  if [ "$MAJOR" -ge 18 ] 2>/dev/null; then NODE="$(command -v node)"; fi
fi
if [ -z "$NODE" ] && [ -x "$ROOT/node/bin/node" ]; then NODE="$ROOT/node/bin/node"; fi
if [ -z "$NODE" ]; then
  case "$(uname -s)" in
    Darwin) OS=darwin ;;
    Linux) OS=linux ;;
    *) fail "Unsupported system $(uname -s). On Windows use PowerShell: irm https://mini-poker.up.railway.app/install.ps1 | iex" ;;
  esac
  case "$(uname -m)" in
    arm64|aarch64) ARCH=arm64 ;;
    x86_64|amd64) ARCH=x64 ;;
    *) fail "Unsupported CPU $(uname -m)" ;;
  esac
  say "  • Downloading Node.js ${NODE_VERSION} (one time only)…"
  TMP="$(mktemp -d)"
  URL="https://nodejs.org/dist/${NODE_VERSION}/node-${NODE_VERSION}-${OS}-${ARCH}.tar.gz"
  curl -fsSL "$URL" -o "$TMP/node.tar.gz" || fail "Couldn't download Node.js. Check your internet connection."
  rm -rf "$ROOT/node"
  mkdir -p "$ROOT/node"
  tar -xzf "$TMP/node.tar.gz" -C "$ROOT/node" --strip-components=1
  rm -rf "$TMP"
  NODE="$ROOT/node/bin/node"
fi
NODE_DIR="$(dirname "$NODE")"
NPM="$NODE_DIR/npm"
[ -x "$NPM" ] || NPM="$(command -v npm || true)"
[ -n "$NPM" ] || fail "npm not found next to Node.js"

# ── the game itself ──
say "  • Installing the game…"
PATH="$NODE_DIR:$PATH" "$NPM" install --prefix "$APP" --no-audit --no-fund --loglevel=error "$PKG" >/dev/null 2>&1 \
  || PATH="$NODE_DIR:$PATH" "$NPM" install --prefix "$APP" --no-audit --no-fund --loglevel=error mini-poker@latest >/dev/null \
  || fail "Couldn't install the game. Check your internet connection and try again."
date +%s > "$ROOT/.last-update"

# ── launcher: checks the server version on each launch and updates when it changes ──
cat > "$BIN/mini-poker" <<EOF
#!/bin/sh
ROOT="\$HOME/.mini-poker"
NODE="$NODE"
[ -x "\$NODE" ] || NODE="\$(command -v node)"
if [ -z "\$NODE" ]; then
  echo "Mini Poker can't find Node.js. Reinstall: curl -fsSL https://mini-poker.up.railway.app/install | sh" >&2
  exit 1
fi
NPM="\$(dirname "\$NODE")/npm"
[ -x "\$NPM" ] || NPM="\$(command -v npm || echo npm)"
PKG="\$ROOT/app/node_modules/mini-poker/package.json"
HAVE=\$("\$NODE" -p "require('\$PKG').version" 2>/dev/null || echo 0)
LATEST=\$(curl -fsS -m 2 https://mini-poker.up.railway.app/version 2>/dev/null | head -c 40 | tr -d '[:space:]')
# only a real version number counts (a captive portal or error page returns HTML)
case "\$LATEST" in
  [0-9]*.[0-9]*.[0-9]*) ;;
  *) LATEST="" ;;
esac
case "\$LATEST" in *[!0-9A-Za-z.+-]*) LATEST="" ;; esac
# after a failed update, wait an hour before trying again instead of stalling every launch
NOW=\$(date +%s)
FAILED=\$(cat "\$ROOT/.update-failed" 2>/dev/null || echo 0)
case "\$FAILED" in ''|*[!0-9]*) FAILED=0 ;; esac
if [ -n "\$LATEST" ] && [ "\$LATEST" != "\$HAVE" ] && [ \$((NOW - FAILED)) -gt 3600 ]; then
  printf '\\n  Updating Mini Poker %s → %s…\\n' "\$HAVE" "\$LATEST"
  if PATH="\$(dirname "\$NODE"):\$PATH" npm_config_update_notifier=false "\$NPM" install --prefix "\$ROOT/app" --no-audit --no-fund --loglevel=error --prefer-online "https://mini-poker.up.railway.app/mini-poker.tgz?v=\$LATEST" >/dev/null 2>&1; then
    rm -f "\$ROOT/.update-failed"; printf '  ✓ Updated!\\n'
  else
    echo "\$NOW" > "\$ROOT/.update-failed"; printf '  (update failed, starting the version you have)\\n'
  fi
fi
exec "\$NODE" "\$ROOT/app/node_modules/mini-poker/bin/mini-poker.js" "\$@"
EOF
chmod +x "$BIN/mini-poker"
ln -sf "$BIN/mini-poker" "$BIN/minipoker"
ln -sf "$BIN/mini-poker" "$BIN/mini"

# ── put ~/.mini-poker/bin on PATH for every new terminal ──
LINE='export PATH="$HOME/.mini-poker/bin:$PATH"'
# bash users with no startup file yet: make the one their terminal actually reads
# (macOS Terminal opens login shells -> .bash_profile; Linux terminals read .bashrc)
if [ "$(basename "${SHELL:-}")" = "bash" ]; then
  if [ "$(uname -s)" = "Darwin" ]; then
    [ -f "$HOME/.bash_profile" ] || [ -f "$HOME/.bash_login" ] || [ -f "$HOME/.profile" ] || : > "$HOME/.bash_profile"
  else
    [ -f "$HOME/.bashrc" ] || : > "$HOME/.bashrc"
  fi
fi
for RC in "$HOME/.zshrc" "$HOME/.bashrc" "$HOME/.bash_profile" "$HOME/.profile"; do
  case "$RC" in
    *.zshrc) [ -n "$ZSH_VERSION" ] || [ "$(basename "${SHELL:-}")" = "zsh" ] || [ -f "$RC" ] || continue ;;
    *) [ -f "$RC" ] || continue ;;
  esac
  grep -qs '.mini-poker/bin' "$RC" || printf '\n# Mini Poker\n%s\n' "$LINE" >> "$RC"
done
# fish shell
if [ -d "$HOME/.config/fish" ]; then
  mkdir -p "$HOME/.config/fish/conf.d"
  echo 'set -gx PATH $HOME/.mini-poker/bin $PATH' > "$HOME/.config/fish/conf.d/mini-poker.fish"
fi

VERSION="$("$NODE" -p "require('$APP/node_modules/mini-poker/package.json').version" 2>/dev/null || echo '?')"
say ""
say "${GREEN}  ✓ Mini Poker ${VERSION} is installed!${RESET}"
say ""
say "  Open a ${GOLD}new${RESET} terminal window and type:"
say ""
say "      ${GOLD}mini poker${RESET}"
say ""
say "${DIM}  (minipoker and mini-poker work too. It updates itself automatically.)${RESET}"
say ""
