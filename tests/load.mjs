// Only target the isolated Docker Compose project. Never accept a remote URL.
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";

const [requests = 500, concurrency = 16, rate = 0, siteCount = 1, batch = 10] =
  process.argv.slice(2).map(Number);
for (const [name, n, min, max] of [
  ["requests", requests, 1, 1000000],
  ["concurrency", concurrency, 1, 128],
  ["requests/sec", rate, 0, 10000],
  ["sites", siteCount, 1, Math.min(requests, 50)],
  ["events/request", batch, 1, 20],
])
  assert.ok(
    Number.isInteger(n) && n >= min && n <= max,
    `${name} must be ${min}–${max}`,
  );
const url = "http://127.0.0.1:18140",
  origin = "https://bench.example";
const run = promisify(execFile);
const compose = async (...args) =>
  (
    await run("docker", ["compose", "-p", "skbench", ...args], {
      timeout: 15000,
      env: { ...process.env, SITE_PORT: "18140" },
    })
  ).stdout.trim();
assert.equal(
  await compose("port", "gateway", "8080"),
  "127.0.0.1:18140",
  "Start the skbench stack first",
);
let token = "";
async function api(path, body) {
  const res = await fetch(url + "/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(res.status, 200, path);
  return res.json();
}
token = (
  await api("register", {
    email: randomUUID() + "@example.org",
    password: randomUUID(),
  })
).token;
const sites = [];
for (let i = 0; i < siteCount; i++) {
  const res = await fetch(url + "/api/sites/new", {
    method: "PUT",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: "Benchmark " + i,
      origins: [origin],
      cookies: true,
      banner: true,
    }),
  });
  assert.equal(res.status, 200);
  const { id } = await res.json();
  assert.match(id, /^[a-f0-9]{20}$/);
  sites.push({ id, accepted: 0 });
}
const ids = sites.map((s) => "'" + s.id + "'").join(",");
const query = `SELECT (SELECT count() FROM events WHERE site IN (${ids}) AND kind='view'), (SELECT sum(n) FROM hourly WHERE site IN (${ids})), (SELECT sum(n) FROM breakdown WHERE site IN (${ids}))`;
async function counts() {
  const raw = await compose(
    "exec",
    "-T",
    "db",
    "sh",
    "-c",
    'clickhouse-client --user kraken --password "$CLICKHOUSE_PASSWORD" --query "$1"',
    "bench",
    query,
  );
  return raw.split(/\s+/).map(Number);
}
const body = JSON.stringify(
  Array.from({ length: batch }, (_, j) => ({
    kind: "view",
    visitor: j.toString().padStart(32, "0"),
    path: "/page-" + j,
    ref: "example.org",
    country: "GB",
  })),
);
const latency = [],
  status = {};
let next = 0;
const start = performance.now();
await Promise.all(
  Array.from({ length: concurrency }, async () => {
    while (next < requests) {
      const i = next++,
        site = sites[i % siteCount];
      if (rate) {
        const delay = start + (i * 1000) / rate - performance.now();
        if (delay > 0) await sleep(delay);
      }
      const sent = performance.now();
      let code;
      try {
        const res = await fetch(url + "/collect/" + site.id, {
          method: "POST",
          headers: { Origin: origin },
          body,
          signal: AbortSignal.timeout(15000),
        });
        await res.text();
        code = res.status;
        if (code === 202) site.accepted += batch;
      } catch {
        code = "networkError";
      }
      latency.push(performance.now() - sent);
      status[code] = (status[code] || 0) + 1;
    }
  }),
);
const accepted = (status[202] || 0) * batch;
const sendMs = performance.now() - start;
latency.sort((a, b) => a - b);
const percentile = (p) =>
  Number(latency[Math.ceil(p * requests) - 1].toFixed(2));
console.log({
  requests,
  concurrency,
  siteCount,
  batch,
  status,
  accepted,
  sendMs: Math.round(sendMs),
  acceptedPerSecond: Math.round((accepted * 1000) / sendMs),
  requestMs: {
    p50: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
  },
});
const deadline = performance.now() + 60000 + sendMs;
let raw, hourly, dimensions;
do {
  [raw, hourly, dimensions] = await counts();
  if (raw >= accepted && hourly >= accepted && dimensions >= 4 * accepted)
    break;
  await sleep(250);
} while (performance.now() < deadline);
const elapsed = performance.now() - start;
console.log({
  raw,
  hourly,
  dimensions,
  processingObservedByMs: Math.round(elapsed),
  afterLastResponseMs: Math.round(elapsed - sendMs),
});
assert.deepEqual(
  [raw, hourly, dimensions],
  [accepted, accepted, 4 * accepted],
  "ClickHouse totals differ from accepted events",
);
assert.ok(accepted, "No events accepted");
for (const { id, accepted: n } of sites) {
  if (!n) continue;
  const data = await api("report/" + id);
  assert.deepEqual(data.total[0], {
    views: n,
    visitors: batch,
    pages: batch,
    countries: 1,
  });
  for (const dimension of ["path", "country", "ref", "device", "heat"])
    assert.equal(
      data[dimension].reduce((sum, r) => sum + r.n, 0),
      n,
      dimension,
    );
  assert.equal(
    data.series.reduce((sum, r) => sum + r.views, 0),
    n,
  );
}
console.log(
  "All accepted events verified in raw storage, summaries and dashboard reports.",
);
if (accepted !== requests * batch) process.exitCode = 1;
