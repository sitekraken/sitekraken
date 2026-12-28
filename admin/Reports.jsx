import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import { api } from "./api.js";
import { modal } from "./dialogs.js";
import { addReportInfo } from "../app/static/help.js";
import { reports, anchor } from "../app/static/reports.js";
import { enhance } from "../app/static/select.js";
import { render, chart, journeys, demoData } from "../app/static/charts.js";

export function Picker({ id, label, value, onChange, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    enhance(el);
    return () => {
      if (el.sync) {
        el.nextElementSibling.remove();
        el.nextElementSibling.remove();
        el.hidden = false;
        delete el.sync;
      }
    };
  }, []);
  useLayoutEffect(() => {
    ref.current.sync?.();
  });
  return (
    <select
      id={id}
      ref={ref}
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {children}
    </select>
  );
}

export function Info({ title }) {
  return (
    <button
      type="button"
      className="report-info"
      aria-label={"About " + title}
      aria-haspopup="dialog"
      onClick={() =>
        modal(
          title,
          `<p>${reports[title]}</p><a href="/docs/#${anchor(title)}">Report reference →</a>`,
        )
      }
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 20 20"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      >
        <circle cx="10" cy="10" r="8" />
        <path strokeLinecap="round" d="M10 9v5M10 6v.1" />
      </svg>
    </button>
  );
}

function Card({ title, children }) {
  return (
    <article className="wide">
      <h2>
        {title} <Info title={title} />
      </h2>
      {children}
    </article>
  );
}
function Charts({ data, days, paths }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const node = ref.current;
    node.innerHTML = paths ? journeys(data) : render(data, days, true);
    addReportInfo(node, modal);
    const plot = node.querySelector(".plot");
    if (!plot) return;
    const observer = new ResizeObserver(() => {
      plot.innerHTML = chart(data, days, plot.clientWidth);
    });
    observer.observe(plot);
    return () => observer.disconnect();
  }, [data, days, paths]);
  return <div className="chart-group" ref={ref} />;
}
const number = (n) => n.toLocaleString("en-US");
function Counts({ title, rows }) {
  const max = Math.max(1, ...rows.map((row) => row.n));
  return (
    <Card title={title}>
      {rows.length ? (
        <div className="list country">
          {rows.map(({ label, n }) => (
            <div
              className="bar"
              key={label}
              style={{ "--size": (100 * n) / max + "%" }}
            >
              <span>{label}</span>
              <b>{number(n)}</b>
            </div>
          ))}
        </div>
      ) : (
        <p>No interactions recorded in this period.</p>
      )}
    </Card>
  );
}

function History({ rows }) {
  const months = new Map();
  for (const row of rows) {
    const key = row.day.slice(0, 7);
    if (!months.has(key)) months.set(key, { total: 0, days: [] });
    const m = months.get(key);
    m.days.push(row);
    m.total += row.views;
  }
  const max = Math.max(1, ...Array.from(months.values(), (m) => m.total));
  const today = new Date();
  const cutoff = new Date(today);
  cutoff.setUTCFullYear(today.getUTCFullYear() - 2);
  cutoff.setUTCDate(cutoff.getUTCDate() + 1);
  const keys = Array.from({ length: 25 }, (_, i) =>
    new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 1))
      .toISOString()
      .slice(0, 7),
  );
  const firstMonth = cutoff.toISOString().slice(0, 7);
  if (keys.at(-1) < firstMonth) keys.pop();
  return (
    <Card title="Traffic history">
      <p>
        Daily page views over the last 24 months. Expand a month to see recorded
        days. The first and current months can be partial. A dash means no
        recorded data.
      </p>
      {!rows.length ? (
        <p>No page views recorded yet.</p>
      ) : (
        <>
          <div className="month-row">
            <b>Month</b>
            <b>Page views</b>
            <b>Year earlier</b>
          </div>
          {keys.map((key, i) => {
            const month = months.get(key),
              prior = months.get(keys[i + 12]);
            const label = new Date(key + "-01T00:00Z").toLocaleString("en-US", {
              month: "short",
              year: "numeric",
              timeZone: "UTC",
            });
            const line = (
              <div className="month-row">
                <span>{label}</span>
                <span
                  style={{ "--fill": (100 * (month?.total || 0)) / max + "%" }}
                >
                  {month ? number(month.total) : "—"}
                </span>
                <span>{prior ? number(prior.total) : "—"}</span>
              </div>
            );
            if (!month)
              return (
                <div key={key} className="missing">
                  {line}
                </div>
              );
            return (
              <details key={key}>
                <summary>{line}</summary>
                {month.days.map((day) => (
                  <div className="month-row" key={day.day}>
                    <span>{day.day}</span>
                    <span>{number(day.views)}</span>
                  </div>
                ))}
              </details>
            );
          })}
        </>
      )}
    </Card>
  );
}

function Content({ view, data, days, config }) {
  if (view === "history") return <History rows={data} />;
  if (view === "overview") return <Charts data={data} days={days} />;
  if (view === "journeys")
    return data.journeys ? (
      <Charts paths data={data} days={days} />
    ) : (
      <article className="wide">
        <p>
          Visitor journeys are off. A site admin can enable them in Settings →
          Privacy.
        </p>
      </article>
    );
  const group = (k) => data.widgets.filter((row) => row.kind === k);
  if (view === "feedback")
    return (
      <>
        <Card title="Latest feedback">
          {data.feedback.length ? (
            data.feedback.map((item, i) => (
              <section key={i} className="response">
                <small>
                  {item.ts} UTC · {item.path}
                </small>
                <b>
                  {item.rating
                    ? item.rating + "/" + (item.rating_scale ?? 5)
                    : "Unrated"}
                </b>
                <p>{item.message}</p>
              </section>
            ))
          ) : (
            <p>No feedback received in this period.</p>
          )}
        </Card>
        <Counts title="Feedback interactions" rows={group("feedback_widget")} />
      </>
    );
  if (view === "consent") {
    const count = (label) =>
      group("consent").find((row) => row.label === label)?.n || 0;
    const yes = count("Allowed"),
      no = count("Declined"),
      total = yes + no;
    return (
      <Card title="Consent choices">
        <p>
          {config.cookies && config.banner
            ? "Built-in cookie banner enabled."
            : "Built-in cookie banner is currently off."}{" "}
          Each choice counts once, including changes. External banners are
          excluded.
        </p>
        <div className="decision">
          <span>
            Allowed<b>{number(yes)}</b>
          </span>
          <span>
            Declined<b>{number(no)}</b>
          </span>
          <span>
            Allow rate
            <b>{total ? ((100 * yes) / total).toFixed(1) + "%" : "—"}</b>
          </span>
        </div>
        {total ? (
          <div className="split">
            <div style={{ width: (100 * yes) / total + "%" }} />
          </div>
        ) : (
          <p>No banner decisions recorded in this period.</p>
        )}
      </Card>
    );
  }
  const labels = [
    ...new Set(
      ["enabled", "disabled", "retained"].flatMap((k) =>
        group(k).map((r) => r.label),
      ),
    ),
  ];
  return (
    <>
      <Counts
        title="Accessibility interactions"
        rows={group("accessibility")}
      />
      <Card title="Accessibility preferences">
        {!labels.length ? (
          <p>No setting changes recorded.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Setting</th>
                  <th>Enabled</th>
                  <th>Disabled</th>
                  <th>On at close</th>
                </tr>
              </thead>
              <tbody>
                {labels.map((label) => (
                  <tr key={label}>
                    <td>{label}</td>
                    {["enabled", "disabled", "retained"].map((k) => (
                      <td key={k}>
                        {group(k).find((row) => row.label === label)?.n || 0}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
const views = {
  overview: "Overview",
  feedback: "Feedback",
  consent: "Consent",
  accessibility: "Accessibility",
  journeys: "Journeys",
  history: "Traffic history",
};
function selectedDays() {
  const value = Number(new URLSearchParams(location.search).get("days"));
  return [7, 30, 90].includes(value) ? value : 30;
}
function current() {
  const key = new URLSearchParams(location.search).get("report");
  return Object.hasOwn(views, key) ? key : "overview";
}
function sampleHistory() {
  const date = new Date();
  return Array.from({ length: 730 }, (_, i) => ({
    day: new Date(date - i * 86400000).toISOString().slice(0, 10),
    views: Math.round(2100 - i + 500 * Math.sin(i * 0.35)),
  })).reverse();
}
export function Dashboard({ site, config }) {
  const [view, setView] = useState(current),
    [days, setDays] = useState(selectedDays),
    [refresh, reload] = useState(0),
    [result, setResult] = useState({});
  const historyView = view === "history";
  const query = historyView
    ? "history/" + site
    : "report/" + site + "?days=" + days;
  useEffect(() => {
    const back = () => {
      setView(current());
      setDays(selectedDays());
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  useEffect(() => {
    document.title = views[view] + " · SiteKraken";
  }, [view]);
  useEffect(() => {
    let active = true;
    const request =
      site === "demo"
        ? Promise.resolve(historyView ? sampleHistory() : demoData(days))
        : api(query);
    request.then(
      (data) => {
        if (active) setResult({ query, data });
      },
      (error) => {
        if (active) setResult({ query, error: error.message });
      },
    );
    return () => {
      active = false;
    };
  }, [query, refresh]);
  function change(next) {
    const url = new URL(location.href);
    if (next === "overview") url.searchParams.delete("report");
    else url.searchParams.set("report", next);
    history.pushState(null, "", url);
    setView(next);
  }
  return (
    <main className="wrap">
      <div className="row heading">
        <h1 className="view-title">
          <Picker
            id="report-view"
            label="Report"
            value={view}
            onChange={change}
          >
            {Object.entries(views).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Picker>
        </h1>
        <div className="spacer" />
        <button
          id="reload"
          aria-label="Refresh reports"
          onClick={() => {
            setResult({});
            reload((v) => v + 1);
          }}
        >
          <img src="/refresh-cw.svg" alt="" />
        </button>
        {historyView ? (
          <span className="range">Last 24 months</span>
        ) : (
          <label className="range">
            <img src="/calendar-days.svg" alt="" />
            <Picker
              id="days"
              label="Date range"
              value={days}
              onChange={(v) => {
                const url = new URL(location.href);
                url.searchParams.set("days", v);
                history.replaceState(null, "", url);
                setDays(Number(v));
              }}
            >
              {[7, 30, 90].map((n) => (
                <option key={n} value={n}>
                  Last {n} days
                </option>
              ))}
            </Picker>
          </label>
        )}
      </div>
      <div id="reports">
        {result.query !== query ? (
          <p role="status">Loading…</p>
        ) : result.error ? (
          <p role="alert">{result.error}</p>
        ) : (
          <Content view={view} data={result.data} days={days} config={config} />
        )}
      </div>
      <footer>
        <a href="/about/">SiteKraken</a> · <a href="/docs/">Documentation</a> ·
        UTC · 90 days of detail · 24 months of daily views
      </footer>
    </main>
  );
}
