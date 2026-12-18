// Actions ReproReady shares with other agent sites through its action bridge.
// score_report is a public deterministic read: it returns only what the public
// page computes, so every site may call it. No visitor data is shared.
import { scoreReport, suggestSeverity, findDuplicates } from "../repro.js";

class BridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register(BridgeActions.scoreAction());
  }

  static scoreAction() {
    return {
      name: "score_report",
      description: "Score a bug report's completeness from 0 to 100 and return missing details, suggested severity and possible duplicates. Deterministic, changes nothing. Call it with the fields you have so far to decide what to ask next.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object", additionalProperties: false, required: ["fields"],
        properties: {
          fields: {
            type: "object", additionalProperties: false,
            properties: {
              summary: { type: "string", maxLength: 2000 },
              steps: { type: "string", maxLength: 2000 },
              expected: { type: "string", maxLength: 2000 },
              actual: { type: "string", maxLength: 2000 },
              environment: { type: "string", maxLength: 2000 },
              frequency: { type: "string", maxLength: 2000 },
              evidence: { type: "string", maxLength: 2000 },
            },
          },
        },
      },
      execute: (args) => {
        const scored = scoreReport(args.fields || {});
        return { ...scored, severity: suggestSeverity(args.fields || {}), duplicates: findDuplicates(args.fields || {}) };
      },
    };
  }
}

export const registerActions = BridgeActions.registerActions;
