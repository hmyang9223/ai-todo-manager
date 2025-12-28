"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckSquare2, Search, LogOut, User, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { TodoForm, TodoList } from "@/components/todo";
import type { Todo, TodoFormData, TodoPriority } from "@/types/todo";
import { createClient } from "@/lib/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const dayShortNames = ["일", "월", "화", "수", "목", "금", "토"];
const insightsIcons = ["💡", "⚠️", "🎯", "📌"];

const parseDateValue = (value?: string | null) => {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const isInRange = (date: Date, start: Date, end: Date) =>
  date.getTime() >= start.getTime() && date.getTime() <= end.getTime();

const getPriorityVariant = (priority?: TodoPriority | null) => {
  switch (priority) {
    case "high":
      return "destructive";
    case "medium":
      return "default";
    case "low":
      return "secondary";
    default:
      return "outline";
  }
};

const uptimeDayNames = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"];

/**
 * 정렬 기준 타입입니다.
 */
type SortOption = "priority" | "due_date" | "created_date";

/**
 * 필터 상태 타입입니다.
 */
type FilterStatus = "all" | "completed" | "incomplete";

interface SummaryStats {
  completionRate: number;
  completionImprovement: number | null;
  dueComplianceRate: number;
  delayedFrequency: number;
  mostProductiveDay: string;
  mostProductiveTime: string;
  priorityDistribution: { high: number; medium: number; low: number };
  timeSlots: {
    morning: number;
    afternoon: number;
    evening: number;
    night: number;
    unspecified: number;
  };
  weeklyTrend: { day: string; short: string; count: number }[];
  procrastinationCategory?: string;
  easyPatternHint: string;
}

type SummaryScope = "today" | "week";

interface SummaryResult {
  summary: string;
  urgentTasks: string[];
  insights: string[];
  stats?: SummaryStats;
}

/**
 * 메인 페이지 컴포넌트입니다.
 */
const HomePage = () => {
  const router = useRouter();

  // 사용자 정보 및 로딩 상태
  const [user, setUser] = React.useState<{
    id: string;
    email: string;
    name: string;
  } | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [logoutLoading, setLogoutLoading] = React.useState(false);
  const [todosLoading, setTodosLoading] = React.useState(true);

  // 할 일 데이터
  const [todos, setTodos] = React.useState<Todo[]>([]);

  // 상태 관리
  const [searchQuery, setSearchQuery] = React.useState("");
  const [filterStatus, setFilterStatus] = React.useState<FilterStatus>("all");
  const [filterPriority, setFilterPriority] = React.useState<TodoPriority | "all">("all");
  const [filterCategory, setFilterCategory] = React.useState<"all" | "업무" | "개인" | "학습">("all");
  const [sortOption, setSortOption] = React.useState<SortOption>("created_date");
  const [editingTodo, setEditingTodo] = React.useState<Todo | undefined>(undefined);
  const [aiMode, setAiMode] = React.useState(false);
  const [summaryTab, setSummaryTab] = React.useState<SummaryScope>("today");
  const [summaries, setSummaries] = React.useState<
    Record<SummaryScope, SummaryResult | null>
  >({
    today: null,
    week: null,
  });
  const [summaryLoading, setSummaryLoading] = React.useState<
    Record<SummaryScope, boolean>
  >({
    today: false,
    week: false,
  });
  const [summaryError, setSummaryError] = React.useState<
    Record<SummaryScope, string | null>
  >({
    today: null,
    week: null,
  });

  const dateRanges = React.useMemo(() => {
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

    return { startOfDay, endOfDay, startOfWeek, endOfWeek };
  }, []);

  const filterItemsByRange = (
    start: Date,
    end: Date,
    includeCompleted = false
  ) => {
    return todos.filter((todo) => {
      const reference = parseDateValue(todo.due_date) ?? parseDateValue(todo.created_date);
      if (!reference) return false;
      if (!includeCompleted && todo.completed) return false;
      return isInRange(reference, start, end);
    });
  };

  const remainingTasksByScope = React.useMemo(() => {
    const todayTasks = filterItemsByRange(
      dateRanges.startOfDay,
      dateRanges.endOfDay
    ).slice(0, 3);
    const weekTasks = filterItemsByRange(
      dateRanges.startOfWeek,
      dateRanges.endOfWeek
    ).slice(0, 4);
    return {
      today: todayTasks,
      week: weekTasks,
    };
  }, [todos, dateRanges]);

  const weeklyPattern = React.useMemo(() => {
    const counts = Array.from({ length: 7 }, () => 0);
    todos.forEach((todo) => {
      const reference = parseDateValue(todo.due_date) ?? parseDateValue(todo.created_date);
      if (!reference) return;
      if (!isInRange(reference, dateRanges.startOfWeek, dateRanges.endOfWeek)) {
        return;
      }
      counts[reference.getDay()] += 1;
    });
    return counts.map((value, index) => ({
      day: uptimeDayNames[index],
      short: dayShortNames[index],
      count: value,
    }));
  }, [todos, dateRanges]);

  const fetchSummary = React.useCallback(async (scope: SummaryScope) => {
    setSummaryLoading((prev) => ({ ...prev, [scope]: true }));
    setSummaryError((prev) => ({ ...prev, [scope]: null }));

    try {
      const response = await fetch("/api/summary", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ scope }),
      });

      const payload = await response.json();

      if (!response.ok) {
        throw new Error(
          payload?.error || "AI 요약을 불러오는 중 오류가 발생했습니다."
        );
      }

      setSummaries((prev) => ({ ...prev, [scope]: payload.data }));
    } catch (error) {
      setSummaryError((prev) => ({
        ...prev,
        [scope]:
          error instanceof Error
            ? error.message
            : "AI 요약을 불러오지 못했습니다.",
      }));
    } finally {
      setSummaryLoading((prev) => ({ ...prev, [scope]: false }));
    }
  }, []);

  const renderInsightCards = (insights: string[]) => (
    <div className="grid gap-3 md:grid-cols-3">
      {insights.map((insight, index) => (
        <div
          key={index}
          className="rounded-2xl border/outline flex h-full flex-col gap-2 border bg-white/50 p-4 shadow-sm dark:bg-slate-950 dark:border-slate-800"
        >
          <div className="text-2xl">{insightsIcons[index % insightsIcons.length]}</div>
          <p className="text-sm text-foreground/90">{insight}</p>
        </div>
      ))}
    </div>
  );

  const renderSummaryPanel = (scope: SummaryScope) => {
    const data = summaries[scope];
    const loading = summaryLoading[scope];
    const error = summaryError[scope];
    const stats = data?.stats;
    const remainingTasks = remainingTasksByScope[scope];

    if (loading) {
      return (
        <div className="flex items-center justify-center gap-2 py-4">
          <Loader2 className="size-4 animate-spin" />
          <span className="text-sm text-muted-foreground">분석 중...</span>
        </div>
      );
    }

    if (error) {
  return (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4">
          <p className="text-sm font-semibold text-destructive">{error}</p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => fetchSummary(scope)}
          >
            재시도
          </Button>
        </div>
      );
    }

    if (!data) {
      return (
        <p className="text-sm text-muted-foreground">
          AI 요약 버튼을 눌러 {scope === "today" ? "오늘" : "이번 주"} 할 일을 분석해 보세요.
        </p>
      );
    }

    return scope === "today"
      ? renderTodaySummary(data, stats, remainingTasks)
      : renderWeekSummary(data, stats, remainingTasks);
  };

  const renderPriorityBadge = (priority?: TodoPriority | null) => (
    <Badge variant={getPriorityVariant(priority)}>{priority ? priority : "없음"}</Badge>
  );

  const renderTodaySummary = (
    data: SummaryResult,
    stats: SummaryStats | undefined,
    remainingTasks: Todo[]
  ) => {
    const highlightTask = data.urgentTasks[0];
    return (
      <div className="space-y-5">
        <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="rounded-2xl border bg-muted/10 p-4 shadow-sm dark:bg-slate-900/60">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-xs uppercase tracking-wide text-muted-foreground">
                  완료율
                </p>
                <p className="text-3xl font-semibold text-foreground">
                  {stats?.completionRate ?? 0}%
                </p>
              </div>
              <p className="text-xs text-muted-foreground">
                마감 준수 {stats?.dueComplianceRate ?? 0}%
              </p>
            </div>
            <Progress value={stats?.completionRate ?? 0} className="mt-4" />
            <p className="text-xs text-muted-foreground mt-2">
              연기 항목 {stats?.delayedFrequency ?? 0}건, {stats?.mostProductiveTime ?? "시간대"} 집중
            </p>
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>남은 할 일 {remainingTasks.length}개</span>
                <span>{stats?.mostProductiveDay}</span>
              </div>
              <div className="space-y-2">
                {remainingTasks.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    남은 할 일이 없습니다.
                  </p>
                ) : (
                  remainingTasks.map((todo) => (
                    <div
                      key={todo.id}
                      className="rounded-xl border border-dashed border-muted/20 bg-background/50 px-3 py-2 shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-3 text-sm font-semibold">
                        <span>{todo.title}</span>
                        {renderPriorityBadge(todo.priority)}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {todo.due_date ? `마감 ${todo.due_date}` : "마감일 없음"}
                        {todo.due_time ? ` · ${todo.due_time}` : ""}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
          <div className="rounded-2xl border bg-primary/5 p-4 text-sm text-foreground shadow-sm dark:bg-slate-900/60">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              오늘 집중할 작업
            </p>
            {highlightTask ? (
              <div className="mt-3 space-y-2">
                <p className="text-lg font-semibold">{highlightTask}</p>
                <p className="text-xs text-muted-foreground">
                  긴급 우선순위에 따라 지금 바로 처리하세요.
                </p>
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">
                AI 추천 작업이 없습니다. 새로운 목표를 설정해보세요.
              </p>
            )}
            <div className="mt-5 rounded-xl border border-primary/40 bg-primary/10 p-3 text-xs text-foreground">
              {stats?.easyPatternHint}
            </div>
          </div>
        </div>
        <div className="space-y-3">
          <p className="text-sm font-semibold text-foreground">인사이트</p>
          {renderInsightCards(data.insights)}
        </div>
      </div>
    );
  };

  const renderWeekSummary = (
    data: SummaryResult,
    stats: SummaryStats | undefined,
    remainingTasks: Todo[]
  ) => {
    const improvementValue = stats?.completionImprovement ?? null;
    const improvementLabel =
      improvementValue === null
        ? "이전 기록 준비 중"
        : improvementValue > 0
        ? `▲ ${improvementValue}%`
        : improvementValue < 0
        ? `▼ ${Math.abs(improvementValue)}%`
        : "변화 없음";
    const trendData = stats?.weeklyTrend ?? weeklyPattern;
    const maxTrend = Math.max(...trendData.map((item) => item.count), 1);
    return (
      <div className="space-y-5">
        <div className="grid gap-4 lg:grid-cols-[1.4fr_0.9fr]">
          <div className="rounded-2xl border bg-muted/10 p-4 shadow-sm dark:bg-slate-900/60">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-xs uppercase tracking-wide text-muted-foreground">
                  주간 완료율
                </p>
                <p className="text-3xl font-semibold text-foreground">
                  {stats?.completionRate ?? 0}%
                </p>
              </div>
              <div className="text-xs text-muted-foreground">
                {improvementLabel}
              </div>
            </div>
            <Progress value={stats?.completionRate ?? 0} className="mt-4" />
            <p className="text-xs text-muted-foreground mt-2">
              마감 준수 {stats?.dueComplianceRate ?? 0}% · 연기 {stats?.delayedFrequency ?? 0}건
            </p>
            <div className="mt-4 space-y-3">
              <p className="text-xs font-semibold text-muted-foreground">
                요일별 생산성
              </p>
              <div className="flex items-end justify-between gap-2">
                {trendData.map((entry) => (
                  <div key={entry.day} className="flex flex-col items-center gap-1">
                    <div className="relative h-24 w-6 overflow-hidden rounded-full bg-muted/30">
                      <div
                        className="absolute bottom-0 h-full w-full bg-primary"
                        style={{
                          height: `${(entry.count / maxTrend) * 100}%`,
                        }}
                      />
                    </div>
                    <span className="text-[10px] text-muted-foreground">
                      {entry.short}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="rounded-2xl border bg-secondary/10 p-4 shadow-sm dark:bg-slate-900/60">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              다음 주 계획 제안
            </p>
            <p className="mt-3 text-sm text-foreground/90">
              {data.insights[0] ??
                "주간 흐름을 참고해 우선순위와 시간을 조금씩 재조정해보세요."}
            </p>
            <div className="mt-4 space-y-2 rounded-lg border border-dashed border-muted/40 bg-background/50 p-3 text-xs text-muted-foreground">
              <p>
                생산적인 요일은{" "}
                {stats?.mostProductiveDay ?? "아직 정해지지 않았어요"}입니다.
              </p>
              <p>
                핵심 시간대는 {stats?.mostProductiveTime ?? "균등한 분포"}입니다.
              </p>
              <p>
                {stats?.procrastinationCategory
                  ? `${stats.procrastinationCategory} 카테고리를 먼저 줄여보세요.`
                  : "특정 카테고리를 따로 미루지 않으셨어요."}
              </p>
            </div>
          </div>
        </div>
        <div className="space-y-3">
          <p className="text-sm font-semibold text-foreground">인사이트</p>
          {renderInsightCards(data.insights)}
        </div>
      </div>
    );
  };


  /**
   * 할 일 목록을 Supabase에서 조회합니다.
   */
  const fetchTodos = React.useCallback(async (userId: string) => {
    try {
      setTodosLoading(true);
      const supabase = createClient();

      const { data, error } = await supabase
        .from("todos")
        .select("*")
        .eq("user_id", userId)
        .order("created_date", { ascending: false });

      if (error) {
        throw error;
      }

      // Supabase에서 가져온 데이터를 Todo 타입에 맞게 변환
      const todosData: Todo[] =
        data?.map((todo) => {
          // due_date에서 시간 추출 (timestamptz 형식인 경우)
          let dueTime: string | null = null;
          if (todo.due_date) {
            try {
              const date = new Date(todo.due_date);
              // HH:mm 형식으로 변환
              const hours = String(date.getHours()).padStart(2, '0');
              const minutes = String(date.getMinutes()).padStart(2, '0');
              dueTime = `${hours}:${minutes}`;
            } catch {
              // 파싱 실패 시 null
              dueTime = null;
            }
          }

          return {
            id: todo.id,
            user_id: todo.user_id,
            title: todo.title,
            description: todo.description ?? null,
            created_date: todo.created_date,
            due_date: todo.due_date ?? null,
            due_time: dueTime,
            priority: todo.priority ?? null,
            category: todo.category ?? null,
            completed: todo.completed ?? false,
          };
        }) ?? [];

      setTodos(todosData);
    } catch (error) {
      if (process.env.NODE_ENV === "development") {
        console.error("할 일 목록 조회 실패:", error);
      }
      alert("할 일 목록을 불러오는 중 오류가 발생했습니다. 다시 시도해주세요.");
    } finally {
      setTodosLoading(false);
    }
  }, []);

  /**
   * 사용자 인증 상태를 확인하고 사용자 정보를 가져옵니다.
   */
  React.useEffect(() => {
    const supabase = createClient();

    const checkUser = async () => {
      try {
        const {
          data: { user: authUser },
        } = await supabase.auth.getUser();

        if (authUser) {
          setUser({
            id: authUser.id,
            email: authUser.email || "이메일 없음",
            name:
              (authUser.user_metadata?.name as string) ||
              authUser.email?.split("@")[0] ||
              "사용자",
          });
          // 할 일 목록 조회
          await fetchTodos(authUser.id);
        } else {
          // 로그인되지 않은 경우 로그인 페이지로 리다이렉트
          router.push("/login");
        }
      } catch (error) {
        if (process.env.NODE_ENV === "development") {
          console.error("사용자 인증 확인 실패:", error);
        }
        router.push("/login");
      } finally {
        setLoading(false);
      }
    };

    // 초기 인증 상태 확인
    checkUser();

    // Supabase 인증 상태 변경 리스너 등록 (로그인/로그아웃 실시간 반영)
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || !session) {
        // 로그아웃된 경우 로그인 페이지로 리다이렉트
        // 현재 경로가 로그인 페이지가 아닌 경우에만 리다이렉트
        setUser(null);
        if (typeof window !== "undefined" && window.location.pathname !== "/login") {
          router.push("/login");
        }
      } else if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        // 로그인되거나 토큰이 갱신된 경우 사용자 정보 업데이트
        const authUser = session.user;
        setUser({
          id: authUser.id,
          email: authUser.email || "이메일 없음",
          name:
            (authUser.user_metadata?.name as string) ||
            authUser.email?.split("@")[0] ||
            "사용자",
        });
        // 할 일 목록 조회
        fetchTodos(authUser.id);
      }
    });

    // 컴포넌트 언마운트 시 리스너 해제
    return () => {
      subscription.unsubscribe();
    };
  }, [router, fetchTodos]);

  /**
   * 검색 및 필터링된 할 일 목록을 반환합니다.
   */
  const filteredTodos = React.useMemo(() => {
    let filtered = [...todos];

    // 검색 필터
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (todo) =>
          todo.title.toLowerCase().includes(query) ||
          todo.description?.toLowerCase().includes(query)
      );
    }

    // 상태 필터
    if (filterStatus === "completed") {
      filtered = filtered.filter((todo) => todo.completed);
    } else if (filterStatus === "incomplete") {
      filtered = filtered.filter((todo) => !todo.completed);
    }

    // 우선순위 필터
    if (filterPriority !== "all") {
      filtered = filtered.filter((todo) => todo.priority === filterPriority);
    }

    if (filterCategory !== "all") {
      filtered = filtered.filter(
        (todo) => todo.category && todo.category.includes(filterCategory)
      );
    }

    // 정렬
    filtered.sort((a, b) => {
      switch (sortOption) {
        case "priority": {
          const priorityOrder = { high: 3, medium: 2, low: 1, null: 0 };
          const aPriority = (a.priority as keyof typeof priorityOrder) ?? "null";
          const bPriority = (b.priority as keyof typeof priorityOrder) ?? "null";
          return priorityOrder[bPriority] - priorityOrder[aPriority];
        }
        case "due_date": {
          if (!a.due_date && !b.due_date) return 0;
          if (!a.due_date) return 1;
          if (!b.due_date) return -1;
          return new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
        }
        case "created_date":
        default:
          return new Date(b.created_date).getTime() - new Date(a.created_date).getTime();
      }
    });

    return filtered;
  }, [todos, searchQuery, filterStatus, filterPriority, filterCategory, sortOption]);

  /**
   * 할 일 추가 핸들러입니다.
   */
  const handleAddTodo = async (data: TodoFormData) => {
    if (!user) {
      alert("로그인이 필요합니다.");
      return;
    }

    try {
      const supabase = createClient();

      // due_date와 due_time을 결합하여 ISO 문자열 생성
      let dueDateISO: string | null = null;
      if (data.due_date) {
        if (data.due_time) {
          // 날짜와 시간 결합: "2026-01-16T15:00"
          dueDateISO = new Date(`${data.due_date}T${data.due_time}`).toISOString();
        } else {
          // 날짜만 있는 경우 기본 시간 00:00 사용
          dueDateISO = new Date(`${data.due_date}T00:00`).toISOString();
        }
      }

      const { data: newTodo, error } = await supabase
        .from("todos")
        .insert({
          user_id: user.id,
          title: data.title,
          description: data.description ?? null,
          created_date: data.created_date
            ? new Date(data.created_date).toISOString()
            : new Date().toISOString(),
          due_date: dueDateISO,
          priority: data.priority ?? null,
          category: data.category ?? null,
          completed: false,
        })
        .select()
        .single();

      if (error) {
        throw error;
      }

      // 목록 갱신
      await fetchTodos(user.id);
      setEditingTodo(undefined);
    } catch (error) {
      if (process.env.NODE_ENV === "development") {
        console.error("할 일 추가 실패:", error);
      }
      alert("할 일을 추가하는 중 오류가 발생했습니다. 다시 시도해주세요.");
      throw error;
    }
  };

  /**
   * 할 일 수정 핸들러입니다.
   */
  const handleEditTodo = (todo: Todo) => {
    setEditingTodo(todo);
  };

  /**
   * 할 일 업데이트 핸들러입니다.
   */
  const handleUpdateTodo = async (data: TodoFormData) => {
    if (!editingTodo || !user) {
      return;
    }

    // 본인 소유 확인
    if (editingTodo.user_id !== user.id) {
      alert("본인의 할 일만 수정할 수 있습니다.");
      return;
    }

    try {
      const supabase = createClient();

      // due_date와 due_time을 결합하여 ISO 문자열 생성
      let dueDateISO: string | null = null;
      if (data.due_date) {
        if (data.due_time) {
          // 날짜와 시간 결합: "2026-01-16T15:00"
          dueDateISO = new Date(`${data.due_date}T${data.due_time}`).toISOString();
        } else {
          // 날짜만 있는 경우 기본 시간 00:00 사용
          dueDateISO = new Date(`${data.due_date}T00:00`).toISOString();
        }
      }

      const { error } = await supabase
        .from("todos")
        .update({
          title: data.title,
          description: data.description ?? null,
          created_date: data.created_date
            ? new Date(data.created_date).toISOString()
            : editingTodo.created_date,
          due_date: dueDateISO,
          priority: data.priority ?? null,
          category: data.category ?? null,
        })
        .eq("id", editingTodo.id)
        .eq("user_id", user.id); // 추가 보안: user_id도 확인

      if (error) {
        throw error;
      }

      // 목록 갱신
      await fetchTodos(user.id);
      setEditingTodo(undefined);
    } catch (error) {
      if (process.env.NODE_ENV === "development") {
        console.error("할 일 수정 실패:", error);
      }
      alert("할 일을 수정하는 중 오류가 발생했습니다. 다시 시도해주세요.");
      throw error;
    }
  };

  /**
   * 할 일 삭제 핸들러입니다.
   */
  const handleDeleteTodo = async (id: string) => {
    if (!user) {
      return;
    }

    // 삭제할 할 일 찾기
    const todoToDelete = todos.find((todo) => todo.id === id);
    if (!todoToDelete) {
      return;
    }

    // 본인 소유 확인
    if (todoToDelete.user_id !== user.id) {
      alert("본인의 할 일만 삭제할 수 있습니다.");
      return;
    }

    // 확인창 표시
    const confirmed = window.confirm("정말로 이 할 일을 삭제하시겠습니까?");
    if (!confirmed) {
      return;
    }

    try {
      const supabase = createClient();

      const { error } = await supabase
        .from("todos")
        .delete()
        .eq("id", id)
        .eq("user_id", user.id); // 추가 보안: user_id도 확인

      if (error) {
        throw error;
      }

      // 목록 갱신
      await fetchTodos(user.id);
    } catch (error) {
      if (process.env.NODE_ENV === "development") {
        console.error("할 일 삭제 실패:", error);
      }
      alert("할 일을 삭제하는 중 오류가 발생했습니다. 다시 시도해주세요.");
    }
  };

  /**
   * 할 일 완료 상태 토글 핸들러입니다.
   */
  const handleToggleComplete = async (id: string, completed: boolean) => {
    if (!user) {
      return;
    }

    // 토글할 할 일 찾기
    const todoToToggle = todos.find((todo) => todo.id === id);
    if (!todoToToggle) {
      return;
    }

    // 본인 소유 확인
    if (todoToToggle.user_id !== user.id) {
      alert("본인의 할 일만 수정할 수 있습니다.");
      return;
    }

    try {
      const supabase = createClient();

      const { error } = await supabase
        .from("todos")
        .update({ completed })
        .eq("id", id)
        .eq("user_id", user.id); // 추가 보안: user_id도 확인

      if (error) {
        throw error;
      }

      // 목록 갱신
      await fetchTodos(user.id);
    } catch (error) {
      if (process.env.NODE_ENV === "development") {
        console.error("할 일 완료 상태 변경 실패:", error);
      }
      alert("할 일 상태를 변경하는 중 오류가 발생했습니다. 다시 시도해주세요.");
    }
  };

  /**
   * 로그아웃 핸들러입니다.
   */
  const handleLogout = async () => {
    try {
      setLogoutLoading(true);
      const supabase = createClient();

      const { error } = await supabase.auth.signOut();

      if (error) {
        throw error;
      }

      // 로그아웃 성공 시 사용자 상태 초기화
      // onAuthStateChange 리스너가 리다이렉트를 처리함
      setUser(null);
      router.push("/login");
    } catch (err) {
      if (process.env.NODE_ENV === "development") {
        console.error("로그아웃 실패:", err);
      }

      // 사용자에게 오류 메시지 표시 (간단한 alert)
      alert("로그아웃 중 오류가 발생했습니다. 다시 시도해주세요.");
    } finally {
      setLogoutLoading(false);
    }
  };

  /**
   * 폼 제출 핸들러입니다.
   */
  const handleFormSubmit = async (data: TodoFormData) => {
    if (editingTodo) {
      await handleUpdateTodo(data);
    } else {
      await handleAddTodo(data);
    }
  };

  /**
   * 폼 취소 핸들러입니다.
   */
  const handleFormCancel = () => {
    setEditingTodo(undefined);
  };

  // 로딩 중이거나 사용자 정보가 없으면 로딩 표시
  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <div className="text-muted-foreground">로딩 중...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 flex flex-col gap-0">
        <div className="flex w-full items-center gap-3 py-3">
          <div className="flex items-center justify-center size-10 rounded-lg bg-primary text-primary-foreground">
            <CheckSquare2 className="size-5" />
          </div>
          <h1 className="text-xl font-bold">AI 할 일 관리</h1>
        </div>
        <div className="border-t border-t-border" />
        <div className="flex w-full justify-end px-4 py-2">
          <div className="flex items-center gap-3 min-w-[180px] justify-end">
            <div className="flex items-center gap-2">
              <Avatar>
                <AvatarFallback>
                  <User className="size-4" />
                </AvatarFallback>
              </Avatar>
              <div className="hidden md:block">
                <p className="text-sm font-medium">{user.name}</p>
                <p className="text-xs text-muted-foreground">{user.email}</p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleLogout}
              disabled={logoutLoading}
            >
              <LogOut className="size-4 mr-2" />
              {logoutLoading ? "로그아웃 중..." : "로그아웃"}
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex-1 w-full px-4 py-6">
        <div className="flex flex-col gap-6 lg:flex-row lg:gap-6">
          {/* Left Sidebar - TodoForm */}
          <aside className="w-full lg:flex-[3] lg:min-w-0">
            <div className="sticky top-24">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-semibold">
                  {editingTodo ? "할 일 수정" : "새 할 일 추가"}
                </h2>
                {!editingTodo && (
                  <Button
                    type="button"
                    variant={aiMode ? "default" : "outline"}
                    size="sm"
                    onClick={() => setAiMode(!aiMode)}
                  >
                    AI 모드
                  </Button>
                )}
              </div>
              <TodoForm
                initialData={editingTodo}
                onSubmit={handleFormSubmit}
                onCancel={editingTodo ? handleFormCancel : undefined}
                aiMode={aiMode}
              />
            </div>
          </aside>

          {/* Right Main Area - TodoList */}
          <div className="w-full lg:flex-[4] lg:min-w-0">
            {/* Toolbar */}
            <div className="mb-6 space-y-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex flex-1 flex-col gap-4 lg:flex-row lg:items-center lg:gap-4">
                  {/* Search */}
                  <div className="relative flex-1 max-w-md">
                    <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="할 일 검색..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9"
                    />
                  </div>

                  {/* Filters and Sort */}
                  <div className="flex flex-wrap gap-2">
                    {/* Status Filter */}
                    <Select
                      value={filterStatus}
                      onValueChange={(value) => setFilterStatus(value as FilterStatus)}
                    >
                      <SelectTrigger className="w-[140px]">
                        <SelectValue placeholder="상태" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">전체</SelectItem>
                        <SelectItem value="incomplete">진행 중</SelectItem>
                        <SelectItem value="completed">완료</SelectItem>
                      </SelectContent>
                    </Select>

                    {/* Priority Filter */}
                    <Select
                      value={filterPriority}
                      onValueChange={(value) =>
                        setFilterPriority(value as TodoPriority | "all")
                      }
                    >
                      <SelectTrigger className="w-[140px]">
                        <SelectValue placeholder="우선순위" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">전체</SelectItem>
                        <SelectItem value="high">높음</SelectItem>
                        <SelectItem value="medium">보통</SelectItem>
                        <SelectItem value="low">낮음</SelectItem>
                      </SelectContent>
                    </Select>

                    {/* Category Filter */}
                    <Select
                      value={filterCategory}
                      onValueChange={(value) =>
                        setFilterCategory(value as "all" | "업무" | "개인" | "학습")
                      }
                    >
                      <SelectTrigger className="w-[140px]">
                        <SelectValue placeholder="카테고리" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">전체</SelectItem>
                        <SelectItem value="업무">업무</SelectItem>
                        <SelectItem value="개인">개인</SelectItem>
                        <SelectItem value="학습">학습</SelectItem>
                      </SelectContent>
                    </Select>

                    {/* Sort */}
                    <Select
                      value={sortOption}
                      onValueChange={(value) => setSortOption(value as SortOption)}
                    >
                      <SelectTrigger className="w-[140px]">
                        <SelectValue placeholder="정렬" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="created_date">생성일순</SelectItem>
                        <SelectItem value="due_date">마감일순</SelectItem>
                        <SelectItem value="priority">우선순위순</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

              </div>

              <Separator />

              {/* Stats */}
              <div className="flex gap-4 text-sm text-muted-foreground">
                <span>
                  전체: <span className="font-medium text-foreground">{todos.length}</span>
                </span>
                <span>
                  진행 중:{" "}
                  <span className="font-medium text-foreground">
                    {todos.filter((t) => !t.completed).length}
                  </span>
                </span>
                <span>
                  완료:{" "}
                  <span className="font-medium text-foreground">
                    {todos.filter((t) => t.completed).length}
                  </span>
                </span>
              </div>
            </div>

            <Card className="mb-6">
              <CardHeader className="items-start justify-between gap-4 border-b pb-4">
                <div>
                  <CardTitle>AI 요약 및 분석</CardTitle>
                  <CardDescription>
                    Shadcn/ui 컴포넌트 기반의 통계와 추천을 통해 오늘/이번 주의 흐름을
                    빠르게 확인하세요.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <Tabs
                  value={summaryTab}
                  onValueChange={(value) => setSummaryTab(value as SummaryScope)}
                >
                  <TabsList className="gap-2">
                    <TabsTrigger value="today">오늘의 요약</TabsTrigger>
                    <TabsTrigger value="week">이번 주 요약</TabsTrigger>
                  </TabsList>
                  <TabsContent value="today" className="space-y-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-sm font-semibold text-foreground">
                        오늘의 할 일을 AI가 집중 분석합니다.
                      </p>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => fetchSummary("today")}
                        disabled={summaryLoading["today"]}
                      >
                        {summaryLoading["today"] ? (
                          <>
                            <Loader2 className="size-4 mr-2 animate-spin" />
                            분석 중...
                          </>
                        ) : (
                          "AI 요약 보기"
                        )}
                      </Button>
                    </div>
                    {renderSummaryPanel("today")}
                  </TabsContent>
                  <TabsContent value="week" className="space-y-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-sm font-semibold text-foreground">
                        주간 패턴을 보고 다음 주 계획을 세워보세요.
                      </p>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => fetchSummary("week")}
                        disabled={summaryLoading["week"]}
                      >
                        {summaryLoading["week"] ? (
                          <>
                            <Loader2 className="size-4 mr-2 animate-spin" />
                            분석 중...
                          </>
                        ) : (
                          "AI 요약 보기"
                        )}
                      </Button>
                    </div>
                    {renderSummaryPanel("week")}
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>

            {/* TodoList */}
            <TodoList
              todos={filteredTodos}
              onToggleComplete={handleToggleComplete}
              onEdit={handleEditTodo}
              onDelete={handleDeleteTodo}
              loading={todosLoading}
            />
          </div>
        </div>
      </main>
    </div>
  );
};

export default HomePage;
