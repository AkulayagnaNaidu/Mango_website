#!/usr/bin/env node
/**
 * Stop any process listening on the given port (default 3001).
 * Used before `npm start` so admin always runs on the expected port.
 */
const { execSync } = require("child_process");

const port = process.argv[2] || "3001";

try {
  const out = execSync(`lsof -ti :${port}`, { encoding: "utf8" }).trim();
  if (!out) process.exit(0);

  const pids = out.split("\n").filter(Boolean);
  for (const pid of pids) {
    try {
      process.kill(Number(pid), "SIGTERM");
      console.log(`Stopped process ${pid} on port ${port}`);
    } catch (err) {
      console.warn(`Could not stop PID ${pid}:`, err.message);
    }
  }
} catch {
  // Nothing listening — port is free
}
