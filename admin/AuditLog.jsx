import React, { useEffect, useState } from "react";
import { api } from "./api.js";

const labels = {
  "account.registered": "Account created",
  "account.signed_in": "Signed in",
  "account.sign_in_failed": "Sign-in failed",
  "account.signed_out": "Signed out",
  "account.updated": "Profile updated",
  "site.created": "Website created",
  "site.updated": "Website settings updated",
  "team.invited": "Invitation created",
  "team.invite_role_changed": "Invitation role changed",
  "team.invite_revoked": "Invitation revoked",
  "team.joined": "Member joined",
  "team.role_changed": "Member role changed",
  "team.member_removed": "Member removed",
  "mcp.approved": "MCP access approved",
  "mcp.revoked": "MCP access revoked",
  "mcp.revoked_by_client": "MCP access revoked by client",
};

function details(event) {
  const { fields, previous_role, role, connection } = event.details;
  return [
    event.target,
    fields?.map((name) => name.replaceAll("_", " ")).join(", "),
    previous_role ? previous_role + " → " + role : role,
    connection && "Connection " + connection,
  ].filter(Boolean).join(" · ");
}

export function AuditLog() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [cursors, setCursors] = useState([]);
  const [refreshes, setRefreshes] = useState(0);
  const before = cursors.at(-1);

  useEffect(() => {
    let active = true;
    setData(null);
    setError("");
    api(before ? "audit?before=" + before : "audit").then(
      (result) => { if (active) setData(result); },
      () => { if (active) setError("Could not load the audit log."); },
    );
    return () => { active = false; };
  }, [before, refreshes]);

  return (
    <article id="audit">
      <h2>Audit log</h2>
      {error ? <p role="alert">{error}</p> : !data ? <p role="status">Loading activity…</p> :
        data.events.length ? (
          <div className="table-wrap audit-table">
            <table aria-label="Audit log">
              <thead><tr><th>Time (UTC)</th><th>Event</th><th>Website</th><th>Actor</th><th>Details</th></tr></thead>
              <tbody>
                {data.events.map((event) => (
                  <tr key={event.id}>
                    <td><time dateTime={event.created}>{new Date(event.created).toISOString().slice(0, 19).replace("T", " ")}</time></td>
                    <td>{labels[event.action] || event.action}</td>
                    <td>{event.site_name || event.site || "—"}</td>
                    <td>{event.actor || "—"}</td>
                    <td>{details(event) || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p>No activity recorded yet.</p>}
      <div className="audit-controls">
        <button type="button" onClick={() => { setCursors([]); setRefreshes((count) => count + 1); }}>Refresh</button>
        {before && <button type="button" onClick={() => setCursors(cursors.slice(0, -1))}>Newer</button>}
        {data?.next && <button type="button" onClick={() => setCursors([...cursors, data.next])}>Older</button>}
      </div>
    </article>
  );
}
