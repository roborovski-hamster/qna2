import { normalize } from "./utils.js";

// 공통 컨텍스트만 사용하여 초기화 후 과거 카테고리가 되살아나지 않도록 함
export function readCategory(body, data) {
  const contexts = [body.contexts, body.userRequest?.contexts, body.bot?.contexts, body.action?.contexts].find(c => Array.isArray(c) && c.length) || [];
  const common = contexts.find(c => c.name === "faq_context" && (c.lifespan ?? c.lifeSpan ?? 1) > 0);
  const value = common?.params?.category;
  if (typeof value !== "string" || !value.trim()) return "";
  return [...new Set(data.map(row => String(row.category || "")).filter(Boolean))].find(c => normalize(c) === normalize(value)) || "";
}
