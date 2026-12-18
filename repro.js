// ReproReady core logic: deterministic bug-report scoring, triage and writing.
// No DOM access at load time, so the page, the action bridge and Node tests
// all share this one module. No LLM key is needed for any of it.

export const FIELD_DEFS = [
  { key: "summary", label: "One-line summary", weight: 15, hint: "What breaks, in one sentence" },
  { key: "steps", label: "Steps to reproduce", weight: 25, hint: "Numbered steps a developer can follow" },
  { key: "expected", label: "Expected result", weight: 15, hint: "What should have happened" },
  { key: "actual", label: "Actual result", weight: 15, hint: "What happened instead, with any error text" },
  { key: "environment", label: "Environment", weight: 15, hint: "Device, OS, browser/app version" },
  { key: "frequency", label: "Frequency", weight: 10, hint: "Always, sometimes, or once" },
  { key: "evidence", label: "Evidence", weight: 5, hint: "Screenshot, video, or log attached or described" },
];

// A small public sample board, shown on the page, used for duplicate checks.
export const SAMPLE_BOARD = [
  { id: "RR-101", title: "Login button does nothing on Safari iOS 17", area: "login", status: "open" },
  { id: "RR-102", title: "Password reset email arrives after 30 minutes", area: "login", status: "open" },
  { id: "RR-103", title: "Checkout total ignores discount code on mobile", area: "checkout", status: "open" },
  { id: "RR-104", title: "Profile photo upload fails for PNG over 5 MB", area: "profile", status: "open" },
  { id: "RR-105", title: "Search results show stale prices after midnight", area: "search", status: "open" },
  { id: "RR-106", title: "App crashes opening notifications on Android 14", area: "notifications", status: "open" },
];

const STOP = new Set("the a an is are was were i it to of on in and or not no my me we you this that with for when then than so very just keep cant cannot don't doesnt".split(" "));

function tokens(text) {
  return new Set(String(text || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)));
}

function fieldQuality(key, value) {
  const v = String(value || "").trim();
  if (!v) return 0;
  if (key === "steps") {
    const lines = v.split(/\n|;/).map((s) => s.trim()).filter(Boolean);
    if (lines.length >= 3 && v.length >= 40) return 1;
    if (lines.length >= 2 || v.length >= 40) return 0.7;
    return 0.4;
  }
  if (key === "frequency") return /always|sometimes|once|every|often|rarely|\d+\s*(of|\/)\s*\d+/i.test(v) ? 1 : 0.5;
  if (v.length >= 30) return 1;
  if (v.length >= 12) return 0.75;
  return 0.45;
}

export function scoreReport(fields = {}) {
  let score = 0;
  const missing = [];
  const weak = [];
  for (const def of FIELD_DEFS) {
    const q = fieldQuality(def.key, fields[def.key]);
    score += Math.round(def.weight * q);
    if (q === 0) missing.push({ key: def.key, label: def.label, hint: def.hint });
    else if (q < 1) weak.push({ key: def.key, label: def.label, hint: def.hint });
  }
  score = Math.min(100, score);
  const grade = score >= 85 ? "developer-ready" : score >= 65 ? "usable" : score >= 40 ? "needs detail" : "too vague";
  return { score, grade, missing, weak };
}

export function suggestSeverity(fields = {}) {
  const text = `${fields.summary || ""} ${fields.actual || ""}`.toLowerCase();
  const freq = String(fields.frequency || "").toLowerCase();
  let severity = "minor";
  let reason = "No blocking impact described yet.";
  if (/crash|data loss|lost|payment|charged|security|leak|locked out|cannot log ?in|can't log ?in|won't open|white screen/.test(text)) {
    severity = "critical"; reason = "Blocks access, payment, or loses data.";
  } else if (/error|fail|broken|does nothing|stuck|blank|wrong total|incorrect/.test(text)) {
    severity = "major"; reason = "A core flow fails or gives a wrong result.";
  } else if (/slow|lag|delay|timeout/.test(text)) {
    severity = "major"; reason = "Performance problem in a user flow.";
  }
  if (severity !== "critical" && /always|every time|100%/.test(freq) && severity === "major") {
    reason += " It happens every time, so priority is high.";
  }
  const priority = severity === "critical" ? "P0" : severity === "major" ? "P1" : "P2";
  return { severity, priority, reason };
}

export function findDuplicates(fields = {}) {
  const mine = tokens(`${fields.summary || ""} ${fields.actual || ""}`);
  if (!mine.size) return [];
  return SAMPLE_BOARD.map((item) => {
    const theirs = tokens(item.title);
    const overlap = [...mine].filter((w) => theirs.has(w));
    const similarity = Math.round((overlap.length / Math.max(1, Math.min(mine.size, theirs.size))) * 100);
    return { ...item, similarity, sharedWords: overlap };
  }).filter((d) => d.similarity >= 34).sort((a, b) => b.similarity - a.similarity).slice(0, 3);
}

export function buildReport(fields = {}) {
  const { score, grade, missing } = scoreReport(fields);
  const sev = suggestSeverity(fields);
  const dupes = findDuplicates(fields);
  const title = String(fields.summary || "Untitled bug").trim();
  const steps = String(fields.steps || "").trim();
  const stepLines = steps ? steps.split(/\n|;/).map((s) => s.trim().replace(/^\d+[.)]\s*/, "")).filter(Boolean) : [];
  const md = [
    `## ${title}`,
    "",
    `**Severity:** ${sev.severity} (${sev.priority}) — ${sev.reason}`,
    `**Report completeness:** ${score}/100 (${grade})`,
    "",
    "### Steps to reproduce",
    ...(stepLines.length ? stepLines.map((s, i) => `${i + 1}. ${s}`) : ["_Not provided yet._"]),
    "",
    "### Expected result",
    String(fields.expected || "_Not provided yet._").trim(),
    "",
    "### Actual result",
    String(fields.actual || "_Not provided yet._").trim(),
    "",
    "### Environment",
    String(fields.environment || "_Not provided yet._").trim(),
    "",
    "### Frequency",
    String(fields.frequency || "_Not provided yet._").trim(),
    "",
    "### Evidence",
    String(fields.evidence || "_None attached yet._").trim(),
  ];
  if (dupes.length) {
    md.push("", "### Possible duplicates", ...dupes.map((d) => `- ${d.id}: ${d.title} (${d.similarity}% similar)`));
  }
  if (missing.length) {
    md.push("", "### Still missing", ...missing.map((m) => `- ${m.label}: ${m.hint}`));
  }
  md.push("", "_Prepared with ReproReady._");
  return { title, markdown: md.join("\n"), score, grade, severity: sev, duplicates: dupes, missing };
}

// Page state shared by the manual UI and the agent actions.
export class ReproPage {
  constructor() {
    this.version = 1;
    this.complaint = "Login is broken, I keep tapping and can't get in";
    this.fields = {
      summary: "Login does not work",
      steps: "",
      expected: "",
      actual: "Tapping login does nothing",
      environment: "",
      frequency: "",
      evidence: "",
    };
    this.exports = [];
  }

  getState() {
    const scored = scoreReport(this.fields);
    return {
      version: this.version,
      complaint: this.complaint,
      fields: { ...this.fields },
      score: scored.score,
      grade: scored.grade,
      missing: scored.missing,
      severity: suggestSeverity(this.fields),
      duplicates: findDuplicates(this.fields),
      sampleBoard: SAMPLE_BOARD,
      exports: this.exports.map((e) => ({ ...e })),
      reportPreview: buildReport(this.fields).markdown,
    };
  }

  addEvidence(args = {}) {
    const allowed = new Set(FIELD_DEFS.map((f) => f.key));
    const updates = {};
    for (const [k, v] of Object.entries(args.fields || {})) {
      if (!allowed.has(k)) return { ok: false, reason: `Unknown field: ${k}`, field: k };
      if (typeof v !== "string" || v.length > 2000) return { ok: false, reason: `Field ${k} must be text up to 2000 characters.`, field: k };
      updates[k] = v;
    }
    if (typeof args.complaint === "string" && args.complaint.trim()) {
      if (args.complaint.length > 1000) return { ok: false, reason: "Complaint is too long.", field: "complaint" };
      this.complaint = args.complaint.trim();
    }
    if (!Object.keys(updates).length && !args.complaint) {
      return { ok: false, reason: "Give at least one field to update." };
    }
    Object.assign(this.fields, updates);
    this.version += 1;
    return { ok: true, ...this.getState() };
  }

  checkExport(args = {}) {
    if (args.expectedVersion !== this.version) {
      return { ok: false, reason: `Report changed since you read it (version ${this.version}). Read the state again and retry.` };
    }
    if (!String(this.fields.summary || "").trim() && !this.complaint) {
      return { ok: false, reason: "Add a summary before exporting." };
    }
    return { ok: true, score: scoreReport(this.fields).score, title: this.fields.summary || this.complaint };
  }

  exportIssue(args = {}) {
    const check = this.checkExport(args);
    if (!check.ok) return check;
    const format = args.format === "plain_text" ? "plain_text" : "github_markdown";
    const report = buildReport(this.fields);
    const content = format === "plain_text" ? report.markdown.replace(/^#{2,3}\s/gm, "").replace(/\*\*/g, "") : report.markdown;
    const receipt = {
      exportId: `RR-EXPORT-${this.exports.length + 1}`,
      format,
      title: report.title,
      score: report.score,
      exportedAt: new Date().toISOString(),
    };
    this.exports.push(receipt);
    this.version += 1;
    return { ok: true, ...receipt, content, version: this.version };
  }
}

export const App = { page: new ReproPage() };
