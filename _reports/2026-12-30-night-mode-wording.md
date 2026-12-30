# Night mode wording (30 Dec 2026)

1. **Done:** the line under Night mode in the settings menu reads "Nigh-nighs, little monsters" by day and "Wakey wakey, little monsters" by night (it was "Put the monsters down for the night" and "Shh, the little ones are sleeping"). The settings menu grows a little so the line stays on one row (phones under 351 px wide fold it). The words live in `MODE_LINES` (`js/mode.js`). New test `night mode wording`. dist rebuilt; dist-moved unchanged. No save, odds, price or gameplay change.
2. **Blocked:** the browser half of `tools/check.sh`. This cloud session can't have a browser, so only the 22 tests that need none ran (all pass), with the build, the release guard, the browser floor and the page budget (1,009 KiB of 1,024). The other 320 tests, the new one included, have not run on this commit.
3. **Needs Eugene:** the merge (one production deploy, 15 credits).
4. **Playbook:** none.
