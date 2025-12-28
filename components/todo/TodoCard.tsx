"use client";

import * as React from "react";
import { format } from "date-fns";
import { Calendar, Tag, Pencil, Trash2, Clock } from "lucide-react";

import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import type { Todo } from "@/types/todo";

/**
 * TodoCard 컴포넌트의 Props 타입입니다.
 */
interface TodoCardProps {
  /** 표시할 할 일 데이터 */
  todo: Todo;
  /** 완료 상태 변경 핸들러 */
  onToggleComplete?: (id: string, completed: boolean) => void;
  /** 편집 핸들러 */
  onEdit?: (todo: Todo) => void;
  /** 삭제 핸들러 */
  onDelete?: (id: string) => void;
  /** 추가 CSS 클래스 */
  className?: string;
}

/**
 * 개별 할 일을 표시하는 카드 컴포넌트입니다.
 */
const TodoCard = ({
  todo,
  onToggleComplete,
  onEdit,
  onDelete,
  className,
}: TodoCardProps) => {
  /**
   * 우선순위에 따른 배지 색상을 반환합니다.
   */
  const getPriorityVariant = (priority?: string | null) => {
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

  /**
   * 우선순위 한글 레이블을 반환합니다.
   */
  const getPriorityLabel = (priority?: string | null) => {
    switch (priority) {
      case "high":
        return "높음";
      case "medium":
        return "보통";
      case "low":
        return "낮음";
      default:
        return "없음";
    }
  };

  /**
   * 완료 상태 변경 핸들러입니다.
   */
  const handleToggleComplete = (checked: boolean) => {
    onToggleComplete?.(todo.id, checked);
  };

  /**
   * 편집 버튼 클릭 핸들러입니다.
   */
  const handleEdit = () => {
    onEdit?.(todo);
  };

  /**
   * 삭제 버튼 클릭 핸들러입니다.
   */
  /**
   * 삭제 버튼 클릭 핸들러입니다.
   * (확인창은 app/page.tsx의 handleDeleteTodo에서 처리)
   */
  const handleDelete = () => {
    onDelete?.(todo.id);
  };

  /**
   * 날짜를 포맷팅합니다.
   */
  const formatDate = (date?: string | null) => {
    if (!date) return null;
    try {
      return format(new Date(date), "yyyy년 M월 d일");
    } catch {
      return null;
    }
  };

  const formattedCreatedDate = formatDate(todo.created_date);
  const formattedDueDate = formatDate(todo.due_date);
  const formattedDueTime = todo.due_time || null;

  return (
    <Card
      className={cn(
        "transition-all hover:shadow-md",
        todo.completed && "opacity-60",
        className
      )}
    >
      <CardHeader>
        <div className="flex items-start gap-3">
          <Checkbox
            checked={todo.completed}
            onCheckedChange={handleToggleComplete}
            className="mt-1"
            aria-label={todo.completed ? "완료 취소" : "완료"}
          />
          <div className="flex-1 space-y-2">
            <CardTitle
              className={cn(
                "text-lg font-semibold",
                todo.completed && "line-through text-muted-foreground"
              )}
            >
              {todo.title}
            </CardTitle>
            {todo.description && (
              <p className="text-sm text-muted-foreground line-clamp-2">
                {todo.description}
              </p>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-center gap-2 mb-4">
          {formattedCreatedDate && (
            <Badge variant="outline" className="gap-1">
              <Clock className="size-3" />
              생성일: {formattedCreatedDate}
            </Badge>
          )}
          {formattedDueDate && (
            <Badge variant="outline" className="gap-1">
              <Calendar className="size-3" />
              마감일: {formattedDueDate}
              {formattedDueTime && ` ${formattedDueTime}`}
            </Badge>
          )}
          {todo.priority && (
            <Badge variant={getPriorityVariant(todo.priority)}>
              {getPriorityLabel(todo.priority)}
            </Badge>
          )}
          {todo.category && todo.category.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {todo.category.map((cat, index) => (
                <Badge key={index} variant="outline" className="gap-1">
                  <Tag className="size-3" />
                  {cat}
                </Badge>
              ))}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2">
          {onEdit && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleEdit}
              className="w-20"
            >
              <Pencil className="size-4 mr-2" />
              편집
            </Button>
          )}
          {onDelete && (
            <Button
              variant="destructive"
              size="sm"
              onClick={handleDelete}
              className="w-20"
            >
              <Trash2 className="size-4 mr-2" />
              삭제
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export { TodoCard };

