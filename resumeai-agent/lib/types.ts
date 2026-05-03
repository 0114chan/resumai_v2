// lib/types.ts — 에이전트 기능 타입 추가

export interface ResumeVersion {
  id: string
  user_id: string
  label: string
  content: string
  score: number | null
  job_company: string | null
  job_title: string | null
  generated_by: 'manual' | 'ai_generate' | 'ai_apply'
  created_at: string
}

export interface Analysis {
  id: string
  user_id: string
  resume_ver_id: string | null
  job_company: string | null
  job_title: string | null
  job_posting: string
  score: number
  result_json: AnalysisResult
  created_at: string
}

export interface AnalysisResult {
  score: number
  scoreTitle: string
  scoreSub: string
  matchKeywords: string[]
  missKeywords: string[]
  items: AnalysisItem[]
  roadmap: RoadmapItem[]
}

export interface AnalysisItem {
  type: 'strength' | 'weak' | 'add' | 'portfolio' | 'keyword'
  title: string
  desc: string
  before: string
  after: string
}

export interface RoadmapItem {
  step: number
  title: string
  desc: string
  duration: string
  priority: 'urgent' | 'normal'
}

// ─── 기능 ① 자동 이력서 생성 ───────────────────────────
export interface GenerateResumeResult {
  generatedResume: string
  changes: ResumeChange[]
  optimizationScore: number
  atsKeywords: string[]
  summary: string
}

export interface ResumeChange {
  section: string
  type: 'reordered' | 'enhanced' | 'added' | 'removed' | 'reworded'
  description: string
}

// ─── 기능 ② 멀티 공고 비교 ─────────────────────────────
export interface JobInput {
  company: string
  title: string
  posting: string
}

export interface SingleJobAnalysis {
  company: string
  title: string
  fitScore: number
  strengthPoints: string[]
  gapPoints: string[]
  difficulty: 'easy' | 'medium' | 'hard'
  difficultyReason: string
  recommendedFocus: string
  quickWins: string[]
}

export interface ComparisonResult {
  ranking: RankingItem[]
  topRecommendation: { company: string; title: string; strategicReason: string }
  portfolioStrategy: string
  timelineAdvice: string
  commonKeywords: string[]
  overallAdvice: string
}

export interface RankingItem {
  rank: number
  company: string
  title: string
  fitScore: number
  reason: string
}

export interface MultiCompareResult {
  individualAnalyses: SingleJobAnalysis[]
  comparison: ComparisonResult
}

// ─── 기능 ③ 면접 코치 ──────────────────────────────────
export interface InterviewQuestion {
  id: string
  category: 'personality' | 'technical' | 'experience' | 'situational' | 'culture'
  question: string
  intent: string
  difficulty: 'easy' | 'medium' | 'hard'
  tip: string
}

export interface InterviewGenerateResult {
  questions: InterviewQuestion[]
  interviewStrategy: string
  redFlags: string[]
}

export interface StarAnalysis {
  situation: string | null
  task: string | null
  action: string | null
  result: string | null
  missing: string[]
}

export interface InterviewFeedback {
  score: number
  scoreLabel: string
  strengths: string[]
  improvements: string[]
  starAnalysis: StarAnalysis
  improvedAnswer: string
  keyPhrases: string[]
}

export interface InterviewSession {
  id: string
  user_id: string
  resume_ver_id: string | null
  job_company: string | null
  job_title: string | null
  questions: InterviewQuestion[]
  strategy: string
  red_flags: string[]
  created_at: string
}

export interface InterviewAnswer {
  id: string
  session_id: string
  question: string
  user_answer: string
  feedback_json: InterviewFeedback
  score: number | null
  created_at: string
}
