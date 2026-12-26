// Prove the browser draws on the NVIDIA card. Opens the filming browser each way we know, reads the renderer it
// really got and what it runs on the card, and names the first way that passes. Exit 0 and a JSON line, or exit 42.
//   CLIP_PROFILE=calm-hd CLIP_GPU=headless node prove-gpu.mjs <out.json> <icd json> [<icd json> ...]
// CLIP_GPU=software: rehearsal, reports the CPU renderer and passes (the result says so).
import { createRequire } from "node:module";
import fs from "node:fs";
import { launchOpts, gpuReport, notNvidia, LINUX_GPU_WAYS } from "./gpu.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [out, ...icds] = process.argv.slice(2), soft = process.env.CLIP_GPU === "software";
const tries = soft ? [["software", ""]] : [...icds.map(i => ["vulkan", i]), ["gl-egl", icds[0] || ""]];
const log = [];
let pick = null;
for (const [way, icd] of tries) {
  let b;
  try {
    if (!soft && !LINUX_GPU_WAYS[way]) throw new Error("unknown way " + way);
    const env = { ...process.env, ...(icd ? { VK_ICD_FILENAMES: icd, VK_DRIVER_FILES: icd } : {}) };
    b = await chromium.launch({ ...launchOpts(["--force-device-scale-factor=3"], soft ? undefined : way), env, timeout: 40000 });
    const g = await Promise.race([gpuReport(b), new Promise((_, r) => setTimeout(() => r(new Error("no answer in 40 s")), 40000))]);
    const why = notNvidia(g);
    log.push({ way, icd, renderer: g.renderer, processRenderer: g.processRenderer, driver: g.driver, browser: g.browser, features: g.features, stop: why });
    if (!why) pick = { way, icd, ...g };
  } catch (e) { log.push({ way, icd, stop: String(e.message || e).split("\n")[0].slice(0, 300) }); }
  finally { if (b) await b.close().catch(() => {}); }
  if (pick) break;
}
fs.writeFileSync(out, JSON.stringify({ ok: !!pick, software: soft, pick, tries: log }, null, 1));
for (const t of log) console.log(`${t.way} ${t.icd || ""}: ${t.stop ? "NO, " + t.stop : "YES, " + t.renderer}`);
process.exit(pick ? 0 : 42);
