/* Plugin supervisor: registry'deki her backend'i child process olarak
   yönetir (lazy start / health check / log ring buffer). */

const { spawn } = require("child_process");
const http = require("http");
const path = require("path");

const LOG_RING_SIZE = 500;
const EVENT_RING_SIZE = 100;

class PluginSupervisor {
  constructor(registry) {
    this.registry = registry;
    // pluginId -> { child, status, logs[], startedAt, restarts }
    this.processes = new Map();
    // Tüm pluginler için ortak olay geçmişi (landing timeline'ı)
    this.events = [];
  }

  /* Olay kaydı: landing'deki durum geçmişi timeline'ını besler */
  recordEvent(pluginId, type, detail) {
    this.events.unshift({ ts: new Date().toISOString(), pluginId, type, detail: detail || "" });
    if (this.events.length > EVENT_RING_SIZE) this.events.pop();
  }

  eventsFor(id) {
    return this.events.filter((e) => e.pluginId === id);
  }

  get(id) {
    return this.processes.get(id) || null;
  }

  status(id) {
    const proc = this.get(id);
    if (proc) return proc.status;
    return "stopped";
  }

  logs(id) {
    const proc = this.get(id);
    return proc ? proc.logs : [];
  }

  /* Backend'i başlatır (zaten çalışıyorsa no-op). Health check'i
     beklemek isteyenler için health() promise'i döner. */
  async start(id) {
    const plugin = this.registry.get(id);
    if (!plugin) throw new Error(`Unknown plugin: ${id}`);
    if (!plugin.backend || !plugin.backend.enabled) return;

    const existing = this.processes.get(id);
    if (existing && existing.status === "running" && existing.child && !existing.child.killed) {
      return;
    }

    const proc = existing || {
      child: null,
      status: "stopped",
      logs: [],
      startedAt: null,
      restarts: 0,
    };
    this.processes.set(id, proc);

    const { command, args = [], port, env = {} } = plugin.backend;
    const cwd = plugin.backend.cwd
      ? path.resolve(plugin.backend.cwd)
      : path.resolve(plugin.root);

    proc.logs = []; // her start temiz başlasın
    proc.status = "starting";
    proc.startedAt = new Date().toISOString();

    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, ...env, PORT: String(port) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    proc.child = child;

    const pushLog = (stream, level) => {
      let buf = "";
      stream.setEncoding("utf8");
      stream.on("data", (chunk) => {
        buf += chunk;
        let idx;
        while ((idx = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, idx);
          buf = buf.slice(idx + 1);
          proc.logs.push({ ts: new Date().toISOString(), level, line });
          if (proc.logs.length > LOG_RING_SIZE) proc.logs.shift();
        }
      });
    };
    pushLog(child.stdout, "out");
    pushLog(child.stderr, "err");

    child.on("exit", (code) => {
      proc.status = "exited";
      proc.exitCode = code;
      proc.logs.push({
        ts: new Date().toISOString(),
        level: "err",
        line: `process exited with code ${code}`,
      });
      if (proc.logs.length > LOG_RING_SIZE) proc.logs.shift();
      this.recordEvent(id, code === 0 ? "stopped" : "crashed", `exit code ${code}`);
    });

    try {
      await this.waitForHealth(id, 15000);
      proc.status = "running";
      proc.restarts = (proc.restarts || 0) + 1;
      this.recordEvent(id, "started", `:${port} hazır (${proc.restarts}. başlatma)`);
      console.log(`[supervisor] ${id} backend ready on :${port}`);
    } catch (e) {
      proc.status = child.killed ? "exited" : "unhealthy";
      this.recordEvent(id, "failed", `health check: ${e.message}`);
      throw e;
    }
  }

  /* Port'a HTTP health probe: 200 dönerse ready sayar. */
  waitForHealth(id, timeoutMs) {
    const plugin = this.registry.get(id);
    const port = plugin.backend.port;
    const deadline = Date.now() + timeoutMs;

    return new Promise((resolve, reject) => {
      const attempt = () => {
        const req = http.get(
          { host: "127.0.0.1", port, path: "/", timeout: 1500 },
          (res) => {
            if (res.statusCode && res.statusCode < 500) return resolve();
            retry();
          }
        );
        req.on("timeout", () => {
          req.destroy();
          retry();
        });
        req.on("error", retry);

        function retry() {
          if (Date.now() > deadline) {
            return reject(new Error(`health check timeout for ${id} on :${port}`));
          }
          setTimeout(attempt, 500);
        }
      };
      attempt();
    });
  }

  stop(id) {
    const proc = this.get(id);
    if (proc && proc.child && !proc.child.killed) {
      proc.child.kill("SIGTERM");
      this.recordEvent(id, "stopped", "SIGTERM (supervisor.stop)");
    }
    this.processes.delete(id);
  }

  stopAll() {
    for (const id of Object.keys(this.registry.all())) this.stop(id);
  }
}

module.exports = { PluginSupervisor };
