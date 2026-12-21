---
name: kodus-cockpit-usage
description: Use when the user asks for Kodus metrics or spend — delivery metrics (cycle time, lead time, deploy frequency, bug ratio, PR size), Kody review metrics (implementation rate, feedback, ignored criticals, repository or rule health), delivered-as-asked and code hotspots, or token usage and cost by day, PR, developer, review run or model — via `kodus cockpit <tab>` and `kodus usage tokens`.
---

# Kodus Cockpit and Token Usage

## Goal

Answer questions about the team's review metrics and LLM spend from the terminal, instead of sending the user to the web app. Each command calls the same endpoints the Cockpit and Token Usage pages render, with the logged-in user's permissions, so the numbers match the browser for the same team, period and filters.

## Workflow

Run the Kodus CLI commands yourself, unless the user asks otherwise.

1. These commands need a logged-in user (team keys do not cover them). If a command fails with an auth error, ask the user to run:

```bash
kodus auth login
```

2. Pick the command from the question.

| Question about                                                                                                                                  | Command                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Deploys, cycle/lead time, bug ratio, PR size, PRs opened vs closed, PRs per developer, team activity                                            | `kodus cockpit productivity`                                  |
| Kody's suggestions implemented, by category/severity/custom agent, change markers, 👍/👎, ignored criticals, review outcomes, repo/rule health  | `kodus cockpit kodus-review`                                  |
| Individual delivered suggestions (drill-down by status, severity, category, Kody Rule, custom agent, repo or search text)                       | `kodus cockpit suggestions`                                   |
| PRs checked against their task (business logic validation)                                                                                      | `kodus cockpit intent`                                        |
| Areas of a repository that change most and carry bug fixes                                                                                      | `kodus cockpit code-areas --repo owner/name`                  |
| Tokens, cost, previous-period comparison                                                                                                        | `kodus usage tokens --by daily\|pr\|developer\|review\|model` |

3. Translate the period and scope into flags.

- `--from YYYY-MM-DD --to YYYY-MM-DD`. Default is the last 15 days, the same default as the web app. Convert "last month", "this week", "since October" into explicit dates.
- `--repo owner/name` (or the repository id) to scope to one repository. Without it, the Cockpit covers all repositories.
- `--team <name|id>` when the organization has more than one team; the error lists the teams.
- Suggestions explorer only: `--status implemented|partially_implemented|not_implemented|not_measured`, `--severity critical|high|medium|low`, `--category <name>`, `--rule <ruleId>`, `--agent <agentId>`, `--search <text>`, `--page <n>`, `--page-size <1-100>`.
- Usage only: `--developer <name>`, `--pr <number>`.

```bash
kodus cockpit productivity --from 2026-10-01 --to 2026-10-31 --json
kodus cockpit suggestions --status not_implemented --severity critical --from 2026-10-01 --to 2026-10-31 --json
kodus usage tokens --by model --from 2026-10-27 --to 2026-11-02 --json
```

4. Read the JSON and answer the question.

- `kodus cockpit <tab>` returns `{ tab, team, range, repository, metrics, errors }`. `metrics` holds one payload per card, keyed by name (`deployFrequency`, `prCycleTime`, `implementationRateWeekly`, `implementationRateByCustomAgent`, `timelineMarkers`, ...). A metric whose endpoint failed is `null` and listed in `errors`; say it is unavailable rather than reporting zero.
- `kodus cockpit suggestions --json` returns `{ team, range, repository, filters, total, page, pageSize, items }`. Each item has `suggestionId`, `repository`, `filePath`, `category`, `severity`, `implementationStatus`, `notMeasured`, `summary`, `existingCode`, `improvedCode`, `prNumber`, `createdAt`, `customAgentId`, and `customAgentName`. Use it to explain *why* a rate moved or which exact findings were not implemented.
- Review-analytics rates (`rate`, `negativeRate`, `successRate`, `metRate`) are fractions 0..1. The bug-ratio highlight `ratio` is already a percentage.
- The implementation rate shown on the Kodus Review card is the sum of `implemented` over the sum of `sent` across `implementationRateWeekly`.
- `kodus usage tokens` returns `{ summary, previousPeriod, rows, byTaskArea, activeDays, pullRequests }`. `summary.totalCost.total` is the cost in USD; `rows` is the breakdown chosen with `--by`.

## Output Guidance

- Always use `--json` and summarize; quote the period and scope you used.
- Compare with the previous period when the payload has it (`comparison.percentageChange`, `previousPeriod`).

## Safety Notes

- Read-only commands. A 403 means the user's role or plan has no access to the Cockpit or Token Usage; tell them, and stop there with the credentials they have.
