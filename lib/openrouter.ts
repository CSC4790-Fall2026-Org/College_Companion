export async function askWithSearch(prompt: string, maxTokens = 1500): Promise<string> {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY2}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.OPENROUTER_MODEL2,
      max_tokens: maxTokens,
      reasoning: { effort: "low" },
      messages: [{ role: "user", content: prompt }],
      tools: [{ type: "openrouter:web_search", parameters: { max_results: 5 } }],
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    console.error("OpenRouter error", res.status, body);
    throw new Error(`OpenRouter error ${res.status}`);
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string | null }; finish_reason?: string }[];
  };
  const choice = data.choices?.[0];
  if (choice?.finish_reason === "length") {
    console.warn("OpenRouter response was cut off (hit max_tokens)");
  }
  const content = choice?.message?.content ?? "";
  if (!content) console.error("OpenRouter returned empty content", JSON.stringify(data).slice(0, 1000));
  return content;
}

export function parseJsonLoose(raw: string): unknown {
  const text = raw.replace(/```json|```/g, "").trim();
  const start = text.indexOf("{");
  if (start === -1) throw new Error("No JSON found in model output");

  let attempt = text.slice(start);
  const end = attempt.lastIndexOf("}");
  if (end === -1) throw new Error("No JSON found in model output");
  attempt = attempt.slice(0, end + 1);

  for (let i = 0; i < 10; i++) {
    for (const suffix of ["", "]}"]) {
      try {
        return JSON.parse(attempt + suffix);
      } catch {
        // try the next option
      }
    }
    const previous = attempt.lastIndexOf("}", attempt.length - 2);
    if (previous === -1) break;
    attempt = attempt.slice(0, previous + 1);
  }
  throw new Error("Could not parse model output");
}