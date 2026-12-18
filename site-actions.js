// Registers ReproReady's operations with the agent runtime.
// Only names in agent-manifest.json actions.agentTools become website_* tools.
import { App, scoreReport, suggestSeverity, findDuplicates, buildReport } from "./repro.js";

const FIELDS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    summary: { type: "string", maxLength: 2000, description: "One-line summary of what breaks." },
    steps: { type: "string", maxLength: 2000, description: "Steps to reproduce, one step per line." },
    expected: { type: "string", maxLength: 2000, description: "What should have happened." },
    actual: { type: "string", maxLength: 2000, description: "What happened instead, with any error text." },
    environment: { type: "string", maxLength: 2000, description: "Device, OS, browser or app version." },
    frequency: { type: "string", maxLength: 2000, description: "How often it happens, such as always or 3 of 5 tries." },
    evidence: { type: "string", maxLength: 2000, description: "Screenshot, video or log evidence, attached or described." },
  },
};

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.getStateAction());
    actions.register(SiteActions.scoreAction());
    actions.register(SiteActions.addEvidenceAction());
    actions.register(SiteActions.exportAction());
  }

  static getStateAction() {
    return {
      name: "get_report_state",
      description: "Read the current bug report on this page: complaint, fields, completeness score, missing details, severity, possible duplicates, sample board, exports and version. Call it before answering about the report, and again in each turn that needs it: the visitor can also use the page.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }

  static scoreAction() {
    return {
      name: "score_report",
      description: "Score a bug report's completeness from 0 to 100 and return missing details, suggested severity and possible duplicates. Deterministic, changes nothing. Call it with the fields you have so far to decide what to ask next.",
      effect: "read",
      inputSchema: {
        type: "object", additionalProperties: false, required: ["fields"],
        properties: { fields: FIELDS_SCHEMA },
      },
      execute: (args) => {
        const scored = scoreReport(args.fields || {});
        return { ...scored, severity: suggestSeverity(args.fields || {}), duplicates: findDuplicates(args.fields || {}) };
      },
    };
  }

  static addEvidenceAction() {
    return {
      name: "add_evidence",
      description: "Update the visible bug report with details the visitor gave: complaint and any of summary, steps, expected, actual, environment, frequency, evidence. Keeps fields you do not pass. Returns the updated state with score and new version. Does not export.",
      effect: "write",
      inputSchema: {
        type: "object", additionalProperties: false,
        properties: {
          complaint: { type: "string", maxLength: 1000, description: "The visitor's complaint in their own words." },
          fields: FIELDS_SCHEMA,
        },
      },
      execute: (args) => App.page.addEvidence(args),
    };
  }

  static exportAction() {
    return {
      name: "export_issue",
      description: "Export the current bug report as a final GitHub Markdown or plain-text issue. First make the report as complete as the visitor can, then in the turn you call it, first call website_get_report_state and wait for its result: this needs its current version. The browser asks the visitor to confirm before it runs. Returns the export receipt and the full report text.",
      effect: "irreversible",
      inputSchema: {
        type: "object", additionalProperties: false, required: ["expectedVersion"],
        properties: {
          expectedVersion: { type: "integer", minimum: 0, description: "The latest version in this turn, from website_get_report_state or a later update." },
          format: { type: "string", enum: ["github_markdown", "plain_text"], description: "Export format. Default github_markdown." },
        },
      },
      execute: (args) => App.page.exportIssue(args),
    };
  }
}

export const registerActions = SiteActions.registerActions;
export { buildReport };
