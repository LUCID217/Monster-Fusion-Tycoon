#!/usr/bin/env bash
# Claude Code "Stop" hook: runs the full check before an agent is allowed to finish.
# Exit 2 = block finishing and send the failure back to the agent so it fixes it.
# If the agent was already sent back once (stop_hook_active), let it stop so it can
# log the blocker in NOTES.md instead of looping forever (matches the "fails twice, stop" rule).
INPUT=$(cat)
if echo "$INPUT" | grep -q '"stop_hook_active"[[:space:]]*:[[:space:]]*true'; then
	exit 0
fi
cd "$(dirname "$0")/.." || exit 0
# Brief 051 (review 070 E3): an outer time limit as well as check.sh's own, so the hook always returns.
# Brief 072 (report 093 F7): 840 s sits between check.sh's 780 s and the Stop hook's 900 s (.claude/settings.json),
# so check.sh's "a test hung" message is the one that fires.
if command -v timeout >/dev/null 2>&1; then
	OUT=$(timeout --kill-after=30 840 bash tools/check.sh 2>&1)
else
	OUT=$(bash tools/check.sh 2>&1)
fi
CODE=$?
if [ $CODE -eq 124 ] || [ $CODE -eq 137 ]; then
	echo "The build check hit its time limit (a test or the build hung). Find the hang, or write the blocker in NOTES.md." >&2
	echo "$OUT" | tail -40 >&2
	exit 2
fi
if [ $CODE -ne 0 ]; then
	echo "The build check failed. Fix it before finishing, or if you can't, write the blocker in NOTES.md." >&2
	echo "$OUT" | tail -40 >&2
	exit 2
fi
exit 0
