export const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const fmt = (n) => n.toLocaleString("en-US");
const names = new Intl.DisplayNames("en", { type: "region" });
export const world = await fetch(new URL("./world.json", import.meta.url)).then(
  (r) => r.json(),
);
const dates = (n) =>
  Array.from({ length: n }, (_, i) =>
    new Date(Date.now() - (n - 1 - i) * 86400000).toISOString().slice(0, 10),
  );
const date = (s) =>
  new Date(s).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
export function sample(n) {
  const series = dates(n).map((day, i) => {
    const views = [
      940, 1220, 1160, 1590, 1380, 970, 830, 1180, 1460, 1320, 1750, 1610, 1170,
      1050, 1450, 1790, 1620, 2050, 1880, 1260, 1190, 1540, 1980, 1740, 2190,
      2390, 1610, 1460, 1940, 2280,
    ][i % 30];
    return {
      day,
      views,
      visitors: Math.round(views * (0.58 + 0.07 * Math.cos(i))),
    };
  });
  const views = series.reduce((a, b) => a + b.views, 0);
  const rows = (labels, weights) =>
    labels.map((label, i) => ({
      label,
      n: Math.round((views * weights[i]) / 100),
    }));
  return {
    series,
    bounce_days: series.map(({ day, views }, i) => ({
      label: day,
      visits: Math.round(views * 0.6),
      bounces: Math.round(views * (0.22 + 0.045 * Math.sin(i))),
    })),
    landings: ["/", "/pricing", "/docs", "/blog"].map((label, i) => ({
      label,
      visits: n * [280, 185, 138, 85][i],
      bounces: n * [103, 61, 44, 39][i],
    })),
    total: [
      { views, visitors: Math.round(views * 0.44), pages: 126, countries: 12 },
    ],
    path: rows(
      ["/", "/pricing", "/docs", "/blog", "/features", "/contact"],
      [38, 24, 14, 11, 8, 5],
    ),
    ref: rows(
      ["Direct", "google.com", "github.com", "reddit.com", "linkedin.com"],
      [43, 32, 12, 8, 5],
    ),
    country: rows(
      ["US", "GB", "DE", "CA", "IN", "AU", "FR", "BR", "ES", "NL", "JP", "ZA"],
      [36, 14, 11, 9, 8, 6, 5, 4, 3, 2, 1, 1],
    ),
    device: rows(["Desktop", "Mobile", "Tablet"], [61, 35, 4]),
    heat: Array.from({ length: 168 }, (_, i) => ({
      d: 1 + Math.floor(i / 24),
      h: i % 24,
      n: Math.round(n * (1 + Math.sin((i % 24) / 3 - 3)) * (i > 119 ? 1 : 3)),
    })),
    feedback: [],
  };
}
export function demoData(n, history) {
  const data = sample(n);
  const originalViews = data.total[0].views;
  data.cookies = true;
  if (history) {
    data.series = history.slice(-n).map(({ day, views }, i) => ({
      day,
      views,
      visitors: Math.round(views * (0.58 + 0.05 * Math.cos(i))),
    }));
    data.total[0].views = data.series.reduce((sum, d) => sum + d.views, 0);
    data.total[0].visitors = Math.round(data.total[0].views * 0.44);
    data.bounce_days = data.series.map(({ day, views }, i) => ({
      label: day,
      visits: Math.round(views * 0.61),
      bounces: Math.round(views * (0.22 + 0.045 * Math.sin(i))),
    }));
  }
  const scale = data.total[0].views / 1500;
  const count = (k) => Math.round(k * scale);
  const stamp = (i) =>
    data.series.at(-1 - Math.floor(i / 2)).day +
    " " +
    (i % 2 ? "08:12" : "14:35");
  const pages = [
    "/",
    "/pricing",
    "/docs",
    "/features",
    "/blog",
    "/trial",
    "/integrations",
    "/contact",
    "/docs/setup",
    "/customers",
    "/support",
    "/security",
  ];
  const breakdown = (labels, weights) =>
    labels.map((label, i) => ({ label, n: count(weights[i] * 15) }));
  data.path = breakdown(pages, [27, 18, 13, 10, 8, 6, 5, 4, 3, 2.5, 2, 1.5]);
  data.ref = breakdown(
    [
      "Direct",
      "google.com",
      "github.com",
      "linkedin.com",
      "reddit.com",
      "news.ycombinator.com",
      "bing.com",
      "youtube.com",
    ],
    [34, 29, 12, 8, 7, 5, 3, 2],
  );
  for (const key of ["device", "country"])
    for (const row of data[key])
      row.n = Math.round((row.n * data.total[0].views) / originalViews);
  const entries = data.bounce_days.reduce((a, r) => a + r.visits, 0);
  data.landings = pages.slice(0, 8).map((label, i) => {
    const visits = Math.round(
      entries * [0.31, 0.2, 0.15, 0.1, 0.08, 0.055, 0.04, 0.03][i],
    );
    return {
      label,
      visits,
      bounces: Math.round(
        visits * [0.33, 0.28, 0.38, 0.42, 0.59, 0.19, 0.36, 0.49][i],
      ),
    };
  });
  const links = [
    ["/", "Compare plans", "/pricing", 53, "Plans", 68],
    ["/", "Explore features", "/features", 44, "Product tour", 43],
    ["/pricing", "Start trial", "/trial", 36, "Plan comparison", 72],
    ["/docs", "Read setup guide", "/docs/setup", 30, "Quick start", 47],
    ["/features", "View integrations", "/integrations", 25, "Integrations", 81],
    ["/pricing", "Talk to sales", "/contact", 20, "Enterprise", 91],
    [
      "/blog",
      "Read customer stories",
      "/customers",
      17,
      "Related articles",
      89,
    ],
    ["/docs/setup", "Get support", "/support", 11, "Troubleshooting", 96],
    ["/integrations", "View security", "/security", 8, "Permissions", 63],
    ["/trial", "Create workspace", "", 6, "Account details", 83],
  ];
  data.clicks = links.map(([path, target, to, hits], i) => ({
    path,
    target,
    destination: to ? "https://acme.example" + to : "",
    hits: count(hits),
    kind: [2, 5, 9].includes(i) ? "button" : "link",
  }));
  data.widgets = [];
  function widget(kind, label, k) {
    data.widgets.push({ kind, label, n: count(k) });
  }
  widget("consent", "Allowed", 386);
  widget("consent", "Declined", 142);
  widget("accessibility", "Opened", 32);
  widget("accessibility", "Closed", 29);
  widget("accessibility", "Reset all", 4);
  for (const [label, k] of [
    ["Larger text", 17],
    ["Dark contrast", 14],
    ["Line height", 11],
    ["Easy reading", 9],
    ["Highlight links", 7],
    ["Reduce motion", 6],
    ["Reading guide", 4],
    ["Letter spacing", 3],
  ]) {
    widget("enabled", label, k);
    widget("disabled", label, k * 0.28);
    widget("retained", label, k * 0.67);
  }
  for (const [label, k] of [
    ["Opened", 19],
    ["Rating clicked", 14],
    ["Closed", 11],
    ["Send clicked", 9],
    ["Submitted", 8],
    ["Done clicked", 7],
  ])
    widget("feedback_widget", label, k);
  data.actions = data.clicks.flatMap(({ path, target, kind, hits }, i) => {
    const [, , , k, section, depth] = links[i];
    return [
      { path, kind: "section", target: section, n: count(k * 3) },
      { path, target, kind, section, depth, n: Math.round(hits * 0.68) },
    ];
  });
  for (const [i, path] of pages.slice(0, 3).entries()) {
    for (const mark of [25, 50, 75, 100])
      data.actions.push({
        path,
        kind: "scroll",
        target: String(mark),
        n: count((300 - i * 80) * (1 - mark / 115)),
      });
  }
  data.journeys = [
    [0, 2, 9],
    [3, 7],
    [1, 4, 8],
    [5],
    [6],
    [0, 5],
    [1, 4],
    [2, 9],
    [3],
    [8],
  ].map((route, i) =>
    route.flatMap((index) => {
      const { path, target, kind, destination } = data.clicks[index];
      const [, , , , section, depth] = links[index];
      return [
        { ts: stamp(i), path, kind: "page", depth: 21 },
        { path, kind: "section", target: section, depth: depth - 5 },
        { path, kind, target, destination, section, depth },
      ];
    }),
  );
  const routes = [
    [["/", "/pricing", "/trial", "/docs/setup", "/support"], 26],
    [["/", "/features", "/integrations", "/security"], 19],
    [["/", "/pricing", "/contact"], 13],
    [["/docs", "/docs/setup", "/support"], 12],
    [["/blog", "/features", "/pricing", "/trial"], 8],
    [["/docs", "/integrations", "/security"], 5],
  ];
  const linksByStep = new Map();
  for (const [route, weight] of routes) {
    route.slice(1).forEach((target, step) => {
      const source = route[step];
      const key = JSON.stringify([step, source, target]);
      const link = linksByStep.get(key) || { step, source, target, count: 0 };
      link.count += count(weight);
      linksByStep.set(key, link);
    });
  }
  data.path_flow = {
    journeys: routes.reduce((sum, [, weight]) => sum + count(weight), 0),
    links: [...linksByStep.values()],
  };
  data.feedback = [
    [
      "/pricing",
      5,
      "The comparison table made it easy to choose a plan for our team.",
    ],
    [
      "/docs/setup",
      4,
      "The quick start worked. A screenshot of the last step would help.",
    ],
    [
      "/trial",
      2,
      "I couldn’t find the invitation email. Could you add a resend button?",
    ],
    [
      "/features",
      5,
      "The short product tour answered my questions without needing a call.",
    ],
    ["/integrations", 0, "Do you support syncing contacts with HubSpot?"],
    [
      "/docs",
      3,
      "Search found the right guide, but the examples are hard to read on mobile.",
    ],
    ["/", 5, "I really appreciate the larger text option."],
    ["/support", 4, "The troubleshooting checklist fixed our setup issue."],
    ["/contact", 3, "Please show the support hours next to the form."],
    [
      "/customers",
      5,
      "The agency case study helped me explain the product to my manager.",
    ],
    ["/blog", 0, "Could you offer an RSS feed for new articles?"],
    ["/security", 4, "I found the data retention details I needed."],
  ].map(([path, rating, message], i) => ({
    ts: stamp(i),
    path,
    rating,
    message,
    rating_scale: 5,
  }));
  return data;
}
function bars(rows, dimension) {
  return (
    `<div class="list ${dimension}">` +
    (rows
      .map(
        ({ label, n }) =>
          `<div class="bar" style="--size:${(n / rows[0].n) * 100}%"><span>${esc(dimension === "country" && label.length === 2 ? names.of(label) : label)}</span><b>${fmt(n)}</b></div>`,
      )
      .join("") || "<p>No data in this period.</p>") +
    "</div>"
  );
}
export function bounceRate(rows = []) {
  let visits = 0,
    bounces = 0;
  for (const row of rows) {
    visits += row.visits;
    bounces += row.bounces;
  }
  return visits ? ((100 * bounces) / visits).toFixed(1) + "%" : "—";
}
function landingReport(rows = []) {
  const body = rows
    .map(
      (r) =>
        `<tr><td>${esc(r.label)}</td><td>${fmt(r.visits)}</td><td>${fmt(r.bounces)}</td><td>${bounceRate([r])}</td></tr>`,
    )
    .join("");
  return `<article class="wide"><h2>Bounce rate by landing page</h2>${body ? `<div class="table-wrap"><table class="landings"><thead><tr><th>Landing page</th><th>Visits</th><th>Bounces</th><th>Bounce rate</th></tr></thead><tbody>${body}</tbody></table></div>` : "<p>No eligible visits in this period.</p>"}</article>`;
}
export function peakViews(data) {
  return Math.max(0, ...data.series.map((day) => day.views));
}
export function chart(data, n, width) {
  const showVisitors = Boolean(data.cookies);
  const points = dates(n).map(
    (day) =>
      data.series.find((x) => x.day === day) || { day, views: 0, visitors: 0 },
  );
  const w = Math.max(245, width - 52),
    h = 220;
  const top = Math.max(4, ...points.map((x) => x.views)),
    step = 10 ** Math.floor(Math.log10(top / 4));
  const max = 4 * step * Math.ceil(top / 4 / step);
  const x = (i) => 48 + ((w - 94) * i) / (n - 1),
    y = (v) => h - (h * v) / max;
  const line = (k) =>
    points.map((p, i) => (i ? "L" : "M") + x(i) + " " + y(p[k])).join(" ");
  const labels = Math.min(n, Math.floor(w / 84));
  const byDay = new Map(data.bounce_days?.map((r) => [r.label, r]));
  const rates = points.map((p) => byDay.get(p.day));
  const trend = rates
    .map((r, i) =>
      r?.visits
        ? `${rates[i - 1]?.visits ? "L" : "M"}${x(i)} ${h * (1 - r.bounces / r.visits)}`
        : "",
    )
    .join(" ");
  const bounce = byDay.size
    ? `<path d="${trend}" fill="none" stroke="#8950d4" stroke-width="2.5"/>${rates.map((r, i) => (r?.visits && !rates[i - 1]?.visits && !rates[i + 1]?.visits ? `<circle cx="${x(i)}" cy="${h * (1 - r.bounces / r.visits)}" r="3" fill="#8950d4"/>` : "")).join("")}${[0, 50, 100].map((v) => `<text x="${w - 39}" y="${h * (1 - v / 100) + 4}">${v}%</text>`).join("")}`
    : "";
  return `<div class="legend"><i></i>Page views${showVisitors ? '<i class="secondary"></i>Cookie visitors' : ""}${bounce ? '<i style="background:#8950d4"></i>Bounce rate' : ""}</div><small>Peak daily views · ${fmt(peakViews(data))}</small>
  <svg class="chart" viewBox="0 -10 ${w} 264" role="img" aria-label="Daily page views${bounce ? " and bounce rate" : ""}${showVisitors ? " and cookie visitors" : ""}">
  <defs><linearGradient id="shade" x2="0" y2="1"><stop stop-color="var(--views)" stop-opacity=".2"/><stop offset="1" stop-color="var(--views)" stop-opacity="0"/></linearGradient></defs>
  ${[0, 1, 2, 3, 4].map((i) => `<path stroke="#e6e6e6" stroke-dasharray="4 4" d="M48 ${(h * i) / 4}H${w - 46}"/><text y="${(h * i) / 4 + 4}">${fmt((max * (4 - i)) / 4)}</text>`).join("")}
  <path fill="url(#shade)" d="${line("views")} V220 H48Z"/>
  ${showVisitors ? `<path d="${line("visitors")}" fill="none" stroke="var(--visitors)" stroke-width="2" stroke-dasharray="5 4"/>` : ""}
  <path d="${line("views")}" fill="none" stroke="var(--views)" stroke-width="2.5" stroke-linejoin="round"/>
  ${bounce}
  ${Array.from({ length: labels }, (_, j) =>
    Math.round((j * (n - 1)) / (labels - 1)),
  )
    .map(
      (i) =>
        `<text x="${x(i)}" text-anchor="middle" y="246">${date(points[i].day)}</text>`,
    )
    .join("")}
  ${points.map((p, i) => `<rect x="${x(i) - (w - 94) / n / 2}" width="${(w - 94) / n}" height="220" fill="transparent"><title>${date(p.day)} · ${fmt(p.views)} views${showVisitors ? ` · ${fmt(p.visitors)} cookie visitors` : ""}${rates[i] ? " · " + bounceRate([rates[i]]) + " bounce rate" : ""}</title></rect>`).join("")}</svg>`;
}
export function render(data, n, overviewOnly = false) {
  const t = data.total[0],
    countries = Object.fromEntries(data.country.map((r) => [r.label, r.n]));
  const peak = Math.max(1, ...data.heat.map((r) => r.n));
  const card = (title, body) => `<article><h2>${title}</h2>${body}</article>`;
  return `<article class="hero wide"><div class="metrics">${[
    ["mouse-pointer-2", "Page views", t.views],
    ["chart-no-axes-combined", "Bounce rate", bounceRate(data.bounce_days)],
    ["files", "Distinct pages", t.pages],
    ["globe", "Countries", t.countries],
  ]
    .map(
      ([icon, title, v]) =>
        `<div class="metric"><span><i aria-hidden="true" style="mask-image:url(${new URL(icon + ".svg", import.meta.url).href})"></i>${title}</span><b>${fmt(v)}</b></div>`,
    )
    .join(
      "",
    )}</div><div class="trend">Traffic over time</div><div class="plot"></div></article>
  ${card("Top pages", bars(data.path, "path"))}${card("Referrers", bars(data.ref, "ref"))}
  ${card("Visitor locations", `<svg class="map" viewBox="0 0 640 295" aria-label="Estimated views by country">${world.map(([code, path]) => `<path d="${path}" stroke="white" stroke-width=".7" fill="${countries[code] ? "var(--countries)" : "#e9edf1"}" fill-opacity="${countries[code] ? 0.28 + 0.72 * Math.sqrt(countries[code] / data.country[0].n) : 1}"><title>${code ? names.of(code) : "Region"} · ${countries[code] || 0}</title></path>`).join("")}</svg><p>Estimated from browser time zones · Top 20 countries</p>`)}
  ${card("Countries", bars(data.country, "country"))}
  ${card(
    "Activity by hour",
    `<div class="heat"><span></span>${Array.from({ length: 24 }, (_, i) => "<span>" + (i % 4 ? "" : i) + "</span>").join("")}${[
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
      "Sun",
    ]
      .map(
        (day, i) =>
          "<span>" +
          day +
          "</span>" +
          Array.from({ length: 24 }, (_, h) => {
            const v = data.heat.find((r) => r.d === i + 1 && r.h === h)?.n || 0;
            return `<i title="${day} ${h}:00 UTC · ${v} views" style="opacity:${v ? 0.15 + (0.85 * v) / peak : 0.055}"></i>`;
          }).join(""),
      )
      .join("")}</div><div class="scale">Less <i></i> More</div>`,
  )}
  ${card("Devices", bars(data.device, "device"))}
  ${landingReport(data.landings)}
  ${clickReport(data.clicks)}
  ${overviewOnly ? "" : extraReports(data)}`;
}
function extraReports(data) {
  return `${widgetReports(data.widgets)}
  ${journeys(data)}
  <article class="wide"><h2>Latest feedback</h2>${data.feedback.map((f) => `<p>${esc(f.ts)} · ${esc(f.path)} · ${f.rating ? f.rating + "/" + (f.rating_scale ?? 5) : "Unrated"}<br>${esc(f.message)}</p>`).join("") || "<p>No feedback in this period.</p>"}</article>`;
}
export function journeys(data) {
  if (!data.journeys) return "";
  const actions = data.actions;
  const list = (kinds, cls) =>
    bars(
      actions
        .filter((a) => kinds.includes(a.kind))
        .sort((a, b) => b.n - a.n)
        .slice(0, 15)
        .map((a) => ({
          label: [
            a.path,
            a.kind === "section"
              ? a.target
              : a.kind === "scroll"
                ? a.target + "% reached"
                : a.kind +
                  " · " +
                  a.target +
                  (a.section ? " after " + a.section : "") +
                  " · " +
                  a.depth +
                  "% avg. depth",
          ].join(" · "),
          n: a.n,
        })),
      cls,
    );
  return `<article><h2>Most viewed sections</h2>${list(["section"], "country")}</article>
 <article><h2>Clicks in journeys</h2>${list(["button", "link"], "path")}</article>
 <article class="wide"><h2>Scroll milestones</h2><p>Page visits that scrolled past each point after the initial screen.</p>${list(["scroll"], "device")}</article>
 <article class="wide"><h2>Recent journeys</h2><p>Up to 10 journeys from the last 500 steps. Percentages show the deepest point reached on each page.</p>
 ${
   data.journeys
     .map(
       (
         steps,
         i,
       ) => `<details><summary>Journey ${i + 1} · ${esc(steps[0].ts)} UTC · ${steps.length} steps</summary>
 <ol>${steps.map((s) => `<li><b>${esc(s.kind)}</b> · ${esc(s.path)} ${s.target ? "→ " + esc(s.target) + (s.kind === "scroll" ? "%" : "") : ""} ${s.destination ? " → " + esc(s.destination) : ""} ${s.section && s.kind !== "section" ? " · " + esc(s.section) : ""} · ${s.depth}% depth</li>`).join("")}</ol></details>`,
     )
     .join("") || "<p>No journeys recorded yet.</p>"
 }</article>`;
}

function widgetReports(rows) {
  if (!rows?.length) return "";
  const group = (k) => rows.filter((r) => r.kind === k);
  const counts = (k) =>
    bars(group(k), k === "feedback_widget" ? "ref" : "device");
  return `<article><h2>Accessibility interactions</h2>${counts("accessibility")}</article>
 <article><h2>Feedback interactions</h2>${counts("feedback_widget")}</article>
 <article class="wide"><h2>Accessibility preferences</h2><p>Counts of button presses and settings left enabled when the panel closed. Each visit can contribute more than once.</p><div class="table-wrap"><table><thead><tr><th>Setting</th><th>Enabled</th><th>Disabled</th><th>On at close</th></tr></thead><tbody>${[...new Set([...group("retained"), ...group("enabled"), ...group("disabled")].map((r) => r.label))].map((label) => `<tr><td>${esc(label)}</td>${["enabled", "disabled", "retained"].map((k) => "<td>" + fmt(group(k).find((r) => r.label === label)?.n || 0) + "</td>").join("")}</tr>`).join("")}</tbody></table></div></article>`;
}

function clickReport(rows) {
  if (!rows) return "";
  const table = rows
    .map(
      (r) => `<tr>
 <td><span class="click-kind ${r.kind === "link" ? "link" : "button"}">${r.kind === "link" ? "Link" : "Button"}</span></td>
 <td>${esc(r.target || "Unlabeled")}</td><td>${esc(r.path)}</td>
 <td>${r.destination ? esc(r.destination) : "—"}</td>
 <td>${fmt(r.hits)}</td></tr>`,
    )
    .join("");
  return `<article class="wide"><h2>Link &amp; button clicks</h2>
 ${table ? `<div class="table-wrap"><table class="clicks"><thead><tr><th>Type</th><th>Control</th><th>Source page</th><th>Target URL</th><th>Clicks</th></tr></thead><tbody>${table}</tbody></table></div><p>Top 50 links and buttons per type. Target URLs exclude query strings and fragments.</p>` : "<p>No clicks recorded for this period.</p>"}</article>`;
}
