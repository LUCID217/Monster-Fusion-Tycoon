# 074: Brief 053: Explain coins, essence and relics to players

Branch: `chore/after-046`, not pushed. Production deploys this run: **0**.
Save schema: still **10** (no bump, no migration). No `CONFIG` balance value changed.
Screenshots (390px wide): `_reports/2026-12-07-074-economy-tutorial/`.

## Done
- **How each currency is earned and spent today** (step 1, from the code):
  - **Coins earned:** starting purse `CONFIG.economy.startingCoins` (`js/state.js:14`); Collect moves the revenue pool into coins (`js/economy.js:324`, the pool fills in `economyTick`, `js/economy.js:314`; the Auto-Collector does it every tick, `js/economy.js:317`); selling a creature (`js/economy.js:178`); a daily objective (`js/objectives.js:64`); a paid Ring win (`js/sparring.js:70`); selling essence in the Shop (`js/shop.js:80`); Cinder's farewell gift (`js/state.js:127-131`).
  - **Coins spent:** eggs (`js/shop.js:47`); fusions (`js/fusion.js:268`, cost from `fusionCost()` `js/fusion.js:36-43`); building, upgrading, re-bioming and decorating habitats (`js/economy.js:63`, `:77`, `:91`, `:99`); upkeep, drained every tick (`js/economy.js:315`); buying essence (`js/shop.js:85`); the Auto-Collector staff hire (`js/shop.js:147`).
  - **Essence earned:** starting `CONFIG.economy.startingEssence` (`js/state.js:15`); +1 per manual Collect (`js/economy.js:326`); +5 per new species, from fusions and eggs alike (`js/fusion.js:327`); a daily objective (`js/objectives.js:63`); a paid Ring win (`js/sparring.js:71`); buying essence (`js/shop.js:86`); breaking a relic (`js/shop.js:93`).
  - **Essence spent:** every fusion (`js/fusion.js:42`, `:268`); selling it for coins (`js/shop.js:79`); forging a relic (`js/shop.js:98`).
  - **Relics earned:** each claimed milestone step (`js/objectives.js:102`); forging from essence (`js/shop.js:99`).
  - **Relics spent:** the Radiant egg after 15 fusions (`js/shop.js:66`); the Groundskeeper and Fusion Ritualist staff (`js/shop.js:147`, costs `js/shop.js:123`, `:130`); breaking one into essence (`js/shop.js:92`).
- **Help: "💰 How money works"** (`js/ui_help.js`, `MONEY` and `moneyCardsHtml()`): a section after "Earning coins" with one card per currency (its art icon, Get it, Spend it on, a 💡 tip). Every number is read from `CONFIG` when the card is drawn. The old "🏺 Relics & sharing" section is now "📤 Sharing" (its relic line moved into the relic card). `showHelp({ money })` opens the guide at that currency's card, highlighted.
- **Cinder's one-time hints** (`js/ui_money.js`, new): each tick (`js/main.js`) it notes any currency that went up. The first time a keeper gains a currency that hasn't been explained, a small Cinder card appears in the toast area: one line on what it's for, **Got it** and **More** (opens Help at that card). One at a time (coins, then essence, then relics). It never shows while a Cinder tour (main or Ring) is on screen, before the main tour is done, or while an egg is hatching. It's marked seen the moment it shows, so a reload never repeats it. It disappears after `CONFIG.ui.moneyHintMs` (15 s, a new UI timing knob, not balance) if not tapped.
  - **Coins:** Cinder's main tour explains coins, so finishing the tour (not skipping it) marks coins explained (`finish()` in `js/ui_tutorial.js`). A keeper who skips gets the coin hint on the farewell gift. Cinder's tour steps are unchanged.
  - **Essence:** most keepers get it on their first Collect (+1) or first new species. **Relics:** on the first milestone claim.
- **Seen-flags with no schema bump** (step 4): `moneyHints: { coins, essence, relics }` in `freshState()` (`js/state.js`), backfilled on load by `adoptSave()`'s existing missing-field fill. One extra line in `adoptSave()` (`js/save.js`): a save that has no `moneyHints` yet counts coins as explained if its tour was already done. Older saves get the essence and relic hints once, like a new keeper. A PR #21 page loading a save with the new field keeps it (top-level keys are kept).
- **Tests** (3 new, through the page): Help shows all three cards and each number in them is the `CONFIG` value (and no other number appears); each hint shows once, never during the main tour, coins before essence, More opens the essence card, relics on the first milestone claim, nothing again after a reload even when every currency goes up; finishing the tour marks only coins; an older save gets coins = its tour state and stays schema 10. `openPage()` marks the hints seen by default (`keepMoneyHints` to drive them), like the Ring tour.
- **Screenshots:** `hint-coins.png`, `hint-essence.png`, `hint-relics.png`, `help-money-essence.png` (More from the essence hint), `help-money-1.png`, `help-money-2.png`.
- Bundle rebuilt; brief 053 marked done; `NOTES.md` and the milestone line updated.

## Blocked
Nothing.

## Needs Eugene
- **E1 Look at the screenshots and the wording.** Card and hint text is mine; change any line you like (wording only, no code agent needed beyond a text edit).
- **E2 Old saves see the essence and relic hints once.** I chose this so existing keepers also learn what they're for. If you'd rather old saves never see them, a one-line change marks all three seen for saves without `moneyHints`.
- **E3 Hint placement.** It sits in the toast area above the tab bar and can stack with other toasts (see `hint-essence.png`, under the skip toast). Fine on a phone in my view; say if you want it to wait until other toasts clear.

## Playbook
- When editing files from Python on Windows, write with `newline='\n'` (or `open(..., 'w', newline='')`): text mode writes CRLF, the repo's `.gitattributes` normalises to LF on commit, and a bundle built from the CRLF working copy then gets a different build id from a fresh build of the committed sources. I caught it before committing and converted the files back.

## Check
`NODE_PATH=<global node_modules> bash tools/check.sh`: **CHECK: OK, All green (115 tests)**, bundle rebuilt and committed with the change.
