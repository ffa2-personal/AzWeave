# AzWeave language previews v0.1 through v0.7

**New diagram** defaults to `.azweave` for every template. For a simple drawing, workshop, flowchart or sequence, choose **File format** to start in D2 instead. Both formats use the same visual editors. Keep the `# @flowchart` comment for roles and lane ownership. Sequence participants and messages follow source order.

Use `.azweave` to keep architecture decisions and requirements beside the diagram they describe. Start with [D2 keys, labels, maps and arrows](D2.md#basics--keys-labels-maps-and-comments). Add fields to the object or connection they describe. The compiler derives service icons and renders the diagram through D2. Keep the `.azweave` source for editing; a picture alone cannot preserve the decisions.

## First compile

In Studio, **Home → New diagram** starts with just the latest AzWeave header. Add a service, add a boundary or define requirements. For the example below, choose **AzWeave · API + SQL**. The file extension selects the compiler. Use **Design → Service** to browse catalog IDs and add services. Open **Design → … → Model** to check the declarations and **Review → Findings** for questions about those decisions. Change the values in Code and reopen Review to refresh the report. To keep a question, choose **Track question** on a finding; see [From Review to a decision](#from-review-to-a-decision).

To start from a Microsoft baseline instead, choose one of the [reference architectures](../knowledge/README.md#reference-architecture-starters) in the same list. Each is a 0.2 file with open questions and commented requirement placeholders.

**Export → AzWeave source** saves the editable file. **Architecture model** saves JSON for analysis, without visual layout. **Compiled D2** uses AzWeave catalog IDs; choose portable D2 to embed the icons. Neither D2 export nor Mermaid retains all semantic properties. Back up the `.azweave` file itself.

Call `azweave_reference` for one topic at a time or read `azweave://docs/azweave` for the whole reference. Try this MCP input with `compile_azweave`:

```json
{
  "text": "# azweave: 0.1\napi: \"Orders API\" {\n  service: azure.app-service\n}"
}
```

Expect one shape, `api`, with an App Service icon and no edges. If you see `api.service` as a child, check that you used the AzWeave compiler. Plain D2 can interpret an unfamiliar property as another shape.

## Version header

Use `# azweave: 0.7` for [design intent](#design-intent). It includes 0.6 [interaction and delivery](#interaction-and-delivery), 0.5 [scoped latency objectives](#scoped-latency-objectives), 0.4 [journeys](#named-journeys), 0.3 [named operations](#named-operations) and all 0.2 fields. Open an older diagram in **Design → … → Preview language upgrade** or call [`migrate_azweave`](MCP.md#language-upgrades). Compare the header, model, graph IDs, diagnostics and any selected requirements companion. Resolve blockers in Code first. Applying a compatible header edit changes the revision and can invalidate baselines. Opening a file never upgrades it.

Use the `.azweave` extension. Start the file with `# azweave: 0.2` to opt into version 0.2. The header `# azweave: 0.1` and files without a header select version 0.1. The compiler reports the selected version in `model.version` and rejects malformed headers and unsupported versions. A leading comment that only begins with the product name, such as `# AzWeave export of the Contoso design`, is an ordinary comment, not a header. The `# @azweave` editor position metadata is separate.

Version 0.2 adds the top-level [`decisions`](#decisions) and [`questions`](#questions) maps and the optional fields marked **0.2** below. In a 0.1 or headerless file, `decisions` and `questions` remain D2 containers, a service child like `api.owner` still draws a shape, and `latency` and `throughput` remain unknown requirements. Before upgrading, check for names whose meaning would change. In particular, review existing **0.2** diagrams with children named `owner`, `environment` or `tier`.

## Source rules

- Declare a node as `key: "Label" { ... }` and a directed connection as `source -> destination: "Action" { ... }`. Use stable keys and full dotted paths outside containers. A label change should not change an ID.
- Separate fields with newlines or semicolons. Use the exact lowercase keys below, once per map. Use nonempty scalar values and quote text containing spaces or punctuation. Omit unknown facts. Use comments for assumptions and questions.
- Put fields directly in the declaration map. Keep semantic declarations out of D2 classes, variables, boards and indexed edge overrides. Use a separate `->` statement for each call so the caller and destination are unambiguous.
- Keep labels, grouping and styling in D2. Avoid semantic field names as diagram IDs. When adapting D2, check for collisions such as a child named `region` and rename it and its references before adding fields.

**Scope warnings:** `unsupported-scope` identifies a misplaced field or wildcard that the base model cannot expand. For example, put `region` inside `api: {service: azure.app-service; region: eastus}`. A separate `api.region: eastus` can draw a child. Keep indexed overrides for D2 presentation settings.

After rendering, `unmatched-node` means a declared service or boundary has no corresponding base shape. `unmatched-connection` means the drawn and declared connections cannot be paired reliably. Check dotted paths, wildcard expansion and deleted edges. Write each call explicitly before editing or evaluating its fields. These warnings are available in **Design → … → Model** and via `compile_azweave` and `inspect_diagram`.

### Nodes and containers

`service` activates `identity`, `region`, `sku` and `redundancy` in the same map. `boundary` activates `address-space` and `region`. Without the corresponding declaration, these keys can become ordinary D2 children. A boundary does not assign its region to its members.

| Field | Meaning |
| --- | --- |
| `service` | Catalog identifier, for example `azure.app-service` or `azure.sql-database`. See [Service catalog](#service-catalog). A D2 `icon` in the same map overrides the derived artwork. |
| `identity` | Identity assigned to the workload, such as `system-assigned`. This does not grant access to another resource. |
| `region` | Intended location of the resource. |
| `sku` | Proposed service tier or size. |
| `redundancy` | Proposed redundancy arrangement. |
| `owner` **0.2** | Team or person responsible for this service or boundary. A boundary owner is included in landing zone review evidence and does not transfer to members. |
| `environment` **0.2** | Service environment such as `dev`, `test`, `prod` or a custom name. |
| `tier` **0.2** | Human description of the service tier, such as `"General Purpose 4 vCore"`. Keep the SKU code in `sku`. |
| `boundary` | What a group represents, such as a network boundary. Group membership comes from D2 nesting. |
| `address-space` | One IPv4 CIDR range, such as `10.0.0.0/16`. |

When a design uses two regions or a regional standby, draw one container per region so the picture shows where each resource is. Global services such as Front Door stay outside:

```d2
# azweave: 0.7
edge: Front Door {service: azure.front-door}
primary: Primary region {
  boundary: region
  shop: Shop {service: azure.app-service}
  orders: Orders {service: azure.sql-database}
  shop -> orders: Save orders
}
recovery: Recovery region {
  boundary: region
  shop: Shop {service: azure.app-service}
  orders: Orders {service: azure.sql-database}
  shop -> orders: Save after failover
}
edge -> primary.shop: Send requests
edge -> recovery.shop: Send after failover
primary.orders -> recovery.orders: Replicate
```

Keep generic labels until someone names the regions. Then add `region` to each regional service as well, because Review and checks do not read it from the container. Review does not ask for the grouping: two services of the same kind can also be separate workloads in one region.

### Service catalog

Service identifiers come from the reviewed [catalog](../knowledge/catalog.json). Each identifier is named after the product (`azure.service-bus`, `azure.functions`), not its icon file. Identifiers used by earlier releases, such as `azure.azure-service-bus` or `azure.function-apps`, remain valid aliases. They produce the same icon and an `alias-service` hint. Search **Design → Service** or call `service_catalog` for current identifiers.

For a service without a profile, use its Azure resource type from the local Bicep index, matched case-insensitively:

```d2
cache: "Session cache" {service: Microsoft.Cache/redis; sku: Standard}
```

The service is recorded in the model, but no icon or role-based review rules are derived. Add a D2 `icon` in the same map for artwork. If exactly one profile uses the type, it behaves like that catalog ID and a `catalog-service` hint suggests the ID. If several products share the type, no profile is chosen and `shared-resource-type` lists the catalog candidates. This covers App Service and Functions on `Microsoft.Web/sites`, and types the catalog shares with other products, such as `Microsoft.Cdn/profiles` (Front Door and classic CDN) or `Microsoft.Network/virtualNetworkGateways` (VPN and ExpressRoute gateways). Use `azure_resource_types` to find a type.

In the model, `service` keeps the value you wrote, `catalogId` holds the canonical identifier and `resourceType` the indexed Azure resource type. Either is `null` when unknown. `model.catalog` records the catalog revision. The catalog changes independently of the language version: an update can add services, so an `unknown-service` warning can later resolve to an icon. Existing identifiers are never reassigned to another product.

### Connections

The model records each segment of a chain separately. `arrow` keeps the source operator. For `a <- b`, `src` is `b` and `dst` is `a`. For `--` (undirected) and `<->` (bidirectional), the endpoints stay in written order. Prefer one directed edge per operation when authentication or protocol differs by direction.

| Field | Question answered |
| --- | --- |
| `authentication` | How does the caller authenticate to this destination? |
| `connectivity` | Which network access path is intended? |
| `operation` **0.3** | Stable ID of one directed call. See [named operations](#named-operations). |
| `protocol` | Which protocol carries the operation, such as `TDS` for SQL? |
| `reads`, `writes` **0.7** | Which declared asset does a named operation read or write? |
| `principal`, `action`, `scope` **0.7** | Which service requests which action on which service? |
| `interaction` **0.6** | Is this a `request`, `event` or `batch` transfer? |
| `delivery` **0.6** | What delivery behavior is intended for an event or batch? |
| `data` **0.2** | Which classification applies: `public`, `internal`, `confidential` or `restricted`? |
| `encryption` **0.2** | Which protection is intended, for example `"TLS 1.2"`? |

The edge label describes the operation. For example, `Insert order` explains why the database is needed; `protocol: TDS` describes how the request travels. Keep the authentication method on the connection even when the caller has an `identity`.

For [MCP `set_field`](MCP.md#targeted-edits), count connections from 0 in compiled order for the same `(src, dst)` pair. For unnamed parallel connections, include `edge.index` to set or remove a field on just one of them. For example, `{"src":"api","dst":"db","index":1}` selects the second `api -> db` connection, including one written `db <- api`. Chain segments count, but split a chain before editing one segment. Value replacements preserve existing single or double quotes, surrounding spacing, trailing comments and LF or CRLF line endings.

### Design intent

Open [Order intent](../examples/Order%20intent.azweave) in **Review → Intent** or use [MCP](MCP.md#design-intent). All four sections are optional. Use **Preview language upgrade** before editing an older file. In particular, check for existing D2 containers called `assets` and `assumptions`. The semantic maps leave the drawing unchanged when added to a 0.7 diagram.

```d2
# azweave: 0.7
assets: {
  order: "Order reference" {classification: confidential; retention: 30d}
}
api: API {service: azure.app-service}
db: Store {service: azure.sql-database}
api -> db: Save {
  operation: write-order
  writes: order
  principal: api
  action: insert
  scope: db
}
api -> queue: Hold {operation: enqueue-order}
journeys: {
  checkout: Checkout {
    steps: write-order
    failure-point: write-order
    on-failure: degrade
    fallback: queued-checkout
  }
  queued-checkout: "Queue order" {steps: enqueue-order}
}
decisions: {
  buffering: "Buffer pending orders" {status: proposed}
}
assumptions: {
  peak: "Peak stays below 500 orders per second" {
    owner: Orders
    due: 2027-01-15
    status: pending
    decisions: buffering
  }
}
```

**Data assets.** Give each asset a stable lowercase ID and title. Use `public`, `internal`, `confidential` or `restricted` for classification. Optional retention is a target from `1d` to `36500d`. Keep examples synthetic and omit payloads. Each named operation may specify one asset for `reads` and one for `writes`. Any declared `data` on that call must agree with each referenced classification. A connection alone establishes no storage, residency or deletion behavior. Clear references before removing an asset.

**Operation access.** In Studio choose a named call and edit its asset references and permission together. A permission needs all three fields. Use declared service IDs for principal and scope, and a lowercase action such as `select` or `insert`. Connection direction and authentication do not imply permission. Omitted access stays unknown. The handoff lists requests without generating roles or checking live access.

**Failure scenarios.** Choose a failed operation to test the declared journeys. Each journey can name one step as its failure point. Choose `stop` or `degrade`. Only degradation can specify a fallback journey. Cycles and fallback chains reusing the failed operation are invalid. An affected journey with no matching declaration is unspecified. Unaffected means the operation is absent from the declared steps. These results provide no recovery evidence.

**Assumptions.** Use a title and optional owner, due date and comma-separated list of existing decision IDs. Status defaults to `pending` and may change to `confirmed` or `rejected`. Enter a review date such as `2027-01-16` to see pending items due before that day. Omit either date to leave timing unknown. Reviewing the assumption leaves dependent decisions unchanged. The scenario and review date filters are local to the report.

### Interaction and delivery

In [Order interactions](../examples/Order%20interactions.azweave), two calls share endpoints and a protocol. Only the second declares that deliveries may repeat.

```d2
# azweave: 0.6
orders -> stock: "Check available stock" {
  operation: check-stock
  protocol: HTTPS
  interaction: request
}
orders -> stock: "Order confirmed" {
  operation: order-confirmed
  protocol: HTTPS
  interaction: event
  delivery: at-least-once
}
```

Use `request` to ask for work or a response, `event` to announce something that happened, and `batch` for grouped transfers. Declare these fields on a single explicit `->` or `<-` connection. Split chains first. Wildcards, indexed overrides, bidirectional and undirected connections cannot carry them. An operation ID is optional and lets Review track parallel calls independently.

For an event or batch, choose `at-most-once` (a delivery may be missed), `at-least-once` (delivery may repeat) or `exactly-once` (one delivery intended). Omit unknown fields. Neither protocol nor service type supplies a default. A declaration provides no runtime evidence of delivery or processing.

In Studio **Design**, select a connection and choose **Interaction** and **Delivery** in **Properties**. Choose **Unknown** to clear a field. Clear delivery before switching to Request or removing the interaction. [MCP](MCP.md#interaction-and-delivery) can change both fields in one save.

Review asks how to prevent repeated side effects for explicit `at-least-once` delivery. In the example, tracking the question links it to `operation:order-confirmed` independently of the stock check. Summaries and comparisons preserve the declared fields.

### Named operations

[Order operations.azweave](../examples/Order%20operations.azweave) has two calls between the same nodes. Select **Review → Decisions** and follow the commit decision. Swap the two statements in Code and follow it again. Only the write should be highlighted.

```d2
# azweave: 0.3
api -> db: "Look up order" {operation: read-order}
api -> db: "Save order" {operation: write-order}
decisions: {
  acknowledge: "Acknowledge only after commit" {
    status: agreed
    on: "operation:write-order"
  }
}
```

- Select a connection in Studio and set **Operation ID** in Properties. To link a question, choose **Add question** on that connection. Quick Find also accepts operation IDs.
- Use a unique ID within the file, 1–64 lowercase ASCII letters, digits or hyphens starting with a letter. `null` is reserved. Use one explicit `->` or `<-` statement. Split chains first. Wildcards, indexed overrides, undirected and bidirectional edges cannot declare a named call.
- An operation reference resolves to `{operation,src,dst}` in the model. The caption, D2 edge index and written direction can change independently. Missing or duplicate operations stop compilation. Remove or retarget references before deleting a name.
- Pair references such as `on: "api -> db"` still cover the pair. Companion v1 edge links still use endpoints and an optional index. Recheck those links after reordering. A link to an agreed decision can follow its operation.

### Requirements

Use one top-level `requirements: { ... }` map. Record only the objectives under discussion. Give availability as a percentage from 0 to 100. For durations use `0`, a number with a unit (`s`, `m`, `h`, `d`) or a form such as `PT1H`. Include the scope and measurement window in comments where needed.

| Key | Meaning | Example target |
| --- | --- | --- |
| `availability` | Fraction of time the workload should be available | `"99.9%"` |
| `recovery-time` | Maximum time to restore service after disruption (RTO) | `"1h"` |
| `recovery-point` | Maximum tolerable data loss measured in time (RPO) | `"15m"` |
| `data-residency` | Where the specified data may be stored | `"EU"` |
| `latency` **0.2** | Target response time. Accepts the duration units above and milliseconds (`ms`). Recovery units are unchanged. | `200ms` |
| `throughput` **0.2** | Operations per second, minute or hour. Use a number and `/s`, `/m` or `/h`. | `500/s` |

```d2
# azweave: 0.2
requirements: {latency: 200ms; throughput: 500/s}
zone: Azure {
  boundary: subscription
  owner: Platform
  api: API {service: azure.app-service; owner: Orders; environment: prod; tier: Premium}
  db: Orders {service: azure.sql-database}
  api -> db: Write {data: confidential; connectivity: public; encryption: "TLS 1.2"}
}
```

Review asks how the declared performance targets were validated (`capacity`). It asks whether public access is acceptable for `confidential` or `restricted` data on a `public` connection (`sensitive-public`), even when encryption is declared. Invalid classifications and performance targets produce `invalid-field` warnings and are omitted from the model. Use `goalRef` for performance goals in a [companion](#requirements-companion); measured observations still cover recovery time only.

Compilation does not deploy resources, verify permissions or prove that a design meets these objectives. A chosen region alone does not establish where replicas or backups reside.

**Export → Design summary (.md)** and MCP `design_summary` show optional Tier, Owner and Environment columns for services, Data and Encryption for connections, and a Boundaries table when a boundary has an owner. Check names and classifications before sharing. Changes to these fields and the new goals appear in semantic comparisons, affect the design digest and carry through to the implementation contract.

### Review compares declarations

For `.azweave` sources, Review also compares requirements with declared fields and asks about the gaps. It asks about a `region` outside the `data-residency` geography, or a data store with no `region`. It asks about compute or storage without `redundancy`, or with `redundancy: none`, when `availability` is 99.9% or higher, and about a data store without `redundancy` when `recovery-point` is one hour or less. It asks which service protects each data store when `recovery-time` or `recovery-point` is declared and no Recovery Services vault or Backup vault is shown. A data store connected to the same service in a different declared `region` counts as protected by that replica, and so does the replica. Both regions must be common Azure region names that Review recognizes. It asks which calls use a declared `identity` when no outgoing connection declares `authentication` and no incoming one uses that identity. An incoming connection counts when its `authentication` names the same identity, or is `managed-identity` and its source declares none. It also asks which identity a `managed-identity` connection uses when its source service declares none. Residency checks recognize the codes `EU`, `UK`, `US`, `CA`, `BR`, `CH`, `NO`, `AU`, `JP`, `KR`, `APAC` and `IN` and common Azure region names; any other value produces no question. Each question cites Microsoft guidance and is a prompt for discussion, not a verdict. Plain `.d2` files produce none of them.

Review follows a call through network hops, such as VNet integration and a private endpoint, so splitting `api -> db` into hops keeps its identity question. See [calls through the network](MCP.md#dependency-coverage).

Review does not repeat a question the source already answers. It skips the App Service to Azure SQL identity question (`managed-sql`) when every call between them that declares `authentication` uses `managed-identity` and has a [0.7 permission](#design-intent) whose `principal` is the app and whose `scope` is the database. A connection between the two in either direction with another `authentication`, or a permission whose `principal` is a separately drawn identity, keeps the question. It leaves a private endpoint out of the private DNS question (`private-dns`) when a `service: Microsoft.Network/privateDnsZones` shape is connected to the network boundary that contains the endpoint: a boundary declared as `virtual-network`, `vnet`, `subnet` or `network`, or one with an `address-space`. Public `azure.dns` does not count. MCP's `review_design` returns each such fact in `settled`, apart from the findings. A settled question reflects what the source declares. It does not show that the role, zone or replica exists in Azure.

### Named journeys

In 0.4 and later, a top-level `journeys` map describes ordered paths through existing calls. In earlier versions that map still draws a D2 container.

```d2
# azweave: 0.4
cart -> api: Submit {operation: submit-order}
api -> db: Save {operation: write-order}
journeys: {
  checkout: "Place order" {steps: "submit-order, write-order"}
}
```

Use a unique journey ID following the operation ID rules, a title and 1–128 comma-separated operation IDs. Each step must start where the previous one ended. Repeated calls are allowed when the path connects. A missing or disconnected call reports the journey and step number. The order of connection declarations is immaterial. Journeys add no nodes or connections.

Open [Checkout journeys](../examples/Checkout%20journeys.azweave) in **Review → Journeys**. Choose a numbered step to locate that exact call. Add, edit or remove paths in Review. MCP offers [the same operations](MCP.md#journeys). The model stores ordered IDs in `journeys[].steps`. Design summaries include declared caller owners. A journey describes design intent and supplies no execution evidence.

### Scoped latency objectives

Use a 0.5 `objectives` map when a workload goal is too broad. In [Checkout objectives](../examples/Checkout%20objectives.azweave), the overall latency goal is 1s. Checkout targets 250ms and order status targets 100ms at p95 over 30 days. The API has its own service target.

```d2
# azweave: 0.5
requirements: {latency: 1s}
api: Orders {service: azure.app-service}
cart -> api: Place {operation: submit}
cart -> api: Check {operation: lookup}
journeys: {
  checkout: "Place order" {steps: submit}
  status: "Check order status" {steps: lookup}
}
objectives: {
  checkout-speed: {on: "journey:checkout"; latency: 250ms; percentile: p95; window: 30d}
  status-speed: {on: "journey:status"; latency: 100ms; percentile: p95; window: 30d}
  api-speed: {on: "service:api"; latency: 80ms; percentile: p99; window: 24h}
}
```

The checkout target calls for 95th-percentile latency of at most 250 milliseconds over 30 days. The diagram records intent. It contains no measurements.

| Field | Rules |
| --- | --- |
| Objective ID | Unique within the file's objectives. Use the [operation ID](#named-operations) format. |
| `on` | `journey:<id>` or `service:<id>` with the exact journey or full declared service ID. A drawing label or an implicit endpoint cannot serve as a scope. |
| `latency` | Positive value in `ms` or `s`. A decimal such as `0.25s` is valid. |
| `percentile` | `p1` through `p100`, including fractional percentiles such as `p99.9`. |
| `window` | Positive whole minutes, hours or days, such as `15m`, `24h` or `30d`. |

All four fields are required. A second limit for the same scope, percentile and window must agree with the first. For example, `24h` and `1d` are equivalent, as are `0.25s` and `250ms`. Objective edits leave `requirements.latency` unchanged. In earlier versions, a top-level `objectives` map keeps its D2 meaning.

In **Review → Objectives**, select **New objective** or edit an existing target. Follow its scope to the service or journey. Attach the [example companion](../examples/Checkout%20objectives.spec.json) in **Requirements** to see linked requirements. The companion uses `"goalRef": "objective:checkout-speed"`. Use `verification: review` for a human review. The existing observation workflow only accepts recovery time. Changing a target or its journey's step list flags linked requirements for review.

Structured service moves and renames update scoped IDs. When deleting a target, check external companions for references. Studio warns about active links in the selected companion. See [MCP objective tools](MCP.md#scoped-latency-objectives) for revision-checked edits.

### Decisions

Version 0.2 or later. Record why the design looks the way it does in top-level `decisions: { ... }` maps. Each child is one decision: its key is a stable ID of lowercase letters, digits and hyphens, and its label is the required title. Decisions are removed from the compiled D2 and never render as shapes. See [Orders API decisions.azweave](../examples/Orders%20API%20decisions.azweave), which also records open questions.

```d2
# azweave: 0.2
decisions: {
  sql-auth: "Use managed identity from the API to SQL" {
    status: agreed
    on: "api -> db"
    owner: "Data platform team"
    date: 2026-12-10
    rationale: "Removes stored database passwords."
    rule: managed-sql
  }
  sql-network: "Keep SQL public during the pilot" {
    status: proposed
    on: db
  }
}
api -> db
```

| Field | Rule |
| --- | --- |
| `status` | Required. `proposed`, `agreed`, `rejected` or `superseded`. |
| `on` | In 0.3 and later, a named call such as `"operation:write-order"`. In 0.2 and later, one node ID (`db`, `cloud.api`) or one quoted connection `"src -> dst"`, using full dotted paths from the root. Omit it for a decision about the whole diagram. |
| `owner` | Who made or must confirm the decision. |
| `date` | `YYYY-MM-DD`. |
| `rationale` | Why. The only field that also accepts a block string (`\|md ... \|`); the model stores its text without the fence or indentation. |
| `rule` | The guidance ID that prompted the decision, such as `managed-sql`. Find IDs with `architecture_guidance` or **Design → … → Guidance**. |
| `supersedes` | The ID of the decision in this file that this one replaces. |

The model lists each decision as `{id, title, status, on, owner, date, rationale, rule, supersedes, line}`, omitting absent fields. `on` becomes `{node}` or `{src, dst}` and `line` is the source line of the record. `model.decisions` is present only when the file declares a `decisions` map. A repeated ID replaces the earlier decision.

Write `on` in the `->` direction. It matches the rendered connection, including a `<-`, `<->` or `--` edge between the same endpoints. Inline `on` names an endpoint pair and has no parallel connection index. **Review → Decisions** lists decisions by status and shows each target in the preview. Write decisions in Code, or [record them from Review](#from-review-to-a-decision).

### Questions

Version 0.2 or later. Keep what is still undecided in top-level `questions: { ... }` maps, so the list survives between workshops. Each child is one question: its key is a stable ID and its label is the required question text. Questions use the same syntax as decisions and are also removed from the compiled D2.

```d2
# azweave: 0.2
questions: {
  sql-network: "Will the API reach SQL over a private endpoint?" {
    on: "api -> db"
    owner: "Customer network team"
    due: 2027-01-15
    rule: private-dns
  }
  sql-grants: "Who creates the database user for the API's identity?" {
    status: answered
    on: db
    answer: "The data platform team, in the release pipeline."
    decision: sql-auth
  }
}
```

| Field | Rule |
| --- | --- |
| `status` | `open`, `answered` or `dropped`. Defaults to `open`. |
| `on` | The same node or `"src -> dst"` target as a decision. Omit it for the whole diagram. |
| `owner` | Who must answer. |
| `due` | `YYYY-MM-DD`. |
| `answer` | The answer, as text or a block string. Set `status: answered` with it. |
| `rule` | The guidance ID that raised the question. |
| `decision` | The ID of the decision in this file that resolved the question. |

The model lists each question as `{id, text, status, on, owner, due, answer, rule, decision, line}`, and `model.questions` is present only when the file declares a `questions` map. **Review → Questions** lists open questions first, then answered and dropped ones. The Review button shows the number of open questions. An open question whose `due` date has passed is marked overdue from the date on your device; nothing about it is saved.

### Renaming and moving targets

MCP `rename_node` and editor group moves update inline `on` values in both decisions and questions. For example, moving `db` into `cloud` changes `on: db` to `on: cloud.db` and `on: "api -> db"` to `on: "api -> cloud.db"`. Descendants follow their group, including when both endpoints move. Record IDs, `decision` and `supersedes` links, titles, answers, rationale and comments stay as written.

If you change IDs by hand in Code, update the affected `on` values yourself. Review external [requirements companion](#requirements-companion) links separately after any rename or group move. In the editor, select the companion in **Requirements** and open **Changes**. Over MCP, include `spec` on `rename_node` to get affected requirements, suggested link targets and the companion with its node and connection targets renamed, as a proposal to review and save. AzWeave does not write the companion file.

### From Review to a decision

You can write both maps in Code or use **Review** in an `.azweave` file:

- **Findings → Track question** turns a finding into an open question. Its text is the finding's question, `rule` is the finding's guidance ID and `on` is the node or connection the finding names. A finding about several services gets no `on`, so the question covers the whole diagram.
- **Findings → Record decision** opens a short form for the title, status and rationale, and records a decision with the same `rule` and `on`.
- In **Questions**, enter a workshop answer. **Save answer** sets `status: answered`. **Record decision** also creates an agreed decision titled with the question and the first line of your answer, which you can edit, and links the question to it. Use this when the team has agreed. **Drop** sets `status: dropped`.
- For an answered question without a linked decision, **Promote to decision** lets you choose the title, status and rationale. **Reopen question** returns an answered or dropped question to the open list. Its answer leaves the record and stays in the form for you to revise. A linked decision that was agreed returns to `proposed` and stays linked, because an open question is not settled; a notice says so and offers **Undo**. Over MCP, `record_question` with `status: open` does the same.

Each action edits Code as one step. **Undo** reverts it, and the file is saved the usual way. Only the lines of the record change: comments, field order and indentation stay as you wrote them. New IDs come from the guidance ID or the question, such as `managed-sql`, then `managed-sql-2`.

The first record in a 0.1 or headerless file changes the header to 0.2, or adds one. This is the only edit outside the two maps. A new map is placed after `requirements` (a `questions` map after `decisions` when there is one), otherwise after the header and leading comments. The action stops if the upgrade would reinterpret a `decisions` or `questions` shape, a child such as `api.owner`, a connection field or a previously ignored performance goal. Review those declarations in Code first.

When you track a new Review question, the editor and MCP copy the targeted service's `owner`, or the caller's `owner` for a connection, unless you supply one. Confirm the assignment with the team. Changing the service later leaves existing questions alone.

Review marks a finding as tracked when a decision or question has the finding's guidance ID in `rule` and its `on` names one of the finding's nodes, names its connection in the same direction, or is absent. Tracked findings stay in the list, dimmed, with the record that covers them. Assistants get the same edits through `record_question` and `record_decision`, and the same mark as `tracked` in `review_design`.

In **Present → Edit story**, **Include open questions in caption** adds the current open questions to that scene. Check the preview before sharing: the exported HTML presentation includes those questions as of export time.

## Standalone content

Standalone [Markdown and code blocks](D2.md#rich--markdown-tables-code-blocks-kql-and-sql) are part of the visible design. The optional `# @explain` metadata associates a block with a shape independently of directed connections. It adds no semantic dependency and requires no language upgrade.

## Attached documentation

Select a node or directed connection in **Design → Properties → Documentation**. Choose **Add note** for Markdown or **Add snippet** for code. Give each item a unique ID, title and body. A snippet also needs a language such as `sql`. A single target can have several entries. The preview renders headings, bullets, bold and inline code. It displays HTML, links, images and snippets as inert text.

- Use a node's exact ID, a named operation, or a unique directed pair. Parallel calls need distinct operation IDs in AzWeave 0.3 or later. A plain D2 parallel pair cannot be targeted individually.
- Studio group moves, Undo and MCP `rename_node` carry node and pair links. Reordering operations preserves their names. After manual source edits, check for unresolved links. To repair a link, select the destination, open the entry under **Documentation**, choose **Edit**, then **Move to** and save.
- **Export → Documentation (.json)** lets you select items, preview the exact file and download it separately. Unresolved items need repair before export. Diagram source, drawings, summaries and offline viewers omit these attachments. Visible labels and ordinary reference links remain part of the diagram.

The v1 companion lives next to its diagram, for example `Orders.d2.docs.json` or `Orders.azweave.docs.json`. Both formats work without a language upgrade. The file contains plain JSON, with a 2 MiB limit. Anyone with library access, including a read-only MCP client, can read it. Keep secrets out of it. Back up the companion with its diagram. Library renames and deletions include the companion. Duplicating a diagram copies only its source. If moving files externally, keep their names aligned.

Documentation saves immediately with its own revision. Diagram Undo does not revert a note edit or deletion. See [MCP documentation tools](MCP.md#attached-documentation) for item fields and revision checks.

## Save history

The local library keeps a log of each diagram's saves in a file beside it, for example `Orders.azweave.history.jsonl`. It answers who saved a revision, when, through which tool, and whether a write was refused. It is a log only: it holds no source text, so an earlier revision cannot be read back from it.

- **One line per saved revision.** Each line has the UTC time, the event (`created`, `saved`, `renamed` or `refused`), the action (the MCP tool, or `studio` for the local Studio), the previous and new revision, and a one-line summary. The summary names the tool and the IDs it addressed, never a value, a label or a note. Saving unchanged text adds no line.
- **Refused writes.** A write refused for a stale revision is logged with the revision the caller held and the current one. The content of the refused write is not kept.
- **Contributor.** Set `AZWEAVE_CONTRIBUTOR` in the environment of the MCP server or the local Studio to label that session's saves, for example `AZWEAVE_CONTRIBUTOR=Avery Chen`. It is a name as typed, and nothing verifies it. Without it the contributor is `null`. The MCP client's own name and version are recorded as `client`, also unverified.
- **Lifecycle.** The log is private library content. It is not listed with the diagrams and is never part of a Studio link, an export, a Workshop copy or an offline viewer. It moves when the diagram is renamed in the library and is removed when the diagram is deleted. A copy starts its own log; a Workshop copy's first line names the file and revision it was copied from. A new diagram is refused a name that still has a log from a diagram removed outside AzWeave: delete or move that log first. If you move files outside AzWeave, keep the names aligned.
- **Existing libraries.** A diagram without a log opens and saves as before and gains one with its next save. Reading never creates the file.
- **If the log cannot be written.** The save still stands. The log never blocks or undoes a save. An MCP write result then carries `historyWarning`; the local Studio does not show the warning yet.

Read it with the read-only MCP tool [`diagram_history`](MCP.md#save-history). Anyone with library access can read the file. Studio does not show the history yet, and the hosted Studio at azweave.com, which keeps diagrams in the browser, does not keep one.

## Requirements companion

The goals above stay in the source. Customer requirements that need an identity, an owner and an acceptance criterion go in a separate JSON file kept beside it, named `<stem>.spec.json`, together with [links](#links) to the parts of the design that address them and [checks](#checks) on what the design declares. What only a test can show is supplied as [evidence](#evidence) in a file of its own. The source compiles the same with or without one. See [Orders API.spec.json](../examples/Orders%20API.spec.json), the checked pair [Orders API private.azweave](../examples/Orders%20API%20private.azweave) and [Orders API private.spec.json](../examples/Orders%20API%20private.spec.json), the [schema](../schemas/architecture-spec-v1.schema.json) and the [delivery track](specs/SDA.md).

```json
{
  "schemaVersion": 1,
  "requirements": [
    {
      "id": "order-loss",
      "statement": "Lose at most the agreed window of orders.",
      "kind": "quality",
      "priority": "mandatory",
      "status": "agreed",
      "acceptance": "A restore test recovers every order older than the window.",
      "owner": "Business owner",
      "goalRef": "recovery-point"
    }
  ]
}
```

| Field | Values |
| --- | --- |
| `id` | Required. Lowercase letters and digits separated by single hyphens, unique in the file. Keep it when the statement changes or the record is retired. |
| `statement` | Required text. |
| `kind` | Required: `objective`, `functional`, `quality`, `constraint`, `principle` or `assumption`. |
| `priority` | Required: `mandatory`, `recommended` or `optional`. |
| `status` | Required: `proposed`, `agreed` or `retired`. |
| `acceptance` | What a reviewer would accept. Required once a mandatory requirement is agreed. |
| `owner`, `source` | Optional text. A cited source is kept as text and never fetched. |
| `goalRef` | Optional key of a goal in the source's `requirements` map or `objective:<id>` for a [0.5 scoped target](#scoped-latency-objectives). The value is read from the source each time, so the companion never holds a copy. |
| `verification` | Optional: `review`, the default, `model` or `observation`. A `model` requirement needs at least one [check](#checks). An `observation` requirement needs `"goalRef": "recovery-time"` and is verified by [evidence](#evidence) that you supply. |

In **Requirements**, choose **Select companion file**. AzWeave reads the file once, lists the requirements by status with each resolved goal, and lists goals that no requirement references. It never changes or stores the file; after editing it, select it again. The selection lasts while the diagram stays open. Requirements can come first: an empty `.azweave` file still lists them.

A problem is reported with a JSON pointer to the record and field, such as `/requirements/1/priority`, and that record is left out of the list. Unknown keys and a `schemaVersion` other than 1 are rejected. A `goalRef` to a goal the source no longer declares is reported as `broken-goal-ref`. An `observation` requirement without a `goalRef` is reported as `missing-goal-ref`, and one whose `goalRef` is not `recovery-time` as `unsupported-observation`. Listing a requirement does not show that the design meets it.

### Links

An optional `links` array records where each requirement is addressed, so a reviewer can go from a requirement to the design and from a changed part of the design back to the requirements. Each link names one requirement in the same file and exactly one target. In the Orders API companion, beside `requirements`:

```json
"links": [
  {"requirement": "sql-private", "target": {"edge": {"src": "api", "dst": "db", "index": 0}}},
  {"requirement": "audit-owner", "target": {"decision": "audit-team"}}
]
```

| Target | Resolves to |
| --- | --- |
| `{"node": "cloud.db"}` | The shape with that full dotted ID in the base diagram. |
| `{"edge": {"src": "api", "dst": "db", "index": 0}}` | One connection from `src` to `dst`. `index` counts the connections declared between that ordered pair in source order, from 0. `db <- api` is a connection from `api` to `db`; `<->` and `--` keep the order they were written in. The reverse direction never matches. |
| `{"decision": "audit-team"}` | The [decision](#decisions) with that ID. |
| `{"question": "sql-network"}` | The [question](#questions) with that ID. |

Links are explicit. AzWeave never matches a target by label, never follows a link to neighbouring shapes and never rewrites a companion link. After a rename or group move, review links that use the old IDs and edit them in the companion.

**Requirements** shows **Traced** as counts and a percentage, such as `1/2 (50%)`: the agreed mandatory requirements that have at least one resolved node, connection or *agreed* decision, out of all agreed mandatory requirements. With none to count it shows `N/A`. A question, or a decision that is proposed, rejected or superseded, is listed under the requirement as context and adds no coverage. Decisions that no requirement links to are listed separately. A link shows where a requirement is addressed. It does not show that the design meets it.

| Diagnostic | Action |
| --- | --- |
| `invalid-target` | Give `target` exactly one of `node`, `edge`, `decision` or `question`. |
| `unknown-requirement` | `requirement` is not the `id` of a record in this file. |
| `missing-target` | Nothing in the base diagram or the source has that ID, or the connection has no such `index`. Use the full dotted ID. After a rename, edit the link and review it. |
| `duplicate-link` | The same requirement is linked to the same target twice. Remove one. |
| `ambiguous-target` | More than one shape or record has that ID. |

Assistants read the same result with the read-only MCP tool [`evaluate_architecture`](MCP.md#trace-requirements), passing the companion as inline content. With a companion selected, **Export → Design summary (.md)** lists the active requirements with their links, the **Traced** figure, the requirements that are not traced and the broken links; `design_summary` does the same when given the companion. When a requirement is verified by observation or an [evidence](#evidence) file is selected, the summary also names each requirement's verification method and lists each observation with its outcome, labelled user-supplied.

When two revisions are compared, the links also say which requirements to review again, and why. With a companion selected, **Review → Changes** lists them under **Requirements to review again**. Assistants get the same list as `impact` from `evaluate_architecture` with `previous`, or from [`compare_designs`](MCP.md#say-what-changed) with the companion.

| Change | Requirements to review again |
| --- | --- |
| A linked node, connection, decision or question is removed, or one that was missing appears | Those linked to it. The link stays broken until you edit it. A rename that the comparison recognises is suggested, never applied. MCP `rename_node` returns the supplied companion with the new targets for you to save. |
| A linked connection gains, loses or changes `authentication`, `connectivity` or `protocol`, or changes its arrow | Those linked to it |
| A linked service or boundary gains, loses or changes a declared field, such as `redundancy` or `region` | Those linked to it |
| A linked decision or question changes status or any other field | Those linked to it |
| The node or connection that a linked decision is recorded `on` changes, is removed or is replaced | Those linked to the decision |
| Connections between the same two shapes change order or number | Those linked to any of them, so you can confirm that each `index` still names the intended one |
| A goal in the source changes value | Those whose `goalRef` names it |
| In the companion, a requirement is added or removed, its `statement`, `acceptance`, `priority` or `status` changes, or one of its links is added or removed | That requirement |

Moving a shape names nothing. Neither does a new label, comment, reference or story; only among several connections between the same two shapes does a label count, because it helps tell them apart. A requirement listed here needs another look. The list does not say that the design stopped meeting it.

### Checks

An optional `checks` array states what a requirement expects of one declared field, so the answer is the same each time the design changes. A check names a requirement, one node or connection, one field, an operator and the expected value. In [Orders API private.spec.json](../examples/Orders%20API%20private.spec.json), beside `requirements` and `links`:

```json
"checks": [
  {
    "id": "sql-path",
    "requirement": "sql-private",
    "target": {"edge": {"src": "api", "dst": "db", "index": 0}},
    "field": "connectivity",
    "op": "eq",
    "expected": "private-endpoint"
  }
]
```

| Field | Rule |
| --- | --- |
| `id` | Required. Lowercase letters and digits separated by single hyphens, unique among the checks. |
| `requirement` | Required. The `id` of a requirement in this file. |
| `target` | Required. `{"node": id}` or `{"edge": {"src", "dst", "index"}}`, written as in a link. `links` must hold a link from the same requirement to the same target. A decision or a question can be linked but not checked. |
| `field` | Required. On a node: `region` or `identity`. On a connection: `connectivity`, `authentication` or `protocol`. |
| `op` | Required. `eq` or `in`. `absent` and `none` state a [prohibition](#prohibitions) and take other fields. |
| `expected` | Required. One string for `eq`. An array of one or more different strings for `in`. |

A comparison is exact and case-sensitive: `eq` holds when the declared value is `expected`, and `in` when it is one of the listed values. Only these values are compared:

| Field | Recognized values |
| --- | --- |
| `identity` | `system-assigned`, `user-assigned`, `none` |
| `authentication` | `managed-identity`, `entra-id`, `key`, `sas`, `certificate`, `connection-string`, `anonymous` |
| `connectivity` | `private` (a private path that is not specified further), `private-endpoint`, `service-endpoint`, `vnet-integration`, `public`, `peering`, `vpn`, `expressroute` |
| `region` | The programmatic name of a region that [Review recognizes](#review-compares-declarations), such as `westeurope`, `uksouth` or `eastus2`. The [schema](../schemas/architecture-spec-v1.schema.json) lists them under `$defs.region`. |
| `protocol` | No list. One exact token without spaces, such as `TDS` or `HTTPS`. |

An `expected` value outside this vocabulary is rejected. A value in the source outside it is not compared, so `connectivity: Private-Endpoint` or `region: "West Europe"` gives `unknown`, not a pass and not a violation. The source may still use any text; only a check needs these values.

Each check has one outcome:

| Outcome | Meaning |
| --- | --- |
| `satisfied` | The source declares the field with an expected value. |
| `violated` | The source declares a recognized value that is not expected. An agreed decision or a tracked question about the same connection does not change this. |
| `unknown` | The model cannot answer, and the reason says why: the field is not declared, its value is not recognized, the target is no longer there, the node is not a declared service, or the connections drawn between two shapes cannot be paired one to one with the declared ones, as with a wildcard. **Unknown is not a pass.** |
| `not-applicable` | The requirement is retired. Nothing else gives this outcome. |

A check on an agreed mandatory requirement is *gating*. Checks on other requirements are evaluated for information. A requirement with `"verification": "model"` needs at least one check and is reported as `missing-check` until it has one. A companion without checks gives no results and says nothing about whether the design meets a requirement.

A check reads only what the `.azweave` source declares on the base diagram: the fields of an explicit service map and of an explicit connection. A boundary's `region` is not read for its members. Layers, scenarios and steps are not evaluated, and a base result never applies to them. A satisfied check describes the declared design. It does not deploy, measure or certify anything, and Review keeps asking its questions whatever a check concludes.

**Requirements** shows a **Checks** line such as `1 satisfied · 0 violated · 0 unknown` with the requirements that are not verified, and lists each check under its requirement with its outcome, the expected and observed values and the reason. Assistants read the same results from [`evaluate_architecture`](MCP.md#evaluate-checks).

**Review readiness** shows the blockers and the default and strict exit codes of the [local CI command](ARCHITECTURE_CI.md). Expand **CI results in report order** to compare IDs and outcomes. A default exit of 0 can still leave review incomplete. Approval is a separate step in **Deliver → Baseline & approval**.

| Diagnostic | Action |
| --- | --- |
| `invalid-operator` | Use `eq` or `in`, or `absent` or `none` for a [prohibition](#prohibitions). |
| `unsupported-field` | The field cannot be checked on that kind of target. Use `region` or `identity` on a node and `connectivity`, `authentication` or `protocol` on a connection. |
| `unsupported-target` | A decision or a question has no field to compare. Check a node or a connection. |
| `invalid-expected` | Give `eq` one string and `in` an array of different strings, none blank. A `protocol` has no spaces. |
| `unknown-value` | An expected value is not in the vocabulary above. |
| `missing-link` | Add a link from the check's requirement to the check's target. |
| `duplicate-id`, `unknown-requirement` | Give each check its own `id` and name a requirement in this file. |
| `missing-target` at `/checks/…/target` | The target is not in the base diagram. The check is `unknown` and its link is reported as well. |

These are problems in the companion, except the last: until they are corrected, nothing is evaluated.

#### Prohibitions

A comparison says what a connection must declare. A prohibition says what the design must not hold, such as a call the customer retired or a public path that security ruled out. State it only when a person said so. Nothing is ever taken as prohibited because a diagram or a map leaves it out.

```json
"checks": [
  {"id": "no-server-call", "requirement": "api-callers", "target": {"edge": {"src": "web", "dst": "api"}}, "op": "absent"},
  {"id": "no-public", "requirement": "no-public-endpoints", "target": {"connections": "all"}, "field": "connectivity", "op": "none", "expected": "public"}
]
```

| `op` | Fields | Violated | Satisfied | Unknown |
| --- | --- | --- | --- | --- |
| `absent` | `id`, `requirement`, `target` and `op`. The target is `{"edge": {"src", "dst"}}`. No `field` and no `expected`. | While a connection runs from `src` to `dst`. One drawn both ways, with `<->` or `--`, counts. The reverse direction alone does not. | Both shapes are in the base diagram and no such connection is. | `src` or `dst` is not a shape of the base diagram. A misspelt or renamed ID would otherwise pass for ever, so edit the check after a rename and retire the requirement when the component is gone. |
| `none` | All six. The target is `{"connections": "all"}`, `field` is `connectivity`, `authentication` or `protocol`, and `expected` is one string from the vocabulary above. | While any connection declares that value. | Every connection declares another recognized value of the field. | No connection declares the value, but one declares no recognized value of the field. What is not declared is not known to differ. **Unknown is not a pass.** |

- **No link to the target.** A comparison needs a link from its requirement to its target. A prohibition does not, and must not have one: a link to a connection that is rightly absent would be reported as broken. Trace the requirement through its own links, for example to the decision that retired the call.
- **Every match is listed.** The result of a prohibition carries `matches`: each connection it found, with the ID of the drawn connection, `src`, `dst` and `index`. Requirements shows them as `found …`, and the reason names them.
- **One connection of several.** Add `"index"` to an `absent` target to prohibit only the connection at that position among those from `src` to `dst`. Without it every one is prohibited.
- **Scope.** `none` reads every connection of the base diagram, including one from a user or an external system. It cannot be limited to connections between services yet, so a design with a public entry point keeps a `none` check on `public` violated.
- A prohibition gates, blocks [review readiness](#checks) and blocks a [baseline](#baselines) exactly as a comparison does, through `check-violated` and `check-unknown`. A policy pack rule cannot state one.

#### Conflicting checks

Checks that cannot all hold, whatever the design declares, are reported once as a conflict, and the conflict blocks approval as `policy-conflict`. No policy pack is needed:

- Two or more comparisons of one field on one node or connection allow no common value, such as `eq private-endpoint` from security and `eq public` from finance.
- A `none` check prohibits every value that the comparisons on a connection still allow.
- An `absent` check prohibits a connection that a comparison reads a field of.

A conflict between the checks of the companion names each requirement with its `owner`, or says that no owner is recorded, so the reviewer sees whose constraints disagree. Each check is still evaluated on its own. Only the checks of agreed requirements take part, whatever their priority, because the contradiction is in what was agreed and not in the design. A proposed requirement is not yet asked for: its check is shown for information, as before, and disagreeing with it is not a conflict. A conflict that involves a bound policy rule is reported as before, where only a retired requirement is left out.

### Policy packs

An organization can reuse checks across projects. In **Requirements**, select the companion, then **Select policy packs**. Choose all the local JSON files together; selecting again replaces the set. The editor shows the pack IDs, versions, SHA-256 digests and sources. **Remove packs** clears the selection. The files stay in memory for this diagram. Keep a copy of every reviewed revision.

The [Orders example](../examples/policies/orders.json) is a synthetic team's policy, separate from the Microsoft guidance in Review. A [pack](../schemas/architecture-policy-v1.schema.json) has `schemaVersion: 1`, a lowercase kebab-case `id`, an exact `version` (`major.minor.patch`, e.g. `1.0.0`), a `source` citation and a nonempty `rules` array. Each rule has a unique `id`, a `statement`, `targetKind` (`node` or `edge`) and the same `field`, `op` and `expected` as a [check](#checks). Citations are inert text. No imports, scripts, paths or URLs are resolved.

Try the [sample companion](../examples/policies/orders.spec.json) with [Orders API private](../examples/Orders%20API%20private.azweave), or add these two arrays to a companion that already links `sql-private` to `api → db` at index 0:

```json
{
  "policyBindings": [{
    "id": "orders-db", "pack": "orders", "version": "1.0.0",
    "digest": "493d0d25f7ab44892ca9fb4e8a9865cbf73e8ec5403758ac7132ccbe04b7b749",
    "rule": "sql-private", "requirement": "sql-private",
    "target": {"edge": {"src": "api", "dst": "db", "index": 0}}
  }],
  "exclusions": [{
    "pack": "orders", "version": "1.0.0",
    "digest": "493d0d25f7ab44892ca9fb4e8a9865cbf73e8ec5403758ac7132ccbe04b7b749",
    "rule": "api-identity", "rationale": "The platform team reviews API identity separately."
  }]
}
```

Select one revision per pack ID. Every rule needs one or more bindings with unique binding IDs and matching links, or one exclusion with a nonblank rationale. Exclusions remain visible in Requirements, the design summary and the baseline. They supply no verification or approval. Missing packs, stale pins, unsupported rules and incomplete bindings stop the entire evaluation. Review changes before updating pins.

The digest is lowercase SHA-256 of compact canonical JSON encoded as UTF-8 without a trailing newline. Sort object keys by Unicode code point and rules by ID. Preserve other arrays, including `expected`. The digest covers statements, source and excluded rules too. The sample yields `orders:sql-private:orders-db` (`pack:rule:binding`). Each check runs independently. When an active bound check and other active checks on the same target and field have no value in common, the report lists a policy conflict. It blocks approval even for advisory checks. Retired requirements do not participate.

### Evidence

Some acceptance criteria cannot be read from a design. A declared backup strategy does not show how long a restore takes; a restore test does. A requirement with `"verification": "observation"` is verified by a measurement that you supply, and its `goalRef` names the goal the measurement is compared with. This version compares recovery times only, so `goalRef` must be `recovery-time`:

```json
{
  "id": "restore-time",
  "statement": "Restore the Orders database within the agreed recovery time.",
  "kind": "quality",
  "priority": "mandatory",
  "status": "agreed",
  "acceptance": "A restore test finishes within the recovery-time goal.",
  "verification": "observation",
  "goalRef": "recovery-time"
}
```

The measurements go in a second JSON file, the evidence bundle, which you keep wherever you keep review evidence. See the [schema](../schemas/architecture-evidence-v1.schema.json).

```json
{
  "schemaVersion": 1,
  "records": [
    {
      "id": "restore-drill-1",
      "requirement": "restore-time",
      "designDigest": "<design digest, 64 hexadecimal characters>",
      "method": "Restore drill in the test subscription",
      "sourceRef": "OPS-1482",
      "capturedAt": "2026-12-01T10:00:00Z",
      "expiresAt": "2027-06-01T00:00:00Z",
      "measuredMs": 1500000
    }
  ]
}
```

| Field | Rule |
| --- | --- |
| `id` | Required. Lowercase letters and digits separated by single hyphens, unique in the bundle. |
| `requirement` | Required. The `id` of a requirement in the companion whose `verification` is `observation`. A record without `measuredMs` names one whose `verification` is `review` instead: see [dated evidence for a review](#dated-evidence-for-a-review). |
| `designDigest` | Required. The design digest the measurement was taken for, as **Requirements** and `evaluate_architecture` show it. |
| `method` | Required text: how the measurement was taken. |
| `sourceRef` | Required text: where you keep the proof, such as a ticket or a report title. It is shown as plain text and is never opened, fetched or turned into a link, even when it looks like an address. |
| `capturedAt` | Required with `measuredMs`. When the measurement was taken, as a UTC time such as `2026-12-01T10:00:00Z`. |
| `expiresAt` | Optional UTC time after `capturedAt`. From that time on the record is expired. |
| `measuredMs` | Required for a requirement verified by observation. The measured recovery time in whole milliseconds, 0 or more. |

Evidence is always evaluated as of a time that you supply, `asOf`. AzWeave never reads the clock for it, so the same source, companion, bundle and time give the same result. The goal is read from the source with the same duration rules as the goal itself, so `30m`, `1800s` and `PT30M` are all 1,800,000 ms. Each observation requirement has one outcome:

| Outcome | Meaning |
| --- | --- |
| `satisfied` | The selected record measured at most the goal. With a `recovery-time` of `30m`, 1,800,000 ms is satisfied. |
| `violated` | The selected record measured more than the goal. 1,800,001 ms is violated. |
| `unknown` | No record can be taken, and the reason says why: none was supplied, none names this design, the newest one has expired, two records captured at the same time disagree, no `asOf` was given, or the goal is not a duration. **Unknown is not a pass.** |
| `not-applicable` | The requirement is retired. |

Only records with the current `designDigest` apply. Among them the newest by `capturedAt` is selected, and older ones are listed as `superseded`. Records captured at the same time count as one observation when they agree on `measuredMs` and give `unknown` when they do not (`tied`). A record is `expired` from its `expiresAt` on, and an older record does not stand in for an expired newest one. A record for another design digest is `mismatched`: evidence binds to the whole design, so after any change to the design, even one that has nothing to do with the requirement, the measurement has to be taken again or recorded again for the new digest. The reason says that the design changed since the evidence was recorded. It does not say that the evidence is wrong. Expired, tied and mismatched records stay listed with the reason and never establish that a goal is met. The order of the records in the file does not matter.

In **Requirements**, once the companion has an observation requirement, the workspace shows the design digest to put in a record and **Select evidence file**. Enter the time in **As of (UTC)** and choose **Set time**; **Use current time** fills it from the device clock, and nothing else reads the clock. The workspace then shows an **Observations** line, apart from **Checks**, and lists each observation under its requirement with its outcome, the expected and observed milliseconds, the reason and each evidence record with its state, method and reference, labelled *user-supplied*. The file is read once and is never changed or stored; after editing it, select it again.

A bundle with a problem is rejected whole: every problem is reported with a JSON pointer into the bundle, such as `/records/0/measuredMs`, and no record in it is evaluated.

| Diagnostic | Action |
| --- | --- |
| `invalid-json`, `invalid-evidence`, `unsupported-version`, `too-large` | Supply a JSON object with `"schemaVersion": 1` and a `records` array. |
| `missing-field`, `invalid-field`, `invalid-record`, `unknown-key` | Correct the record at the pointer. Times are UTC, `measuredMs` is a whole number, and no other key is read. |
| `duplicate-id` | Two records share an `id` and differ. Give each its own ID. The same record repeated word for word is read once. |
| `future-timestamp` | `capturedAt` is after `asOf`. Correct the record or the evaluation time. |
| `unknown-requirement`, `not-observed` | `requirement` is not in the companion, or the record has `measuredMs` and that requirement is not verified by observation. For a requirement verified by review, leave `measuredMs` out. |

#### Dated evidence for a review

A requirement verified by review is accepted by a named reviewer, often on a document that is valid only until a date, such as a penetration test report. Written into `acceptance` or `source` that date is text, and nothing reads it. To have it read, add a record for the requirement to the evidence bundle and leave `measuredMs` out:

```json
{
  "id": "pen-test-2026",
  "requirement": "sql-not-public",
  "designDigest": "<design digest, 64 hexadecimal characters>",
  "method": "Independent penetration test of the public surface",
  "sourceRef": "PT-2026-031",
  "capturedAt": "2026-07-01T09:00:00Z",
  "expiresAt": "2027-06-30T00:00:00Z"
}
```

`capturedAt` and `expiresAt` are both optional here, and nothing is measured or compared. The same rules select the record: only records with the current `designDigest` apply, the newest by `capturedAt` is read, and a record without `capturedAt` counts as the oldest. The requirement then has a result of its own, beside any check:

| Outcome | Meaning |
| --- | --- |
| `satisfied` | The selected record has not expired. This says that the evidence is current, not that the requirement is met: the reviewer still accepts the criterion, and a record never replaces that. |
| `unknown` | The newest record expired at or before `asOf`, every record names another design digest, or no `asOf` was given. The requirement is then unknown, never satisfied, and a baseline is not approved: the blocker is `evidence-unknown`. **Unknown is not a pass.** |
| `not-applicable` | The requirement is retired. |

A record without `expiresAt` never expires. A requirement verified by review that no record names has no result and stands exactly as it does without an evidence file: evidence is optional for a review. A record with `measuredMs` for such a requirement is rejected as `not-observed`, because a measurement is never read for a review, and a requirement verified by the model takes no evidence at all. In **Requirements**, **Select evidence file** is offered for a companion with a review requirement too, and each record is listed under its requirement with its state, its capture and expiry times, its method and its reference, without a measurement.

**What evidence is not.** An observation reports what someone measured and wrote into a file for one design digest. AzWeave does not take the measurement, does not open the reference and cannot tell whether the record is true: it compares one number with one goal. Results from evidence are labelled *user-supplied* and are counted apart from checks, because a satisfied check describes what the source declares and a satisfied observation describes what a person reported. A check never stands in for an observation, and an observation never stands in for a check.

Assistants pass the bundle inline as `evidence`, with `asOf`, to [`evaluate_architecture`](MCP.md#evaluate-evidence). Both kinds of result travel in one report, described by the [report schema](../schemas/architecture-report-v1.schema.json): `results` holds the model results and then the observation results, each with `basis`, `outcome`, `expected`, `observed`, `reason` and `evidenceRefs`, and `counts` keeps `model` and `observation` apart. The report names each evidence record by `id` and digest and holds no `method` or `sourceRef` text.

### Baselines

A baseline is a record of the design a named reviewer approved: the compiled design with its requirements and links, the digests that identify it, who approved it and when. It lets a team reconstruct what it agreed to and see what changed since. AzWeave returns the record and you keep it, beside the source or wherever you store review evidence. AzWeave stores no baseline and never changes or overwrites one. See the [schema](../schemas/architecture-baseline-v1.schema.json).

| State | Meaning |
| --- | --- |
| `draft` | The current design and companion. It lists every blocker. |
| `in-review` | A draft without blockers that the user submitted for review. |
| `approved` | A reviewer approved that exact candidate. The record carries the `approval` and a `baselineDigest`. |
| `superseded` | A later approved record names this one in `supersedes`. The state is read from the chain and is never written into the earlier record. |

In **Deliver → Baseline & approval**, with the companion, any [policy packs](#policy-packs) and any [evidence](#evidence) file selected under Requirements:

1. Resolve each item under **Blockers**. Every blocker names the requirement, link, question or input it is about.
2. Enter the evaluation time in UTC, such as `2026-12-18T09:30:00Z`, and choose **Set time**. **Use current time** fills it from the device clock; nothing else reads the clock. Evidence is read as of this time, whatever time was entered under Requirements.
3. Choose **Submit for review**. Tick each acceptance criterion the reviewer accepts, enter the reviewer's name and the approval time, and choose **Approve baseline**.
4. Choose **Export approved baseline** and keep the downloaded `<stem>.baseline-<digest>.json`. The record exists only in the open dialog until it is exported.

To review a later revision, choose **Select previous baseline file**. The tab shows whether the design still matches that baseline, the changes since, the linked requirements to review again and the links that no longer resolve. A component renamed since the baseline is listed as a probable rename when exactly one removed and one added component share the same service and label. The line says it is inferred, because nothing records a rename; confirm it before relying on it. Approving the new candidate records the earlier `baselineDigest` in `supersedes`. The earlier file is read once and is never changed.

| Blocker | Action |
| --- | --- |
| `invalid-companion` | The companion has a problem at the given pointer. Correct it; nothing is evaluated from a companion that did not read cleanly. |
| `invalid-policy` | Correct the pack, binding or exclusion at the pointer. Check the selected versions and digests. |
| `policy-conflict` | The named checks cannot all hold: they have no allowed value in common, or one [prohibits](#conflicting-checks) what another needs. The message names the requirements and their owners when the checks are the companion's own. Review the constraints with the requirement or policy owners. |
| `broken-link` | A link does not resolve. Edit the link or restore its target. |
| `uncovered` | An agreed mandatory requirement has no resolved node, connection or agreed decision. Link it. |
| `blocking-question` | A question listed in `blockingQuestions` is not answered. Record its answer in the source. |
| `no-mandatory-requirement` | Nothing is agreed and mandatory, so there is nothing to approve. The draft can still be exported. |
| `evaluation-time-required` | Supply the evaluation time in UTC. |
| `invalid-predecessor` | The previous record is not an intact approved baseline. Select the file as it was exported. |
| `stale-candidate` | The inputs changed after the candidate was reviewed. Review the new candidate. |
| `reviewer-required`, `approval-time-required`, `approval-action-required` | Approval needs a reviewer name, a UTC time at or after evaluation, and the explicit approval. Mandatory evidence must still be current at approval. |
| `acceptance-required`, `acceptance-mismatch`, `unexpected-acceptance` | Each agreed mandatory requirement verified by review needs the reviewer's acceptance of its exact `acceptance` criterion, and no other acceptance is taken. |
| `check-violated`, `check-unknown` | A [check](#checks) of an agreed mandatory requirement is violated, or the model cannot answer it. Declare the expected value in the source, or change the requirement or the check. Unknown is not a pass, and a decision or question does not clear either. |
| `check-required` | A requirement with `"verification": "model"` has no applicable check. Add one. |
| `check-diagnostic`, `check-not-evaluated`, `unexpected-check`, `invalid-check-report` | The check report does not cover the checks the companion declares. A missing evaluation is never read as a clean one. |
| `evidence-required` | An agreed mandatory requirement with `"verification": "observation"` has no [evidence](#evidence) record, or no evaluation time to read it at. Select the evidence file. A satisfied check does not clear it. |
| `evidence-unknown` | Its evidence is expired, tied or recorded for another design digest, or the goal is not a duration. Supply a current measurement for this design. |
| `evidence-violated` | The selected measurement is over the goal. |
| `invalid-evidence` | The evidence bundle has a problem at the given pointer, so no record in it was read. |
| `unsupported-verification` | A requirement names a verification method this version does not know. |

An optional `blockingQuestions` array in the companion lists the IDs of [questions](#questions) in the source that must be answered before approval:

```json
"blockingQuestions": ["sql-network"]
```

Each ID is listed once and must be a question in the source, otherwise `unknown-question` or `duplicate-id` is reported. A listed question blocks until its `status` is `answered`; dropping it does not clear it. Other open questions are shown in the record and do not block.

A record carries four kinds of digest, each 64 hexadecimal characters:

| Digest | Changes with |
| --- | --- |
| `designDigest` | The design: services, connections, goals, decisions, questions, requirements, links, effective checks, blocking questions, policy pins, bindings and exclusions, plus the catalog revision and evaluator version. Comments, formatting, positions and routing settings leave it unchanged. |
| `sourceDigests` | The exact text of the source and of the companion. A formatting-only edit changes these and nothing else. |
| `candidateDigest` | The design, the evaluation time, the report of checks and observations and the evidence records. Another evidence bundle is another candidate of the same design. Approval is refused as `stale-candidate` when it differs from the candidate that was reviewed. |
| `baselineDigest` | The whole approved record. Any edit to an exported record changes it, so the record no longer verifies. |

The same inputs and times give the same record, byte for byte. After a catalog update, an older baseline can still verify as intact while the design digest changes. Review the `catalogRevision` change, supply any required evidence for the current design and obtain a new approval before exporting an approved contract.

The record keeps the evaluation as `report`, in the [report format](../schemas/architecture-report-v1.schema.json), and the digest of each evidence record in `evidenceDigests`. It keeps each record's ID, times, measurement and state, and no `method` or `sourceRef` text, so keep the evidence file with the record. When a previous baseline is selected and an evaluation time is set, the tab also lists the evidence that baseline was approved on that has expired since. Expiry is reported; the approved record is never changed.

**What a baseline is not.** The reviewer is a name as it was typed: AzWeave verifies no identity and signs nothing, and anyone who edits a record can compute a new digest for it. A digest shows that a record is intact, not who wrote it. A baseline covers the declared design in the source and the companion, not what is deployed. Its `scope` is `traceability only` when the companion has no checks: links show where each requirement is addressed, and the reviewer's recorded acceptance of each criterion is a person's judgement, not a check AzWeave made. With checks the scope is `traceability and checks`, the record carries the check report, and a satisfied check still describes only what the source declares. With an observation requirement the scope ends in `observations`: the record then carries measurements that someone supplied, which AzWeave did not take or attest. Approval is a single named reviewer; there is no multi-party approval and no automatic acceptance of risk.

Assistants use the MCP tools [`prepare_baseline`, `verify_baseline` and `approve_baseline`](MCP.md#review-and-baseline-a-revision), which give the same records from the same inputs.

### Implementation contract

1. Open an `.azweave` design. In **Requirements**, select its companion and any evidence bundle.
2. In **Deliver → Baseline & approval**, approve a reviewed candidate or use **Compare baseline** to select a previous approval. Skip this step for a draft.
3. Under **Deliver → Contract**, enter the UTC export time or choose **Use current export time**. Select **Preview draft contract** for exploration or **Preview approved contract** for handoff. An approved preview requires the reviewed inputs and current mandatory evidence at export. Changing the export time clears the preview.
4. Check owner names, decision rationale, unresolved items and the contents of each file. Select **Download contract** to keep the [complete JSON package](MCP.md#export-an-implementation-contract). Share the full **Contract SHA-256** from the preview over a trusted channel so recipients can verify the package. AzWeave keeps no copy.

The brief covers the base diagram. The package excludes raw source, comments, story notes, reference metadata and raw evidence. Text containing recognizable local paths or links is withheld; remove such paths from identifiers before export. An API route is kept when it follows an HTTP method, such as `GET /orders/{id}`, or is a single segment, such as `/health`. A local path written the same way, such as `GET /home/name` or `/home`, is kept too. Review free text for sensitive information. Hashes detect changes but cannot verify who approved a design or whether it was deployed.

### GitHub Spec Kit

Under **Deliver → Spec Kit**, select a contract and optionally a previous `mapping.json`. Preview the architecture context, acceptance checklist and proposed mapping before downloading them. A changed or removed requirement keeps its task and test references for review. Drafts are for exploration only. See the [planning prompt and worked Orders example](SPEC_KIT.md).

### Compare implementation

In **Deliver → Verify implementation**, select an approved contract and one [normalized snapshot](MCP.md#compare-implementation). Supply the baseline digest from the independent approval record, the expected environment, a UTC comparison time and a maximum snapshot age in milliseconds. Use the contract digest from the reviewer to pin the exact export. The open diagram and its companion are independent of this report.

Run separate comparisons for declared infrastructure (`iac`) and user-supplied observations (`observed`). The report compares region and system-assigned identity for explicitly mapped services. Follow a linked requirement or decision to inspect the approved intent. Stale or ambiguous data yields `unknown`. Only a complete inventory can establish that a mapped resource is missing. See the [synthetic example](../examples/drift/).

## Check the result

`compile_azweave` returns the D2 drawing in `d2` and a `model` containing `version`, `services`, `boundaries`, `connections` and `requirements`, plus `decisions` and `questions` when declared. Match service and boundary `id` values to shape paths and connection `src` and `dst` to the intended endpoints. Check `shapes`, `edges` and `warnings` too: a misspelled key can survive as ordinary D2.

| Diagnostic | Action |
| --- | --- |
| Unsupported version or unclosed map/string | Fix the first reported syntax error and compile again. |
| `unknown-service` | Check the catalog identifier or resource type; a close indexed type is suggested. No icon is derived for an unknown service. |
| `catalog-service` | The resource type has a profile. Use the suggested catalog ID for its icon and review rules. |
| `shared-resource-type` | Several products share the type. Pick the intended product's catalog ID. |
| `alias-service` | The identifier is an earlier alias. It still works; replace it with the suggested catalog ID when convenient. |
| `invalid-field` | Check the scalar, percentage, duration, throughput rate, data classification or IPv4 range at the reported line. |
| `unknown-field` | Check the suggested spelling, e.g. `identiy` → `identity`. Both versions flag scalar keys of at least four characters within two edits of a field in service, boundary or connection maps. The original key stays in D2. |
| `duplicate-field` | Keep one value; the last occurrence in the map wins. |
| `duplicate-id`, `duplicate-requirements` | Consolidate declarations. Fields merge and the last value for each key wins. |
| `unknown-requirement` | Check the suggested spelling and [keys supported by the file version](#requirements). Other keys are omitted from the model. |
| `missing-title` | Give the decision a label: `sql-auth: "Title" { ... }`. |
| `duplicate-decision` | Two decisions share an ID. Keep one; the last replaces the earlier one. |
| `unknown-rule` | `rule` is not a guidance ID. Look it up with `architecture_guidance` or remove it. |
| `unknown-supersedes` | `supersedes` names a decision that is not in this file. |
| `missing_decision_target`, `missing_question_target` | `on` names a node or connection that is not in the rendered diagram. Use full dotted IDs and the `"src -> dst"` form. |
| `missing-text`, `duplicate-question` | Give the question a label, and keep one question per ID. |
| `answer-without-status` | The question has an `answer` but is `open` or `dropped`. Set `status: answered`. |
| `unknown-decision` | `decision` names a decision that is not in this file. |

In a decision or question, `invalid-field` also covers a missing or unknown decision `status`, an unknown question `status` (the question stays `open`), a `date` or `due` that is not `YYYY-MM-DD`, an `on` that is not one node or one `->` connection, and an ID with other characters. `unknown-field` reports keys that are not fields of the record; they are ignored. Invalid values are omitted from the model.

### Connector routing

An `.azweave` drawing uses Clear lines. Once the shapes are in place, AzWeave looks for right-angle paths around shapes, container titles and captions. Shapes stay put, `# @ports` sides are kept, and layers, scenarios and steps share the same routing limit. Straight lines may cross; `check_layout` counts those crossings separately from conflicts. A connection with no clear path, no free attachment point or no remaining search budget keeps its original route. **Views → Check layout** lists these connections. The MCP tools `render_diagram` and `check_layout` cover the base drawing unless you pass a `board` key.

To keep the layout engine's own lines, add this comment on its own line, or choose **Engine lines** beside the layout menu:

```azweave
# @routing engine
```

The router changes the drawing only. The model, IDs and compiled D2 are the same either way.

## Compatibility and scope

Versions 0.1 through 0.7 describe explicit base-view maps. Wildcards, indexed overrides and D2 boards can affect the rendered diagram without generating corresponding model records. Use the compiled shape and edge inventory for rendered topology. For future breaking changes, use a new header version and migrate an explicit copy; unknown versions are rejected.

## Workshop: Orders API

**Synthetic brief:** Return success only after the order is stored. Start at the API; the client is outside this exercise.

| Dependency | Decision and evidence |
| --- | --- |
| `api` → `db` | Required by the brief: insert the order synchronously. The app must be able to resolve and reach the SQL endpoint. Network access is undecided. |
| App identity → database user | Conditional on the proposed managed identity. Verify Microsoft Entra configuration, a database principal for the app and the permissions needed for the insert. See [Microsoft Learn: Access Azure databases with managed identity](https://learn.microsoft.com/en-us/azure/app-service/tutorial-connect-msi-azure-database). This is an access prerequisite, not another hop in the order flow. |

1. Pass the complete contents of [Orders API.azweave](../examples/Orders%20API.azweave) as `text` to `compile_azweave`. Include `"expectedNodes":["api","db"]` and `"expectedEdges":[{"src":"api","dst":"db"}]`. Check `expectationsMet`, then verify exactly two shapes and one connection, `(api -> db)[0]`, labeled `Insert order`. Neither the requirements nor the identity should appear as shapes.
2. Ask: “If writes stop at noon, must we resume by 13:00? Could we lose orders accepted after 11:45?” These are separate decisions. If losing acknowledged orders is unacceptable, revisit the proposed `15m` recovery point and ask how recovery will be tested.
3. Edit the agreed target in the source and compile again. The IDs and flow should stay the same. Record unresolved network and access decisions as questions: **Track question** in Review, or `record_question` over MCP. Either one upgrades this 0.1 example to `# azweave: 0.2`.
4. To save a new copy, call `create_diagram` with `name: "Orders API.azweave"` and the complete source as `text`. For an existing copy, use `read_diagram` first and pass its `revision` with `name` and the complete edited `text` to `update_diagram`. Call `inspect_diagram` with the saved name and check the same topology. In read-only sessions, return the draft instead.
