// The browser switches and the "is this really the NVIDIA card" check, as proved on the Orbit Rush filming hour (27 Dec 2026).
const MODE = process.env.CLIP_GPU || 'headless';
export const LINUX_GPU_WAYS = { vulkan: ['--use-angle=vulkan', '--enable-features=Vulkan', '--disable-vulkan-surface'], 'gl-egl': ['--use-gl=angle', '--use-angle=gl-egl'] };
const BASE = ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--disable-software-rasterizer', '--disable-frame-rate-limit'];
export function launchOpts(extra = [], way = process.env.CLIP_ANGLE || 'vulkan') {
  return { headless: true, args: [...extra, ...(MODE === 'software' ? ['--use-angle=swiftshader', '--disable-frame-rate-limit'] : [...BASE, ...LINUX_GPU_WAYS[way]])] };
}
export function notNvidia(g) {
  if (MODE === 'software') return null;
  const r = String(g.renderer || 'none'); if (/swiftshader|llvmpipe|lavapipe|software/i.test(r) || !/nvidia/i.test(r)) return `browser renderer is not NVIDIA: ${r}`;
  for (const k of ['2d_canvas', 'gpu_compositing', 'rasterization']) if (!/^enabled/.test(g.features?.[k] || '')) return `${k} is not on the card (${g.features?.[k] || 'unknown'}), renderer ${r}`;
  return null;
}
export async function gpuReport(browser) {
  const ctx = await browser.newContext();
  try {
    const p = await ctx.newPage(); await p.goto('about:blank');
    const gl = await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return { renderer: 'no WebGL' }; const x = g.getExtension('WEBGL_debug_renderer_info'); return { renderer: x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER) }; });
    const c = await browser.newBrowserCDPSession(), i = await c.send('SystemInfo.getInfo'); await c.detach().catch(() => {});
    return { ...gl, features: i.gpu.featureStatus || {}, driver: i.gpu.devices?.[0]?.driverVersion || '', browser: browser.version() };
  } finally { await ctx.close(); }
}
