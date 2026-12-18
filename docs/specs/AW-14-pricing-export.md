# AW-14 Pricing estimate export

**Priority** P3 · **Size** M · **Depends on** AW-08 (`tier`, `environment`)

## Why

The first follow-up question after a design is "roughly how much?" AzWeave shouldn't become a pricing engine. It can hand structured inputs to the tools that are: the Azure Pricing Calculator and the Retail Prices API.

## Scope

Export a CSV estimate worksheet from the model. Optionally, and only on explicit user action, look up public list prices.

## Design

### Worksheet (offline, default)

`src/core/pricing.mjs`: `pricingSheet(model)` returns CSV with columns:

`node id, service, region, sku, tier, redundancy, environment, quantity, hours/month, notes`

- `quantity` defaults to 1. `hours/month` is 730 for compute and empty otherwise.
- `notes` lists missing inputs, such as `region not declared`.
- The first row is a comment-style disclaimer: `Estimate inputs only. Use the Azure Pricing Calculator for quotes.`

Editor: **Export → Pricing worksheet (.csv)**. MCP: `pricing_worksheet {name?|text?}` is read-only.

### Optional price lookup (online, opt-in)

- Add a **Look up list prices** button in the export dialog. It's off by default and shows the explanation "Sends service names, SKUs and regions to prices.azure.com. No customer data."
- Server-side `GET https://prices.azure.com/api/retail/prices?$filter=...`, built only from `serviceName`, `armRegionName` and `armSkuName`. Add a mapping table from catalog service to Retail API `serviceName` for the curated profiles.
- Fill the `unit price` and `unit` columns when there's exactly one match. Otherwise write `ambiguous` or `not found`. Never sum totals across ambiguous rows.
- No MCP equivalent in this spec. Agents can call the public API themselves if they're allowed to.

## Files

- New `src/core/pricing.mjs` and `test/pricing.test.mjs`.
- `server.mjs` (opt-in lookup endpoint, with a timeout, no retries and a clear error), `src/editor/app.js`, `public/index.html`, `mcp.mjs`, `test/mcp.test.mjs`.
- `docs/MCP.md`, `README.md`, `SECURITY.md` (a note on the outbound call).

## Acceptance

1. The Orders API with `region: westeurope` and `sku: P1v3` gives a two-row CSV plus the disclaimer, with `hours/month` 730 for `api`.
2. A missing region produces a `region not declared` note.
3. The lookup isn't triggered by export alone. A test asserts that no fetch happens without the opt-in flag.
4. A mocked Retail API response with two matches gives `ambiguous`.

## Out of scope

Reserved instances, savings plans, discounts, currency conversion, and totals presented as quotes.
