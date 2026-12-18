// ReproReady tests: core scoring, page state, actions, bridge, network validity.
// Run: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { scoreReport, suggestSeverity, findDuplicates, buildReport, ReproPage } from "../repro.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";

const VAGUE = { summary: "Login does not work", actual: "Tapping login does nothing" };
const COMPLETE = {
  summary: "Login button does nothing on Safari iOS 17",
  steps: "Open the site in Safari on iPhone\nTap Log in\nEnter email and password\nTap the blue Log in button",
  expected: "I am signed in and see my dashboard",
  actual: "Nothing happens. No error message, the button stays blue and the page does not change",
  environment: "iPhone 12, iOS 17.4, Safari",
  frequency: "Always, 5 of 5 tries",
  evidence: "Screen recording attached showing taps with no response",
};

test("vague report scores low with missing details", () => {
  const r = scoreReport(VAGUE);
  assert.ok(r.score < 45, `score ${r.score}`);
  assert.ok(r.missing.some((m) => m.key === "steps"));
  assert.ok(r.missing.some((m) => m.key === "environment"));
});

test("complete report scores developer-ready", () => {
  const r = scoreReport(COMPLETE);
  assert.ok(r.score >= 85, `score ${r.score}`);
  assert.equal(r.grade, "developer-ready");
  assert.equal(r.missing.length, 0);
});

test("severity: login blocked is critical P0", () => {
  const s = suggestSeverity({ summary: "Cannot log in at all", actual: "Locked out" });
  assert.equal(s.severity, "critical");
  assert.equal(s.priority, "P0");
});

test("duplicates: login Safari matches sample board RR-101", () => {
  const dupes = findDuplicates(COMPLETE);
  assert.ok(dupes.length >= 1);
  assert.equal(dupes[0].id, "RR-101");
});

test("buildReport produces structured markdown", () => {
  const r = buildReport(COMPLETE);
  assert.match(r.markdown, /## Login button does nothing/);
  assert.match(r.markdown, /### Steps to reproduce\n1\. Open the site/);
  assert.match(r.markdown, /### Expected result/);
  assert.match(r.markdown, /Possible duplicates/);
});

test("page: addEvidence updates score and version, refuses bad input", () => {
  const page = new ReproPage();
  const before = page.getState();
  const bad = page.addEvidence({ fields: { nope: "x" } });
  assert.equal(bad.ok, false);
  assert.equal(page.version, before.version);
  const after = page.addEvidence({ fields: COMPLETE });
  assert.equal(after.ok, true);
  assert.ok(after.score > before.score);
  assert.equal(after.version, before.version + 1);
});

test("page: export refuses stale version, succeeds with current", () => {
  const page = new ReproPage();
  page.addEvidence({ fields: COMPLETE });
  const stale = page.exportIssue({ expectedVersion: 1 });
  assert.equal(stale.ok, false);
  const state = page.getState();
  const ok = page.exportIssue({ expectedVersion: state.version, format: "github_markdown" });
  assert.equal(ok.ok, true);
  assert.match(ok.content, /Steps to reproduce/);
  assert.equal(page.exports.length, 1);
});

test("actions register with expected effects", async () => {
  const { registerActions } = await import("../site-actions.js");
  const defs = [];
  registerActions({ register: (d) => defs.push(d) });
  const byName = Object.fromEntries(defs.map((d) => [d.name, d]));
  assert.equal(byName.get_report_state.effect, "read");
  assert.equal(byName.score_report.effect, "read");
  assert.equal(byName.add_evidence.effect, "write");
  assert.equal(byName.export_issue.effect, "irreversible");
  const scored = byName.score_report.execute({ fields: COMPLETE });
  assert.ok(scored.score >= 85);
});

test("bridge shares only score_report, open to every site", async () => {
  const { registerActions } = await import("../bridge/bridge-actions.js");
  const defs = [];
  registerActions({ register: (d) => defs.push(d) });
  assert.equal(defs.length, 1);
  assert.equal(defs[0].name, "score_report");
  assert.equal(defs[0].availability, "bridge");
  assert.deepEqual(defs[0].callerOrigins, ["*"]);
});

test("network file validates with the reference runtime", async () => {
  const network = JSON.parse(await readFile(new URL("../repro_ready.network.json", import.meta.url), "utf8"));
  const result = validateNetwork(new AgentNetwork(network, "repro_ready"));
  const errors = (result?.errors || result?.problems || []).filter(Boolean);
  assert.deepEqual(errors, [], JSON.stringify(result).slice(0, 500));
  const names = network.tools.map((t) => t.name);
  for (const n of ["repro_ready_assistant", "triage_analyst", "repro_writer"]) assert.ok(names.includes(n), n);
});

test("manifest matches network and actions", async () => {
  const manifest = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));
  assert.equal(manifest.networks[0].name, "repro_ready");
  assert.equal(manifest.networks[0].front_man, "repro_ready_assistant");
  assert.deepEqual(manifest.actions.agentTools, ["get_report_state", "score_report", "add_evidence", "export_issue"]);
  assert.equal(manifest.deployment.mode, "static");
  assert.equal(manifest.deployment.browser_mock, false);
});

test("no secrets or TODO markers in published files", async () => {
  for (const f of ["index.html", "repro.js", "script.js", "site.js", "site-actions.js", "agent-manifest.json", "repro_ready.network.json"]) {
    const text = await readFile(new URL(`../${f}`, import.meta.url), "utf8");
    assert.ok(!/TODO|sk-[A-Za-z0-9]{20}|api[_-]?key\s*[:=]\s*["'][^"']+/i.test(text), f);
  }
});
