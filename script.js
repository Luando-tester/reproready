// Manual UI for ReproReady. The agent actions wrap the same App.page methods,
// so the page and the assistant share one set of rules.
import { App, FIELD_DEFS } from "./repro.js";

export { App };

function el(id) { return document.getElementById(id); }

function render() {
  const state = App.page.getState();
  el("score-number").textContent = String(state.score);
  el("score-grade").textContent = state.grade;
  el("score-bar").style.width = `${state.score}%`;
  el("severity-line").textContent = `Severity: ${state.severity.severity} (${state.severity.priority}) — ${state.severity.reason}`;
  el("missing-list").innerHTML = state.missing.length
    ? state.missing.map((m) => `<li><strong>${m.label}</strong> — ${m.hint}</li>`).join("")
    : "<li>Nothing missing. This report is ready to hand to a developer.</li>";
  el("duplicate-list").innerHTML = state.duplicates.length
    ? state.duplicates.map((d) => `<li>${d.id}: ${d.title} (${d.similarity}% similar)</li>`).join("")
    : "<li>No likely duplicates on the sample board.</li>";
  el("report-preview").textContent = state.reportPreview;
  el("export-status").textContent = state.exports.length
    ? `Exported ${state.exports.length} time(s). Latest: ${state.exports[state.exports.length - 1].exportId}`
    : "Not exported yet.";
}

function readForm() {
  const fields = {};
  for (const def of FIELD_DEFS) fields[def.key] = el(`field-${def.key}`).value;
  return { complaint: el("complaint").value, fields };
}

function fillForm() {
  const state = App.page.getState();
  el("complaint").value = state.complaint;
  for (const def of FIELD_DEFS) el(`field-${def.key}`).value = state.fields[def.key] || "";
}

function init() {
  if (!el("report-form")) return;
  fillForm();
  render();
  el("report-form").addEventListener("input", () => {
    App.page.addEvidence(readForm());
    render();
  });
  el("example-button").addEventListener("click", () => {
    App.page.addEvidence({
      complaint: "Login is broken, I keep tapping and can't get in",
      fields: {
        summary: "Login button does nothing on Safari iOS 17",
        steps: "Open the site in Safari on iPhone\nTap Log in\nEnter email and password\nTap the blue Log in button",
        expected: "I am signed in and see my dashboard",
        actual: "Nothing happens. No error message, the button stays blue and the page does not change",
        environment: "iPhone 12, iOS 17.4, Safari",
        frequency: "Always, 5 of 5 tries",
        evidence: "Screen recording attached showing taps with no response",
      },
    });
    fillForm();
    render();
  });
  el("export-button").addEventListener("click", async () => {
    const state = App.page.getState();
    const ok = window.confirm(`Export this bug report (score ${state.score}/100) as GitHub Markdown? This creates the final export.`);
    if (!ok) return;
    const result = App.page.exportIssue({ expectedVersion: state.version, format: "github_markdown" });
    if (!result.ok) { el("export-status").textContent = result.reason; return; }
    try { await navigator.clipboard.writeText(result.content); } catch { /* preview still shows it */ }
    render();
    el("export-status").textContent = `Exported ${result.exportId} and copied to clipboard.`;
  });
  // Keep the manual form in sync when the assistant changes the report.
  setInterval(() => {
    const active = document.activeElement;
    if (active && active.closest && active.closest("#report-form")) return;
    const before = JSON.stringify(readForm());
    fillForm();
    if (JSON.stringify(readForm()) !== before) render();
  }, 1500);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}
