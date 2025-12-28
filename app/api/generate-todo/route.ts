import { google } from "@ai-sdk/google";
import { generateObject } from "ai";
import { z } from "zod";
import { NextRequest, NextResponse } from "next/server";

/**
 * 입력을 전처리하고 검증합니다.
 */
const sanitizeInput = (text: string) => {
  // 앞뒤 공백 제거, 연속 공백 축소
  let result = text.trim().replace(/\s+/g, " ");
  // 대소문자 정규화
  result = result.toLowerCase();
  // 특수 문자 및 이모지 제거 (문자/숫자/공백/기본 구두점만 허용)
  result = result.replace(/[^\p{L}\p{N}\p{P}\p{Zs}]/gu, "");
  return result;
};

/**
 * AI가 생성한 할 일 데이터 스키마입니다.
 */
const generatedTodoSchema = z.object({
  title: z.string().describe("할 일의 제목"),
  description: z.string().optional().describe("할 일의 상세 설명"),
  due_date: z.string().optional().describe("마감일 (YYYY-MM-DD 형식)"),
  due_time: z.string().optional().describe("마감 시간 (HH:mm 형식, 24시간제)"),
  priority: z.enum(["high", "medium", "low"]).optional().describe("우선순위"),
  category: z.array(z.string()).optional().describe("카테고리 목록"),
});

/**
 * POST /api/generate-todo
 * 자연어 입력을 받아 구조화된 할 일 데이터로 변환합니다.
 */
export async function POST(request: NextRequest) {
  try {
    // API 키 확인 (디버깅용 로그 추가)
    const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    
    if (process.env.NODE_ENV === "development") {
      console.log("환경 변수 확인:", {
        hasApiKey: !!apiKey,
        apiKeyLength: apiKey?.length || 0,
        // 실제 키는 보안상 출력하지 않음
      });
    }
    
    if (!apiKey) {
      if (process.env.NODE_ENV === "development") {
        console.error("GOOGLE_GENERATIVE_AI_API_KEY 환경 변수가 설정되지 않았습니다.");
        console.error("사용 가능한 환경 변수:", Object.keys(process.env).filter(key => key.includes("GOOGLE") || key.includes("GEMINI")));
      }
      return NextResponse.json(
        { error: "AI 서비스를 사용할 수 없습니다. 설정을 확인해주세요." },
        { status: 500 }
      );
    }

    // 요청 본문 파싱 & 전처리
    const body = await request.json();
    let { text } = body;

    if (!text || typeof text !== "string") {
      return NextResponse.json(
        { error: "할 일을 입력해주세요." },
        { status: 400 }
      );
    }

    text = sanitizeInput(text);
    if (text.length === 0) {
      return NextResponse.json(
        { error: "알맞은 텍스트를 입력해주세요." },
        { status: 400 }
      );
    }

    if (text.length < 2) {
      return NextResponse.json(
        { error: "입력은 최소 2자 이상이어야 합니다." },
        { status: 400 }
      );
    }

    if (text.length > 500) {
      return NextResponse.json(
        { error: "입력은 500자 이하여야 합니다." },
        { status: 400 }
      );
    }

    // 현재 날짜 정보 (상대적 날짜 파싱을 위해)
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;
    const currentDate = now.getDate();
    const currentDay = now.getDay(); // 0: 일요일, 6: 토요일

    // Gemini 모델을 사용하여 구조화된 데이터 생성
    // gemini-2.5-flash 모델 사용 (환경 변수 GOOGLE_GENERATIVE_AI_API_KEY 자동 사용)
    const { object } = await generateObject({
      model: google("gemini-2.5-flash-lite"),
      schema: generatedTodoSchema,
      prompt: `다음 자연어 입력을 분석하여 할 일 데이터를 추출하세요.

현재 날짜: ${currentYear}년 ${currentMonth}월 ${currentDate}일 (${["일", "월", "화", "수", "목", "금", "토"][currentDay]}요일)
현재 시간: ${now.getHours()}시 ${now.getMinutes()}분

입력 텍스트: "${text}"

다음 규칙을 반드시 따라야 합니다:
1. 제목(title)은 필수이며, 핵심 동작이나 작업 내용을 간결하게 추출하세요.
2. 설명(description)은 입력에 추가적인 맥락이 있는 경우에만 포함하세요.
3. 날짜 추출:
   - "오늘"은 현재 날짜로, "내일"은 현재 날짜+1일, "모레"는 현재 날짜+2일을 지정하세요.
   - "이번 주 금요일"은 가장 가까운 금요일 날짜로, "다음 주 월요일"은 다음 주의 월요일 날짜로 처리하세요.
   - 절대 날짜 표현(예: "2026년 1월 15일")이 있다면 그 값을 그대로 사용하세요.
   - 날짜 정보가 없으면 null로 설정하세요.
4. 시간 추출:
   - "아침"은 09:00, "점심"은 12:00, "오후"는 14:00, "저녁"은 18:00, "밤"은 21:00으로 변환하세요.
   - "오후 3시", "15시", "15:00" 등의 표현은 HH:mm 형식(24시간제)으로 변환하고, 마감일이 있는데 시간이 없으면 기본값 09:00을 사용하세요.
   - 24시간 범위(00:00~23:59) 외면 null로 설정하세요.
5. 우선순위(priority) 판단:
   - "급하게","중요한","빨리","꼭","반드시"가 포함되면 "high"
   - "보통","적당히","키워드 없음"이 포함되면 "medium"
   - "여유롭게","천천히","언젠가"가 포함되면 "low"
   - 위 키워드가 없으면 문맥을 고려하거나 null로 둡니다.
6. 카테고리(category) 판단:
   - "회의","보고서","프로젝트","업무"가 포함되면 "업무"
   - "쇼핑","친구","가족","개인"이 포함되면 "개인"
   - "운동","병원","건강","요가"가 포함되면 "건강"
   - "공부","책","강의","학습"이 포함되면 "학습"
   - 여러 카테고리에 해당하면 모두 포함시키세요.
7. JSON 응답:
   - 반드시 정확한 JSON 형식으로 객체만 반환하세요. 설명이나 추가 텍스트를 포함하지 마세요.

예시:
입력: "내일 오후 3시까지 중요한 팀 회의 준비하기"
출력:
{
  "title": "팀 회의 준비",
  "description": "중요한 팀 회의 자료 정리",
  "due_date": "${new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString().split("T")[0]}",
  "due_time": "15:00",
  "priority": "high",
  "category": ["업무", "회의"]
}`,
    });

    // 응답 데이터 구성 (due_date와 due_time을 별도로 반환)
    const result = {
      title: object.title,
      description: object.description || null,
      due_date: object.due_date || null, // YYYY-MM-DD 형식
      due_time: object.due_time || null, // HH:mm 형식
      priority: object.priority || null,
      category: object.category || null,
    };

    const today = new Date();
    const ensureDueDate = (date?: string | null) => {
      if (!date) {
        return today.toISOString().split("T")[0];
      }
      const parsed = new Date(date);
      if (Number.isNaN(parsed.getTime())) {
        return today.toISOString().split("T")[0];
      }
      if (parsed < today) {
        return today.toISOString().split("T")[0];
      }
      return date;
    };

    const normalizedTitle =
      typeof result.title === "string"
        ? result.title.trim().slice(0, 100)
        : "새 할 일";

    const normalizedDescription =
      typeof result.description === "string"
        ? result.description.trim()
        : text;

    return NextResponse.json({
      data: {
        ...result,
        title: normalizedTitle.length >= 2 ? normalizedTitle : "새 할 일",
        description: normalizedDescription || text,
        due_date: ensureDueDate(result.due_date),
        due_time: result.due_time || "09:00",
        priority: result.priority ?? "medium",
        category: result.category ?? ["업무"],
      },
    });
  } catch (error) {
    // 개발 환경에서는 상세한 오류 로그 출력
    if (process.env.NODE_ENV === "development") {
      console.error("할 일 생성 API 오류:", error);
      if (error instanceof Error) {
        console.error("오류 메시지:", error.message);
        console.error("오류 스택:", error.stack);
      }
    }

    // 에러 타입에 따라 다른 응답 반환
    if (error instanceof Error) {
      const errorMessage = error.message.toLowerCase();

      if (errorMessage.includes("api key") || errorMessage.includes("authentication")) {
        return NextResponse.json(
          { error: "AI 서비스 인증에 실패했습니다. 설정을 확인해주세요." },
          { status: 401 }
        );
      }

      if (errorMessage.includes("quota") || errorMessage.includes("rate limit")) {
        return NextResponse.json(
          { error: "AI 서비스 사용량이 초과되었습니다. 잠시 후 다시 시도해주세요." },
          { status: 429 }
        );
      }

      if (process.env.NODE_ENV === "development") {
        return NextResponse.json(
          { error: `할 일 생성 실패: ${error.message}` },
          { status: 500 }
        );
      }
    }

    return NextResponse.json(
      { error: "할 일을 생성하는 중 오류가 발생했습니다. 다시 시도해주세요." },
      { status: 500 }
    );
  }
}

