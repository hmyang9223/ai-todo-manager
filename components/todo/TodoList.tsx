"use client";

import * as React from "react";

import { cn } from "@/lib/utils";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyMedia,
} from "@/components/ui/empty";
import type { Todo } from "@/types/todo";
import { TodoCard } from "./TodoCard";

/**
 * TodoList 컴포넌트의 Props 타입입니다.
 */
interface TodoListProps {
  /** 표시할 할 일 목록 */
  todos: Todo[];
  /** 완료 상태 변경 핸들러 */
  onToggleComplete?: (id: string, completed: boolean) => void;
  /** 편집 핸들러 */
  onEdit?: (todo: Todo) => void;
  /** 삭제 핸들러 */
  onDelete?: (id: string) => void;
  /** 로딩 상태 */
  loading?: boolean;
  /** 추가 CSS 클래스 */
  className?: string;
}

/**
 * 할 일 목록을 표시하는 컴포넌트입니다.
 */
const TodoList = ({
  todos,
  onToggleComplete,
  onEdit,
  onDelete,
  loading = false,
  className,
}: TodoListProps) => {
  /**
   * 할 일이 없을 때 표시할 빈 상태 컴포넌트입니다.
   */
  if (!loading && todos.length === 0) {
    return (
      <Empty className={className}>
        <EmptyHeader>
          <EmptyMedia variant="icon">📝</EmptyMedia>
          <EmptyTitle>할 일이 없습니다</EmptyTitle>
          <EmptyDescription>
            새로운 할 일을 추가해보세요!
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-4 md:grid-cols-2",
        className
      )}
    >
      {todos.map((todo) => (
        <TodoCard
          key={todo.id}
          todo={todo}
          onToggleComplete={onToggleComplete}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ))}
    </div>
  );
};

export { TodoList };

