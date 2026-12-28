import { chart, render, demoData } from "../charts.js";
import { enhance } from "../select.js";
import { addReportInfo, liveInfo } from "../help.js";
import { present } from "../modal.js";
const $ = (s) => document.querySelector(s);
const days = $("#days"),
  reports = $("#reports"),
  dialog = $("dialog");
function modal(title, html) {
  $("#title").textContent = title;
  $("#content").innerHTML = html;
  $("#content").scrollTop = 0;
  present(dialog);
}
$("#close").onclick = () => dialog.close();
liveInfo($("#badge"), modal);
enhance(days);
function refresh() {
  const n = Number(days.value);
  const data = demoData(n);
  reports.innerHTML = render(data, n);
  addReportInfo(reports, modal);
  function plot() {
    const el = $(".plot");
    el.innerHTML = chart(data, n, el.clientWidth);
  }
  plot();
  window.onresize = plot;
}
days.onchange = refresh;
refresh();
