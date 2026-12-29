export const alertColors = {
  alert_info: "#182641",
  alert_warning: "#804509",
  alert: "#a12626",
};

export function bannerCopy(config = {}) {
  const defaults = {
    banner_title: config.cookies
      ? "Cookies and analytics"
      : "Website analytics",
    banner_message: config.cookies
      ? "With your permission, we measure how this website is used and use a cookie to recognize returning visits."
      : "With your permission, we measure how this website is used. We use tab storage for visit analytics.",
    banner_allow: config.cookies ? "Accept cookies" : "Allow analytics",
    banner_decline: "Decline",
  };
  for (const key of Object.keys(defaults))
    defaults[key] = config[key]?.trim() || defaults[key];
  return defaults;
}
