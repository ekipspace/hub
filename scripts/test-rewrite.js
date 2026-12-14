/* proxyHTML rewrite mantığını izole test eder */
const http = require("http");

const req = http.request(
  { host: "127.0.0.1", port: 4102, path: "/", method: "GET", headers: { host: "x" } },
  (backendRes) => {
    const ctype = (backendRes.headers["content-type"] || "").toLowerCase();
    const chunks = [];
    backendRes.on("data", (c) => chunks.push(c));
    backendRes.on("end", () => {
      console.log("ctype:", ctype);
      const html = Buffer.concat(chunks).toString("utf8");
      const prefix = "/apps/bruno-syncer";
      const rewritten = html
        .replace(/(['"`])\/api\//g, `$1${prefix}/api/`)
        .replace(/(href|src)=("|')\/(?!\/)/g, `$1=$2${prefix}/`);
      console.log("rewrite sonrası prefix var mı:", rewritten.includes("/apps/bruno-syncer/api"));
      console.log(rewritten.match(/fetch\([^)]{0,40}/g)?.slice(0, 2));
    });
  }
);
req.end();
