// Optional AI cleanup pass: marks lines that are not part of the in-person conversation
// (TV or radio speech, song lyrics, the far end of someone's phone call, people in another room)
// that the speaker filter could not catch, for example when the engine gave the TV the same
// speaker label as the customer. Runs only when ANTHROPIC_API_KEY is set. Lines are only marked
// (relevance = off_topic), never deleted, and the tech's own lines are never touched.

import Anthropic from "npm:@anthropic-ai/sdk";

export const CLEANUP_MODEL = Deno.env.get("AI_CLEANUP_MODEL") || "claude-opus-5-5";

const SYSTEM = `You clean up transcripts of in-home service visits (HVAC tune-ups and sales calls) recorded on the technician's phone.
The phone also picks up sound that is not part of the visit: a TV or radio, music, a phone call or video someone else is watching, or family members talking to each other in another room.
You get numbered lines with a speaker tag. "TECH" lines are the technician. Other tags are whoever the speech engine heard.
Return the numbers of the non-TECH lines that are NOT part of the in-person conversation between the technician and the household: broadcast or advertising speech, lyrics, scripted dialogue, the other side of a call, or side talk that does not involve the technician and is not about the visit.
Keep anything a customer says to the technician or about the home, the equipment, the price or the decision, even if it is short, off-topic small talk with the technician, or unclear. When in doubt, keep the line.`;

export interface CleanupLine { n: number; tag: string; text: string }

export async function aiCleanup(lines: CleanupLine[], apiKey: string): Promise<{ drop: Set<number>; inputTokens: number; outputTokens: number; model: string }> {
  const client = new Anthropic({ apiKey });
  const drop = new Set<number>();
  let inputTokens = 0, outputTokens = 0, model = CLEANUP_MODEL;
  for (let i = 0; i < lines.length; i += 400) {
    const part = lines.slice(i, i + 400);
    const response = await client.beta.messages.create({
      model: CLEANUP_MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: {
        effort: "low",
        format: {
          type: "json_schema",
          schema: {
            type: "object",
            properties: { not_conversation: { type: "array", items: { type: "integer" } } },
            required: ["not_conversation"],
            additionalProperties: false,
          },
        },
      },
      system: SYSTEM,
      messages: [{ role: "user", content: part.map((l) => `${l.n} [${l.tag}] ${l.text}`).join("\n") }],
    });
    inputTokens += response.usage.input_tokens; outputTokens += response.usage.output_tokens; model = response.model;
    if (response.stop_reason === "refusal") continue;          // keep every line of this part
    const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    let parsed: { not_conversation?: number[] } = {};
    try { parsed = JSON.parse(text); } catch { continue; }
    const allowed = new Set(part.filter((l) => l.tag !== "TECH").map((l) => l.n));
    for (const n of parsed.not_conversation || []) if (allowed.has(n)) drop.add(n);
  }
  return { drop, inputTokens, outputTokens, model };
}
