const requestId = location.hash.slice(1);
const login = document.querySelector("#login");
const approve = document.querySelector("#approve");
const description = document.querySelector("#connection-description");
const status = document.querySelector("#connection-status");
let token = sessionStorage.getItem("sk-session") || "";

async function request(path, body) {
  const response = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = Error(
      response.status === 429 ? "Too many attempts. Try again in a minute." :
      typeof data.detail === "string" ? data.detail : "Could not complete this request.",
    );
    error.status = response.status;
    throw error;
  }
  return data;
}

async function showConsent() {
  const { client, sites } = await request("mcp/consent?request_id=" + requestId);
  description.textContent = `${client} is requesting access to read reports for one website.`;
  approve.elements.site.replaceChildren(...sites.map(({ id, name }) => new Option(name, id)));
  approve.querySelector('[value="approve"]').disabled = !sites.length;
  if (!sites.length) status.textContent = "No sites are available. Enable MCP for a site you can access, then reconnect.";
  login.hidden = true;
  approve.hidden = false;
}

async function submit(form, action) {
  const buttons = Array.from(form.querySelectorAll("button")).filter((button) => !button.disabled);
  for (const button of buttons) button.disabled = true;
  status.textContent = "";
  try {
    await action();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    for (const button of buttons) button.disabled = false;
  }
}

login.onsubmit = (event) => {
  event.preventDefault();
  submit(login, async () => {
    const values = Object.fromEntries(new FormData(login));
    if (values.password.length < 12) throw Error("Check your email and password.");
    ({ token } = await request("session", values));
    login.reset();
    await showConsent();
  });
};

approve.onsubmit = (event) => {
  event.preventDefault();
  submit(approve, async () => {
    const { redirect } = await request("mcp/consent", {
      request_id: requestId,
      site: approve.elements.site.value || null,
      deny: event.submitter.value === "deny",
    });
    location.replace(redirect);
  });
};

if (!/^[A-Za-z0-9_-]{43}$/.test(requestId)) {
  status.textContent = "Start the connection from Codex to open a new request.";
} else if (token) {
  showConsent().catch((error) => {
    if (error.status === 401) {
      token = "";
      login.hidden = false;
    } else status.textContent = error.message;
  });
} else login.hidden = false;
