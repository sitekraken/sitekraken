import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
const asset = (path) => new URL(path, import.meta.url).href;
import { PathFlow } from "./PathFlow.jsx";
import { modal } from "./dialogs.js";
import { addReportInfo } from "../app/static/help.js";
import { reports, anchor } from "../app/static/reports.js";
import { enhance } from "../app/static/select.js";
import { render, chart, journeys } from "../app/static/charts.js";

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
          `<p>${reports[title]}</p><a class="report-learn-more" href="${asset("docs/")}#${anchor(title)}">Learn more <span aria-hidden="true">→</span></a>`,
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

function Card({ title, children, wide = true }) {
  return (
    <article className={wide ? "wide" : undefined}>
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
      <>
        <Card title="Page flow">
          <PathFlow key={days} flow={data.path_flow} />
        </Card>
        <Charts paths data={data} days={days} />
      </>
    ) : (
      <article className="wide">
        <p>
          Visitor journeys are off. A site admin can enable them in Admin →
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
      no = count("Declined");
    return (
      <Card title="Consent choices">
        <p>
          {config.banner
            ? "The built-in consent banner is enabled."
            : "The built-in consent banner is currently off."}{" "}
          Only approvals are recorded now. Earlier declines may appear in
          historical data.
        </p>
        <div className="decision">
          <span>
            Recorded approvals<b>{number(yes)}</b>
          </span>
          {no > 0 && (
            <span>
              Historical declines<b>{number(no)}</b>
            </span>
          )}
        </div>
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
const reportPanels = {
  overview: [
    ["Top pages"], ["Referrers"], ["Visitor locations", false, "map"], ["Countries"],
    ["Activity by hour"], ["Devices"], ["Bounce rate by landing page", true],
    ["Link & button clicks", true],
  ],
  feedback: [["Latest feedback", true], ["Feedback interactions", true]],
  consent: [["Consent choices", true]],
  accessibility: [["Accessibility interactions", true], ["Accessibility preferences", true]],
  journeys: [
    ["Page flow", true, "chart"], ["Most viewed sections"], ["Clicks in journeys"],
    ["Scroll milestones", true], ["Recent journeys", true],
  ],
  history: [["Traffic history", true]],
};

function ReportSkeleton({ shape }) {
  return (
    <div className={"report-skeleton " + shape} aria-hidden="true">
      {[0, 1, 2, 3].map((index) => <span key={index} />)}
    </div>
  );
}

function ReportShell({ view, busy }) {
  return (
    <>
      {view === "overview" && (
        <article className="hero wide">
          <div className="metrics">
            {["Page views", "Bounce rate", "Distinct pages", "Countries"].map((title) => (
              <div className="metric" key={title}>
                <span>{title}</span>
                {busy && <b className="metric-skeleton" aria-hidden="true" />}
              </div>
            ))}
          </div>
          <div className="trend">Traffic over time</div>
          <div className="plot">{busy && <ReportSkeleton shape="chart" />}</div>
        </article>
      )}
      {reportPanels[view].map(([title, wide = false, shape = "rows"]) => (
        <Card key={title} title={title} wide={wide}>
          {busy && <ReportSkeleton shape={shape} />}
        </Card>
      ))}
    </>
  );
}

const dateRanges = { 1: "Today", 7: "Last 7 days", 30: "Last 30 days", 90: "Last 90 days" };
const datePreference = "sk-report-days";
function selectedDays() {
  const requested = new URLSearchParams(location.search).get("days");
  if (Object.hasOwn(dateRanges, requested)) return Number(requested);
  const saved = localStorage.getItem(datePreference);
  return Object.hasOwn(dateRanges, saved) ? Number(saved) : 30;
}
function current() {
  const key = new URLSearchParams(location.search).get("report");
  return Object.hasOwn(views, key) ? key : "overview";
}
export function Dashboard({ site, config, loadReport }) {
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
    loadReport(query).then(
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
  }, [query, refresh, loadReport]);
  const busy = result.query !== query;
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
          <img src={asset("refresh-cw.svg")} alt="" />
        </button>
        {historyView ? (
          <span className="range">Last 24 months</span>
        ) : (
          <label className="range">
            <img src={asset("calendar-days.svg")} alt="" />
            <Picker
              id="days"
              label="Date range"
              value={days}
              onChange={(v) => {
                const url = new URL(location.href);
                localStorage.setItem(datePreference, v);
                url.searchParams.set("days", v);
                history.replaceState(null, "", url);
                setDays(Number(v));
              }}
            >
              {Object.entries(dateRanges).map(([n, label]) => (
                <option key={n} value={n}>
                  {label}
                </option>
              ))}
            </Picker>
          </label>
        )}
      </div>
      {!busy && result.error && <p role="alert">{result.error}</p>}
      <div id="reports" aria-busy={busy}>
        {busy || result.error ? (
          <ReportShell view={view} busy={busy} />
        ) : (
          <Content view={view} data={result.data} days={days} config={config} />
        )}
      </div>
      <footer>
        <a href={asset("about/")}>SiteKraken</a> ·{" "}
        <a href={asset("docs/")}>Documentation</a> · UTC
      </footer>
    </main>
  );
}
