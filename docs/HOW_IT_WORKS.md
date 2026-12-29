# How AzWeave works, in plain English

Imagine you're planning a house. You tell an architect:

> I want three bedrooms, a kitchen, two bathrooms, solar panels and enough battery power to get through a day without electricity.

The architect draws the rooms and shows where the battery goes. Then they ask, “During a power cut, do you need to run the whole house, or just the fridge and a few lights?”

That question changes which battery you need. You can't answer it by looking at a drawing of a battery.

**AzWeave helps you turn a customer conversation into an architecture your team can check.** An AI agent can draft the plan from workshop notes. In Studio, you and the customer can walk through the drawing, correct the agent’s assumptions and agree on what still needs testing. You can also [start directly in Studio](#try-it-in-studio-follow-one-order).

## From a drawing to a plan

Suppose you run an online store. A customer places an order on your website, and the website saves it in a database, the store's electronic order book.

```text
Customer ──places an order──▶ Website ──saves the order──▶ Database
```

Now imagine the store stops taking orders at noon. Two questions matter:

| Question | What the team agrees to |
| --- | --- |
| When do we need to be taking orders again? | By 1:00 p.m. We can be offline for one hour. |
| How recent must the restored order book be? | We need every order placed by 11:45 a.m. We can afford to lose at most 15 minutes of orders. |

Those answers are independent. You could reopen at 12:05 and still be missing a morning's worth of orders. And if you've already charged a customer, even one missing order might be unacceptable.

## From a customer call to a design you can check

Imagine these notes from a call with the store owner:

> We agreed we need to reopen within an hour and lose at most 15 minutes of orders. The orders service writes to a SQL database. We might use a private endpoint for that connection. I’ll need to ask when we last tested a restore.

The words **“we agreed”** and **“we might”** matter. Here’s what you should expect to review before the team starts building:

| What the customer said | What the agent should put in the plan | What the team can check |
| --- | --- | --- |
| “Reopen within an hour” | A one-hour recovery target | Does a recent recovery drill for this design meet the target? |
| “Lose at most 15 minutes of orders” | A separate limit on data loss | Which orders came back in the drill? |
| “The orders service writes to a SQL database” | An arrow from the service to the database | Is the connection present and pointing the right way? |
| “We might use a private endpoint” | A proposal and an open question | Has anyone agreed to this? Who can confirm it? |
| “I’ll need to ask when we last tested a restore” | An open question about the last drill | Do we have a result for this version of the design? |

### Try it with your agent

After [installation](INSTALL.md), choose **Settings → [Connect assistant](MCP.md#connect)** in Studio and start read-only. **MCP** (Model Context Protocol) is how your agent asks AzWeave to check its work. You supply the notes; AzWeave doesn’t join or transcribe the call. Paste the example notes above into your agent’s chat with this request:

> Using AzWeave, turn these notes into a draft architecture. Separate agreed requirements from proposals and unanswered questions. Show me which words support each one. Research the dependencies and flag assumptions. Draft an `.azweave` file, check the expected services and connections, and review the design and layout. Show me the results and the three most important questions to take back to the customer. Don’t save or approve anything.

The agent interprets the conversation. Read its interpretation back to the customer: **“We’ve recorded private access as a possibility. Should we make it a requirement?”** Once you’ve confirmed which connections to expect, AzWeave can flag a missing or reversed arrow. It can’t tell whether the agent understood the customer correctly.

If your client offers [MCP prompts](MCP.md#resources-and-prompts), `notes_to_azweave` turns a meeting summary or transcript into a checked design with its decisions and questions, or shows what it changes in a design you name. To start from a written brief, use `design_architecture` with `format: azweave`. The agent can also [prepare the next workshop](WORKSHOP_SKILL.md) around unresolved questions.

**Your data and permissions:** Studio and the checks run locally. A connected agent may send notes and design details to its provider. Share only material you have permission to use. Read-only access lets the agent return drafts. To save changes through AzWeave, enable editing and confirm what you want saved.

## Try it in Studio: follow one order

[Install Studio](INSTALL.md), then open the URL printed by the server, normally [http://127.0.0.1:3789/](http://127.0.0.1:3789/). Suppose the customer has now confirmed that the database connection must be private. Try recording that decision in a copy of the [Orders platform example](../examples/Orders%20platform.azweave). You can follow these steps without connecting an agent.

1. **Home** → **New diagram**. Choose **AzWeave · Orders platform**, give your copy a name and click **Create**.
2. **Design**. Select **Orders API**, the part of the store that receives orders. Open **Connections → Orders DB** to see how it reaches the order book. Set **Network** to **Private endpoint**. That tells the team to use a private address to reach the database.
3. Click the question on that connection to open **Review**: “Will the API reach SQL over a private endpoint?” Here, SQL refers to the database. Type “Use a private endpoint” and choose **Record decision**. Click **Linked decision** to see the agreement in **Review → Decisions**.
4. In **Requirements**, choose **Use Orders example** to load the store’s [checklist](../examples/Orders%20platform.spec.json). **Use a private endpoint for SQL** now says *satisfied*. **Restore orders within one hour** says *missing evidence*. Why the difference?

AzWeave can check that you chose **Private endpoint** on the connection. To find out how long recovery takes, someone has to try it.

### What counts as evidence?

Think back to the house. The plans say the battery should last a day. During a power cut, you run the fridge and lights for 18 hours before the battery runs out. **A day is the requirement. The 18 hours you measured are evidence.**

Suppose the team runs a recovery drill and the store takes its first order after 42 minutes. In **Requirements**, you can select an [evidence file](AZWEAVE.md#evidence) with the result for this version of the design. AzWeave compares 42 minutes with the one-hour target. You still need to check the order book: did every order placed by 11:45 a.m. come back?

### What can I show the team?

- **Deliver → Baseline & approval** shows what still needs attention before someone can approve the plan. A *baseline* is a record of a particular version of the design. Once a reviewer approves it, the team can export that record and refer back to it when the design changes.
- **Present** walks people through the plan one scene at a time. Start the five-scene presentation in your Orders platform copy. The last scene lists the questions still open. You should see the question about the last recovery drill. The private endpoint question you answered should be gone.
- **Views** lets you follow a connection or fold groups to see the big picture. Try **Home → New diagram → AzWeave · Commerce landing zone** for a [larger example](../examples/Commerce%20landing%20zone.azweave). In **Views**, choose **Executive** to see eight shapes. Search for `orders.api` and press **Enter** to reveal the service inside its group. Your original drawing stays the same.

## Where are my diagrams kept?

**Local Studio** keeps them as files in your library folder. Assistants connected through MCP can work on the same files.

**Studio in the browser** is a pilot. It keeps diagrams in that browser only, and sends no diagram content, filenames or notes to a server. Anyone using the same browser profile can open them, and clearing site data removes them, so download a copy of anything you want to keep. It has no assistant connection or local folder.

## How can a customer or partner use this during development?

Suppose a partner will build the store. When their coding agent starts planning, it needs to know which decisions the customer approved and how the team will test them. The team can carry those answers forward from the workshop:

1. **Review the design together.** Give AzWeave the [requirements checklist](../examples/Orders%20platform.spec.json) and any measurements the team has collected. Ask the agent to show which checks passed, what is unknown and what blocks approval. A named reviewer decides whether to approve a specific version. An agent can record that approval only on explicit instruction.
2. **Give the delivery team a starting point.** From the approved design, export an [implementation contract](AZWEAVE.md#implementation-contract). It records what to build and how to judge the result. For [GitHub Spec Kit](SPEC_KIT.md), AzWeave can prepare the design notes, an acceptance checklist and a file for tracking which tasks and tests cover each requirement.
3. **Check again when something changes.** The team can [run the checks automatically](ARCHITECTURE_CI.md) when someone proposes a design change. If the new plan removes the agreed private connection, the team can see which requirement needs another look.

For example, give the partner’s agent the reviewed handoff files and ask:

> For each agreed requirement, show me the task that implements it, the test that checks it and any evidence we still need. If a test is missing, propose one. Keep the one-hour recovery target and the 15-minute data-loss limit separate.

Anyone on the team can repeat the checks against the same plan and inputs. The team still has to run the recovery drill. AzWeave can compare a supplied recovery time with the target; it can’t certify what happened in the running store.

## What should I send to a colleague?

Keep the editable `.azweave` or `.d2` file in your library. Keep any separate checklists and evidence files you used, too. Choose what to share based on what your colleague needs:

| If they want to… | Choose… |
| --- | --- |
| Follow the story you presented | Open a diagram with a saved story, such as Orders platform, and choose **Export → Presentation (.html)**. They can step through the scenes offline. Your presenter notes stay out of the file. |
| Explore the design themselves | **Export → Offline viewer (.html)**. Send one file. They can open it in a browser, expand groups, search and follow connections without installing AzWeave. |
| See just the part on screen | **Views → Export → View (.png)** or **View (.svg)**. This saves a picture of the current view. |

**Before sharing:** the offline viewer includes the whole underlying diagram. Anyone who opens it can reveal parts you folded or filtered out, including their labels and links. If your colleague should see only the overview, send a picture of that view.

## How does AzWeave keep the drawing and the plan together?

You can work with the mouse in **Design → Canvas** or see the words behind the drawing in **Design → Code**. **D2** is a way to describe a drawing in words and arrows. For example, `Website -> Database: saves the order` draws two boxes, connects them and labels the arrow.

The **`.azweave` language preview** lets you keep the store’s two recovery goals in the same file as the drawing:

```d2
requirements: {
  recovery-time: 1h
  recovery-point: 15m
}
```

`recovery-time` is how long the store can be offline. `recovery-point` is how far back the team can afford to go when restoring orders. A translator called a **compiler** reads your file and produces two views of it:

```text
                    Your .azweave file
                            │
                     Local compiler
                     ┌──────┴──────┐
                     ▼             ▼
                 D2 drawing    Architecture model
                     │             │
                     ▼             ▼
                Visual diagram  Decisions to review
```

The **diagram** shows how the pieces connect. The **model** lists the services, connections, boundaries and requirements you described. Both come from the same file.

**Try changing a goal.** In your Orders platform copy, go to **Requirements → Edit targets** and change `recovery-time` from `1h` to `5m`. Choose **Save requirements** and return to **Design**. The boxes stay in the same places, but a 42-minute recovery would now miss the deadline by 37 minutes.

## Where does the advice come from?

Open **Review → Findings** to see what AzWeave suggests you check. Microsoft publishes a parts catalog for Azure called the Bicep resource definitions. AzWeave keeps a searchable copy of the list and connects selected entries to everyday service names. The [knowledge base](../knowledge/README.md) works offline.

The parts catalog tells you what exists. Review rules based on Microsoft guidance help you decide what to ask. For example, if the plan says the website uses a digital identity to access the database, the review can ask which permissions that identity needs.

You can follow the links to Microsoft Learn to check the guidance yourself. AzWeave doesn't need access to your Azure account to review a drawing, and it doesn't inspect or change a running store.

[Back to the README](../README.md) · [Workshop walkthrough](WORKSHOP.md) · [Language reference](AZWEAVE.md)
