# Spec-driven Architecture delivery track

**Proposed engineering specifications for AzWeave.** These documents describe future behavior, except where a spec is marked done. [SDA-01](SDA-01-requirements.md) is done: the companion's requirements section, its parser and a read-only list. [SDA-02](SDA-02-traceability.md) is done: links, coverage, change impact and the read-only `evaluate_architecture` tool. [SDA-04](SDA-04-fitness-functions.md) is done: checks on declared model fields, in the same tool and in Intelligence. [SDA-03](SDA-03-baselines.md) is done: review candidates, named approval and baseline records, in Intelligence and the `prepare_baseline`, `verify_baseline` and `approve_baseline` tools. No evidence, policy pack or command described here exists yet.

An architect should be able to answer three questions from a reviewed revision. Which requirement led to this decision? Which parts of the design would a change affect? What evidence would establish that the implementation meets the requirement?

## Delivery order

| Spec | Priority | Depends on | Outcome |
| --- | --- | --- | --- |
| [SDA-01](SDA-01-requirements.md) | P0 | AW-01, AW-02, AW-03 | Capture architecture requirements |
| [SDA-02](SDA-02-traceability.md) | P0 | SDA-01, AW-02, AW-03 | Trace requirements to decisions and model elements |
| [SDA-04](SDA-04-fitness-functions.md) | P0 | SDA-02, AW-07 | Evaluate explicit architecture constraints |
| [SDA-03](SDA-03-baselines.md) | P0 | SDA-02, AW-04, AW-06 | Review and baseline an architecture revision |
| [SDA-05](SDA-05-evidence.md) | P1 | SDA-04 | Record evidence and verification limits |
| [SDA-06](SDA-06-policy-packs.md) | P1 | SDA-04, SDA-05 | Reuse versioned architecture policies |
| [SDA-07](SDA-07-cli-ci.md) | P1 | SDA-04, SDA-05 | Run architecture checks in CI |
| [SDA-08](SDA-08-implementation-contract.md) | P1 | SDA-03, SDA-05, AW-05 | Export a reviewed implementation contract |
| [SDA-09](SDA-09-spec-kit.md) | P2 | SDA-08 | Pass architecture constraints to GitHub Spec Kit |
| [SDA-10](SDA-10-architecture-drift.md) | P2 | SDA-08, SDA-05 | Compare approved intent with implementation evidence |

1. **Prove the review workflow.** Complete AW-04 alongside SDA-01 and SDA-02. Use the Orders example below to test links and SDA-04 checks. Integrate AW-05 and AW-06 as they land. Add SDA-03 approval after semantic diffs are available.
2. **Make results reproducible.** Add SDA-05 evidence, then SDA-06 policies and SDA-07 CI. Compare the editor, CLI and MCP against identical inputs.
3. **Test the handoff.** Export SDA-08, pilot SDA-09 with a delivery engineer and use SDA-10 to flag a changed region in a synthetic snapshot. Repeat with AW-20 Fabric and Foundry examples before broadening service coverage.

## Shared contract

### Input and compatibility

For the pilot, pair a single base-view `.azweave` source with an explicitly supplied `<stem>.spec.json`. Use a separate JSON schema so requirements can precede the drawing and existing D2 and AzWeave files retain their meaning. The model remains authoritative for service fields and workload goals. The companion owns requirement identities, links and checks. Do not introduce a second inline requirements grammar. Revisit inline syntax with the [language roadmap](../LANGUAGE_ROADMAP.md) after the pilot.

Use a shared pure function accepting source text and supplied JSON values. The editor reads user-selected files, CLI reads explicit inputs and read-only MCP accepts inline content. Never resolve imports, paths or URLs from document content. No network, LLM or Azure sign-in is needed. Keep existing tools compatible. The initial slice needs no new server-side storage.

Use schemaVersion 1. Require requirements. Optional arrays default to empty. Introduce links, blockingQuestions (question IDs), checks, policyBindings and exclusions with their respective specs. Reject unsupported sections with an actionable diagnostic rather than silently skipping them. A producer emits only supported sections. Add schema tests as each section lands. Use lowercase kebab-case record IDs, unique within a collection. Existing dotted node IDs remain unchanged. Targets have exactly one key, such as `{"node":"db"}`, `{"decision":"sql-auth"}`, `{"question":"sql-network"}` or the edge form below.

### Review and approval

Each requirement has one verification method. Default to review in SDA-01. Enable model with SDA-04 and observation with SDA-05. A review requirement needs the reviewer's recorded acceptance against its ID and criterion at approval. A model requirement needs at least one applicable check. An observation requirement needs current evidence. All additional mandatory checks must also be satisfied. Record coverage, evidence and reviewer acceptance separately. An agreed decision alone cannot override a failing check. Keep advisory guidance in AW-07 and record discussion through AW-04.

Reject malformed inputs before evaluation. For valid inputs, list all blockers by ID. Include missing verification, broken traceability, policy conflicts, mandatory violations and unknowns, and explicitly blocking questions without an answer. Require a named approver even with zero blockers. Record the number of mandatory requirements and require at least one for an approved baseline. Preserve exploratory designs without this restriction.

### Reproducibility

Use SHA-256 over UTF-8 canonical JSON. Sort object keys by Unicode code point, sort ID-keyed sets by ID, preserve ordered arrays including parallel edges, use compact JSON with no trailing newline and reject non-finite numbers. Omit transient editor state, coordinates, source line numbers and presentation metadata from semantic hashes. Preserve model fields, IDs, containment, operation labels and edge direction. Record exact source hashes separately.

The design digest covers normalized graph, goals, decisions, questions, companion, effective policy digests, catalog revision and evaluator version. The candidate digest adds evidence hashes, report and explicit evaluation time. Approval records reference that candidate. Hash the approved record separately to obtain the baseline digest. Avoid circular hashes. Compute freshness again on export and report expiry without rewriting history.

### Orders API example

Create two explicit services named `api` and `db` using App Service and Azure SQL Database in a synthetic copy of the Orders API. Use one directed api to db connection with connectivity set to private-endpoint. The companion below is the target fixture through SDA-04. For SDA-01 omit links, checks and verification. For SDA-02 add links.

```json
{
  "schemaVersion": 1,
  "requirements": [
    {
      "id": "sql-private",
      "statement": "The Orders API must use a private endpoint for SQL.",
      "kind": "constraint",
      "priority": "mandatory",
      "status": "agreed",
      "acceptance": "The API to SQL connection declares private-endpoint.",
      "verification": "model"
    },
    {
      "id": "audit-owner",
      "statement": "Assign responsibility for reviewing order audit logs.",
      "kind": "functional",
      "priority": "mandatory",
      "status": "agreed",
      "acceptance": "Record an agreed decision naming the responsible team.",
      "verification": "review"
    }
  ],
  "links": [
    {
      "requirement": "sql-private",
      "target": {
        "edge": {
          "src": "api",
          "dst": "db",
          "index": 0
        }
      }
    }
  ],
  "checks": [
    {
      "id": "sql-path",
      "requirement": "sql-private",
      "target": {
        "edge": {
          "src": "api",
          "dst": "db",
          "index": 0
        }
      },
      "field": "connectivity",
      "op": "eq",
      "expected": "private-endpoint"
    }
  ]
}
```

| Edit | Expected review |
| --- | --- |
| Initial fixture | 1/2 traced. sql-path satisfied. audit-owner blocks approval. |
| Link audit-owner to an agreed decision naming the team | 2/2 traced. Reviewer acceptance still required. |
| Change connectivity to public | sql-path violated. Approval blocked. |
| Remove connectivity | sql-path unknown. Approval still blocked. |
| Restore private-endpoint and record acceptance | Eligible for explicit approval if no other blockers exist. |
| Move a node after approval | No semantic change. |
| Remove the connection after approval | Broken reference and impacted sql-private. Historical baseline unchanged. |

## Definition of done

Translate each numbered acceptance case into an automated test. Follow the [repository rules](README.md#rules-for-every-spec) for build, isolated fixtures, MCP registration, editor testing and documentation. Keep customer files and local exports out of tests. All paths in the specs are proposed implementation locations. Mark delivery status in the shared backlog when work starts or lands.
