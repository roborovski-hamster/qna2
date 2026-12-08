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

  const active = contexts.filter(context =>
    context && (context.lifespan ?? context.lifeSpan ?? 1) > 0
  );

  // 직접 선택한 카테고리와 기억된 카테고리 확인
  const candidates = [];

  for (const context of active) {
    const param = context.params?.category;

    const values = context.name === "faq_context"
      ? (typeof param === "string"
          ? [param]
          : [param?.resolvedValue, param?.value])
      : [context.name];

    for (const value of values) {
      if (typeof value !== "string" || !value.trim()) continue;

      const matched = categories.find(
        c => normalize(c) === normalize(value)
      );

      if (matched) {
        candidates.push({
          category: matched,
          lifespan: context.lifespan ?? context.lifeSpan ?? 1,
          direct: context.name !== "faq_context"
        });
        break;
      }
    }
  }

  candidates.sort((a, b) =>
    b.lifespan - a.lifespan || Number(b.direct) - Number(a.direct)
  );

  return candidates[0]?.category || "";
}
