// Tiny static server for the brief 034 Part D measurements: node serve.cjs <root> <port>
const http = require('http'), fs = require('fs'), path = require('path');
const [root, port] = process.argv.slice(2);
const base = path.resolve(root);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
http.createServer((req, res) => {
  const p = path.join(base, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(base) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}).listen(Number(port), '127.0.0.1', () => console.log('serving', base, port));
