import { mountDemo } from "../demo-dashboard.js";

const today = new Date();
const first = new Date(today);
first.setUTCFullYear(first.getUTCFullYear() - 2);
const history = [];
for (let date = first; date < today;) {
  date.setUTCDate(date.getUTCDate() + 1);
  const i = history.length;
  const weekend = [0, 6].includes(date.getUTCDay());
  const views = Math.round(
    (980 + i * 1.25 + 215 * Math.sin(i / 17) + 130 * Math.cos(i / 4)) *
      (weekend ? 0.68 : 1),
  );
  history.push({ day: date.toISOString().slice(0, 10), views });
}
mountDemo(document.getElementById("demo"), history);
