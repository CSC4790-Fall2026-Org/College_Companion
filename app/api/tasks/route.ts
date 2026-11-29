import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { askWithSearch } from "@/lib/openrouter";

const TASK_TYPES = [
  "Application",
  "Academic records",
  "Recommendations",
  "Writing supplement",
  "Financial aid",
] as const;

const dateRe = /^\d{4}-\d{2}-\d{2}$/;

const ModelTaskSchema = z.object({
  type: z.enum(TASK_TYPES),
  title: z.string().max(120),
  due_date: z.string().regex(dateRe).nullable().optional(),
  notes: z.string().max(300).optional(),
});

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { school, roundType, appDueDate, cycle = "2026-2027" } = await req.json();

  if (
    typeof school !== "string" || !school.trim() || school.length > 100 ||
    typeof roundType !== "string" || roundType.length > 40 ||
    typeof appDueDate !== "string" || !dateRe.test(appDueDate)
  ) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  // TODO: cache check keyed on `${school.trim().toLowerCase()}:${roundType}:${cycle}`

  try {
    const raw = await askWithSearch(
      `Search the web and use the school's official admissions and financial aid pages. Do not answer from memory.List the tasks a first-year applicant must complete to apply to "${school}" under the "${roundType}" round for the ${cycle} cycle.
    
      Each task must have a "type" from exactly this list:
    - Application: the main application (Common App, Coalition, school portal) and application fee or fee waiver
    - Academic records: transcripts, school report, mid-year report, test scores if required or optional
    - Recommendations: counselor and teacher recommendations (state how many are required)
    - Writing supplement: school-specific supplemental essays or short answers
    - Financial aid: FAFSA, CSS Profile, institutional aid forms

    Respond with ONLY JSON, no prose or markdown fences:
    {"tasks":[{"type":"<one of the five>","title":"<short specific title>","due_date":"YYYY-MM-DD or null","notes":"<optional, one line>"}]}

    Include a Writing supplement task only if the school actually requires supplemental writing. Do not invent requirements. Keep each title under 12 words and each note under 15 words. Return at most 8 tasks.`,
      3000,
    );

    console.log("tasks raw output:", raw.slice(0, 1500));

    const text = raw.replace(/```json|```/g, "").trim();
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start === -1 || end === -1) throw new Error("No JSON found in model output");

    const json = JSON.parse(text.slice(start, end + 1)) as { tasks?: unknown[] };

    const tasks = (json.tasks ?? []).flatMap((t) => {
      const parsed = ModelTaskSchema.safeParse(t);
      if (!parsed.success) {
        console.error("Dropped invalid task:", t, parsed.error.issues);
        return [];
      }
      return [parsed.data];
    });

    if (!tasks.length) throw new Error("No valid tasks in model output");

    const result = tasks.map((t) => ({
      type: t.type,
      title: t.title,
      notes: t.notes ?? "",
      due_date: t.type === "Financial aid" && t.due_date ? t.due_date : appDueDate,
    }));

    return NextResponse.json({ tasks: result });
  } catch (error) {
    console.error("tasks route failed:", error);
    return NextResponse.json({ error: "Couldn't generate tasks" }, { status: 502 });
  }
}