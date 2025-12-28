# PRD – AI 기반 할 일 관리 서비스

## 1. 개요
본 제품은 개인 및 업무 생산성 향상을 위한 AI 기반 할 일(To-do) 관리 웹 애플리케이션이다.  
사용자는 기본 CRUD 기능과 함께 AI를 활용한 할 일 자동 생성 및 요약/분석 기능을 사용할 수 있다.

---

## 2. 목표
- 직관적인 할 일 관리 UX 제공
- 자연어 입력 기반 할 일 생성으로 입력 부담 최소화
- AI 요약을 통한 일/주간 업무 인사이트 제공

---

## 3. 주요 기능

### 3.1 인증
- 이메일/비밀번호 회원가입 및 로그인
- Supabase Auth 사용
- 로그인 사용자만 데이터 접근 가능

### 3.2 할 일 관리 (CRUD)
- 생성, 조회, 수정, 삭제
- 필드
  - id (uuid)
  - user_id (uuid)
  - title (string, required)
  - description (text)
  - created_date (timestamp)
  - due_date (timestamp)
  - priority (enum: high | medium | low)
  - category (string[])
  - completed (boolean)

### 3.3 검색 / 필터 / 정렬
- 검색: title, description 대상
- 필터
  - priority
  - category
  - 상태: 진행 중 / 완료 / 지연
- 정렬
  - 우선순위순
  - 마감일순
  - 생성일순

### 3.4 AI 할 일 생성
- 자연어 입력 → 구조화된 Todo 객체 변환
- Google Gemini API 사용
- 프론트에서 JSON schema validation 후 저장

### 3.5 AI 요약 및 분석
- 일일 요약
  - 오늘 완료/미완료 항목
- 주간 요약
  - 완료율
  - 주요 카테고리별 분포
- 버튼 클릭 시 서버 액션으로 AI 호출

---

## 4. 화면 구성

### 4.1 로그인 / 회원가입
- 이메일, 비밀번호 입력
- 오류 및 상태 메시지 표시

### 4.2 메인 할 일 화면
- 할 일 목록
- 할 일 추가/수정 모달
- 검색, 필터, 정렬 UI
- AI 할 일 생성 입력창
- AI 요약/분석 버튼

### 4.3 통계/분석 (확장)
- 주간 완료율
- 카테고리별 할 일 분포
- 차트 기반 시각화

---

## 5. 기술 스택
- Frontend: Next.js (App Router), Tailwind CSS, shadcn/ui
- Backend/BaaS: Supabase (Auth, DB, RLS)
- AI: Google Gemini API
- State/Data Fetching: Server Actions, React Query(Optional)

---

## 6. 데이터 구조 (Supabase)

### 6.1 users
- Supabase Auth 기본 테이블 사용

### 6.2 todos
```sql
create table todos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users not null,
  title text not null,
  description text,
  created_date timestamptz default now(),
  due_date timestamptz,
  priority text,
  category text[],
  completed boolean default false
);
```

### 6.3 보안
- Row Level Security 활성화
- user_id = auth.uid() 조건으로 접근 제어

---

## 7. 비기능 요구사항
- 반응형 UI
- 평균 페이지 로딩 < 2초
- AI 응답 실패 시 graceful fallback 제공
