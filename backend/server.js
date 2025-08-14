import "dotenv/config";
import express from "express";
import http from "http";
import si from "systeminformation";
import cron from "node-cron";
import Database from "better-sqlite3";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import cors from "cors";

import * as config from "./data/config.js"

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPath = path.join(__dirname, "data", "metrics.db");

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const PORT = process.env?.PORT || 3000;
const app = express();
app.use(express.json());

const corsOptions = {
  // origin: [ http://localhost:5173" /* Vite */, ... ],
  origin: config.origin,
  methods: ["GET", "POST"],
};
app.use(cors(corsOptions));

const server = http.createServer(app);

const db = new Database(dbPath);
db.exec(`
  CREATE TABLE IF NOT EXISTS server_metrics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp DATETIME NOT NULL,
    cpu_usage REAL NOT NULL,
    mem_usage REAL NOT NULL,
    disk_usage REAL NOT NULL
  );
`);

let sseClients = [];

// Every 10 Minutes
cron.schedule("*/10 * * * *", async () => {
  try {
    const cpu = await si.currentLoad();
    const mem = await si.mem();
    const fsArray = await si.fsSize();
    const fs = fsArray.find((f) => f.mount === "/") || fsArray[0];
    const timestamp = new Date().toISOString();

    const newPoint = {
      timestamp: timestamp,
      cpu_usage: parseFloat(cpu.currentLoad.toFixed(2)),
      mem_usage: parseFloat(((mem.active / mem.total) * 100).toFixed(2)),
      disk_usage: parseFloat(fs.use.toFixed(2)),
    };

    const stmt = db.prepare(
      `INSERT INTO server_metrics (timestamp, cpu_usage, mem_usage, disk_usage) VALUES (?, ?, ?, ?)`
    );
    stmt.run(
      newPoint.timestamp,
      newPoint.cpu_usage,
      newPoint.mem_usage,
      newPoint.disk_usage
    );
    console.log(
      `[${new Date().toISOString()}] Saved 10-minute server metrics.`
    );

    if (sseClients.length > 0) {
      console.log(
        `Broadcasting new history point to ${sseClients.length} clients.`
      );
      for (const client of sseClients) {
        client.res.write(
          `event: new_history_point\ndata: ${JSON.stringify(newPoint)}\n\n`
        );
      }
    }
  } catch (e) {
    console.error("Error saving 10-minute server metrics:", e);
  }
});

cron.schedule("0 3 * * *", () => {
  try {
    const twoMonthsAgo = new Date();
    twoMonthsAgo.setMonth(twoMonthsAgo.getMonth() - 2);
    const timestampLimit = twoMonthsAgo.toISOString();
    console.log(
      `[${new Date().toISOString()}] Starting cleanup of data older than ${timestampLimit}...`
    );
    const serverMetricsInfo = db
      .prepare(`DELETE FROM server_metrics WHERE timestamp < ?`)
      .run(timestampLimit);
    console.log(
      `Cleanup complete for server_metrics. Deleted ${serverMetricsInfo.changes} rows.`
    );
  } catch (e) {
    console.error("Error during data cleanup:", e);
  }
});

app.get("/api/history", (req, res) => {
  try {
    const range = req.query.range || "hour";
    let sinceDate;

    switch (range) {
      case "hour":
        sinceDate = new Date(Date.now() - 1 * 60 * 60 * 1000);
        break;
      case "day":
        sinceDate = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000);
        break;
      case "week":
        sinceDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        break;
      case "month":
        sinceDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        break;
      case "all":
        sinceDate = new Date(0);
        break;
      default:
        sinceDate = new Date(Date.now() - 1 * 60 * 60 * 1000);
        break;
    }

    const sinceDateISO = sinceDate.toISOString();

    const serverMetrics = db
      .prepare(
        "SELECT * FROM server_metrics WHERE timestamp >= ? ORDER BY timestamp ASC"
      )
      .all(sinceDateISO);

    res.json(serverMetrics);
  } catch (e) {
    console.error("Error fetching history:", e);
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/events", (req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });

  const clientId = Date.now();
  const newClient = { id: clientId, res };
  sseClients.push(newClient);
  console.log(`A client connected to SSE. Total clients: ${sseClients.length}`);

  const interval = setInterval(async () => {
    try {
      const cpu = await si.currentLoad();
      const mem = await si.mem();
      const fsArray = await si.fsSize();
      const fs = fsArray.find((f) => f.mount === "/") || fsArray[0];
      const stats = {
        cpu: cpu.currentLoad.toFixed(2),
        mem: ((mem.active / mem.total) * 100).toFixed(2),
        memUsed: (mem.active / 1024 / 1024 / 1024).toFixed(2),
        memTotal: (mem.total / 1024 / 1024 / 1024).toFixed(2),
        disk: fs.use.toFixed(2),
        diskUsed: (fs.used / 1024 / 1024 / 1024).toFixed(2),
        diskTotal: (fs.size / 1024 / 1024 / 1024).toFixed(2),
      };
      res.write(`data: ${JSON.stringify(stats)}\n\n`);
    } catch (e) {
      console.error("Error sending stats via SSE:", e);
    }
  }, 2000);

  req.on("close", () => {
    clearInterval(interval);
    sseClients = sseClients.filter((client) => client.id !== clientId);
    console.log(
      `A client disconnected from SSE. Total clients: ${sseClients.length}`
    );
    res.end();
  });
});

server.listen(PORT, () => {
  console.log(`Backend server running on http://localhost:${PORT}`);
  console.log(`Database is located at: ${dbPath}`);
});
