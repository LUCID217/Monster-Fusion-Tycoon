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
OUT=$(bash tools/check.sh 2>&1)
if [ $? -ne 0 ]; then
	echo "The build check failed. Fix it before finishing, or if you can't, write the blocker in NOTES.md." >&2
	echo "$OUT" | tail -40 >&2
	exit 2
fi
exit 0
