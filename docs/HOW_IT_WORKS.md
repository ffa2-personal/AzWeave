# How AzWeave works, in plain English

Imagine you're planning a house. You tell an architect:

> I want three bedrooms, a kitchen, two bathrooms, solar panels and enough battery power to get through a day without electricity.

The architect draws the rooms and shows where the battery goes. Then they ask, “During a power cut, do you need to run the whole house, or just the fridge and a few lights?”

That question changes which battery you need. You can't answer it by looking at a drawing of a battery.

**AzWeave is a workspace for making those decisions about technology.** You can draw how the parts fit together, record what you need them to do and bring those decisions back into the conversation when you review the plan.

## From a drawing to a plan

Suppose you run an online store. A customer places an order on your website, and the website saves it in a database, the store's electronic order book.

```text
Customer ──places an order──▶ Website ──saves the order──▶ Database
```

**D2** is a way to describe that drawing in words and arrows. You can write `Website -> Database: saves the order` and D2 draws the boxes, connects them and places the label. AzWeave also lets you move the boxes with your mouse.

Now imagine the store stops taking orders at noon. Two questions matter:

| Question | Example answer | Name in the plan |
| --- | --- | --- |
| When do we need to be taking orders again? | By 1:00 p.m. | `recovery-time: 1h` |
| If we restore an older copy of the order book, how far back could we afford to go? | No earlier than 11:45 a.m. | `recovery-point: 15m` |

Those answers are independent. You could reopen at 12:05 and still be missing a morning's worth of orders. And if you've already charged a customer, even one missing order might be unacceptable.

The **`.azweave` language preview** lets you keep those answers in the same file as the drawing:

```d2
requirements: {
  recovery-time: 1h
  recovery-point: 15m
}
```

You can also record which Microsoft service hosts the website, how it identifies itself and how it connects to the database.

## What happens when you edit the file?

AzWeave has a translator called a **compiler**. It reads your plan and produces two views of it:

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

The **diagram** shows how the pieces connect. The **model** is an inventory of the services, connections, boundaries and requirements you described. Both come from the same file, so you only have one plan to maintain.

Change the recovery time from an hour to five minutes. The picture may look identical, but the review now asks about testing recovery against a much tighter deadline. Writing `5m` records a goal. You still need evidence that the real store can meet it.

## Where does the advice come from?

Think of **Intelligence** as a checklist beside the drawing desk. Microsoft publishes a parts catalog for Azure called the Bicep resource definitions. AzWeave keeps a searchable copy of the list and connects selected entries to everyday service names. The [knowledge base](../knowledge/README.md) works offline.

The parts catalog tells you what exists. Review rules based on Microsoft guidance help you decide what to ask. For example, if the plan says the website uses a digital identity to access the database, the review can ask which permissions that identity needs.

You can follow the links to Microsoft Learn to check the guidance yourself. AzWeave doesn't need access to your Azure account to review a drawing, and it doesn't inspect or change a running store.

## Where does AI fit in?

An AI assistant is optional. If you connect one, **MCP** (Model Context Protocol) gives it a toolbox for working with AzWeave. You could ask:

> Walk me through what happens when someone places an order. If the store goes down at noon, what could we lose? Which decisions are still missing from the plan?

The assistant can read the plan, check the connections and explain what it finds. With write access, it can also save changes. The editor and compiler run on your computer. A connected assistant may send information it reads to its provider.

## What do I keep?

Keep the editable `.azweave` file, just as you'd keep an architect's original plans. If you only need a drawing, a plain `.d2` file works too. Share a picture or presentation with people who want to see the design. GitHub hosts the AzWeave software and examples; your own plans stay in your local library unless you share them.

## Try it in two minutes

1. [Open the editor after installation](INSTALL.md) and choose **Home → New diagram → AzWeave · API + SQL**. In this example, the *API* is the part of the store that receives orders, and *SQL* refers to the database that stores them.
2. Open **Design → … → Model** and find the two recovery targets. Then open **Review → Findings** and look for the recovery question.
3. In **Design → Code**, change `"1h"` to `"5m"`. Reopen **Review → Findings** and compare the targets with the drawing.

The boxes haven't moved. What changed is the promise you're asking the design to meet.

[Back to the README](../README.md) · [Orders API example](../examples/Orders%20API.azweave) · [Language reference](AZWEAVE.md)
