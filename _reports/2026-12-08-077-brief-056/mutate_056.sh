#!/usr/bin/env bash
# Brief 056: undo each fix in turn and show the new tests fail. Run from the repo root; restores every file after each run.
set -u
export NODE_PATH="${NODE_PATH:-$APPDATA/npm/node_modules}"
GREP='brief 056|brief 053: Help'
run() { # name file sed-expression
  cp "$2" "$2.mutbak"
  sed -i "$3" "$2"
  if cmp -s "$2" "$2.mutbak"; then echo "== $1: MUTATION DID NOT APPLY"; mv "$2.mutbak" "$2"; return; fi
  echo "== $1"
  TEST_GREP="$GREP" node tests/run.mjs 2>&1 | grep -E '^(✓|✗)|All green|failed' | sed 's/^/   /'
  mv "$2.mutbak" "$2"
}
run "M1 saveGame does not check the stored version" js/save.js 's#^  if (lockIfNewerStored(saveKey())) return false;$#  // M1#'
run "M2 wipeSave does not check the stored version" js/save.js 's#^  if (HAS_STORAGE \&\& !saveLock \&\& lockIfNewerStored(saveKey())) return false;$#  // M2#'
run "M3 a backup write does not check" js/save.js 's#^  if (lockIfNewerStored(key)) return null;.*#  // M3#'
run "M4 the migrated save write does not check" js/save.js 's#^  if (saveLock || lockIfNewerStored(key)) return false;.*#  // M4#'
run "M5 a same-version save counts as newer" js/save.js 's#v <= CONFIG.save.schemaVersion) return false;#v < CONFIG.save.schemaVersion) return false;#'
run "M6 Start over carries on when wipeSave refused" js/main.js 's#^      if (!wipeSave()) return;.*#      wipeSave();#'
run "M7 no saving-off message mid-session" js/main.js 's#^onSavingSwitchedOff(showSavingOff);#// M7#'
run "M8 Help says 'from' again" js/ui_help.js 's#fusions (\${fmt(CONFIG.fusion.baseCostCoins)} for two tier-1 monsters, less with 🌱 Fertile parents)#fusions (from ${fmt(CONFIG.fusion.baseCostCoins)})#'
run "M9 egg line without the mercy eggs" js/ui_help.js 's#, free while you own fewer than \${CONFIG.shop.mercyMinCreatures} monsters##'
