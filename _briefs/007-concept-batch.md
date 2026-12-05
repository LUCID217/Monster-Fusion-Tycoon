# 007: Concept batch on the approved styles

**Status:** done (2026-12-02, report 007)

**Goal:** record Eugene's 2026-12-02 approvals (v1.2-G approved for Wyrm concept art only, v1 stays approved for Beast/Avian/Crawler/Construct, v1.1 stays a candidate) and run a 250-image concept batch on the frozen settings.

**Spec:** Beast, Avian, Crawler and Construct on v1, Wyrm on v1.2-G. Elements Ember, Stone, Frost, Tide and Grove. 10 fixed, recorded seeds per element × type. Sprite mode (single figure, transparent PNG). Output to `Claude outputs/mft-concepts-2026-12-02/<element>/<type>/`, one comparison sheet per element (5 types × 10 seeds, with seed labels), one overview sheet (seed 1 of every element × type) and a manifest.json that can regenerate every image exactly. Skip and log failures, resume after an interruption, and write a summary (counts, failures, runtime).

**Done when:** 250 images (or every failure logged), the 6 sheets, the manifests and the summary exist; NOTES updated and committed.

**Out of scope:** any change to prompts, negatives, weights, references or workflow; game code; `dist/`.
