import { google } from "@ai-sdk/google";
import { generateObject } from "ai";
import { z } from "zod";
import { NextRequest, NextResponse } from "next/server";

import { createClient as createSupabaseClient } from "@/lib/supabase/server";

const summaryInputSchema = z.object({
  scope: z.enum(["today", "week"]).default("today"),
});

const summaryOutputSchema = z.object({
  summary: z.string().describe("친근한 말투로 전달하는 요약 문장"),
  urgentTasks: z.array(z.string()).describe("주의가 필요한 할 일 제목 목록"),
  insights: z.array(z.string()).describe("실행 가능한 인사이트"),
});

const timeSlotRanges = [
  { label: "오전 (06-11시)", min: 6, max: 11 },
  { label: "점심/오후 (12-17시)", min: 12, max: 17 },
  { label: "저녁 (18-21시)", min: 18, max: 21 },
  { label: "야간 (22-05시)", min: 22, max: 5 },
];

const sanitizeTodos = (todos: any[]) =>
  todos.map((todo) => ({
    id: todo.id,
    title: todo.title,
    description: todo.description ?? "",
    completed: !!todo.completed,
    due_date: todo.due_date ?? null,
    due_time: todo.due_time ?? null,
    priority: todo.priority ?? null,
    category: todo.category ?? [],
    created_date: todo.created_date ?? null,
  }));

const parseDate = (value?: string | null) => {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const isInRange = (date: Date, start: Date, end: Date) =>
  date.getTime() >= start.getTime() && date.getTime() <= end.getTime();

const filterTodosByRange = (
  todos: ReturnType<typeof sanitizeTodos>,
  start: Date,
  end: Date
) =>
  todos.filter((todo) => {
    const reference = parseDate(todo.due_date) ?? parseDate(todo.created_date);
    return reference ? isInRange(reference, start, end) : false;
  });

const average = (values: number[]) => {
  if (values.length === 0) return 0;
  return values.reduce((acc, value) => acc + value, 0) / values.length;
};

const dayNames = [
  "일요일",
  "월요일",
  "화요일",
  "수요일",
  "목요일",
  "금요일",
  "토요일",
];

const dayShortNames = ["일", "월", "화", "수", "목", "금", "토"];

const summarizeTimeSlots = (
  todos: Array<{ due_time?: string | null }>
) => {
  const slots: Record<string, number> = {
    morning: 0,
    afternoon: 0,
    evening: 0,
    night: 0,
    unspecified: 0,
  };

  todos.forEach((todo) => {
    const time = todo.due_time;
    if (!time) {
      slots.unspecified += 1;
      return;
    }
    const hour = Number(time.split(":")[0]);
    if (Number.isNaN(hour)) {
      slots.unspecified += 1;
      return;
    }

    if (hour >= 6 && hour <= 11) {
      slots.morning += 1;
      return;
    }

    if (hour >= 12 && hour <= 17) {
      slots.afternoon += 1;
      return;
    }

    if (hour >= 18 && hour <= 21) {
      slots.evening += 1;
      return;
    }

    slots.night += 1;
  });

  return slots;
};

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "AI 요약 서비스를 사용할 수 없습니다. 환경 변수를 확인해주세요." },
        { status: 500 }
      );
    }

    const supabase = await createSupabaseClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        { error: "로그인이 필요합니다. 다시 로그인한 뒤 시도해주세요." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { scope } = summaryInputSchema.parse(body);

    const { data, error } = await supabase
      .from("todos")
      .select("*")
      .eq("user_id", user.id)
      .order("created_date", { ascending: false });

    if (error) {
      return NextResponse.json(
        { error: "할 일 목록을 불러오지 못했습니다. 다시 시도해주세요." },
        { status: 500 }
      );
    }

    const normalizedTodos = sanitizeTodos(data ?? []);
    const now = new Date();
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(now);
    endOfDay.setHours(23, 59, 59, 999);

    const startOfWeek = new Date(startOfDay);
    const shiftToMonday = (startOfWeek.getDay() + 6) % 7;
    startOfWeek.setDate(startOfWeek.getDate() - shiftToMonday);
    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(startOfWeek.getDate() + 6);
    endOfWeek.setHours(23, 59, 59, 999);

    const previousDayStart = new Date(startOfDay);
    previousDayStart.setDate(startOfDay.getDate() - 1);
    const previousDayEnd = new Date(endOfDay);
    previousDayEnd.setDate(endOfDay.getDate() - 1);

    const previousWeekStart = new Date(startOfWeek);
    previousWeekStart.setDate(startOfWeek.getDate() - 7);
    const previousWeekEnd = new Date(endOfWeek);
    previousWeekEnd.setDate(endOfWeek.getDate() - 7);

    const referenceFilter = (todo: typeof normalizedTodos[number]) => {
      const reference =
        parseDate(todo.due_date) ?? parseDate(todo.created_date);
      if (!reference) {
        return false;
      }

      if (scope === "today") {
        return isInRange(reference, startOfDay, endOfDay);
      }

      return isInRange(reference, startOfWeek, endOfWeek);
    };

    const targets = normalizedTodos.filter(referenceFilter);

    const previousTargets =
      scope === "today"
        ? filterTodosByRange(normalizedTodos, previousDayStart, previousDayEnd)
        : filterTodosByRange(normalizedTodos, previousWeekStart, previousWeekEnd);

    if (targets.length === 0) {
      return NextResponse.json({
        data: {
          summary:
            scope === "today"
              ? "오늘 분석할 할 일이 없습니다. 새로운 계획을 추가해 보세요."
              : "이번 주 분석할 데이터를 찾지 못했습니다. 일정을 정리해 보세요.",
          urgentTasks: [],
          insights: [
            "이 분석을 통해 자주 확인하고 싶은 항목을 기록해보세요.",
          ],
          stats: {
            completionRate: 0,
            completionImprovement: null,
            dueComplianceRate: 0,
            delayedFrequency: 0,
            mostProductiveDay: "기록 없음",
            mostProductiveTime: "균등한 분포",
            priorityDistribution: { high: 0, medium: 0, low: 0 },
            timeSlots: {
              morning: 0,
              afternoon: 0,
              evening: 0,
              night: 0,
              unspecified: 0,
            },
            weeklyTrend: dayNames.map((day, index) => ({
              day,
              short: dayShortNames[index],
              count: 0,
            })),
            easyPatternHint: "새로운 할 일을 추가하면 인사이트를 보여드릴게요.",
          },
        },
      });
    }

    const computeCompletionRate = (list: typeof targets) => {
      if (list.length === 0) return 0;
      return Number(
        ((list.filter((todo) => todo.completed).length / list.length) * 100).toFixed(1)
      );
    };

    const totalTasks = targets.length;
    const completedTasks = targets.filter((todo) => todo.completed).length;
    const completionRate = computeCompletionRate(targets);
    const previousCompletionRate = computeCompletionRate(previousTargets);
    const completionImprovement =
      previousTargets.length === 0
        ? null
        : Number((completionRate - previousCompletionRate).toFixed(1));

    const priorityTotals = {
      high: targets.filter((todo) => todo.priority === "high"),
      medium: targets.filter((todo) => todo.priority === "medium"),
      low: targets.filter((todo) => todo.priority === "low"),
    };

    const priorityCompletion = {
      high: computeCompletionRate(priorityTotals.high),
      medium: computeCompletionRate(priorityTotals.medium),
      low: computeCompletionRate(priorityTotals.low),
    };

    const priorityDistribution = {
      high: priorityTotals.high.length,
      medium: priorityTotals.medium.length,
      low: priorityTotals.low.length,
    };

    const timeSlots = summarizeTimeSlots(targets);

    const dueTasks = targets.filter((todo) => !!parseDate(todo.due_date));
    const dueComplianceCount = dueTasks.filter((todo) => todo.completed).length;
    const overdueTasks = dueTasks.filter((todo) => {
      const due = parseDate(todo.due_date);
      return (
        due &&
        due.getTime() < now.getTime() &&
        !todo.completed
      );
    });

    const dueComplianceRate = dueTasks.length
      ? Number(
          ((dueComplianceCount / dueTasks.length) * 100).toFixed(1)
        )
      : 0;

    const delayedFrequency = overdueTasks.length;

    const urgentTasks = targets
      .filter((todo) => todo.priority === "high")
      .sort((a, b) => {
        const left = parseDate(a.due_date);
        const right = parseDate(b.due_date);
        if (!left || !right) return 0;
        return left.getTime() - right.getTime();
      })
      .slice(0, 4)
      .map((todo) => todo.title);

    const completedTodos = targets.filter((todo) => todo.completed);
    const dayCounts = [0, 0, 0, 0, 0, 0, 0];
    completedTodos.forEach((todo) => {
      const reference = parseDate(todo.due_date) ?? parseDate(todo.created_date);
      if (!reference) return;
      dayCounts[reference.getDay()] += 1;
    });

    const mostProductiveDayIndex = dayCounts.indexOf(Math.max(...dayCounts));
    const mostProductiveDay =
      completedTodos.length === 0 ? "아직 기록되지 않았어요." : dayNames[mostProductiveDayIndex];

    const completedSlotCounts = summarizeTimeSlots(completedTodos);
    const slotEntries = [
      { key: "오전", value: completedSlotCounts.morning },
      { key: "오후", value: completedSlotCounts.afternoon },
      { key: "저녁", value: completedSlotCounts.evening },
      { key: "야간", value: completedSlotCounts.night },
    ];
    slotEntries.sort((a, b) => b.value - a.value);

    const mostProductiveTime =
      slotEntries[0].value === 0 ? "균등한 분포" : slotEntries[0].key;

    const overdueCategories: Record<string, number> = {};
    overdueTasks.forEach((todo) => {
      (todo.category ?? []).forEach((cat: string) => {
        overdueCategories[cat] = (overdueCategories[cat] || 0) + 1;
      });
    });
    const procrastinationCategory = Object.entries(overdueCategories).sort(
      (a, b) => b[1] - a[1]
    )[0]?.[0];

    const easyTasks = completedTodos.filter(
      (todo) =>
        (todo.priority === "low" || todo.priority === null) &&
        todo.title.length <= 40
    );

    const easyPatternHint =
      easyTasks.length > 0
        ? `${easyTasks[0].category?.[0] || "자유롭게"} 카테고리의 짧고 명확한 제목이 잘 맞았어요.`
        : "짧고 단순한 제목을 시도해보세요.";

    const scopeLabel = scope === "today" ? "오늘" : "이번 주";

    const improvedText =
      completionImprovement === null
        ? "이전 데이터가 없어 비교는 어렵지만 꾸준히 집중하고 계세요."
        : completionImprovement > 0
        ? `${completionImprovement}%p 향상되어 좋아요.`
        : `${Math.abs(completionImprovement)}%p 내려갔지만 다시 도약할 기회예요.`;

    const dueComplianceText =
      dueTasks.length > 0
        ? `마감일 준수율은 ${dueComplianceRate}%입니다.`
        : "아직 마감일이 정해진 항목은 없습니다.";

    const delayText =
      delayedFrequency > 0
        ? `연기된 할 일이 ${delayedFrequency}건 있습니다.`
        : "연기 없이 잘 따라오고 있어요.";

    const timeSlotText = `시간대 분포는 오전 ${timeSlots.morning}개, 오후 ${timeSlots.afternoon}개, 저녁 ${timeSlots.evening}개, 야간 ${timeSlots.night}개, 미정 ${timeSlots.unspecified}개입니다.`;

    const productivityText = `가장 생산적인 요일은 ${mostProductiveDay}이며, 시간대는 ${mostProductiveTime}에 집중이 잘 되는 편입니다.`;

    const procrastinationText =
      procrastinationCategory
        ? `${procrastinationCategory} 관련 작업을 자주 미루고 있어요.`
        : "특정 카테고리를 반복적으로 미루지는 않습니다.";

    const easyTaskHint = `완료가 수월했던 작업 특징: ${easyPatternHint}`;

    const weeklyTrend = dayNames.map((day, index) => ({
      day,
      short: dayShortNames[index],
      count: dayCounts[index],
    }));

    const stats = {
      completionRate,
      completionImprovement,
      dueComplianceRate,
      delayedFrequency,
      mostProductiveDay,
      mostProductiveTime,
      priorityDistribution,
      timeSlots,
      weeklyTrend,
      procrastinationCategory,
      easyPatternHint,
    };

    const prompt = `다음은 사용자의 ${scopeLabel} 할 일 데이터입니다.

총 ${totalTasks}개 중 ${completedTasks}개 완료되어 완료율은 ${completionRate}%입니다. ${improvedText}
우선순위별 완료율: 높음 ${priorityCompletion.high}%, 보통 ${priorityCompletion.medium}%, 낮음 ${priorityCompletion.low}%.
우선순위 분포: 높음 ${priorityDistribution.high}개, 보통 ${priorityDistribution.medium}개, 낮음 ${priorityDistribution.low}개.
${dueComplianceText} ${delayText}
${timeSlotText}

할 일 목록:
${JSON.stringify(
  targets.map((todo) => ({
    title: todo.title,
    completed: todo.completed,
    due_date: todo.due_date,
    due_time: todo.due_time,
    priority: todo.priority ?? "medium",
    category: todo.category,
  })),
  null,
  2
)}

분석 결과는 아래 내용을 반드시 반영해 주세요:
1. 진행 상황에 대한 긍정적인 피드백과 개선을 격려하는 톤을 유지하세요.
2. 오늘 / 이번 주 각각 집중해야 할 시점(시간대, 요일)을 짚고, ${scope === "today" ? "남은 당일 업무 우선순위를 제안" : "다음 주 계획을 위한 패턴 분석"}을 담으세요.
3. 효율적인 시간 관리 팁(정해진 시간에 집중, 시간대 분산 전략 등)과 우선순위 재조정 안내를 주세요.
4. 마감일 준수율, 연기된 항목 빈도, 생산성 패턴(가장 활발한 요일/시간대), 자주 미루는 카테고리, 쉬운 작업 특징을 모두 언급하세요.
5. 응답은 반드시 순수한 JSON 객체({ summary, urgentTasks, insights }) 하나만 포함하고, JSON 외의 텍스트를 섞지 마세요.
6. 전달 방식은 자연스러운 한국어, 친근하고 동기 부여하는 문체로 작성해 주세요.`;

    const { object } = await generateObject({
      model: google("gemini-2.5-flash-lite"),
      schema: summaryOutputSchema,
      prompt,
    });

    return NextResponse.json({
      data: {
        ...object,
        stats,
      },
    });
  } catch (error) {
    if (error instanceof Error) {
      const message = error.message.toLowerCase();
      if (message.includes("quota") || message.includes("rate limit")) {
        return NextResponse.json(
          { error: "AI 요약 사용량이 초과되었습니다. 잠시 후 다시 시도해주세요." },
          { status: 429 }
        );
      }
      return NextResponse.json(
        { error: "AI 요약을 생성하지 못했습니다. 다시 시도해주세요." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { error: "AI 요약을 생성하는 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}

