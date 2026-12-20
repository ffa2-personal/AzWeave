# Language conformance corpus

Run `node --test test/conformance.test.mjs` or `npm test` with a disposable `AZWEAVE_DIR`. The test compiles in-memory fixtures without opening a diagram library. Each JSON file contains the exact source and D2 projection as strings, including line endings, plus the expected model, base shape and edge IDs, board names and diagnostics. The model pins the catalog revision.

The headerless, 0.1 and 0.2 projections, models and diagnostics were captured with the compiler at `f1b2096`. Their graph IDs come from compiling those projections as D2. The 0.3 fixture covers named parallel calls and a reverse arrow. The 0.4 fixture names a journey before its operations, with the second call declared first. The 0.5 fixture combines journey and service objectives with a workload latency goal. The 0.6 fixture covers request, event and batch interactions and an omitted delivery intent. The 0.7 fixture ties asset access and service permissions to operations, defines a fallback path and links an assumption to a decision. All use catalog `63fcc01c`.

Keep prior fixtures when adding a language version. Review any catalog change separately, including derived icons, aliases and warnings. Update the pin only after inspecting those differences. Do not regenerate expected output in the test.
