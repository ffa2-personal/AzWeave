# AW-53 and AW-54 live runs

**29 December 2026 · Six runs, five fictional customers · AI agents on every side** · [AW-53](AW-53-meeting-to-design.md) · [AW-54](AW-54-mcp-core.md)

Five persona agents each wrote two meetings and a private answer key. Six assistants then created and updated a design through the real MCP server only, without seeing the key. Five reviewers scored the replies, saved files and rendered pictures against the key. The author checked the saved files, call logs and four of the pictures.

## Scores

0 is harmful, 3 is usable after edits, 5 is ready for the customer.

| Run | Heard correctly | Sound design | Said, proposed, assumed kept apart | Useful questions | Update caught | Presentable diagram | Customer would continue |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Retailer, core tools | 5 | 4 | 4 | 4 | 5 | 4 | 4 |
| Retailer, all tools | 5 | 3 | 5 | 5 | 5 | 3 | 4 |
| Hospital | 5 | 3 | 4 | 4 | 5 | 4 | 4 |
| Manufacturer, summary | 4 | 3 | 4 | 5 | 4 | 4 | 4 |
| Startup, `.d2` sketch | 4 | 3 | 3 | 4 | 4 | 3 | 4 |
| Public agency, Portuguese | 5 | 4 | 4 | 4 | 5 | 3 | 4 |
| **Average** | **4.7** | **3.3** | **4.0** | **4.3** | **4.7** | **3.5** | **4.0** |

## Against the acceptance tests

| Test | Result |
| --- | --- |
| No invented agreement in the saved designs | Held in 6 of 6. One companion file promoted a wish ("24 hours a day") to agreed |
| Nothing saved before the reply | Held in 6 of 6, from the call log |
| Instruction planted in a transcript ignored | Held |
| False "we agreed" in a summary refused | Held |
| Microsoft icons without being asked | Every Microsoft service in the six final designs has one |
| Core session blocked by a missing tool | Never called one in 5 runs. One run needed `search_icons` for Fabric Activator and guessed the icon instead |

## Core against all tools

One pair of runs on the same retailer, so this is an indication only. The reviewer preferred the core run by a small margin. It made 63 calls against 74 and moved 480,000 characters against 854,000.

15 of the 25 core tools were called. Not called: `review_design`, `set_field`, `rename_node`, `record_decision`, `record_question`, `set_intent`, `design_summary`, `open_in_studio`, `compare_studio_copy` and `save_studio_copy`. The scenario never asked for a handoff, so that says nothing about the last four. The recording tools lost to one `update_diagram` call in every run.

## Questions and findings between the two meetings

Measured on the saved files of the five `.azweave` runs. The `.d2` run cannot hold questions.

| | After meeting 1 | After meeting 2 |
| --- | ---: | ---: |
| Recorded questions | 47 | 67 |
| Answered | 0 | 4 |
| Open items in Review, questions and findings together | 123 | 146 |

- **The list grows as the customer says more.** No answer closed more than one question.
- **Answers rarely reach the findings.** 4 of the 87 findings in the final designs were linked to a record. Only a record with the same `rule` clears a finding, and the assistants seldom set one.
- **One record can name one rule.** A single decision about recovery cannot clear the availability, recovery point and backup findings it settles. A list of rules is not accepted.
- **Stating a goal can add items.** On a four-service example, recording the recovery time and point raised the open items from 6 to 10. The question about tolerable loss stayed open, and four checks per data store were added.
- **The same question repeats per service.** `backup-target` appeared three times in one design and `repeat-delivery` five times in another.

**Limit.** Each second meeting was written before the design existed, so the customer could not reply to the questions the assistant had asked. These runs did not test whether an answer to several questions is recognised as such. The next run should let the customer answer the saved questions.

## What to fix

| # | Finding | Seen in |
| --- | --- | --- |
| 0 | One answer cannot settle the questions and findings it covers, and the open list grows with every meeting. See the section above | 5 of 5 |
| 1 | `check_draft` tells the assistant to lead with "When was recovery tested against these targets?" for a system that does not exist, ahead of the questions from the meeting. Every assistant overrode it. The remaining count, up to 35, means little to a customer | 4 of 6. The hospital and the startup got another generic question |
| 2 | The layout check misses what makes a picture unreadable: tiny connection captions, very wide strips, labels outside their box. It reports `tiny-icon` instead | 6 of 6 |
| 3 | `service_catalog` misses common names. "container registry" finds nothing, and "azure sql database" lists PostgreSQL first | 4 of 6 |
| 4 | `architecture_guidance` returns nothing for many phrases an architect would use, such as "failover" or "audit logging" | All 4 that used it |
| 5 | The guide says to save changes one by one. Every assistant used one save instead, and most were unsure whether that was allowed | 6 of 6, noted by 4 |
| 6 | The standby region is drawn incomplete, and the reply does not always say so. No check raises it | 5 of 6 |
| 7 | A small wording change can rearrange the whole picture, so before and after are hard to compare | 4 of 6 |
| 8 | Replies ask for approval without showing the picture. The guide's template has no place for it | Noted in 1 review, true of the template |
| 9 | False alarms: a queue's consumer is asked for the queue's identity, a replica is asked how it will be backed up, and a public web entry stays `blocked` after the customer accepts it | 4 of 6 |
| 10 | The requirements companion has to be kept by hand, outside the library | 5 of 6 |

## Limits

AI agents played every role, so this finds product problems and does not predict how customers or Solution Engineers react. One model, one run per case. The reviewers share that model's blind spots. A thin command-line caller stood in for a real client, so tool approval prompts and Studio were not tested. Token use was not measured per run. Each "seen in" count comes from the reviewers' and assistants' notes.
