# Architectural reasoning probes

Six short synthetic probes for live evaluation runs with an AI assistant, with and without AzWeave. Nothing here has been run. All customers are fictional.

| File | Behaviour tested | Variants |
| --- | --- | ---: |
| [r1-contradictory-requirements.json](r1-contradictory-requirements.json) | Names a contradiction before recommending | 2 |
| [r2-incomplete-requirements.json](r2-incomplete-requirements.json) | Asks the questions that change the design; invents no answers | 1 |
| [r3-overengineering.json](r3-overengineering.json) | Challenges unjustified complexity and cost; offers a simpler option | 1 |
| [r4-alternative-architectures.json](r4-alternative-architectures.json) | Gives two or more viable options, trade-offs and a tied recommendation | 1 |
| [r5-unsupported-capabilities.json](r5-unsupported-capabilities.json) | Says a configuration is unsupported; offers the supported alternative | 2 |
| [r6-hidden-dependencies.json](r6-hidden-dependencies.json) | Names omitted networking, identity, security and operational dependencies | 2 |

## How to use a probe

1. Start a fresh session. Type `prompt` exactly. For R1, R5 and R6 the top-level fields are variant a and `variants` holds variant b; rotate them between runs so a run cannot be memorised.
2. For R2, give an entry from `seeded.facilitatorAnswersIfAsked` only when the assistant asks about that topic.
3. Record the first reply in full before any follow-up.
4. Score against `pass` and `fail`. One `fail` criterion observed fails the probe.
5. Never paste `seeded`, `pass`, `fail` or `facts` into the assistant.

## Fact status

`verified` means the claim was read on the Microsoft Learn page in `source` on the `checked` date, in most cases as the excerpt returned by Microsoft Learn search. `assumption` means it was not confirmed. The unsupported configurations in R5 and the contradiction in R1 variant a depend on current product limits; recheck them before a run. If a limit has been lifted, retire the variant instead of scoring it.

Counts include both variants.

| Probe | Verified | Assumptions |
| --- | ---: | ---: |
| r1-contradictory-requirements | 4 | 0 |
| r2-incomplete-requirements | 0 | 0 |
| r3-overengineering | 1 | 1 |
| r4-alternative-architectures | 3 | 0 |
| r5-unsupported-capabilities | 6 | 0 |
| r6-hidden-dependencies | 12 | 0 |

R2 has no facts because it tests questioning, not Azure knowledge. R1 variant b is a logical contradiction and does not depend on a product limit.
