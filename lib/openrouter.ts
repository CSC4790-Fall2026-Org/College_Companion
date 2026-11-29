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
  const content = data.choices?.[0]?.message?.content ?? "";
  if (!content) console.error("OpenRouter returned empty content", JSON.stringify(data).slice(0, 1000));
  return content;
}