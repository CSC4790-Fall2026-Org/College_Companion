import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { askWithSearch } from "@/lib/openrouter";

const RoundSchema = z.object({
  type: z.enum([
    "Early Action",
    "Restrictive Early Action",
    "Early Decision I",
    "Early Decision II",
    "Regular Decision",
    "Rolling",
  ]),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { school, cycle = "2026-2027" } = await req.json();
  if (!school || typeof school !== "string" || school.length > 100) {
    return NextResponse.json({ error: "Invalid school" }, { status: 400 });
  }

  // TODO: cache check keyed on `${school.trim().toLowerCase()}:${cycle}` (30-90 day TTL)

  try {
    const raw = await askWithSearch(
      `Search the web and use the school's official admissions site. Do not answer from memory.
Find the official first-year undergraduate application deadlines for "${school}" for the ${cycle} admissions cycle.
Respond with ONLY JSON, no prose or markdown fences:
{"school":"<official name>","rounds":[{"type":"<Early Action|Restrictive Early Action|Early Decision I|Early Decision II|Regular Decision|Rolling>","due_date":"YYYY-MM-DD"}],"source_url":"<url>"}
Only include rounds the school actually offers. If you can't verify a date, omit that round.`,
      2500,
    );

    console.log("deadlines raw output:", raw.slice(0, 1500));

    const text = raw.replace(/```json|```/g, "").trim();
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start === -1 || end === -1) throw new Error("No JSON found in model output");

    const json = JSON.parse(text.slice(start, end + 1)) as {
      school?: string;
      rounds?: unknown[];
      source_url?: string;
    };

    const rounds = (json.rounds ?? []).flatMap((r) => {
      const parsed = RoundSchema.safeParse(r);
      if (!parsed.success) {
        console.error("Dropped invalid round:", r, parsed.error.issues);
        return [];
      }
      return [parsed.data];
    });

    if (!rounds.length) throw new Error("No valid rounds in model output");

    return NextResponse.json({
      school: json.school ?? school,
      rounds,
      source_url: json.source_url,
    });
  } catch (error) {
    console.error("deadlines route failed:", error);
    return NextResponse.json({ error: "Couldn't verify deadlines" }, { status: 502 });
  }
}