import { GEMINI_MODEL, GEMINI_TIMEOUT } from "./config.js";
import { containsPersonalInfo } from "./security.js";
import { SYSTEM_PROMPT } from "./prompt.js";

// Gemini를 이용한 FAQ 답변 검색
export async function getAnswer(data, category, question, env) {

  const rows = data.filter(row => row.category && (row.answer || row.imageUrl));
  if (!rows.length) return { status: "NOT_FOUND", row: null };

  if (!env.GEMINI_API_KEY) {
    throw new Error("Gemini API Key 미설정");
  }

  // Gemini에 전달할 FAQ 목록
  // 임시 번호를 부여하므로 구글시트 수정 불필요
  // 모든 카테고리의 질문은 유지하고, 답변은 우선 카테고리만 상세 전달.
  // 다른 시설의 질문도 검색 가능하도록 제목은 절대 제외하지 않음.
  const faqData = rows.map((row, index) => {
    const full = !category || row.category === category;
    const lines = String(row.answer || "").split(/\r?\n/);
    return [index + 1, String(row.category), String(row.question || ""),
      full ? lines.map((line, i) => line.trim() ? `${i + 1}:${line.trim()}` : "").filter(Boolean).join("\n") : ""];
  });
  console.log("FAQ 개수:", rows.length);
  console.log("Gemini 입력 문자수:", JSON.stringify(faqData).length);

  try {

    const response = await fetchWithRetry(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": env.GEMINI_API_KEY
        },

        body: JSON.stringify({

          systemInstruction: {
            parts: [{
              text: SYSTEM_PROMPT
            }]
          },

          contents: [{
            role: "user",
            parts: [{
              text: JSON.stringify({
                previousCategory: category,
                question: question,
                faq: faqData
              })
            }]
          }],

          generationConfig: {

            responseMimeType: "application/json",

            responseJsonSchema: {
              type: "object",
              properties: {
                status: { type: "string", enum: ["MATCH", "CLARIFY", "CATEGORY_ONLY", "NOT_FOUND"] },
                categories: { type: "array", items: { type: "string" }, maxItems: 10 },
                id: {
                  type: "integer",
                  minimum: 0,
                  maximum: rows.length
                },
                intent: { type: "string" },
                highlight: { type: "array", items: { type: "integer", minimum: 1 }, maxItems: 3 }
              },
              required: ["status", "id", "categories", "highlight", "intent"]
            },

            thinkingConfig: {
              thinkingLevel: "MINIMAL"
            },

            maxOutputTokens: 256
          }
        }),

        
      }
    );

    // Gemini API 오류 확인
    if (!response.ok) {

      console.log(
        "Gemini HTTP 오류:",
        response.status
      );

      throw new Error("Gemini API 호출 실패");
    }

    const result = await response.json();

    const candidate = result.candidates?.[0];

    if (!candidate || candidate.finishReason !== "STOP") {

      console.log("Gemini 응답 미완료 또는 차단");

      throw new Error("Gemini 응답 오류");
    }

    // Gemini 응답 추출
    const text = candidate.content?.parts
      ?.filter(part => !part.thought)
      .map(part => part.text || "")
      .join("") || "";

    if (!text) {
      throw new Error("Gemini 응답 없음");
    }

    // JSON 응답 분석
    const { status, id, categories, highlight, intent } = JSON.parse(text);
    console.log("Gemini 결과:", status, id);
    if (!Array.isArray(categories) || !Number.isInteger(id)) throw new Error("잘못된 검색 결과");
    if (status === "NOT_FOUND" && id === 0) return { status, row: null };
    if (status === "CATEGORY_ONLY" && id === 0) {
      const allowed = [...new Set(rows.map(row => String(row.category)))];
      if (categories.length !== 1 || !allowed.includes(categories[0])) throw new Error("잘못된 카테고리");
      return { status, category: categories[0] };
    }
    if (status === "CLARIFY" && id === 0) {
      const allowed = [...new Set(rows.map(row => String(row.category)))];
      const selected = allowed.filter(c => categories.includes(c)).slice(0, 10);
      return { status, categories: selected.length ? selected : allowed.slice(0, 10) };
    }
    if (status !== "MATCH" || id < 1 || id > rows.length) throw new Error("잘못된 FAQ 번호");
    console.log("선택된 FAQ 번호:", id);
    const row = rows[id - 1];
    const lines = String(row.answer || "").split(/\r?\n/);
    const validHighlights = (!category || row.category === category) && Array.isArray(highlight)
      ? [...new Set(highlight.filter(n => Number.isInteger(n) && n >= 1 && n <= lines.length && lines[n - 1].trim()))].slice(0, 3)
      : [];
    const cleanIntent = typeof intent === "string" ? intent.trim() : "";
    const validIntent = cleanIntent && [...cleanIntent].length <= 20 && /^[가-힣a-zA-Z0-9 ()·/]+$/u.test(cleanIntent) && !containsPersonalInfo(cleanIntent) ? cleanIntent : "";
    return { status, row: { ...row, highlight: validHighlights, intent: validIntent } };

  } catch (error) {

    console.log(
      "Gemini 검색 오류:",
      error.name || "Error"
    );

    throw error;
  }
}

// 503만 1회 재시도. 두 요청과 대기시간을 합쳐 기존 제한시간 적용.
async function fetchWithRetry(url, options) {
  const deadline = Date.now() + GEMINI_TIMEOUT;
  for (let attempt = 0; attempt < 2; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error("Gemini 시간 제한 초과");
    const response = await fetch(url, {...options, signal: AbortSignal.timeout(remaining)});
    if (response.status !== 503 || attempt === 1) return response;
    const delay = 500 + Math.floor(Math.random() * 250);
    if (deadline - Date.now() < delay + 1000) return response;
    await response.body?.cancel();
    console.log("Gemini 503: 재시도 1회");
    await new Promise(resolve => setTimeout(resolve, delay));
  }
}
