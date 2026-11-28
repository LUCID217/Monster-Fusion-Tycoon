# 0007: Shared creatures are view-only

**Date:** 2026-11-28 · **Status:** Accepted (Eugene's choice)

**Decision:** A share string or `#c=` link opens a viewer only. It never adds a creature, pays a discovery bounty, or counts toward the dex, dailies or milestones. `adoptCost` / `adoptCreature` were removed.

**Why:** share strings are public data with a public checksum, so anyone could forge a maxed mythic or clone their best creature (review 001, N5). Counting imports toward the dex would reopen a relic farm.

**Don't:** add adopting back without a server-side signature, or let an import change `S`.
