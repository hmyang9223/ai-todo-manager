/**
 * 할 일 우선순위 타입입니다.
 */
export type TodoPriority = 'high' | 'medium' | 'low';

/**
 * 할 일 데이터 타입입니다.
 */
export interface Todo {
  id: string;
  user_id: string;
  title: string;
  description?: string | null;
  created_date: string;
  due_date?: string | null;
  due_time?: string | null; // HH:mm 형식
  priority?: TodoPriority | null;
  category?: string[] | null;
  completed: boolean;
}

/**
 * 할 일 생성/수정을 위한 데이터 타입입니다.
 */
export interface TodoFormData {
  title: string;
  description?: string;
  created_date?: string;
  due_date?: string;
  due_time?: string; // HH:mm 형식
  priority?: TodoPriority;
  category?: string[];
}

