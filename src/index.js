import { getSheetData } from "./sheet.js";
import { getAnswer } from "./gemini.js";
import { createResponse, createResponse2, clarifyResponse, rememberCategory } from "./response.js";
import { containsPersonalInfo } from "./security.js";
import { readCategory } from "./context.js";
import { createHtml } from "./faq.js";

// 메인
export default {
  async fetch(request, env, ctx) {
    const started = Date.now();

    const url = new URL(request.url);

    // 카카오 챗봇
    if (request.method === "POST" && url.pathname === "/skill") {

      try {

        const body = await request.json();

        // 사용자 질문
        const question = String(
          body.userRequest?.utterance || ""
        ).trim();

        if (!question) {
          return createResponse("질문을 입력해 주세요.");
        }

        if (question.length > 300) {
          return createResponse(
            "질문을 300자 이내로 입력해 주세요."
          );
        }

        // 개인정보 의심 패턴 검사
        if (containsPersonalInfo(question)) {
          return createResponse(
            "개인정보를 제외하고 질문을 다시 입력해 주세요."
          );
        }

        const work = (async () => {
          try {
        // FAQ 목록 조회
        const sheetStart = Date.now();
        const data = await getSheetData(env, request.url, ctx);
        console.log("Google Sheet 조회 시간:", Date.now() - sheetStart, "ms");

        const category = readCategory(body, data);
        console.log("이전 카테고리:", category || "없음");

        // Gemini를 이용한 FAQ 검색
        const geminiStart = Date.now();
        const answer = await getAnswer(
          data,
          category,
          question,
          env
        );
        console.log("Gemini 검색 시간:", Date.now() - geminiStart, "ms");

        // 구글시트 원본 답변 반환
        if (answer.status === "CLARIFY") {
          return rememberCategory(clarifyResponse(answer.categories, question), "");
        }
        if (answer.status === "CATEGORY_ONLY") {
          return rememberCategory(createResponse2(answer.category, null), answer.category);
        }
        if (answer.status === "NOT_FOUND") {
          return rememberCategory(createResponse("관련된 안내 정보를 찾을 수 없습니다.\n\n어떤 시설 또는 서비스에 대해 궁금하신가요?"), "");
        }
        return rememberCategory(createResponse2(answer.row.category, answer.row), answer.row.category);
          } catch (error) {
            console.error("FAQ 처리 실패:", error.name);
            return failure();
          }
        })();
        const callback = validCallback(body.userRequest?.callbackUrl);
        let timer;
        const result = await Promise.race([work, new Promise(resolve => {
          timer = setTimeout(() => resolve(null), Math.max(0, 3800 - (Date.now() - started)));
        })]);
        clearTimeout(timer);
        if (result) return result;
        if (!callback) return failure();
        ctx.waitUntil((async () => {
          try {
            const final = await work;
            const sent = await fetch(callback, {method: "POST", redirect: "error",
              headers: {"Content-Type": "application/json"}, body: await final.text(),
              signal: AbortSignal.timeout(3000)});
            const result = await sent.json().catch(() => null);
            console.log("Callback HTTP:", sent.status, "결과:", result?.status || "UNKNOWN");
          } catch (error) { console.error("Callback 실패:", error.name); }
        })());
        return Response.json({version: "2.0", useCallback: true});

      } catch (error) {

        console.error("챗봇 처리 오류:", {
        name: error.name,
        message: error.message,
        stack: error.stack
    });

        return createResponse(
          "현재 답변 서비스 이용이 원활하지 않습니다.\n잠시 후 다시 이용해 주세요."
        );
      }

    // 전체 FAQ 페이지
    } else if (
      request.method === "GET" &&
      url.pathname === "/faq"
    ) {

      try {

        const data = await getSheetData(env, request.url, ctx);
        const html = createHtml(data);

        return new Response(html, {
          headers: {
            "Content-Type": "text/html; charset=UTF-8"
          }
        });

      } catch (error) {

        return new Response(`
          <h2>오류가 발생했습니다.</h2>
          <p>잠시 후 다시 이용해 주세요.</p>
        `, {
          status: 500,
          headers: {
            "Content-Type": "text/html; charset=UTF-8"
          }
        });
      }

    } else {

      return Response.json(
        { error: "Not Found" },
        { status: 404 }
      );
    }
  }
};

function failure() {
  return createResponse("현재 답변 서비스 이용이 원활하지 않습니다.\n잠시 후 다시 이용해 주세요.");
}
function validCallback(value) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && u.hostname === "bot-api.kakao.com" && !u.username && !u.password && !u.port ? u.href : null;
  } catch { return null; }
}
