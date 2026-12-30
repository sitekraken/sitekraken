import React from "react";
import { createRoot } from "react-dom/client";
import { Dashboard, Info } from "./Reports.jsx";
import { demoData, demoHistory } from "../app/static/charts.js";

export function mountDemo(node, history = demoHistory()) {
  const loadReport = async (query) =>
    query.startsWith("history/")
      ? history
      : demoData(
          Number(new URLSearchParams(query.split("?")[1]).get("days")),
          history,
        );
  createRoot(node).render(
    <>
      <div className="wrap">
        <div className="row demo-note">
          <span>
            <b>SiteKraken</b> · Sample data
          </span>
          <small id="badge" className="live">
            248 live viewers
          </small>
          <Info title="Live viewers" />
        </div>
      </div>
      <Dashboard
        site="sitekraken"
        config={{ cookies: true, banner: true }}
        loadReport={loadReport}
      />
    </>,
  );
}
