"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Sparkles, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Separator } from "@/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Todo, TodoFormData, TodoPriority } from "@/types/todo";

/**
 * 할 일 폼 검증 스키마입니다.
 */
const todoFormSchema = z.object({
  title: z.string().min(1, "제목을 입력해주세요.").max(200, "제목은 200자 이하여야 합니다."),
  description: z.string().max(1000, "설명은 1000자 이하여야 합니다.").optional(),
  created_date: z.string().optional(),
  due_date: z.string().optional(),
  due_time: z.string().optional(),
  priority: z.enum(["high", "medium", "low"]).optional(),
  category: z.array(z.string()).optional(),
});

const priorityLabels: Record<TodoPriority, string> = {
  high: "높음",
  medium: "보통",
  low: "낮음",
};

const categoryKeywordMap: Record<string, string> = {
  회의: "업무",
  보고서: "업무",
  프로젝트: "업무",
  업무: "업무",
  쇼핑: "개인",
  친구: "개인",
  가족: "개인",
  개인: "개인",
  운동: "학습",
  병원: "학습",
  건강: "학습",
  요가: "학습",
  공부: "학습",
  책: "학습",
  강의: "학습",
  학습: "학습",
};

const inferCategoriesFromText = (text: string) => {
  const selected = new Set<string>();
  const lowerText = text.toLowerCase();
  Object.entries(categoryKeywordMap).forEach(([keyword, category]) => {
    if (lowerText.includes(keyword)) {
      selected.add(category);
    }
  });
  return Array.from(selected);
};

/**
 * TodoForm 컴포넌트의 Props 타입입니다.
 */
interface TodoFormProps {
  /** 편집 모드일 때 사용할 기존 할 일 데이터 */
  initialData?: Todo;
  /** 폼 제출 핸들러 */
  onSubmit: (data: TodoFormData) => void | Promise<void>;
  /** 취소 핸들러 */
  onCancel?: () => void;
  /** 로딩 상태 */
  loading?: boolean;
  /** AI 모드 활성화 여부 */
  aiMode?: boolean;
  /** 추가 CSS 클래스 */
  className?: string;
}

/**
 * 할 일 추가/편집을 위한 폼 컴포넌트입니다.
 */
const TodoForm = ({
  initialData,
  onSubmit,
  onCancel,
  loading = false,
  aiMode = false,
  className,
}: TodoFormProps) => {
  // AI 생성 상태
  const [aiInput, setAiInput] = React.useState("");
  const [aiGenerating, setAiGenerating] = React.useState(false);
  const [aiSuggestedPriority, setAiSuggestedPriority] = React.useState<
    TodoPriority | null
  >(null);
  const [aiSuggestedCategories, setAiSuggestedCategories] = React.useState<
    string[]
  >([]);

  /**
   * React Hook Form 인스턴스를 생성합니다.
   */
  const form = useForm<TodoFormData>({
    resolver: zodResolver(todoFormSchema),
    defaultValues: {
      title: initialData?.title ?? "",
      description: initialData?.description ?? "",
      created_date: initialData?.created_date
        ? new Date(initialData.created_date).toISOString().split("T")[0]
        : new Date().toISOString().split("T")[0], // 새로 생성할 때는 오늘 날짜로 기본값
      due_date: initialData?.due_date
        ? new Date(initialData.due_date).toISOString().split("T")[0]
        : undefined,
      due_time: initialData?.due_time ?? undefined,
      priority: initialData?.priority ?? undefined,
      category: initialData?.category ?? [],
    },
  });

  React.useEffect(() => {
    form.reset({
      title: initialData?.title ?? "",
      description: initialData?.description ?? "",
      created_date: initialData?.created_date
        ? new Date(initialData.created_date).toISOString().split("T")[0]
        : new Date().toISOString().split("T")[0],
      due_date: initialData?.due_date
        ? new Date(initialData.due_date).toISOString().split("T")[0]
        : undefined,
      due_time: initialData?.due_time ?? undefined,
      priority: initialData?.priority ?? undefined,
      category: initialData?.category ?? [],
    });
  }, [initialData, form]);

  /**
   * AI를 사용하여 할 일을 생성합니다.
   */
  const handleAIGenerate = async () => {
    if (!aiInput.trim()) {
      toast.error("할 일을 입력해주세요.");
      return;
    }

    if (aiInput.length > 500) {
      toast.error("입력은 500자 이하여야 합니다.");
      return;
    }

    try {
      setAiGenerating(true);

      const response = await fetch("/api/generate-todo", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ text: aiInput }),
      });

      // 응답이 성공인지 먼저 확인
      if (!response.ok) {
        // 에러 응답일 때 JSON 파싱 시도
        let errorMessage = "할 일 생성에 실패했습니다.";
        try {
          const errorResult = await response.json();
          errorMessage = errorResult.error || errorMessage;
        } catch {
          // JSON 파싱 실패 시 기본 메시지 사용
          errorMessage = `할 일 생성에 실패했습니다. (${response.status})`;
        }
        throw new Error(errorMessage);
      }

      // 성공 응답일 때만 JSON 파싱
      const result = await response.json();

      // 생성된 데이터를 폼에 채우기
      const data = result.data;
      const descriptionValue = data.description || aiInput;
      const normalizedCategories = (data.category ?? []).filter((item: string) =>
        ["업무", "개인", "학습"].includes(item)
      );
      const fallbackCategories = inferCategoriesFromText(aiInput);
      const finalCategories =
        normalizedCategories.length > 0 ? normalizedCategories : fallbackCategories;
      
      form.setValue("title", data.title || "");
      // description은 항상 설정 (없으면 AI 입력값 또는 빈 문자열)
      form.setValue("description", descriptionValue || "");
      // due_date는 항상 설정 (없으면 undefined)
      form.setValue("due_date", data.due_date || undefined);
      // due_time은 항상 설정 (없으면 undefined)
      form.setValue("due_time", data.due_time || undefined);
      // priority는 항상 설정 (없으면 undefined)
      form.setValue("priority", data.priority || undefined);
      form.setValue("category", finalCategories);

      setAiSuggestedPriority(data.priority ?? null);
      setAiSuggestedCategories(finalCategories);

      // AI 입력 필드 초기화
      setAiInput("");

      toast.success("할 일이 생성되었습니다. 확인 후 저장해주세요.");
    } catch (error) {
      if (process.env.NODE_ENV === "development") {
        console.error("AI 할 일 생성 실패:", error);
      }

      const errorMessage =
        error instanceof Error
          ? error.message
          : "할 일을 생성하는 중 오류가 발생했습니다. 다시 시도해주세요.";
      toast.error(errorMessage);
    } finally {
      setAiGenerating(false);
    }
  };

  /**
   * 폼 제출 핸들러입니다.
   */
  const handleSubmit = async (data: TodoFormData) => {
    try {
      await onSubmit(data);
      if (!initialData) {
        // 새로 생성하는 경우 폼 초기화
        form.reset();
        setAiSuggestedPriority(null);
        setAiSuggestedCategories([]);
      }
    } catch (error) {
      if (process.env.NODE_ENV === "development") {
        console.error("할 일 저장 실패:", error);
      }
      // 에러는 react-hook-form이 자동으로 처리합니다
    }
  };

  // 편집 모드가 아니고 AI 모드가 활성화된 경우에만 AI 생성 기능 표시
  const showAIGenerate = !initialData && aiMode;

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(handleSubmit)}
        className={cn("space-y-6", className)}
      >
        {/* AI 기반 할 일 생성 */}
        {showAIGenerate && (
          <>
            <div className="space-y-2">
              <label className="text-sm font-medium">
                AI로 할 일 생성하기
              </label>
              <div className="flex gap-2">
                <Input
                  placeholder="예: 내일 오후 3시까지 중요한 팀 회의 준비하기"
                  value={aiInput}
                  onChange={(e) => setAiInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleAIGenerate();
                    }
                  }}
                  disabled={aiGenerating || loading}
                  className="flex-1"
                />
                <Button
                  type="button"
                  onClick={handleAIGenerate}
                  disabled={aiGenerating || loading || !aiInput.trim()}
                  variant="outline"
                >
                  {aiGenerating ? (
                    <>
                      <Loader2 className="size-4 mr-2 animate-spin" />
                      생성 중...
                    </>
                  ) : (
                    <>
                      <Sparkles className="size-4 mr-2" />
                      생성
                    </>
                  )}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                자연어로 할 일을 입력하면 자동으로 구조화된 데이터로 변환됩니다.
                Enter 키를 누르면 생성됩니다.
              </p>
            </div>
            <Separator />
          </>
        )}

        <FormField
          control={form.control}
          name="title"
          render={({ field }) => (
            <FormItem>
              <FormLabel>제목 *</FormLabel>
              <FormControl>
                <Input
                  placeholder="할 일 제목을 입력하세요"
                  {...field}
                  disabled={loading}
                />
              </FormControl>
              <FormDescription>
                할 일의 제목을 입력해주세요. (최대 200자)
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="description"
          render={({ field }) => (
            <FormItem>
              <FormLabel>설명</FormLabel>
              <FormControl>
                <Textarea
                  placeholder="할 일에 대한 상세 설명을 입력하세요 (선택사항)"
                  className="min-h-24"
                  {...field}
                  disabled={loading}
                />
              </FormControl>
              <FormDescription>
                할 일에 대한 추가 설명을 입력할 수 있습니다. (최대 1000자)
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="created_date"
            render={({ field }) => (
              <FormItem>
                <FormLabel>생성일</FormLabel>
                <FormControl>
                  <Input
                    type="date"
                    {...field}
                    disabled={loading}
                  />
                </FormControl>
                <FormDescription>
                  할 일이 생성된 날짜를 선택하세요.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="due_date"
            render={({ field }) => (
              <FormItem>
                <FormLabel>마감일</FormLabel>
                <FormControl>
                  <Input
                    type="date"
                    {...field}
                    value={field.value || ""}
                    disabled={loading}
                  />
                </FormControl>
                <FormDescription>
                  할 일을 완료해야 하는 날짜를 선택하세요.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="due_time"
          render={({ field }) => (
            <FormItem>
              <FormLabel>마감 시간</FormLabel>
              <FormControl>
                <Input
                  type="time"
                  {...field}
                  value={field.value || ""}
                  disabled={loading}
                />
              </FormControl>
              <FormDescription>
                할 일을 완료해야 하는 시간을 선택하세요. (선택사항)
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FormField
            control={form.control}
            name="priority"
            render={({ field }) => (
              <FormItem>
                <FormLabel>우선순위</FormLabel>
                <FormControl>
                  <Select
                    onValueChange={(value) => field.onChange(value as TodoPriority)}
                    value={field.value ?? ""}
                    disabled={loading}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="우선순위 선택" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="high">높음</SelectItem>
                      <SelectItem value="medium">보통</SelectItem>
                      <SelectItem value="low">낮음</SelectItem>
                    </SelectContent>
                  </Select>
                </FormControl>
                <FormDescription>
                  {aiSuggestedPriority
                    ? `AI 추천: ${priorityLabels[aiSuggestedPriority]}`
                    : "할 일의 중요도를 선택하세요."}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="category"
            render={({ field }) => {
              const categoryValue = field.value ?? [];
              const suggestedText =
                aiSuggestedCategories.length > 0
                  ? `AI 추천: ${aiSuggestedCategories.join(", ")}`
                  : "해당 할 일이 속한 카테고리를 선택하세요. (복수 선택 가능)";
              const categoryOptions = ["업무", "개인", "학습"] as const;

              return (
                <FormItem>
                  <FormLabel className="flex items-center gap-2">
                    카테고리
                    {aiSuggestedCategories.length > 0 && (
                      <span className="text-2xs rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 font-semibold uppercase tracking-wide text-accent-foreground">
                        AI 추천
                      </span>
                    )}
                  </FormLabel>
                  <FormControl>
                    <ToggleGroup
                      type="multiple"
                      value={categoryValue}
                      onValueChange={(value) => field.onChange(value as string[])}
                      aria-label="카테고리 선택"
                      size="sm"
                      variant="outline"
                      spacing={0}
                    >
                      {categoryOptions.map((option) => {
                        const isRecommended =
                          aiSuggestedCategories.includes(option);
                        return (
                          <ToggleGroupItem
                            key={option}
                            value={option}
                            className={cn(
                              isRecommended &&
                                "bg-accent/10 text-accent-foreground",
                              "transition-colors"
                            )}
                          >
                            {option}
                          </ToggleGroupItem>
                        );
                      })}
                    </ToggleGroup>
                  </FormControl>
                  <FormDescription>{suggestedText}</FormDescription>
                  <FormMessage />
                </FormItem>
              );
            }}
          />
        </div>

        <div className="flex gap-3 justify-end">
          {onCancel && (
            <Button
              type="button"
              variant="outline"
              onClick={onCancel}
              disabled={loading}
            >
              취소
            </Button>
          )}
          <Button type="submit" disabled={loading}>
            {loading ? "저장 중..." : initialData ? "수정" : "추가"}
          </Button>
        </div>
      </form>
    </Form>
  );
};

export { TodoForm };

