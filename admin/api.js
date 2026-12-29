export const session = {
  get token() {
    return sessionStorage.getItem("sk-session") || "";
  },
  clear() {
    sessionStorage.removeItem("sk-session");
    sessionStorage.removeItem("sk-site");
    sessionStorage.removeItem("sk-theme");
  },
};
export async function api(
  path,
  method = "GET",
  body,
  credential = session.token,
) {
  const res = await fetch("/api/" + path, {
    method,
    headers: {
      Authorization: "Bearer " + credential,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  }).catch(() => {
    throw Error(
      "Could not reach SiteKraken. Check your connection and try again.",
    );
  });
  if (res.status === 204) return;
  if (res.status === 401 && session.token && credential === session.token) {
    session.clear();
    sessionStorage.setItem("sk-expired", "1");
    window.dispatchEvent(new Event("sk-session-expired"));
    throw Error("Session expired.");
  }
  if (!res.ok) {
    const detail = (await res.json().catch(() => ({}))).detail;
    const problem = Array.isArray(detail) ? detail[0] : null;
    const field = problem?.loc?.[1];
    const error = Error(
      res.status === 429
        ? "Too many requests. Please try again in " +
            (res.headers.get("Retry-After") || 60) +
            " seconds."
        : res.status === 401
          ? "Check your email and password."
          : res.status === 403 && typeof detail !== "string"
            ? "You don’t have access to this website. Ask a site admin for access."
            : res.status === 413
              ? "This upload is too large. Choose a smaller icon."
              : res.status >= 500 &&
                  !(
                    path === "register" &&
                    res.status === 503 &&
                    typeof detail === "string"
                  )
                ? "SiteKraken is temporarily unavailable. Try again in a moment."
                : field === "email"
                  ? "Enter a valid email address, such as alex@example.org."
                  : typeof detail === "string"
                    ? detail
                    : problem?.msg?.replace(/^Value error, /, "") ||
                      "Could not complete this request. Please try again.",
    );
    error.field = field || (res.status === 409 && body?.email ? "email" : null);
    throw error;
  }
  return res.json();
}
