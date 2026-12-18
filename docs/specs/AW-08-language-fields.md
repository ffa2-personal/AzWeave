# AW-08 More language fields

**Priority** P2 · **Size** M · **Depends on** AW-01 · **Status** Done on `feature/authoring-adoption`

## Why

Real design conversations cover ownership, environments, data sensitivity and performance targets. These are the facts SEs currently keep in side notes. Each new field should create a review question, an export column or a Bicep input. Otherwise, don't add it.

## Scope

New fields, all v0.2-only, all optional:

| Where | Field | Values | Used by |
| --- | --- | --- | --- |
| service | `owner` | Text | Summary (AW-05), questions default owner |
| service | `environment` | `dev`, `test`, `prod`, or text | Summary, Bicep parameter (AW-12) |
| service | `tier` | Text; the existing `sku` stays. `tier` is the human description, such as "General Purpose 4 vCore" | Summary, Pricing (AW-14) |
| boundary | `owner` | Text | Landing zone question evidence |
| connection | `data` | `public`, `internal`, `confidential`, `restricted` | Review rule `sensitive-public` |
| connection | `encryption` | Text, such as `TLS 1.2` | Summary |
| requirements | `latency` | A duration, such as `200ms` (add `ms` to the duration grammar) | Review capacity question evidence |
| requirements | `throughput` | A number with a unit `/s`, `/m` or `/h`, such as `500/s` | Review capacity question evidence |

## Design

- Extend `serviceFields`, `boundaryFields`, `edgeFields` and `goals` in `src/core/azweave.mjs`. Gate the new names with `since('0.2')` from AW-01, so that in v0.1 they remain D2 children exactly as today.
- Validation:
  - `data` is an enum (warn `invalid-field`).
  - `latency` uses the duration grammar extended with `ms`. Update `durationSeconds()` from AW-07 if it exists.
  - `throughput` matches `^\d+(?:\.\d+)?\s*/\s*[smh]$`.
- Update the typo-diagnostic field lists (AW-01).
- Review (`src/intelligence/intelligence.mjs`):
  - When `latency` or `throughput` is declared, the existing `capacity` finding gets the targets appended to its evidence and its question becomes "How was {throughput} at {latency} validated?". This follows the pattern already used for `restore`.
  - New check `sensitive-public`: a connection with `data` of `confidential` or `restricted` and `connectivity: public` asks "Is public network access acceptable for {data} data between {src} and {dst}?". Cite a Well-Architected security networking source.
- The Model panel shows the new fields.

## Files

- `src/core/azweave.mjs`, `src/intelligence/intelligence.mjs`, `src/intelligence/guidance.mjs`, `src/intelligence/guidance-sources.mjs`, `src/editor/intelligence.js`.
- `test/azweave.test.mjs`, `test/intelligence.test.mjs`.
- `docs/AZWEAVE.md` (tables).

## Acceptance

1. v0.2 source using every new field compiles with no warnings, and the model contains them.
2. The same fields under v0.1 render as D2 children (today's behavior). The test asserts that the shape `api.owner` exists.
3. `data: secret` gives `invalid-field`. `latency: 200ms` is valid. `throughput: fast` gives `invalid-field`.
4. A `confidential` edge with `connectivity: public` produces `sensitive-public`. With `private`, it doesn't.
5. With `latency: 200ms` and `throughput: 500/s`, the `capacity` finding mentions both.

## Out of scope

Cost data (AW-14). Tags. Custom user-defined fields.
