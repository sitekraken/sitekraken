(async () => {
  const script = document.currentScript;
  const id = script.dataset.site;
  const url = new URL("/collect/" + id, script.src);
  const send = (options = {}) =>
    fetch(url, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      ...options,
    });
  const response = await send();
  if (!response.ok) return;
  const config = await response.json();
  // Known single-country time zones from countries-and-timezones.
  // prettier-ignore
  const zones = {"Africa/Algiers":"DZ","Africa/Bissau":"GW","Africa/Cairo":"EG","Africa/Casablanca":"MA","Africa/Ceuta":"ES","Africa/El_Aaiun":"EH","Africa/Juba":"SS","Africa/Khartoum":"SD","Africa/Monrovia":"LR","Africa/Ndjamena":"TD","Africa/Sao_Tome":"ST","Africa/Tripoli":"LY","Africa/Tunis":"TN","Africa/Windhoek":"NA","America/Adak":"US","America/Anchorage":"US","America/Araguaina":"BR","America/Argentina/Buenos_Aires":"AR","America/Argentina/Catamarca":"AR","America/Argentina/Cordoba":"AR","America/Argentina/Jujuy":"AR","America/Argentina/La_Rioja":"AR","America/Argentina/Mendoza":"AR","America/Argentina/Rio_Gallegos":"AR","America/Argentina/Salta":"AR","America/Argentina/San_Juan":"AR","America/Argentina/San_Luis":"AR","America/Argentina/Tucuman":"AR","America/Argentina/Ushuaia":"AR","America/Asuncion":"PY","America/Bahia":"BR","America/Bahia_Banderas":"MX","America/Barbados":"BB","America/Belem":"BR","America/Belize":"BZ","America/Boa_Vista":"BR","America/Bogota":"CO","America/Boise":"US","America/Cambridge_Bay":"CA","America/Campo_Grande":"BR","America/Cancun":"MX","America/Caracas":"VE","America/Cayenne":"GF","America/Chicago":"US","America/Chihuahua":"MX","America/Ciudad_Juarez":"MX","America/Costa_Rica":"CR","America/Coyhaique":"CL","America/Cuiaba":"BR","America/Danmarkshavn":"GL","America/Dawson":"CA","America/Dawson_Creek":"CA","America/Denver":"US","America/Detroit":"US","America/Edmonton":"CA","America/Eirunepe":"BR","America/El_Salvador":"SV","America/Fort_Nelson":"CA","America/Fortaleza":"BR","America/Glace_Bay":"CA","America/Goose_Bay":"CA","America/Grand_Turk":"TC","America/Guatemala":"GT","America/Guayaquil":"EC","America/Guyana":"GY","America/Halifax":"CA","America/Havana":"CU","America/Hermosillo":"MX","America/Indiana/Indianapolis":"US","America/Indiana/Knox":"US","America/Indiana/Marengo":"US","America/Indiana/Petersburg":"US","America/Indiana/Tell_City":"US","America/Indiana/Vevay":"US","America/Indiana/Vincennes":"US","America/Indiana/Winamac":"US","America/Inuvik":"CA","America/Iqaluit":"CA","America/Jamaica":"JM","America/Juneau":"US","America/Kentucky/Louisville":"US","America/Kentucky/Monticello":"US","America/La_Paz":"BO","America/Lima":"PE","America/Los_Angeles":"US","America/Maceio":"BR","America/Managua":"NI","America/Manaus":"BR","America/Martinique":"MQ","America/Matamoros":"MX","America/Mazatlan":"MX","America/Menominee":"US","America/Merida":"MX","America/Metlakatla":"US","America/Mexico_City":"MX","America/Miquelon":"PM","America/Moncton":"CA","America/Monterrey":"MX","America/Montevideo":"UY","America/New_York":"US","America/Nome":"US","America/Noronha":"BR","America/North_Dakota/Beulah":"US","America/North_Dakota/Center":"US","America/North_Dakota/New_Salem":"US","America/Nuuk":"GL","America/Ojinaga":"MX","America/Paramaribo":"SR","America/Port-au-Prince":"HT","America/Porto_Velho":"BR","America/Punta_Arenas":"CL","America/Rankin_Inlet":"CA","America/Recife":"BR","America/Regina":"CA","America/Resolute":"CA","America/Rio_Branco":"BR","America/Santarem":"BR","America/Santiago":"CL","America/Santo_Domingo":"DO","America/Sao_Paulo":"BR","America/Scoresbysund":"GL","America/Sitka":"US","America/St_Johns":"CA","America/Swift_Current":"CA","America/Tegucigalpa":"HN","America/Thule":"GL","America/Tijuana":"MX","America/Vancouver":"CA","America/Whitehorse":"CA","America/Winnipeg":"CA","America/Yakutat":"US","Antarctica/Casey":"AQ","Antarctica/Davis":"AQ","Antarctica/Macquarie":"AU","Antarctica/Mawson":"AQ","Antarctica/Palmer":"AQ","Antarctica/Rothera":"AQ","Antarctica/Troll":"AQ","Antarctica/Vostok":"AQ","Asia/Almaty":"KZ","Asia/Amman":"JO","Asia/Anadyr":"RU","Asia/Aqtau":"KZ","Asia/Aqtobe":"KZ","Asia/Ashgabat":"TM","Asia/Atyrau":"KZ","Asia/Baghdad":"IQ","Asia/Baku":"AZ","Asia/Barnaul":"RU","Asia/Beirut":"LB","Asia/Bishkek":"KG","Asia/Chita":"RU","Asia/Colombo":"LK","Asia/Damascus":"SY","Asia/Dhaka":"BD","Asia/Dili":"TL","Asia/Dushanbe":"TJ","Asia/Famagusta":"CY","Asia/Gaza":"PS","Asia/Hebron":"PS","Asia/Ho_Chi_Minh":"VN","Asia/Hong_Kong":"HK","Asia/Hovd":"MN","Asia/Irkutsk":"RU","Asia/Jakarta":"ID","Asia/Jayapura":"ID","Asia/Jerusalem":"IL","Asia/Kabul":"AF","Asia/Kamchatka":"RU","Asia/Karachi":"PK","Asia/Kathmandu":"NP","Asia/Khandyga":"RU","Asia/Kolkata":"IN","Asia/Krasnoyarsk":"RU","Asia/Macau":"MO","Asia/Magadan":"RU","Asia/Makassar":"ID","Asia/Manila":"PH","Asia/Nicosia":"CY","Asia/Novokuznetsk":"RU","Asia/Novosibirsk":"RU","Asia/Omsk":"RU","Asia/Oral":"KZ","Asia/Pontianak":"ID","Asia/Pyongyang":"KP","Asia/Qostanay":"KZ","Asia/Qyzylorda":"KZ","Asia/Sakhalin":"RU","Asia/Samarkand":"UZ","Asia/Seoul":"KR","Asia/Shanghai":"CN","Asia/Srednekolymsk":"RU","Asia/Taipei":"TW","Asia/Tashkent":"UZ","Asia/Tbilisi":"GE","Asia/Tehran":"IR","Asia/Thimphu":"BT","Asia/Tomsk":"RU","Asia/Ulaanbaatar":"MN","Asia/Urumqi":"CN","Asia/Ust-Nera":"RU","Asia/Vladivostok":"RU","Asia/Yakutsk":"RU","Asia/Yekaterinburg":"RU","Asia/Yerevan":"AM","Atlantic/Azores":"PT","Atlantic/Bermuda":"BM","Atlantic/Canary":"ES","Atlantic/Cape_Verde":"CV","Atlantic/Faroe":"FO","Atlantic/Madeira":"PT","Atlantic/South_Georgia":"GS","Atlantic/Stanley":"FK","Australia/Adelaide":"AU","Australia/Brisbane":"AU","Australia/Broken_Hill":"AU","Australia/Darwin":"AU","Australia/Eucla":"AU","Australia/Hobart":"AU","Australia/Lindeman":"AU","Australia/Lord_Howe":"AU","Australia/Melbourne":"AU","Australia/Perth":"AU","Australia/Sydney":"AU","Europe/Andorra":"AD","Europe/Astrakhan":"RU","Europe/Athens":"GR","Europe/Bucharest":"RO","Europe/Budapest":"HU","Europe/Chisinau":"MD","Europe/Dublin":"IE","Europe/Gibraltar":"GI","Europe/Istanbul":"TR","Europe/Kaliningrad":"RU","Europe/Kirov":"RU","Europe/Kyiv":"UA","Europe/Lisbon":"PT","Europe/Madrid":"ES","Europe/Malta":"MT","Europe/Minsk":"BY","Europe/Moscow":"RU","Europe/Riga":"LV","Europe/Samara":"RU","Europe/Saratov":"RU","Europe/Sofia":"BG","Europe/Tallinn":"EE","Europe/Tirane":"AL","Europe/Ulyanovsk":"RU","Europe/Vienna":"AT","Europe/Vilnius":"LT","Europe/Volgograd":"RU","Europe/Warsaw":"PL","Indian/Chagos":"IO","Indian/Mauritius":"MU","Pacific/Apia":"WS","Pacific/Bougainville":"PG","Pacific/Chatham":"NZ","Pacific/Easter":"CL","Pacific/Efate":"VU","Pacific/Fakaofo":"TK","Pacific/Fiji":"FJ","Pacific/Galapagos":"EC","Pacific/Gambier":"PF","Pacific/Honolulu":"US","Pacific/Kanton":"KI","Pacific/Kiritimati":"KI","Pacific/Kosrae":"FM","Pacific/Kwajalein":"MH","Pacific/Marquesas":"PF","Pacific/Nauru":"NR","Pacific/Niue":"NU","Pacific/Norfolk":"NF","Pacific/Noumea":"NC","Pacific/Palau":"PW","Pacific/Pitcairn":"PN","Pacific/Rarotonga":"CK","Pacific/Tahiti":"PF","Pacific/Tongatapu":"TO"};
  const country =
    zones[Intl.DateTimeFormat().resolvedOptions().timeZone] || "Unknown";
  const prefix = "sk_" + id;
  const read = (key) =>
    document.cookie
      .split("; ")
      .find((s) => s.startsWith(prefix + key + "="))
      ?.split("=")[1];
  const set = (key, value) => {
    document.cookie =
      prefix +
      key +
      "=" +
      value +
      "; Max-Age=" +
      (value ? 7776000 : 0) +
      "; Path=/; SameSite=Lax" +
      (location.protocol === "https:" ? "; Secure" : "");
  };
  const privateMode =
    navigator.globalPrivacyControl || navigator.doNotTrack === "1";
  function visitor() {
    if (
      !config.cookies ||
      privateMode ||
      !navigator.cookieEnabled ||
      read("choice") === "no" ||
      (config.banner && read("choice") !== "yes")
    )
      return "";
    if (!read("id"))
      set(
        "id",
        Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
          v.toString(16).padStart(2, "0"),
        ).join(""),
      );
    return read("id") || "";
  }
  function normalize(data) {
    const path = (data.path || location.pathname)
      .replace(/[^/]*(@|%40)[^/]*/gi, ":redacted")
      .replace(/[a-f0-9-]{12,}/gi, ":id")
      .slice(0, 200);
    return { ...data, path };
  }
  function post(data) {
    const requiresApproval = config.banner && data.kind !== "feedback";
    if (requiresApproval && !canTrack())
      return Promise.resolve(new Response(null, { status: 403 }));
    return send({
      method: "POST",
      keepalive: true,
      body: JSON.stringify(
        normalize({ ...data, ...(requiresApproval && { consented: true }) }),
      ),
    });
  }
  let pending = [],
    timer;
  function flush() {
    clearTimeout(timer);
    if (!canTrack()) {
      pending = [];
      return;
    }
    if (!pending.length) return;
    const body = JSON.stringify(pending);
    pending = [];
    send({ method: "POST", keepalive: true, body }).catch(() => {});
  }
  function record(data) {
    if (!canTrack()) return;
    const item = normalize({
      ...data,
      ...(config.banner && { consented: true }),
    });
    if (
      pending.length >= 20 ||
      new Blob([JSON.stringify([...pending, item])]).size > 8000
    )
      flush();
    pending.push(item);
    if (pending.length === 1) timer = setTimeout(flush, 400);
  }
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flush();
  });
  function view() {
    if (!canTrack()) return;
    const host = document.referrer && new URL(document.referrer).hostname;
    let identifier = "";
    try {
      identifier = visitor();
    } catch {}
    record({
      kind: "view",
      visitor: identifier,
      country,
      ref:
        host && host !== location.hostname && /^[\w.-]{1,150}$/.test(host)
          ? host
          : "Direct",
      device:
        innerWidth < 640 ? "Mobile" : innerWidth < 1024 ? "Tablet" : "Desktop",
    });
  }
  let tab,
    heartbeat,
    journey,
    tracking = false;
  function pulse() {
    if (!canTrack() || document.hidden) return;
    tab ||= Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) =>
      x.toString(16).padStart(2, "0"),
    ).join("");
    post({ kind: "pulse", tab }).catch(() => {});
  }
  function schedulePresence() {
    clearTimeout(heartbeat);
    if (canTrack() && !document.hidden)
      heartbeat = setTimeout(
        () => {
          pulse();
          schedulePresence();
        },
        navigator.connection?.saveData ? 60000 : 40000 + Math.random() * 5000,
      );
  }
  window.addEventListener("pagehide", () => {
    if (tab && canTrack()) post({ kind: "leave", tab }).catch(() => {});
  });
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) {
      pulse();
      schedulePresence();
    }
  });
  document.addEventListener("visibilitychange", () => {
    pulse();
    schedulePresence();
  });
  window.addEventListener("sitekraken:view", view);
  function canTrack() {
    if (privateMode) return false;
    if (!config.banner) return true;
    try {
      return read("choice") === "yes";
    } catch {
      return false;
    }
  }
  // Send only the start and first engagement. Keep elapsed time in the tab.
  const visitKey = prefix + "_visit";
  let visit, visibleSince, engagementTimer;
  function saveVisit() {
    try {
      sessionStorage.setItem(visitKey, JSON.stringify(visit));
      return true;
    } catch {
      return false;
    }
  }
  function pauseVisit() {
    clearTimeout(engagementTimer);
    if (!visit || visibleSince == null) return;
    visit.elapsed += performance.now() - visibleSince;
    visibleSince = null;
    visit.last = Date.now();
    if (canTrack()) saveVisit();
  }
  function engage() {
    if (!visit || visit.active || !canTrack()) return;
    visit.active = true;
    pauseVisit();
    saveVisit();
    record({ kind: "engaged", tab: visit.id, path: "/" });
  }
  function syncVisit() {
    if (!canTrack()) {
      clearTimeout(engagementTimer);
      visit = visibleSince = null;
      pending = pending.filter((e) => !["visit", "engaged"].includes(e.kind));
      try {
        sessionStorage.removeItem(visitKey);
      } catch {}
      return;
    }
    if (document.hidden) return;
    pauseVisit();
    try {
      visit = JSON.parse(sessionStorage.getItem(visitKey));
    } catch {
      visit = null;
    }
    const now = Date.now();
    if (
      !visit ||
      !/^[a-f0-9]{24}$/.test(visit.id) ||
      now - visit.last >= 1800000
    ) {
      visit = {
        id: Array.from(crypto.getRandomValues(new Uint8Array(12)), (v) =>
          v.toString(16).padStart(2, "0"),
        ).join(""),
        landing: normalize({}).path,
        last: now,
        elapsed: 0,
        active: false,
      };
      if (!saveVisit()) {
        visit = null;
        return;
      }
      record({ kind: "visit", tab: visit.id });
    }
    visibleSince = performance.now();
    if (visit.active) return;
    if (visit.landing !== normalize({}).path || visit.elapsed >= 10000)
      engage();
    else engagementTimer = setTimeout(engage, 10000 - visit.elapsed);
  }
  window.addEventListener("sitekraken:view", syncVisit);
  window.addEventListener("pagehide", pauseVisit);
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) syncVisit();
  });
  document.addEventListener("visibilitychange", () =>
    document.hidden ? pauseVisit() : syncVisit(),
  );
  window.addEventListener(
    "scroll",
    () => {
      if (!visit || visit.active || document.hidden) return;
      const distance = document.documentElement.scrollHeight - innerHeight;
      if (distance > 0 && scrollY >= distance / 2) engage();
    },
    { passive: true },
  );
  async function updateTracking() {
    const allowed = canTrack();
    if (allowed && !tracking) {
      view();
      pulse();
      schedulePresence();
    }
    if (!allowed) {
      clearTimeout(timer);
      clearTimeout(heartbeat);
      pending = [];
      tab = "";
    }
    tracking = allowed;
    syncVisit();
    if (!config.journeys || privateMode) return;
    if (!canTrack()) {
      journey?.stop();
      return;
    }
    if (journey) return journey.resume();
    const { journeys } = await import(new URL("/journeys.js", url).href);
    if (canTrack() && !journey) journey = journeys(prefix, record, canTrack);
  }
  await updateTracking();
  if (config.clicks !== false && !privateMode) {
    const selector =
      'a[href],area[href],button,[role="button"],[role="link"],input[type="submit"],input[type="button"],input[type="image"],[data-sk-click="button"],[data-sk-click="link"]';
    function destination(value) {
      if (!value) return "";
      try {
        const link = new URL(value, document.baseURI);
        if (!["http:", "https:"].includes(link.protocol)) return "";
        const path = link.pathname
          .split("/")
          .map((part) => {
            const decoded = decodeURIComponent(part);
            return /@|[a-f0-9-]{12,}|^[0-9]{6,}$/i.test(decoded)
              ? ":redacted"
              : part;
          })
          .join("/");
        return (link.origin + path).slice(0, 1024);
      } catch {
        return "";
      }
    }
    function controlLabel(control) {
      const explicit = control.dataset.skLabel || control.id;
      if (/^[A-Za-z0-9 _.-]{1,64}$/.test(explicit)) return explicit;
      if (
        !(control instanceof HTMLElement) ||
        control.isContentEditable ||
        control.querySelector(
          '[contenteditable]:not([contenteditable="false"])',
        )
      )
        return "Unlabeled";
      const text = control.innerText.replace(/\s+/g, " ").trim();
      if (
        !/^[\p{L}\p{M}\p{N}\p{P}\p{S} ]{1,64}$/u.test(text) ||
        /@|https?:\/\/|\bwww\.|\b(?=[a-f0-9-]*\d)[a-f0-9-]{12,}\b/i.test(
          text,
        ) ||
        (text.match(/\p{Nd}/gu)?.length ?? 0) >= 7
      )
        return "Unlabeled";
      return text;
    }
    function clicked(event) {
      if (!event.isTrusted || (event.type === "auxclick" && event.button !== 1))
        return;
      const nodes = event
        .composedPath()
        .filter((node) => node instanceof Element);
      if (
        nodes.some(
          (node) =>
            node.hasAttribute("data-sk-ignore") ||
            node.hasAttribute("data-sk-controls"),
        )
      )
        return;
      const control = nodes.find((node) => node.matches(selector));
      if (!control || control.matches(':disabled,[aria-disabled="true"]'))
        return;
      const link =
        control.matches('[data-sk-click="link"]') ||
        (!control.matches('[data-sk-click="button"]') &&
          control.matches('a[href],area[href],[role="link"]'));
      if (!link && event.type === "auxclick") return;
      if (!canTrack()) return;
      engage();
      const click = {
        kind: link ? "link" : "button",
        target: controlLabel(control),
        destination: destination(
          control.dataset.skUrl || control.getAttribute("href"),
        ),
      };
      if (journey) journey.click(control, click);
      else record(click);
      // Start the keepalive request before the browser navigates away.
      if (
        control.hasAttribute("href") ||
        control.hasAttribute("data-sk-url") ||
        control.type === "submit"
      )
        flush();
    }
    document.addEventListener("click", clicked, true);
    document.addEventListener("auxclick", clicked, true);
  }
  if (
    !config.alert &&
    !config.feedback &&
    !config.accessibility &&
    !(config.banner && !privateMode)
  )
    return;
  const { mount } = await import(new URL("/widgets.js", url).href);
  const usage = (kind, target) => {
    record({ kind, target, path: "/" });
  };
  mount({
    usage,
    updateTracking,
    config,
    url,
    id,
    read,
    set,
    visitor,
    privateMode,
    post,
  });
})().catch(() => {});
