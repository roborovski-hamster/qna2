import { safeImageUrl } from "./utils.js";

// 원문을 유지하고 선택된 줄에 체크 표시
function highlightAnswer(answer, highlights = []) {
  const original = String(answer || "");
  if (!Array.isArray(highlights) || !highlights.length) return original;
  return original.split(/(\r?\n)/).map((part, i) =>
    i % 2 === 0 && part.trim() && highlights.includes(i / 2 + 1)
      ? `✔️${part.trimStart()}` : part
  ).join("");
}

// 카카오 답변 형식 생성
export function createResponse2(category, row, env) {

  // 적절한 FAQ가 없는 경우
  if (!row) {

    const text = `${category ? `[${category}]\n\n` : ""}본 챗봇은 자주 묻는 질문(FAQ)을 기반으로 답변을 제공하고 있습니다.\n\n문의하신 내용에 대한 답변을 찾지 못했습니다.`;
    const faqUrl = safeImageUrl(env?.FAQ_URL);
    if (!faqUrl) return createResponse(text);
    return Response.json({
      version: "2.0",
      template: {
        outputs: [{ textCard: {
          description: text,
          buttons: [{ action: "webLink", label: "FAQ 바로가기", webLinkUrl: faqUrl }]
        } }]
      }
    });
  }

  const outputs = [];
  const answer = highlightAnswer(row.answer, row.highlight);
  const intent = row.intent || row.question;
  const intro = intent ? `${intent}에 대한 질문으로 이해했습니다.` : "";

  const imageUrl = safeImageUrl(row.imageUrl);

  // 이미지가 포함된 답변
  if (imageUrl) {

    return Response.json({
      version: "2.0",
      template: {
        outputs: [
          ...(intro ? [{ simpleText: { text: intro } }] : []),
          {
            basicCard: {
              title: `[${row.category}] ${row.question}`,
              description: answer,

              thumbnail: {
                imageUrl: imageUrl
              },

              buttons: [
                {
                  action: "webLink",
                  label: "이미지 크게 보기",
                  webLinkUrl: imageUrl
                }
              ]
            }
          }
        ]
      }
    });

  // 일반 텍스트 답변
  } else if (row.answer) {

    outputs.push({
      simpleText: {
        text: `${intro ? `${intro}\n\n` : ""}📂 ${row.category}\n📌 ${row.question}\n\n${answer}`
      }
    });

  } else {

    return createResponse(
      "해당 질문에 대한 안내 내용을 확인할 수 없습니다."
    );
  }

  return Response.json({
    version: "2.0",
    template: {
      outputs
    }
  });
}


// 일반 메시지 답변 형식 생성
export function createResponse(text) {

  return Response.json({
    version: "2.0",
    template: {
      outputs: [
        {
          simpleText: {
            text
          }
        }
      ]
    }
  });
}

// 선택 버튼에 원 질문을 포함하여 별도 질문 저장 없이 재검색
export function clarifyResponse(categories, question) {
  return Response.json({ version: "2.0", template: {
    outputs: [{ simpleText: { text: "어떤 시설 또는 서비스에 대해 궁금하신가요?" } }],
    quickReplies: categories.slice(0, 10).map(category => ({
      label: category.slice(0, 14), action: "message", messageText: `${category} ${question}`.slice(0, 300)
    }))
  }});
}

export async function rememberCategory(response, category) {
  const payload = await response.json();
  payload.context = { values: [category
    ? { name: "faq_context", lifeSpan: 10, ttl: 600, params: { category: String(category) } }
    : { name: "faq_context", lifeSpan: 0 }] };
  return Response.json(payload);
}
