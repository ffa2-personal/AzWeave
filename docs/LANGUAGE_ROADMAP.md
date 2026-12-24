# AzWeave language roadmap

**LANG-01 through LANG-09 are implemented locally.** The numbered backlog is complete at preview scope. Next, try an unfamiliar design with a workshop team before expanding the syntax. Track missing cases such as multiple asset references on one call, multiple simultaneous failures and measured objectives separately.

The [0.7 preview](AZWEAVE.md#design-intent) delivers LANG-05 through LANG-08. Open [Order intent](../examples/Order%20intent.azweave) in **Review → Intent** or use [MCP](MCP.md#design-intent). Trace an asset to a read and write, compare requested permissions, simulate a failed write and check which decision depends on overdue demand assumptions. These results describe declarations only.

The [0.6 preview](AZWEAVE.md#interaction-and-delivery) adds LANG-04. [Order interactions](../examples/Order%20interactions.azweave) uses HTTPS for a request, an event and a batch transfer. Studio and MCP can change each independently. Review asks about duplicates only for explicit `at-least-once` delivery. An omitted setting stays unknown and `exactly-once` records design intent only.

The [0.5 preview](AZWEAVE.md#scoped-latency-objectives) adds LANG-03. [Checkout objectives](../examples/Checkout%20objectives.azweave) declares a 250ms checkout target, a 100ms order status target and an independent API limit. Both journeys previously shared the same workload goal. The [companion](../examples/Checkout%20objectives.spec.json) now links requirements by objective ID. These are design targets. Measurements, availability objectives and throughput objectives remain open.

The [0.3 language preview](AZWEAVE.md#named-operations) is implemented locally. Name a call once and use that name in decisions, questions and MCP edits. The [Orders example](../examples/Order%20operations.azweave) shows why this matters when two operations share endpoints. Existing files keep their own version.

The [0.4 preview](AZWEAVE.md#named-journeys) adds LANG-02. [Checkout journeys](../examples/Checkout%20journeys.azweave) uses separate read and write paths with parallel calls. Studio and MCP resolve the same steps, even after reordering. Branching remains open.

[LANG-09](AZWEAVE.md#attached-documentation) adds private Markdown notes and named snippets to both file formats. The companion keeps raw content out of diagram source and public exports. No new header or reserved keyword is needed.

[AW-31](specs/AW-31-compatibility.md) now includes a [versioned corpus](../test/conformance/) and an explicit [upgrade preview](MCP.md#language-upgrades). The corpus compares plain D2 output, models, rendered IDs and diagnostics against pinned expectations. Run `node --test test/conformance.test.mjs test/migration.test.mjs` with a disposable library. [Studio integration](specs/Studio-integration.md) supports separate Workshop copies from compatible D2 files through Studio’s API and MCP. A formal grammar and cross-version deprecation rules remain open. Product waves and language versions advance independently.

## Design principles

These decide what belongs in the language. A proposal that breaks one needs a strong reason.

1. **A superset of D2.** Every `.azweave` file compiles to plain D2. AzWeave adds no new drawing syntax.
2. **Meaning, not appearance.** Semantic fields describe the architecture. They change rendering only by deriving icons. Labels, grouping and style stay in D2.
3. **Every field has a consumer.** A field is added only when Review, an export (summary, diff, Bicep, pricing) or the MCP model uses it. Fields nothing reads are better left as comments.
4. **Record facts, not guesses.** Fields are optional. An unknown fact is left out, and assumptions go in comments or `questions`.
5. **Questions, not verdicts.** The language records intent. Tools ask whether the intent is met; they never claim that it is.
6. **Deterministic.** The same source always produces the same model, diagnostics and exports.
7. **Old files keep their meaning.** A file that compiles under one version compiles the same way under every later toolchain. New keywords require a new header version.

## The service catalog is a separate track

The language defines *how* to declare a service. The catalog defines *which* services exist. They're versioned separately:

- **Language versions** (header `# azweave: 0.x`) change syntax and meaning, and require an explicit upgrade.
- **Catalog updates** add services and aliases at any time, with no header change. A catalog update can turn an `unknown-service` warning into an icon and a profile. That's the one intended exception to principle 7. The model records the catalog revision.

| Step | What changes | Spec |
| --- | --- | --- |
| Catalog as data | `knowledge/catalog.json` with product-based IDs (`azure.service-bus`, not `azure.azure-service-bus`) and aliases for every current ID | AW-15a |
| Resource-type services | `service: Microsoft.Cache/redis` is valid for any type in the local Bicep index, with or without a curated profile | AW-15b |
| Curated coverage | Wave A: hosting, edge, networking and databases (~25 services). Wave B: Fabric items, analytics, AI, Power Platform. Wave C: security, governance, resilience | AW-16 |

Coverage after AW-16 wave C: 81 curated profiles, 55 with resource mappings.
An indexed Azure resource type is also a valid `service` value. For a shared
type, use the catalog ID to select a specific profile.

## Versions at a glance

| Version | Theme | Status | Adds |
| --- | --- | --- | --- |
| 0.1 | Describe the design | Shipped (preview) | Services, boundaries, connection properties, four requirements |
| 0.2 | Record the conversation | Preview | Decisions, questions, shared targets, typo diagnostics, model JSON Schema, ownership, environments, tiers, connection data and encryption, performance targets |
| 0.3 | Stable operation references | Local preview | Named directed connections and operation-specific decisions and questions |
| 0.4 | Ordered journeys | Local preview | Linear paths through named operations |
| 0.5 | Scoped service objectives | Local preview | Latency limit, percentile and window for a declared service or journey |
| 0.6 | Interaction and delivery | Local preview | Request, event or batch on a directed call, with optional delivery intent for events and batches |
| 0.7 | Design intent | Local preview | Assets and lineage, requested permissions, journey failure behavior and dated assumptions |
| Future preview | Reuse and variants | Deferred pending reference tests | Semantic classes, environments, D2 boards, versioned catalog IDs |
| Unassigned | Checkable intent | Exploratory | User-written expectations checked against the model |
| 1.0 | Stable | Goal | Formal grammar, conformance suite, compatibility promise, deprecation policy, migration tool |

## 0.1: Describe the design (shipped)

Services (`service`, `identity`, `region`, `sku`, `redundancy`), boundaries (`boundary`, `address-space`, `region`), connection fields (`authentication`, `connectivity`, `protocol`) and `requirements` (`availability`, `recovery-time`, `recovery-point`, `data-residency`).

Known limitations, carried into later versions:

- Node and connection fields are active only in the appropriate declaration map. Misplaced scalars can still render as D2 children; `unsupported-scope` explains where to put them.
- Values are free text, so `managed-identity`, `ManagedIdentity` and `MSI` all count as different values.
- The model describes the base diagram. Classes, wildcards, indexed overrides and boards can change what D2 draws. Check `unsupported-scope`, `unmatched-node` and `unmatched-connection` before relying on a target.
- Catalog IDs aren't versioned.

## 0.2: Record the conversation

**Goal:** a file can hold what was decided and what's still open, not just what was drawn.

| Feature | Detail | Spec |
| --- | --- | --- |
| Version header gate | `# azweave: 0.2` enables the new keywords. No header means 0.1 | AW-01 |
| Typo diagnostics | `unknown-field` with "Did you mean…", in every version | AW-01 |
| `decisions` | Top-level map: status, target, owner, date, rationale, rule, supersedes | AW-02 |
| `questions` | Top-level map: status, target, owner, due, answer, rule, decision | AW-03 |
| Shared reference syntax | One way to point at the architecture, used by every field that needs a target (see below) | AW-02 |
| More fields | `owner`, `environment`, `tier`, `data`, `encryption`, `latency`, `throughput` | AW-08 |
| Controlled vocabularies | Recommended values for `identity`, `authentication`, `connectivity`, `redundancy`, `data` (see below) | New |
| Model JSON Schema | [`schemas/azweave-model.schema.json`](../schemas/azweave-model.schema.json) | AW-18 |

### Reference syntax

Defined once and reused by `on:` and any later field that needs a target:

| Form | Meaning |
| --- | --- |
| `api` | A node, by its full dotted ID |
| `"api -> db"` | The directed connection from `api` to `db`. If there are several, it refers to all of them |
| `"operation:write-order"` | One named directed connection (0.3). Positional inline targets are not supported. |
| *(omitted)* | The whole diagram |

Targets are checked against the rendered D2 topology, not the source text, so they stay correct when IDs are scoped or nested.

### Controlled vocabularies

AW-08 validates `data` against the four values below. The remaining rows are proposals for recognizing commonly used free text and suggesting normalized spellings.

| Field | Recognized values |
| --- | --- |
| `identity` | `system-assigned`, `user-assigned`, `none` |
| `authentication` | `managed-identity`, `entra-id`, `key`, `sas`, `certificate`, `connection-string`, `anonymous` |
| `connectivity` | `private` (unspecified private path, used in existing examples), `private-endpoint`, `service-endpoint`, `vnet-integration`, `public`, `peering`, `vpn`, `expressroute` |
| `redundancy` | `none`, `local`, `zone`, `geo`, `geo-zone` |
| `data` | `public`, `internal`, `confidential`, `restricted` |

Under this proposal, Review rules and exports would match only recognized values.

**Exit criteria for 0.2:** AW-01, AW-02, AW-03 and AW-08 merged; the JSON Schema validates every example; a v0.1 regression suite passes byte for byte.

## Proposed language backlog

**Sequencing decision.** Start with a single base diagram. A file-wide name survives reorder and reversed D2 spelling. A numeric index remains useful for addressing an unnamed edge during editing, but should not become permanent inline syntax. Companion v1 still uses positional edge links. Test their impact separately from decisions that follow names.

| Order | Proposal | Priority | First consumer and question |
| --- | --- | --- | --- |
| LANG-01 | Stable connection IDs (implemented in 0.3) | P0 | Decisions and semantic diffs — which operation does this decision cover? |
| LANG-02 | Named end-to-end journeys (implemented in 0.4) | P0 | Review — which calls make up placing an order, in what order? |
| LANG-09 | Attached documentation and named code snippets (companion v1) | P0 | Studio and MCP — what details belong to a node or connection without filling the canvas? |
| LANG-03 | Scoped service objectives (latency implemented in 0.5) | P0 | Summary and requirements trace — does the latency target apply to checkout or reporting? |
| LANG-04 | Interaction and delivery semantics (implemented in 0.6) | P1 | Review — is this a request, an event or a batch transfer, and can delivery repeat? |
| LANG-05 | Data assets and lineage (implemented in 0.7) | P1 | Impact analysis — where are customer details read, written and retained? |
| LANG-06 | Authorization intent (implemented in 0.7) | P1 | Handoff — which principal needs which action on which resource? |
| LANG-07 | Failure behavior and fallback paths (implemented in 0.7) | P1 | What-if analysis — which journeys stop, degrade or use a declared fallback? |
| LANG-08 | Assumptions with review dates (implemented in 0.7) | P2 | Workshop summary — which design choices depend on an unconfirmed assumption? |

[AW-36](specs/AW-36-node-labels.md) uses D2 for visible rich labels today. Use LANG-09 for material that stays off the diagram.

### Validation and limits

1. LANG-05 and LANG-06 share named calls. Each call can declare one read, one write and one requested permission. A classification alone does not identify an asset. See [example and edit tests](../test/intent.test.mjs).
2. LANG-07 evaluates one failed operation at a time. A declared fallback must avoid the failed operation throughout its fallback chain. A workshop still needs recovery evidence.
3. LANG-08 adds an assumption record because a question with a due date cannot distinguish a rejected premise from an answered question or link multiple dependent decisions. Existing questions keep their original meaning.

See the [proposals](language/proposals.md), [Studio walkthrough](../scripts/browser-intent.mjs) and [MCP integration tests](../test/mcp.test.mjs). Formal compatibility guarantees and the exploratory topics below are outside this preview.

## Future preview — reuse and variants

**Goal:** large designs stay short, and one file can describe environments or alternatives.

| Feature | Detail |
| --- | --- |
| Semantic classes | Semantic fields allowed in D2 `classes`, e.g. `classes: {web: {service: azure.app-service; identity: system-assigned}}`. A node with `class: web` inherits them. Fields on the node override the class |
| Board-aware model | Each D2 layer or scenario produces its own model, so `scenarios: {container-apps: {...}}` describes an alternative. The base model plus a per-board diff is exported. AW-11 initially compares separate files. A future extension could compare boards after target resolution is defined |
| Environments | A top-level `environments: {dev: {...}; prod: {...}}` that overrides `sku`, `redundancy` and `region` per environment, without duplicating topology. Exports take an environment argument |
| Versioned catalog IDs | `azure.app-service@2` is allowed when a profile changes meaning. Stable IDs and aliases arrive earlier, through AW-15 |
| Wildcards | `*.identity: system-assigned` expands into the model like D2 does, or produces a clear `unsupported-scope` diagnostic, never a silent gap |

**Open question:** environments versus boards. Boards are native D2 and render, but they're designed for visual variants. A dedicated `environments` map is clearer for non-visual overrides like SKU. **Recommendation:** use `environments` for non-visual overrides and boards for topology alternatives. Prototype both on the Orders API before committing.

## Checkable intent (exploratory)

**Goal:** authors can state expectations that tools check against the model, while still producing questions rather than verdicts.

```d2
# Hypothetical syntax, no header assigned
expect: {
  sql-private: "Database is reached privately" {
    on: "* -> db"
    connectivity: private-endpoint
  }
  all-identities: "Every compute service has an identity" {
    on: "role:Compute"
    identity: "!none"
  }
}
```

- Each expectation selects targets (reference syntax plus `role:` and `service:` selectors) and lists the field values it expects.
- Unmet expectations appear in Review as findings that link to the expectation.
- Open question — would inline selectors simplify a recurring task enough to justify another syntax?

Use [companion checks](AZWEAVE.md#checks) and [policy packs](AZWEAVE.md#policy-packs) today. Revisit inline expectations only if pilots demonstrate a recurring need that neither covers. Any proposal must define how selectors reuse the existing evaluator, resolve conflicts with packs and preserve baseline replay.

## 1.0: Stable

**Goal:** others can build on the language with confidence.

- **Formal grammar.** An EBNF description of the semantic layer in `docs/AZWEAVE.md`, as a delta over D2's grammar. The hand-written parser in `src/core/azweave.mjs` is tested against it.
- **Conformance suite.** `test/conformance/` contains source → expected model, compiled D2 and diagnostics fixtures for every version. Other tools can run it.
- **Compatibility promise.** Within 1.x, no field changes meaning, no valid file becomes invalid, and new fields are optional. Breaking changes require 2.0.
- **Deprecation policy.** A deprecated field keeps working for at least one minor version and produces a `deprecated-field` warning with its replacement.
- **Migration tool.** Extend the current header preview to explicit migrations, including a separate adoption path for plain D2.
- **Editor support.** Completion and hover for fields, recognized values, catalog IDs and reference targets, using the schema.
- **Required header.** Every 1.0 file starts with `# azweave: 1.0`.

## How the language changes

1. **Proposal.** Open an issue or a short doc under `docs/language/` that states the problem, an example, which consumer uses the field (principle 3), the compatibility impact and the diagnostics.
2. **Prototype.** Implement behind the next unreleased header version, with at least one synthetic example and tests.
3. **Validate.** Use it in a real or realistic workshop. Check that Review or an export uses it. Exercise the same example through Studio and MCP. For Studio changes, follow the [Studio interface guide](STUDIO_UI.md#shared-visual-and-interaction-rules) and test keyboard focus, inline feedback and narrow layouts.
4. **Release.** Update `docs/AZWEAVE.md`, the JSON Schema, the conformance fixtures, `docs/AGENT_GUIDE.md` and `CHANGELOG.md`.

Things deliberately kept out of the language: deployment detail better expressed in Bicep, cost data, styling, and anything that requires network access to compile.
