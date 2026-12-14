/* E2E: hub üzerinden oda yarat → WS bağlan → sync mesajı al */
const { createRequire } = require("module");
const path = require("path");
// ws modülünü plugin'in node_modules'undan çöz (test bağımlılığı taşımamak için)
const require2 = createRequire(path.resolve(__dirname, "../plugins/retro-board/server.js"));
const WebSocket = require2("ws");

const ROOM = process.argv[2];
const ws = new WebSocket(`ws://localhost:4100/apps/retro-board/ws?room=${ROOM}`);
ws.on("open", () => {
  console.log("1. WS baglandi, oda:", ROOM);
  ws.send(JSON.stringify({ type: "join", name: "hub-e2e" }));
});
ws.on("message", (m) => {
  const msg = JSON.parse(m.toString());
  if (msg.type === "sync") {
    console.log("2. sync → title:", msg.title, "| kolon:", msg.columns.map((c) => c.label).join(", "));
  } else if (msg.type === "you") {
    console.log("3. join onay → katilimci:", msg.participant.name);
    process.exit(0);
  }
});
ws.on("error", (e) => {
  console.log("WS hata:", e.message);
  process.exit(1);
});
setTimeout(() => {
  console.log("timeout");
  process.exit(1);
}, 5000);
