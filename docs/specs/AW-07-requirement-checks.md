# AW-07 Requirement consistency checks

**Priority** P1 · **Size** S · **Depends on** – (uses the v0.1 model)

## Why

Review rules currently match on what's *drawn*. The `.azweave` model also records what's *intended*: availability, RTO/RPO, residency, region and redundancy. Questions that compare the two are what a senior architect would ask, and they can't be generated from a picture.

## Scope

Add model-based review checks in `src/intelligence/intelligence.mjs` that run only when `model` is present. They're discussion questions with Microsoft sources, never pass/fail verdicts.

## Design

Add a `modelChecks` array in `src/intelligence/guidance.mjs`, using the existing `entry()` helper so that each check gets `id`, `title`, `appliesWhen`, `rationale` and `sources`. `review()` evaluates them after `evaluate()` and appends findings in the same shape (`{...rule,ids,evidence,question,pillar}`).

| ID | Condition | Question | Pillar |
| --- | --- | --- | --- |
| `residency-region` | `requirements['data-residency']` is set and a service `region` belongs to a geography outside it | "Does {id} in {region} store or replicate data covered by the {residency} residency requirement?" | Governance |
| `residency-unplaced` | Residency is set and a durable-state service (role `Storage`) has no `region` | "Where will {id} store its data and backups?" | Governance |
| `availability-redundancy` | `availability` ≥ 99.9 and a Compute or Storage service has no `redundancy` | "Which redundancy for {id} supports the {availability} target, including its dependencies?" | Reliability |
| `rpo-redundancy` | `recovery-point` ≤ 1h and a Storage service has no `redundancy` | "How will {id} meet a {rpo} recovery point: backups, geo-replication or both?" | Reliability |
| `identity-unused` | A service has `identity`, none of its outgoing connections declares `authentication` and no incoming connection uses that identity | "Which connections from {id} use its {identity} identity?" | Security |
| `auth-without-identity` | A connection has `authentication: managed-identity` and its source service has no `identity` | "Which managed identity does {src} use to reach {dst}?" | Security |

**Geography data.** Add `src/intelligence/regions.mjs` with a small static map of common Azure region names (`westeurope`, `northeurope`, `swedencentral`, `germanywestcentral`, `francecentral`, `uksouth`, `eastus`, `eastus2`, `westus2`, `westus3`, `centralus`, `brazilsouth`, `australiaeast`, `japaneast`, `southeastasia`, `centralindia`, etc.) to a geography code (`EU`, `UK`, `US`, `BR`, `AU`, `JP`, `APAC`, `IN`). Treat residency values case-insensitively. An unknown region or residency value means **no finding**: never guess. Cite the Azure geographies page as the source.

**Durations.** Add a `durationSeconds()` helper next to `validate()` in `azweave.mjs`, export it, and use it for the `≤ 1h` comparison. It must accept every form that `validate()` accepts.

Each new source goes in `guidance-sources.mjs` (Well-Architected reliability, redundancy and disaster recovery pages, the data residency page, and managed identities overview). Run `npm run check:guidance`.

## Files

- `src/intelligence/guidance.mjs`, `src/intelligence/guidance-sources.mjs`, new `src/intelligence/regions.mjs`, `src/intelligence/intelligence.mjs`, `src/core/azweave.mjs` (export `durationSeconds`).
- `test/intelligence.test.mjs`.
- `docs/AZWEAVE.md` (one paragraph: "Review compares declarations").

## Acceptance

1. `data-residency: EU` with `region: eastus` on `db` produces `residency-region` with `ids:['db']`. With `westeurope`, there's no finding.
2. `region: mars-1` produces no residency finding.
3. `availability: 99.95%` with an App Service that has no `redundancy` produces `availability-redundancy`. `redundancy: zone` removes it.
4. `recovery-point: PT30M` triggers `rpo-redundancy` for SQL without redundancy. `recovery-point: 4h` doesn't.
5. The Orders API example (identity plus managed-identity edge) produces neither `identity-unused` nor `auth-without-identity`. Removing `identity:` produces `auth-without-identity`.
6. `.d2` sources produce none of these findings.
7. `architecture_guidance` search finds each new rule by its ID.

## Out of scope

SKU capability checks (whether a tier supports zones). Those need per-service data and belong in a later spec.
