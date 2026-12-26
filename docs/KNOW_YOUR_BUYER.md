# Know your buyer

How Whole-Home Coach finds out how a homeowner decides, and how the rest of the visit adapts to it.

## Where it sits

The sales template (version 3) runs: Warm-up and pre-frame → **Know your buyer** → Deep discovery → audit → Home Health → summary → options → objections → close. Any template can add the step in the Process builder ("+ Know your buyer", placed after the first step).

## The step

| Item | Id | What it is |
|---|---|---|
| Q1 to Q5 | `k_bq1` … `k_bq5` | The five discovery questions. Coach ticks each one when it hears it asked (in the tech's own words is fine). |
| Check the read | `k_bc1` | "Would you like my recommendation first, or how I got there first?" Required before moving on. |
| Check the detail | `k_bc2` | "How much detail is useful to you: the short version or all of it?" |
| Pace, Focus | `f_bpace`, `f_bfocus` | The two reads. |
| Buyer type | `f_bstyle` | Get to the point, Paint the picture, Step by step, Show the work, Ready buyer or Disengaged buyer. Required. |
| Backup style | `f_bbackup` | Most people are a blend. |
| They want / Detail | `f_border`, `f_bdetail` | The check answers. They beat the type. |

Keep these ids when editing the step in the builder: Coach, the learning and the AI use them.

## Coach's read (iPad)

- Reads only what the homeowner says and does in the visit: short or long answers, skipping ahead or wanting things in order, talking about results (cost, timing, specs) or people (family, feelings, stories), and answers that point at one type ("we researched and compared", "we need to talk first").
- Calls a read only with at least two signals, from at least two different answers, and a clear lead. Fast pace with mixed focus starts as Paint the picture (and still pins down the result they want).
- Reads each person in the room separately and shows the couples routine: short answer first, "I'll show you how I got there", ask the quieter person what has not been covered.
- Warns about the common misreads: short answers during a breakdown (stress, not a get-to-the-point buyer), friendliness before question 3 (manners, not a paint-the-picture buyer), quiet (doubt, not a step-by-step buyer), many questions after a bad experience (not a show-the-work buyer).
- Suggests the next question: the company's order first, then the question that best settles whichever read is still unclear, then the check questions.
- Never uses job, age, gender, the house or the neighborhood. It has no such inputs.
- The tech decides: "Use Coach's read" fills the picks; any pick can be changed.

## The presentation adapts

On the steps after it (summary, Home Health bundle, options, objections, close) the iPad shows, for the confirmed type: open with, options, proof, price, pace, avoid, how to ask, and an opener with this home's top concern. The check answers override the type's defaults. Live triggers per type: Get to the point (talking too long), Paint the picture (reading specs), Step by step (pressure for a quick yes), Show the work (rounding, "trust me").

What never changes with a buyer type: the inspection, the sizing, the recommendation, the price and the disclosures. Only the delivery adapts.

## The AI

- Follow-up email and coach drafts: written the way this customer decides (from the tech's picks). The customer never sees the type.
- Call review: its own read from the full recording (pace, focus, type, readiness, backup, evidence), whether the presentation fit the buyer, and one line for the leader. Same rule: only what was said and done.

## Learning

Each visit saves a `buyer_reads` row: labels, question ids, counts. `buyer_learning()` turns a company's rows into counts. With 20 or more visits with a type, the iPads keep Q1 first and order the other four by how often each was the question that settled the read. The Scoreboard shows close rate per type, how often the tech kept Coach's suggestion, and the close rate by "recommendation first" or "how we got there first" once each has 10 visits. Nothing here holds customer words, and none of it goes to the learning store.
