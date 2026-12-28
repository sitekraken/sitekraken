import React from "react";
import { createRoot } from "react-dom/client";
import { Dashboard, Info } from "./Reports.jsx";
import { demoData } from "../app/static/charts.js";

export function mountDemo(node, history) {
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
            <b>Acme Corp</b> · Sample data
          </span>
          <small id="badge" className="live">
            18 live viewers
          </small>
          <Info title="Live viewers" />
        </div>
      </div>
      <Dashboard
        site="acme"
        config={{ cookies: true, banner: true }}
        loadReport={loadReport}
      />
    </>,
  );
}
