export function bannerCopy(config = {}) {
  const defaults = {
    banner_title: "Cookies and analytics",
    banner_message:
      "We collect basic website statistics without cookies. With your permission, we also use cookies to better understand returning visits and improve your experience.",
    banner_allow: "Accept cookies",
    banner_decline: "Decline",
  };
  for (const key of Object.keys(defaults))
    defaults[key] = config[key]?.trim() || defaults[key];
  return defaults;
}
