# AW-46 Hosted Studio without sign-in

**Priority** To be confirmed · **Size** XL, split by phase · **Wave** Hosted edition · **Status** The online pilot runs at [azweave.com](https://azweave.com). See [hosting](../HOSTING.md).

[Roadmap](../ROADMAP.md#hosted-edition) · [Delivery status and shared rules](README.md)

## Why

An Azure Solution Engineer should be able to send a customer or partner a link and start designing. Today everyone needs Node.js, a clone and a build. A hosted Studio removes that setup while diagrams stay on each person's device.

## Scope

- **Release 1.** The complete Studio in a browser, with no login, local saving, offline use and optional live edits from local assistants.
- **Release 2.** Public ChatGPT and Claude plugins that create a diagram in chat and open an independent copy in Studio.

The existing local edition stays supported.

## Decisions

The models below are the record. **Agreed** means the product owner accepted it during planning. **Proposed** still needs a trial or an explicit decision.

| Decision | Status |
| --- | --- |
| Offer the complete Studio without an AzWeave login | Agreed |
| Save in the browser by default. A verified project folder becomes primary, with a dated recovery snapshot in the browser | Agreed |
| Support local MCP clients first: Codex, Claude Code, Claude Desktop and GitHub Copilot in VS Code | Agreed |
| Full experience in desktop Edge and Chrome. Standard editing in Firefox and Safari | Agreed |
| Offline use with optional installation as a Progressive Web App | Agreed |
| Standard web application security at launch | Agreed |
| Publish ChatGPT and Claude plugins in release 2. Each opens an independent editable copy | Agreed |
| Keep Container Apps and App Service as release 2 hosts until both are measured | Agreed |
| Add lean [Considerations](#considerations) to Review and MCP | Agreed |
| Use `https://azweave.com` as the single address. `www` redirects to it | Agreed |
| Serve the Microsoft icon catalog in the public app, reading the [icon terms](https://learn.microsoft.com/en-us/azure/architecture/icons/#icon-terms) as allowing use in architecture diagrams | Agreed by the product owner on 25 December 2026. This is not legal advice or Microsoft's permission |
| Deliver the online pilot from Azure Static Web Apps, Free plan | Agreed |
| Deliver the rest of release 1 from Azure Static Web Apps | Proposed |
| Share one validation and interchange engine across hosts | Proposed |
| Allow one active writer per session | Proposed |
| Limit the connector to the selected diagram or folder, read-only by default | Proposed |

## Architecture models

Open these in Studio to see the views, decisions, questions and presentation scenes.

| Model | Shows |
| --- | --- |
| [AzWeave on Azure](hosted/AzWeave%20on%20Azure.azweave) | Release 1 |
| [AzWeave target architecture](hosted/AzWeave%20target%20architecture.azweave) | Both releases. Option A runs the remote service on Container Apps |
| [AzWeave target - App Service](hosted/AzWeave%20target%20-%20App%20Service.azweave) | Both releases. Option B runs it on App Service for Linux |

Record later architecture decisions in these files, then update the table above.

## Design

### Where work happens

| Environment | Runs | Stores |
| --- | --- | --- |
| Hosted Studio | Browser, with D2 WebAssembly in a worker | IndexedDB or a chosen folder |
| Local Studio | Existing Node.js server | Local files |
| Local MCP connector | User's device | The paired tab or approved folder |
| Public plugins (release 2) | Remote service | Nothing. Submitted source is processed in memory |

Azure delivers public application files only. Editing, rendering, saving and exporting send no diagram content, filenames or notes to Azure. An assistant may still send what it reads to its own provider. Tell the user before pairing.

### Shared engine

Put parsing, records, review, preview and conversion behind one in-memory interface, starting from [azweave.mjs](../../src/core/azweave.mjs), [interchange.mjs](../../src/core/interchange.mjs) and [d2-engine.mjs](../../src/core/d2-engine.mjs). Keep Node imports, file access, worker startup and asset discovery in host-specific code. The browser replaces the [local API routes](../../server.mjs), not the rules behind them.

### Saving

- **Browser draft.** Studio is the only writer. Compare the revision inside an IndexedDB transaction and report a save only after it succeeds.
- **Folder without a connector.** Studio writes the file and its attached documentation together. Re-read both before and after. An unrelated program can still race the save, so keep both versions when a conflict is detected.
- **Paired folder.** The connector handles every write through [store.mjs](../../src/server/store.mjs), for Studio and the assistant. On disconnect, pause pending writes and re-read before changing writers.
- **Recovery.** A browser snapshot opens separately and never silently replaces a newer file.

### Connector

Bind to loopback only. Accept the exact AzWeave origin after a one-time pairing action. Scope access to one open diagram or an approved folder, start read-only and allow immediate revocation. Closing the tab ends access to its draft. Folder access needs its own grant. A disconnected session must never fall back to another library.

### Security

Treat diagrams and notes as untrusted input. Imported content cannot run scripts or load external resources without consent. Serve scripts, fonts and icons from the app's own origin under a strict Content Security Policy. Keep document content out of logs and offline caches.

Anyone using the same unlocked browser profile can open its drafts. Say so, and let users delete drafts and recovery copies without touching folder files. App-level encryption, enterprise controls and an independent security audit are deferred.

## Delivery

Estimates are engineering days for one engineer familiar with AzWeave, based on a code review at `006d86d`. Revisit them after phase 1 and again after the pilot.

### Release 1

| Phase | Days | Exit check |
| --- | ---: | --- |
| 1. Browser feasibility | 4–6 | See [phase 1](#phase-1-go-or-no-go). |
| 2. Browser editor | 14–22 | Create, edit, close, reopen and download in both formats with no login, connector or Node server. |
| 3. Azure pilot | 3–5 | Network traffic carries no diagram content. An update and rollback preserve saved drafts. |
| 4. Folders and recovery | 8–13 | After an outside edit to the notes alone, the latest file and notes win. A snapshot cannot replace them. |
| 5. Live MCP and skills | 18–28 | An assistant edit appears in the open tab without a refresh. Stale writes, a second site and revoked access are refused. |
| 6. Complete Studio | 8–15 | Repeat the [customer walkthrough](../../scripts/parity/se-workflow.mjs) and [delivery checks](../../scripts/parity/delivery.mjs) on the hosted build. |
| 7. Offline use and installation | 5–8 | From **Ready offline**, relaunch without a network, then edit, present and export. An interrupted update leaves the previous version usable. |
| 8. Release checks | 6–10 | A second person completes setup, pairing, recovery and revocation from the published instructions. |
| **Total** | **66–107** | The online pilot ends at phase 3, after 21–33 days. |

Design the shared file writer before phases 4 and 5. In phases 2 and 5, prove the engine runs in memory without browser storage, file paths or assistant permissions, so release 2 can reuse it.

### Phase 1: go or no-go

Use a synthetic Orders design and a large diagram, in both formats, served over HTTPS with the local server stopped.

1. Move a shape, add a connection and export. Compare shape and edge IDs, metadata, layout and icons with local Studio.
2. Test TALA, ELK, Dagre, cancellation and Mermaid conversion under the intended security headers. Record first paint, time to edit, memory and transfer size.
3. Pair a temporary local helper with the hosted tab in Edge and Chrome. Test denied permission, a managed device and a disconnect.
4. Check the [third-party notices](../../THIRD_PARTY_NOTICES.md), layout engine licences and [Microsoft icon terms](https://learn.microsoft.com/en-us/azure/architecture/icons/#icon-terms) before serving any artwork publicly.

Proceed if the browser can edit and validate locally and the connector reaches only the intended tab. If a layout fails, keep the source intact and label any temporary preview. Never upload a diagram to make the trial pass.

### Phase 1 result

**Go for browser editing. The connector is not tested yet.** Recorded on 25 December 2026 from a local server that applies the planned response headers over HTTP, with no local Studio server behind it. Run `npm run test:hosted` to repeat the checks.

| Check | Edge 159 | Chrome 159 | Firefox 162 | Safari |
| --- | --- | --- | --- | --- |
| Library, conflicts and blocked storage | Pass | Pass | Pass | Not tested |
| Same results as the local server for each example | Pass | Pass | Pass | Not tested |
| Edit, connect, import, rename and export | Pass | Pass | Pass | Not tested |
| Update and rollback with a tab open | Pass | Pass | Pass | Not tested |
| Unsafe links, scripts and remote images | Pass | Pass | Pass | Not tested |

The storage-full check ran in Edge and Chrome only, because Firefox gives tests no way to set the limit. Private marker text appeared in no request during the walkthrough.

| Cold visit in Chrome | Result |
| --- | ---: |
| Transfer, Brotli level 5 | 6.6 MB (15.3 MB uncompressed) |
| First paint, no network limit | 0.1 s |
| First drawing ready to edit, no network limit | 0.8 s |
| First paint at 20 Mbps and 40 ms | 0.3 s |
| First drawing ready to edit at 20 Mbps and 40 ms | 3.7 s |
| Reload at 20 Mbps and 40 ms | 0.8 s |
| Tab memory after the first drawing | About 215 MB |

Times are the median of three runs on one development PC. The complete site is 21 files and 21 MB. At 6.6 MB each, 100 GB covers about 15,000 first visits a month.

**Deployed check, 25 December 2026.** The editing walkthrough and private marker check passed over HTTPS in Edge 159, Chrome 159 and Firefox 162. Azure sent 6.8 MB on a cold visit in Chrome, and the first drawing was ready in 1.6 s (median of three runs from one PC).

**Known limits**

- TALA does not finish the `Commerce landing zone` example in either edition. Both stop it after three minutes and keep the ELK drawing. The TALA comparison leaves this example out.
- Firefox reports one refused `eval` in its console when the page loads. Its source is not identified. Editing and drawing work.
- If the browser blocks storage, Studio keeps diagrams in memory, shows **Not saved · storage blocked** (or **full** or **unavailable**) and asks before the page closes. Download anything worth keeping.
- An update on Azure kept an open tab working and its drafts intact. Rolling back passed on the local test server, not yet on Azure.
- Browsers can remove drafts when space runs low. Safari can also remove them after about seven days of use without a visit to the site. The first-visit notice says so.
- A tab left open during an update keeps editing. Offline viewer export asks for a reload first.
- Managed devices and pairing with a local helper remain to be tested. Pairing belongs to phase 5.

### Release 2

Allow another 24–40 days, plus directory review time: remote MCP service 5–8, interactive preview 6–10, distribution 3–5 for each of two hosts, Studio handoff 3–5 and release checks 4–7.

Choose one host after replaying the same synthetic projects against both in one region. Compare response after idle, warm p95 latency, errors, peak memory, completed imports and actual charges. The remote service has no file, pairing or approval tools.

## Hosting cost

The Static Web Apps [Free plan](https://learn.microsoft.com/en-us/azure/static-web-apps/quotas) is proposed for the pilot. It includes 250 MB per environment and 100 GB of monthly bandwidth per subscription, with [no service level agreement](https://learn.microsoft.com/en-us/azure/static-web-apps/plans). Planning assumed about US$9 a month for Standard before bandwidth overage. Confirm current pricing and measure the built app before choosing a production plan.

## Considerations

Keep a comparison with the architecture when a customer asks "Container Apps or App Service?" The agreed first version is one optional section in Review with the question, alternatives, criteria, evidence and a recommendation. Promoting a choice to a decision is always explicit and preserves the comparison. Drawing and presenting gain no extra steps. Weighted scoring, a separate workspace and synchronization across diagrams are deferred.

Allow 8–13 days, outside the release estimates. The first example is `AC-001` in the two target models, stored today in a decision's rationale. [AW-11](AW-11-alternatives.md) compares two saved designs, so settle how the two features fit together before writing a separate spec.

## Files

The browser host and its storage are in [src/browser](../../src/browser/). [build-web.mjs](../../scripts/build-web.mjs) writes the site to `dist-web/`, with response headers from [staticwebapp.config.json](../../web/staticwebapp.config.json). [browser-hosted.mjs](../../scripts/browser-hosted.mjs) runs the hosted checks. The connector will sit beside [mcp.mjs](../../mcp.mjs). The web build must exclude the generated plugin, private libraries, exports, caches, secrets and local paths.

## Studio and MCP parity

Hosted Studio and paired MCP clients use the same validation, preview and revision checks as the local edition, in both source formats. Read-only sessions expose no write tools. The platform exceptions are:

- [AW-47](AW-47-studio-links.md) opens a copy of a design from an assistant, and lets the assistant check and save the copy you return.
- The online pilot has no live assistant connection or local folder. Studio hides both commands. To use an assistant, download the source and open it in the local edition.
- Firefox and Safari have standard editing without connected folders or live MCP, because browser support for local access varies.
- Release 2 plugins work on submitted copies and have no access to a local library.

## Acceptance

1. Start from a diagram or an assistant draft, review it with a customer, record only explicit agreements, present it and export a handoff.
2. Saved designs keep the same shape and edge IDs, metadata, decisions and questions in local Studio, hosted Studio and MCP.
3. With distinct marker text in private notes, inspect traffic, logs, caches and customer packages. It appears only where the user authorized it.
4. Imported diagrams with unsafe links, markup and remote images neither run scripts nor fetch content.
5. Blocking the connector or denying folder access leaves browser editing, saving and download usable.
6. The local edition still passes its existing build, unit, browser and parity checks.

## Open questions

- Can the approved browser pair with the connector on a managed work device?
- How will we detect failures without collecting diagrams, filenames or notes?
- How much bandwidth does the pilot use at peak demand?
- Should Considerations ship before the browser migration, during release 1 or after it?

## Out of scope

User accounts, cloud diagram storage, real-time collaboration, an AzWeave-hosted AI model, live synchronization with cloud chats and Microsoft 365 Copilot support.
