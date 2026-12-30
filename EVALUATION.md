# Relay reminder evaluation

## Live run · December 30, 2026

Six requests to Gemini 3.1 Flash-Lite using the supplied, unchanged Project 1 workbook. One attempt per recipient, no retries. No stored drafts, external examples or additional contact data were used. The evaluation used the workbook's date of December 29, 2026 and selected the requester on the listed seed row where a choice was needed. The application generated previews in memory. No messages were sent.

**Four of six requests produced previews. Two were rejected by local validation.** All five item lines across the four previews had the correct item ID, project and due date. Two previews included an unsupported end-of-day deadline. These are findings from a small diagnostic run, not an accuracy estimate for the final version.

| Seed | Scenario | Observed result before follow-up fixes |
| --- | --- | --- |
| OI-009 | Friendly | Correct item and date. The model mentioned an upcoming filing that the source did not establish. |
| OI-007 | Firm | Asked for an expected delivery date. The model overstated the severity of the delay. |
| OI-024 | Two items, different dates | Local validation rejected the response. No preview. |
| OI-001 | Four items across projects, multiple requesters | Local validation rejected the response. No preview. |
| OI-005 | Escalation with another item still waiting | OI-005 appeared with the correct dependency and CC. OI-006 was excluded. The model added an unsupported end-of-day deadline. |
| OI-011 | Missing escalation contact | OI-011 and OI-012 appeared. The missing CC prevented approval. The model added an unsupported end-of-day deadline. |

The two rejected responses returned the same generic validation error. The rejected raw outputs were not retained, so the exact causes are unknown. A preview only indicates that the checks in place at that time passed. The prose still needed review.

## Corrections and offline verification

An earlier isolated test swapped the due dates for OI-024 and OI-025. Both dates appeared in the message, so the original whole-message check missed the swap. The current generator verifies each ID/date pair, rejects duplicate or missing entries, and assembles item descriptions, projects, deadlines and escalation dependencies from the original rows. The editor checks common manual date swaps, too.

After the live run, the prompt and wording checks were tightened to catch phrases including “by the end of the day” and unsupported statements about filings or critical delays. The regression suite exercises rejection of swapped dates, omitted and duplicate items, unknown IDs and invented deadlines. It also tests partial receipt, stale drafts, waiting items and missing CC. These tests use controlled inputs and do not count as live model results. The revised prompt has not been evaluated in a second live run. Natural-language checks can miss unsupported claims or flag valid wording. Human approval remains required.

## Reproduction

The opt-in runner in src/lib/evaluation.test.ts checks the original file digest and reads only the supplied workbook. It uses the current code, so outputs can differ. Its test completion indicates the runner finished, not that every response passed validation. Inspect each logged result and compare the wording against the original spreadsheet.

With dependencies installed, a local API key configured and RELAY_SAMPLE set as described in README.md, the following PowerShell command makes up to six new API requests. It consumes quota.

```powershell
$env:RELAY_LIVE = "official-six"
try {
  node --env-file=.env.local node_modules/vitest/vitest.mjs run src/lib/evaluation.test.ts --reporter=verbose
} finally {
  Remove-Item Env:RELAY_LIVE
}
```
