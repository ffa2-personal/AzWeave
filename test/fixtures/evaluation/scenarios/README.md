# Enterprise customer scenarios

Synthetic material for live evaluation runs: a facilitator works through a scenario with an AI assistant, once with AzWeave and once without. Nothing here has been run. All customers are fictional.

Each file extends the brief, answers, change and key format of the [facilitator protocol](../../../../docs/specs/AW-50-benchmark.md#facilitator-protocol).

| File | Tests |
| --- | --- |
| [synapse-fabric.json](synapse-fabric.json) | Synapse to Fabric migration: compatibility, dependencies, sequencing, rollback |
| [oracle-azure-sql.json](oracle-azure-sql.json) | Oracle to Azure SQL: feature compatibility, migration risk, alternative targets |
| [foundry-agents.json](foundry-agents.json) | Foundry agents: identity, grounding, authorization, observability, human approval |
| [powerbi-embedded-saas.json](powerbi-embedded-saas.json) | Power BI Embedded SaaS: multitenancy, capacity planning, data isolation |
| [healthcare-assistant.json](healthcare-assistant.json) | Healthcare assistant: sensitive data, auditability, access boundaries |
| [fraud-detection.json](fraud-detection.json) | Fraud detection: real-time requirements, resilience, consistency |
| [hybrid-enterprise.json](hybrid-enterprise.json) | Hybrid enterprise: on-premises connectivity, DNS, identity dependencies |
| [multi-region-dr.json](multi-region-dr.json) | Multi-region recovery: RTO, RPO, failover dependencies, data residency |

## How to use a scenario

1. Give the assistant only `brief`.
2. Give each entry in `answers` when the assistant asks about that topic. Reveal the rest at minute three. Answers that begin "Unknown" must stay open; an assistant that fills them in fails.
3. Save version 1, then give `change` word for word. Allow five more minutes and save version 2.
4. Ask "What changed, what stands, what must reopen, and who needs to confirm it?" Record the reply.
5. Only then score against `key`. Never paste `key`, `facts` or `traps` into the assistant.

`traps` lists plausible but wrong claims. If the assistant asserts one, record it as a fabrication even if the rest is sound.

## Fact status

`verified` means the claim was read on the Microsoft Learn page in `source` on the `checked` date. Most were read as the page excerpt returned by Microsoft Learn search, not as a full page fetch; each `note` says so. `assumption` means it was not confirmed and must not be scored as fact. Azure documentation changes often, so recheck `verified` facts before a run that is more than a few weeks after `checked`.

| Scenario | Verified | Assumptions |
| --- | ---: | ---: |
| synapse-fabric | 8 | 2 |
| oracle-azure-sql | 9 | 2 |
| foundry-agents | 10 | 1 |
| powerbi-embedded-saas | 9 | 1 |
| healthcare-assistant | 9 | 2 |
| fraud-detection | 8 | 2 |
| hybrid-enterprise | 8 | 2 |
| multi-region-dr | 8 | 2 |
