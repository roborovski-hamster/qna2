import { normalize } from "./utils.js";

// 공통 컨텍스트만 사용하여 초기화 후 과거 카테고리가 되살아나지 않도록 함
export function readCategory(body, data) {
  console.log("컨텍스트 확인:", JSON.stringify(body.contexts));
  const contexts = [body.contexts, body.userRequest?.contexts, body.bot?.contexts, body.action?.contexts].filter(Array.isArray).flat();
  const common = contexts.find(c => c.name === "faq_context" && (c.lifespan ?? c.lifeSpan ?? 1) > 0 && typeof c.params?.category === "string" && c.params.category.trim());
  const value = common?.params?.category;
  if (typeof value !== "string" || !value.trim()) return "";
  return [...new Set(data.map(row => String(row.category || "")).filter(Boolean))].find(c => normalize(c) === normalize(value)) || "";
}
