export function bannerCopy(config) {
  const defaults = {
    banner_title: "Analytics cookies",
    banner_message:
      "We count page views without cookies. Allow a 90-day cookie to recognize repeat visits? We remember your choice for 90 days and count banner choices without visitor IDs." +
      (config.clicks !== false
        ? " Click reports include control labels and destination paths."
        : ""),
    banner_allow: "Allow",
    banner_decline: "Decline",
  };
  for (const key of Object.keys(defaults))
    defaults[key] = config[key]?.trim() || defaults[key];
  return defaults;
}
