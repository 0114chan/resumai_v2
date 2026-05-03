-- ============================================
-- ResumeAI Agent Upgrade — 추가 마이그레이션
-- 파일: supabase/migrations/002_agent_features.sql
-- Supabase Dashboard → SQL Editor에서 실행
-- ============================================

-- ① 에이전트 실행 로그 테이블 (모든 에이전트 공통)
create table if not exists public.agent_logs (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  agent_type      text not null,           -- 'generate_resume' | 'multi_compare' | 'interview_generate' | ...
  input_summary   text,
  output_summary  text,
  score           integer,
  resume_ver_id   uuid references public.resume_versions(id) on delete set null,
  source_ver_id   uuid references public.resume_versions(id) on delete set null,
  created_at      timestamptz not null default now()
);

-- ② 멀티 공고 비교 결과 테이블
create table if not exists public.multi_comparisons (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  resume_ver_id   uuid references public.resume_versions(id) on delete set null,
  jobs_input      jsonb not null,           -- [{ company, title, posting }]
  result_json     jsonb not null,           -- { individualAnalyses, comparison }
  job_count       integer not null,
  top_company     text,
  top_title       text,
  created_at      timestamptz not null default now()
);

-- ③ 면접 세션 테이블
create table if not exists public.interview_sessions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  resume_ver_id   uuid references public.resume_versions(id) on delete set null,
  job_company     text,
  job_title       text,
  questions       jsonb not null,           -- [{ id, category, question, intent, difficulty, tip }]
  strategy        text,
  red_flags       jsonb,                    -- string[]
  created_at      timestamptz not null default now()
);

-- ④ 면접 답변 & 피드백 테이블
create table if not exists public.interview_answers (
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid not null references public.interview_sessions(id) on delete cascade,
  user_id         uuid not null references auth.users(id) on delete cascade,
  question        text not null,
  user_answer     text not null,
  feedback_json   jsonb not null,           -- { score, strengths, improvements, starAnalysis, improvedAnswer, ... }
  score           integer,
  created_at      timestamptz not null default now()
);

-- ============================================
-- RLS 설정 (사용자는 자기 데이터만 접근)
-- ============================================
alter table public.agent_logs           enable row level security;
alter table public.multi_comparisons    enable row level security;
alter table public.interview_sessions   enable row level security;
alter table public.interview_answers    enable row level security;

create policy "own_agent_logs"          on public.agent_logs
  for all using (auth.uid() = user_id);

create policy "own_multi_comparisons"   on public.multi_comparisons
  for all using (auth.uid() = user_id);

create policy "own_interview_sessions"  on public.interview_sessions
  for all using (auth.uid() = user_id);

create policy "own_interview_answers"   on public.interview_answers
  for all using (auth.uid() = user_id);

-- ============================================
-- 인덱스 (조회 성능)
-- ============================================
create index if not exists idx_agent_logs_user        on public.agent_logs(user_id, created_at desc);
create index if not exists idx_multi_comp_user        on public.multi_comparisons(user_id, created_at desc);
create index if not exists idx_interview_sess_user    on public.interview_sessions(user_id, created_at desc);
create index if not exists idx_interview_ans_session  on public.interview_answers(session_id, created_at asc);

-- ============================================
-- resume_versions 테이블에 generated_by 컬럼 추가
-- (자동 생성 이력서인지 수동인지 구분)
-- ============================================
alter table public.resume_versions
  add column if not exists generated_by text default 'manual';
  -- 값: 'manual' | 'ai_generate' | 'ai_apply'

comment on column public.resume_versions.generated_by is
  'manual: 직접 입력, ai_generate: 자동 생성, ai_apply: AI 제안 적용';
