// app/api/multi-compare/route.ts
// 기능 ②: 여러 채용공고를 병렬 분석 후 최적 공고 자동 추천 에이전트

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import Anthropic from '@anthropic-ai/sdk'

const client = new Anthropic()

// 개별 공고 분석 프롬프트
const SINGLE_JOB_PROMPT = (resume: string, job: { company: string; title: string; posting: string }) => `
당신은 채용 전문가 AI입니다. 이력서와 채용공고를 분석해 적합도를 평가하세요.
JSON만 반환하세요.

[이력서]
${resume}

[채용공고 — ${job.company} / ${job.title}]
${job.posting}

{
  "company": "${job.company}",
  "title": "${job.title}",
  "fitScore": 0~100 정수,
  "strengthPoints": ["이 공고에서 내 강점 3가지"],
  "gapPoints": ["이 공고에서 내 약점/부족점 3가지"],
  "difficulty": "easy | medium | hard",
  "difficultyReason": "난이도 판단 이유 1문장",
  "recommendedFocus": "이 공고 지원 시 이력서에서 가장 강조해야 할 포인트 1~2문장",
  "quickWins": ["2주 안에 보완 가능한 단기 개선점 2~3가지"]
}
`

// 종합 비교 및 추천 프롬프트
const FINAL_COMPARE_PROMPT = (resume: string, analyses: object[]) => `
당신은 커리어 전략 전문가 AI입니다.
아래 이력서 보유자가 여러 채용공고에 지원하려 합니다.
각 공고 분석 결과를 바탕으로 최종 전략을 제시하세요. JSON만 반환하세요.

[이력서 요약]
${resume.slice(0, 1000)}...

[각 공고 분석 결과]
${JSON.stringify(analyses, null, 2)}

{
  "ranking": [
    {
      "rank": 1,
      "company": "회사명",
      "title": "직무",
      "fitScore": 숫자,
      "reason": "이 순위인 이유 2문장"
    }
  ],
  "topRecommendation": {
    "company": "최우선 추천 회사",
    "title": "직무",
    "strategicReason": "전략적 추천 이유 3문장"
  },
  "portfolioStrategy": "여러 공고에 동시 지원 시 공통 보완 전략 2~3문장",
  "timelineAdvice": "지원 순서와 타이밍 조언 2문장",
  "commonKeywords": ["모든 공고에 공통으로 요구되는 핵심 키워드"],
  "overallAdvice": "전체 취업 전략 조언 3~4문장"
}
`

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 })
    }

    const { resume, jobs, resumeVersionId } = await req.json()
    // jobs: [{ company, title, posting }]

    if (!resume || !jobs || jobs.length < 2) {
      return NextResponse.json({ error: '이력서와 2개 이상의 공고가 필요합니다.' }, { status: 400 })
    }
    if (jobs.length > 5) {
      return NextResponse.json({ error: '최대 5개 공고까지 비교 가능합니다.' }, { status: 400 })
    }

    // 모든 공고를 병렬로 동시 분석 (에이전트 핵심!)
    const individualAnalyses = await Promise.all(
      jobs.map(async (job: { company: string; title: string; posting: string }) => {
        const msg = await client.messages.create({
          model: 'claude-sonnet-4-20250514',
          max_tokens: 2048,
          messages: [{ role: 'user', content: SINGLE_JOB_PROMPT(resume, job) }],
        })
        const raw = msg.content
          .filter((b) => b.type === 'text')
          .map((b) => (b as { type: 'text'; text: string }).text)
          .join('')
        return JSON.parse(raw.replace(/```json|```/g, '').trim())
      })
    )

    // 종합 비교 분석 (2차 에이전트 호출)
    const compareMsg = await client.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 2048,
      messages: [{ role: 'user', content: FINAL_COMPARE_PROMPT(resume, individualAnalyses) }],
    })
    const compareRaw = compareMsg.content
      .filter((b) => b.type === 'text')
      .map((b) => (b as { type: 'text'; text: string }).text)
      .join('')
    const comparison = JSON.parse(compareRaw.replace(/```json|```/g, '').trim())

    const result = { individualAnalyses, comparison }

    // DB 저장
    await supabase.from('multi_comparisons').insert({
      user_id: user.id,
      resume_ver_id: resumeVersionId || null,
      jobs_input: jobs,
      result_json: result,
      job_count: jobs.length,
      top_company: comparison.topRecommendation?.company || null,
      top_title: comparison.topRecommendation?.title || null,
    })

    await supabase.from('agent_logs').insert({
      user_id: user.id,
      agent_type: 'multi_compare',
      input_summary: `${jobs.length}개 공고 비교`,
      output_summary: `최추천: ${comparison.topRecommendation?.company}`,
      score: individualAnalyses[0]?.fitScore || null,
      resume_ver_id: resumeVersionId || null,
    })

    return NextResponse.json({ result })
  } catch (err) {
    console.error('Multi compare error:', err)
    return NextResponse.json({ error: '비교 분석 중 오류가 발생했습니다.' }, { status: 500 })
  }
}
