const { createProxyServer } = require('http-proxy');
const http = require('http');
const proxy = createProxyServer({ ws: true, target: 'http://127.0.0.1:4101' });
const srv = http.createServer((req, res) => { res.end('ok'); });
srv.on('upgrade', (req, socket, head) => {
  console.log('upgrade alındı, url:', req.url);
  proxy.ws(req, socket, head, {});
});
srv.listen(4599, () => {
  const WebSocket = require('/Users/mustafauzunkaya/Documents/POCs/hub/plugins/retro-board/node_modules/ws');
  const ws = new WebSocket('ws://localhost:4599/ws?room=91857817');
  ws.on('open', () => console.log('HTTP-proxy direct open'));
  ws.on('message', (m) => { console.log('mesaj:', JSON.parse(m.toString()).type); process.exit(0); });
  ws.on('close', (c, r) => { console.log('kapandi:', c, r.toString()); process.exit(1); });
  ws.on('error', (e) => { console.log('hata:', e.message); process.exit(1); });
});
