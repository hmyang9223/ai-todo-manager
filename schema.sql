-- ============================================
-- Supabase 스키마 및 RLS 정책 설정
-- AI 할 일 관리 서비스
-- ============================================

-- ============================================
-- 1. 사용자 프로필 테이블 (public.users)
-- ============================================

-- auth.users(id)와 1:1로 연결되는 사용자 프로필 테이블 생성
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  name TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- updated_at 자동 업데이트를 위한 트리거 함수
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- users 테이블의 updated_at 트리거 생성
CREATE TRIGGER update_users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- 새 사용자 가입 시 자동으로 프로필 생성하는 함수
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.users (id, email, name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', NEW.email)
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- auth.users에 새 사용자 생성 시 트리거
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- users 테이블에 RLS 활성화
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

-- users 테이블 RLS 정책: 사용자는 자신의 프로필만 조회 가능
CREATE POLICY "Users can view own profile"
  ON public.users
  FOR SELECT
  USING (auth.uid() = id);

-- users 테이블 RLS 정책: 사용자는 자신의 프로필만 수정 가능
CREATE POLICY "Users can update own profile"
  ON public.users
  FOR UPDATE
  USING (auth.uid() = id);

-- users 테이블 인덱스
CREATE INDEX IF NOT EXISTS idx_users_email ON public.users(email);

-- ============================================
-- 2. 할 일 관리 테이블 (public.todos)
-- ============================================

-- 할 일 관리 테이블 생성
CREATE TABLE IF NOT EXISTS public.todos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  created_date TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  due_date TIMESTAMPTZ,
  priority TEXT CHECK (priority IN ('high', 'medium', 'low')),
  category TEXT[],
  completed BOOLEAN DEFAULT FALSE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- todos 테이블의 updated_at 트리거 생성
CREATE TRIGGER update_todos_updated_at
  BEFORE UPDATE ON public.todos
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- todos 테이블에 RLS 활성화
ALTER TABLE public.todos ENABLE ROW LEVEL SECURITY;

-- todos 테이블 RLS 정책: 사용자는 자신의 할 일만 조회 가능
CREATE POLICY "Users can view own todos"
  ON public.todos
  FOR SELECT
  USING (auth.uid() = user_id);

-- todos 테이블 RLS 정책: 사용자는 자신의 할 일만 생성 가능
CREATE POLICY "Users can insert own todos"
  ON public.todos
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- todos 테이블 RLS 정책: 사용자는 자신의 할 일만 수정 가능
CREATE POLICY "Users can update own todos"
  ON public.todos
  FOR UPDATE
  USING (auth.uid() = user_id);

-- todos 테이블 RLS 정책: 사용자는 자신의 할 일만 삭제 가능
CREATE POLICY "Users can delete own todos"
  ON public.todos
  FOR DELETE
  USING (auth.uid() = user_id);

-- todos 테이블 인덱스
CREATE INDEX IF NOT EXISTS idx_todos_user_id ON public.todos(user_id);
CREATE INDEX IF NOT EXISTS idx_todos_created_date ON public.todos(created_date DESC);
CREATE INDEX IF NOT EXISTS idx_todos_due_date ON public.todos(due_date);
CREATE INDEX IF NOT EXISTS idx_todos_completed ON public.todos(completed);
CREATE INDEX IF NOT EXISTS idx_todos_priority ON public.todos(priority);
CREATE INDEX IF NOT EXISTS idx_todos_user_completed ON public.todos(user_id, completed);

-- ============================================
-- 3. 추가 유틸리티 함수 (선택사항)
-- ============================================

-- 사용자 프로필 조회를 위한 뷰 (users와 auth.users 조인)
CREATE OR REPLACE VIEW public.user_profiles AS
SELECT 
  u.id,
  u.email,
  u.name,
  u.created_at,
  u.updated_at,
  COUNT(DISTINCT t.id) FILTER (WHERE t.completed = FALSE) AS incomplete_todos_count,
  COUNT(DISTINCT t.id) FILTER (WHERE t.completed = TRUE) AS completed_todos_count,
  COUNT(DISTINCT t.id) AS total_todos_count
FROM public.users u
LEFT JOIN public.todos t ON u.id = t.user_id
GROUP BY u.id, u.email, u.name, u.created_at, u.updated_at;

-- user_profiles 뷰에 RLS 활성화
ALTER VIEW public.user_profiles SET (security_invoker = true);

-- ============================================
-- 완료 메시지
-- ============================================
DO $$
BEGIN
  RAISE NOTICE 'Schema 생성이 완료되었습니다!';
  RAISE NOTICE '- public.users 테이블 생성 완료';
  RAISE NOTICE '- public.todos 테이블 생성 완료';
  RAISE NOTICE '- RLS 정책 설정 완료';
END $$;

