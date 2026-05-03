# ResumeAI — 에이전트 업그레이드 가이드

## 추가된 기능 (v2)

| 기능 | 설명 | API 경로 |
|------|------|----------|
| ✨ 맞춤 이력서 자동 생성 | 공고 맞춤형 이력서 완전 재구성 + ATS 최적화 | `POST /api/generate-resume` |
| ⚖️ 멀티 공고 비교 분석 | 최대 5개 공고 병렬 분석 + 최적 공고 추천 | `POST /api/multi-compare` |
| 🎤 AI 면접 코치 | 예상 질문 생성 + STAR 기법 답변 피드백 | `POST /api/interview-coach` |

---

## 설치 방법

### 1. 새 파일 복사
아래 파일들을 기존 프로젝트에 복사/교체하세요:

```
app/
  api/
    generate-resume/route.ts   ← 신규
    multi-compare/route.ts     ← 신규
    interview-coach/route.ts   ← 신규
  dashboard/
    page.tsx                   ← 교체 (기존 기능 포함)
lib/
  types.ts                     ← 교체 (타입 추가)
supabase/
  migrations/
    002_agent_features.sql     ← 신규 (DB 마이그레이션)
```

### 2. Supabase 마이그레이션 실행

Supabase Dashboard → SQL Editor에서 실행:

```sql
-- supabase/migrations/002_agent_features.sql 내용 붙여넣기
```

추가되는 테이블:
- `agent_logs` — 모든 에이전트 실행 기록
- `multi_comparisons` — 멀티 공고 비교 결과
- `interview_sessions` — 면접 세션 (질문 목록)
- `interview_answers` — 면접 답변 & 피드백

resume_versions 테이블에 `generated_by` 컬럼도 추가됩니다.

### 3. 환경 변수 확인

기존 `.env.local`에 추가 설정 불필요.
기존 `ANTHROPIC_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`로 동작합니다.

---

## API 사용법

### ✨ 맞춤 이력서 자동 생성

```typescript
POST /api/generate-resume
{
  "resume": "원본 이력서 텍스트",
  "jobPosting": "채용공고 전문",
  "jobCompany": "회사명",
  "jobTitle": "직무명",
  "resumeVersionId": "현재 이력서 버전 ID (선택)"
}
```

응답:
```json
{
  "result": {
    "generatedResume": "재구성된 이력서 전문",
    "changes": [{ "section": "경력", "type": "enhanced", "description": "..." }],
    "optimizationScore": 88,
    "atsKeywords": ["React", "TypeScript", ...],
    "summary": "최적화 요약"
  },
  "newVersionId": "uuid",
  "newVersionLabel": "[자동생성] 네이버 프론트엔드 맞춤 v1234"
}
```

### ⚖️ 멀티 공고 비교

```typescript
POST /api/multi-compare
{
  "resume": "이력서 텍스트",
  "jobs": [
    { "company": "카카오", "title": "백엔드", "posting": "공고 내용..." },
    { "company": "네이버", "title": "백엔드", "posting": "공고 내용..." }
  ],
  "resumeVersionId": "uuid (선택)"
}
```

### 🎤 면접 코치

```typescript
// 질문 생성
POST /api/interview-coach
{ "mode": "generate", "resume": "...", "jobPosting": "...", "jobCompany": "...", "jobTitle": "..." }

// 답변 피드백
POST /api/interview-coach
{
  "mode": "feedback",
  "resume": "...",
  "question": "면접 질문",
  "questionIntent": "면접관 의도",
  "answer": "내 답변",
  "sessionId": "세션 ID"
}
```

---

## 에이전트 동작 원리

### 멀티 공고 비교 — 병렬 에이전트
```
공고 1 → Claude 분석 ─┐
공고 2 → Claude 분석 ─┼→ Promise.all → 종합 비교 → 최적 추천
공고 N → Claude 분석 ─┘
```
모든 공고를 `Promise.all`로 동시에 분석하므로 N개 공고도 1개 분석 시간과 동일합니다.

### 면접 코치 — 피드백 루프
```
이력서 + 공고 → 질문 생성 → 사용자 답변 입력 → STAR 분석 → 피드백 → (반복)
```
각 질문마다 독립적인 Claude 호출로 깊이 있는 피드백을 제공합니다.

---

## 주의사항

- Claude API 호출 비용: 멀티 비교 기능은 N개 공고 × 2회 호출 (개별 + 종합)
- 면접 코치의 질문 생성은 1회, 피드백은 질문당 1회 호출
- 자동 이력서 생성은 max_tokens 8192 사용 (긴 이력서 지원)
