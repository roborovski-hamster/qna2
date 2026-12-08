import { normalize } from "./utils.js";

// 공통 컨텍스트에서 실제 카테고리 값을 읽음
export function readCategory(body, data) {
  const contexts = [body.contexts, body.userRequest?.contexts, body.bot?.contexts, body.action?.contexts].filter(Array.isArray).flat();
  const categories = [...new Set(data.map(row => String(row.category || "")).filter(Boolean))];
  for (const context of contexts) {
    if (context?.name !== "faq_context" || (context.lifespan ?? context.lifeSpan ?? 1) <= 0) continue;
    const param = context.params?.category;
    const values = typeof param === "string" ? [param] : [param?.resolvedValue, param?.value];
    for (const value of values) {
      if (typeof value !== "string" || !value.trim()) continue;
      const matched = categories.find(c => normalize(c) === normalize(value));
      if (matched) return matched;
    }
  }
  return "";
}
