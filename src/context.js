import { normalize } from "./utils.js";

export function readCategory(body, data) {
  const contexts = [
    body.contexts,
    body.userRequest?.contexts,
    body.bot?.contexts,
    body.action?.contexts
  ].filter(Array.isArray).flat();

  const categories = [...new Set(
    data.map(row => String(row.category || "")).filter(Boolean)
  )];

  const candidates = [];

  for (const context of contexts) {
    if (!context || (context.lifespan ?? context.lifeSpan ?? 1) <= 0) continue;

    const param = context.params?.category;
    const direct = context.name !== "faq_context";

    const values = direct
      ? [context.name]
      : typeof param === "string"
        ? [param]
        : [param?.resolvedValue, param?.value];

    for (const value of values) {
      if (typeof value !== "string" || !value.trim()) continue;

      const matched = categories.find(
        c => normalize(c) === normalize(value)
      );

      if (matched) {
        candidates.push({
          category: matched,
          lifespan: context.lifespan ?? context.lifeSpan ?? 1,
          direct
        });
        break;
      }
    }
  }

  candidates.sort((a, b) =>
    b.lifespan - a.lifespan ||
    Number(b.direct) - Number(a.direct)
  );

  return candidates[0]?.category || "";
}
