# AW-29 Verification of service objectives

**Priority** P1 · **Size** L · **Wave** 4 · **Depends on** SDA-05, SDA-07

[Roadmap](../ROADMAP.md) · [Delivery status and shared rules](README.md)

## Why

A design can declare several objectives while the observation workflow currently evaluates recovery time alone.

## Scope

Add user-supplied recovery-point and availability observations first, then latency and throughput. Preserve the recovery-time workflow.

## Design

Use a versioned evidence schema. Bind each observation to the requirement, design digest, environment, measurement window, timestamp, method and freshness limit. Record units and the population or workload measured. Require explicit percentile and workload for latency, a sustained interval and rate unit for throughput, and the accounting window and exclusions for availability. Require a stated measurement convention for recovery point.

Compare compatible recovery point and latency values as upper bounds and availability and throughput as lower bounds. Use exact unit conversions. Require a matching measurement definition on the goal side in a versioned companion extension. Do not infer percentiles from a bare latency goal. Feed verification through existing readiness, baseline replay, summaries and contracts. Preserve past evaluator behavior by version.

## Files

Extend `src/intelligence/evidence.mjs`, `readiness.mjs`, companion and evidence schemas, Studio Requirements and `test/evidence.test.mjs`. Add CLI, MCP and baseline replay fixtures.

## Acceptance

1. For all four metrics test equality, one value on either side and a valid unit conversion. Reject malformed units and impossible percentages.
2. Measured p50 cannot verify a p95 target. Differing availability windows or unspecified load produce an explanation and no pass.
3. Expired, future-dated or wrong-design evidence cannot satisfy mandatory verification. Advisory evidence does not block approval.
4. Replay an existing recovery drill unchanged and compare new results across Studio, CLI and MCP at a fixed time.

## Out of scope

Telemetry collection, attestation and computing a workload SLA from service claims.
