# AW-20 Reference architecture starters

**Priority** P1 · **Size** M (content-heavy) · **Depends on** AW-16 wave A for services such as Front Door and Container Apps; AW-02/AW-03 to include decisions and questions

## Why

SEs rarely start from a blank page. A validated `.azweave` version of each common Architecture Center baseline, with requirements and open questions filled in, is the fastest path from brief to first workshop.

## Scope

- `knowledge/reference-architectures/*.azweave`, one file per baseline. Start with five:
  1. App Service baseline, zone-redundant
  2. AKS baseline
  3. Chat app with RAG on Microsoft Foundry and Azure AI Search
  4. Fabric medallion lakehouse
  5. Hub-and-spoke network
- Each file:
  - opens with a comment citing the Architecture Center URL and the date it was checked;
  - uses catalog IDs only (resource types where no profile exists);
  - includes `requirements` placeholders as comments, not invented values;
  - compiles with no warnings except accepted hints;
  - when AW-03 is available, lists the baseline's typical open questions.
- MCP: `list_reference_architectures` and `get_reference_architecture {id}`, read-only, returning `{id, title, source, text}`. Also add them to **New diagram** in the editor.
- `npm run check:guidance` also checks the source URLs.

## Acceptance

1. Every file compiles with `compile_azweave` and passes `review_design` without errors.
2. Each `source` URL resolves on learn.microsoft.com.
3. A test guarantees that every service in every file resolves to the catalog or the resource index.
4. `get_reference_architecture` works in read-only sessions.

## Out of scope

Keeping diagrams in sync with every upstream revision. The checked date makes staleness visible.
