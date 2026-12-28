# Check an architecture in CI

Run the same base-diagram checks as the **Requirements** workspace and the read-only MCP tool [`evaluate_architecture`](MCP.md#trace-requirements). The command needs a local AzWeave checkout, Node.js 22.12 or later and the built catalogs. It runs offline without a server, account or AI provider.

From the checkout root, try the synthetic [Orders API](../examples/Orders%20API%20decisions.azweave) and [companion](../examples/ci/Orders%20API%20decisions.spec.json):

```sh
node bin/azweave.mjs check "examples/Orders API decisions.azweave" --spec "examples/ci/Orders API decisions.spec.json" --strict
```

The API identity and SQL authentication checks both return `satisfied`. For one machine-readable report, use `--format json`. The npm equivalent needs `--silent` to suppress npm's banner:

```sh
npm run --silent check:architecture -- Orders.azweave --spec Orders.spec.json --format json
```

## Inputs

Supply one `.azweave` file and `--spec FILE` containing its [requirements companion](AZWEAVE.md#requirements-companion). Paths are relative to the current directory or absolute. The command reads only explicitly selected local files. It never searches beside the diagram or in `AZWEAVE_DIR`, opens references inside documents, or saves inputs or approvals.

| Option | Meaning |
| --- | --- |
| `--format text` or `--format json` | Text by default. One report on stdout. Human diagnostics go to stderr. |
| `--strict` | Use the strict exit decision. Both decisions and review readiness appear in either mode. |
| `--evidence FILE` | A [bundle of user-supplied measurements](AZWEAVE.md#evidence). Requires `--as-of`. |
| `--as-of UTC` | An explicit evaluation time such as `2026-12-18T09:30:00Z`. The command never chooses a time. |
| `--baseline FILE` | Compare an approved [baseline](AZWEAVE.md#baselines) with this design and companion. |
| `--policy FILE` | Repeat once for each [pinned pack](AZWEAVE.md#policy-packs). Missing, duplicate, incomplete or changed packs exit 2 before checks run. |

```sh
node bin/azweave.mjs check Orders.azweave --spec Orders.spec.json --evidence drill.json --as-of 2026-12-18T09:30:00Z --baseline approved.json --strict --format json
```

To try the policy workflow, use this [synthetic companion](../examples/policies/orders.spec.json) with the Orders SQL connection:

```sh
node bin/azweave.mjs check "examples/Orders API private.azweave" --spec examples/policies/orders.spec.json --policy examples/policies/orders.json --strict
```

`orders:sql-private:orders-db` is satisfied. The `api-identity` exclusion is listed separately. CI shows pack IDs, versions, digests and excluded rule IDs. Review the full rationale in Intelligence or `evaluate_architecture`. Conflicting rules fail both modes even for advisory checks.

## Interpret the result

| Condition, highest precedence first | Default | Strict |
| --- | ---: | ---: |
| Invalid arguments or inputs, broken links, compilation or execution error | 2 | 2 |
| Agreed mandatory violation (model or observation), or an unresolved conflict between checks, with or without a policy pack | 1 | 1 |
| Agreed mandatory unknown, missing model check, missing current evidence, uncovered agreed mandatory requirement, or unanswered question listed in `blockingQuestions` | 0 | 1 |
| Otherwise | 0 | 0 |

`readiness.status` is `invalid` for errors, `incomplete` for review blockers and `ready` when the design can proceed to review. `readiness.defaultExitCode` and `readiness.strictExitCode` are the two decisions. For example, removing the connectivity declaration from a checked connection gives `unknown`: the default command exits 0, strict exits 1 and both report `incomplete`. A draft with no agreed mandatory requirements also remains incomplete, even though both modes exit 0. Proposed, recommended and optional results are informational. Only explicitly blocking questions affect readiness.

Readiness concerns the declared design and any supplied evidence. A reviewer still has to accept mandatory review criteria and explicitly approve a baseline. The command cannot establish deployed behavior or attest a measurement.

### JSON and privacy

`exitCode` matches the process status, `strict` names the selected mode, and `readiness` includes `blockers` (IDs and codes) and `diagnostics` (input, code and sometimes a record pointer). `results` lists model checks first, then observations, each sorted by ID. Each row gives `id`, `requirement`, `basis`, `outcome`, `gating` and a short `reason` code or `null`. For example:

```json
{"id":"sql-path","requirement":"sql-private","basis":"model","outcome":"unknown","gating":true,"reason":"connectivity-unavailable"}
```

Completed evaluations include separate `counts` for each basis, `designDigest`, `policyDigests` and the number of `excludedBoards`. An early error can leave `results` empty. The CLI emits a reduced summary: source text, target names, expected and observed values, measurement details, reviewer names, file paths and exception messages are omitted. Use non-sensitive requirement, check and blocking question IDs. CI systems may log the command line separately. Keep private paths out of workflow commands.

With `--baseline`, `impact.requirements` lists affected requirement IDs and `impact.reasons` gives reasons by ID, such as `target-changed`, `target-removed` or `requirement-or-goal-edited`. Layout-only changes give empty lists. A changed design prompts review without changing the exit code by itself. An invalid or unapproved baseline exits 2. Use **Deliver → Baseline & approval** or [`verify_baseline`](MCP.md#review-and-baseline-a-revision) for the full diff.

## GitHub Actions example

Copy [architecture.yml](../examples/ci/architecture.yml) to `.github/workflows/` in an AzWeave checkout to run the strict example on pull requests. The sample uses read-only repository access, a disposable library, a pinned Node version, `npm ci` with the committed lockfile and the local CLI. No branch protection or credentials are configured.

Installation and the first build may download dependencies and checksum-pinned icon archives. For an offline runner, provision the locked dependencies and catalogs ahead of time or supply local archives via `AZWEAVE_ICON_ARCHIVES` as described in [installation](INSTALL.md). The check itself needs no downloads.
