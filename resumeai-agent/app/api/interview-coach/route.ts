// app/api/interview-coach/route.ts
// 기능 ③: 면접 질문 예측 + 반복 답변 코칭 에이전트

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import Anthropic from '@anthropic-ai/sdk'

const client = new Anthropic()

// 면접 질문 생성 프롬프트
const GENERATE_QUESTIONS_PROMPT = (resume: string, jobPosting: string, company: string, jobTitle: string) => `
당신은 10년 경력의 면접관 AI입니다.
이력서와 채용공고를 분석하여 실제 면접에서 나올 가능성이 높은 질문을 생성하세요.
JSON만 반환하세요.

[이력서]
${resume}

[채용공고 — ${company} / ${jobTitle}]
${jobPosting}

{
  "questions": [
    {
      "id": "q1",
      "category": "personality | technical | experience | situational | culture",
      "question": "면접 질문",
      "intent": "면접관이 이 질문으로 파악하려는 것 (1문장)",
      "difficulty": "easy | medium | hard",
      "tip": "답변 시 반드시 포함해야 할 요소 힌트"
    }
  ],
  "interviewStrategy": "이 회사/직무 면접에서의 전체 전략 2~3문장",
  "redFlags": ["이력서에서 면접관이 파고들 약점 포인트 2~3가지"]
}

규칙:
- questions는 10개 생성 (각 카테고리 골고루)
- 이력서의 실제 경험을 바탕으로 구체적 질문 생성
- 공고의 핵심 요구사항 관련 기술 질문 반드시 포함
- 한국어로 작성
`

// 답변 피드백 프롬프트
const FEEDBACK_PROMPT = (question: string, intent: string, answer: string, resume: string) => `
당신은 면접 코치 AI입니다.
아래 면접 질문에 대한 지원자의 답변을 평가하고 개선안을 제시하세요.
JSON만 반환하세요.

[면접 질문]
${question}

[면접관 의도]
${intent}

[지원자 답변]
${answer}

[지원자 이력서 요약]
${resume.slice(0, 800)}

{
  "score": 0~100 정수,
  "scoreLabel": "한 줄 평가 (예: 구체성 부족, 인상적인 답변)",
  "strengths": ["잘한 점 2~3가지"],
  "improvements": ["개선할 점 2~3가지"],
  "starAnalysis": {
    "situation": "답변에서 상황(Situation) 부분 — 없으면 null",
    "task": "답변에서 과제(Task) 부분 — 없으면 null",
    "action": "답변에서 행동(Action) 부분 — 없으면 null",
    "result": "답변에서 결과(Result) 부분 — 없으면 null",
    "missing": ["누락된 STAR 요소"]
  },
  "improvedAnswer": "AI가 제안하는 개선된 모범 답변 전문",
  "keyPhrases": ["면접관에게 어필할 핵심 문구 2~3가지"]
}
`

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 })
    }

    const { mode, resume, jobPosting, jobCompany, jobTitle, resumeVersionId,
            question, questionIntent, answer, sessionId } = await req.json()

    // mode: 'generate' | 'feedback'
    if (mode === 'generate') {
      if (!resume || !jobPosting) {
        return NextResponse.json({ error: '이력서와 채용공고를 입력해주세요.' }, { status: 400 })
      }

      const msg = await client.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 4096,
        messages: [{
          role: 'user',
          content: GENERATE_QUESTIONS_PROMPT(resume, jobPosting, jobCompany || '회사', jobTitle || '직무'),
        }],
      })

      const raw = msg.content
        .filter((b) => b.type === 'text')
        .map((b) => (b as { type: 'text'; text: string }).text)
        .join('')
      const result = JSON.parse(raw.replace(/```json|```/g, '').trim())

      // 면접 세션 생성
      const { data: session } = await supabase
        .from('interview_sessions')
        .insert({
          user_id: user.id,
          resume_ver_id: resumeVersionId || null,
          job_company: jobCompany || null,
          job_title: jobTitle || null,
          questions: result.questions,
          strategy: result.interviewStrategy,
          red_flags: result.redFlags,
        })
        .select()
        .single()

      await supabase.from('agent_logs').insert({
        user_id: user.id,
        agent_type: 'interview_generate',
        input_summary: `${jobCompany} / ${jobTitle}`,
        output_summary: `${result.questions?.length}개 질문 생성`,
        resume_ver_id: resumeVersionId || null,
      })

      return NextResponse.json({ result, sessionId: session?.id })

    } else if (mode === 'feedback') {
      if (!question || !answer || !resume) {
        return NextResponse.json({ error: '질문, 답변, 이력서가 필요합니다.' }, { status: 400 })
      }

      const msg = await client.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 2048,
        messages: [{
          role: 'user',
          content: FEEDBACK_PROMPT(question, questionIntent || '', answer, resume),
        }],
      })

      const raw = msg.content
        .filter((b) => b.type === 'text')
        .map((b) => (b as { type: 'text'; text: string }).text)
        .join('')
      const feedback = JSON.parse(raw.replace(/```json|```/g, '').trim())

      // 답변 기록 저장
      if (sessionId) {
        await supabase.from('interview_answers').insert({
          session_id: sessionId,
          user_id: user.id,
          question,
          user_answer: answer,
          feedback_json: feedback,
          score: feedback.score,
        })
      }

      return NextResponse.json({ feedback })

    } else {
      return NextResponse.json({ error: '유효하지 않은 mode입니다.' }, { status: 400 })
    }
  } catch (err) {
    console.error('Interview coach error:', err)
    return NextResponse.json({ error: '면접 코치 처리 중 오류가 발생했습니다.' }, { status: 500 })
  }
}
