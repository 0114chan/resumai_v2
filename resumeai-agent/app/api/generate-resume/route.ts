// app/api/generate-resume/route.ts
// 기능 ①: 채용공고 맞춤형 이력서 완전 자동 재생성 에이전트

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import Anthropic from '@anthropic-ai/sdk'

const client = new Anthropic()

const GENERATE_PROMPT = (resume: string, jobPosting: string, company: string, jobTitle: string) => `
당신은 10년 경력의 헤드헌터이자 채용 전문가 AI입니다.
아래 원본 이력서와 채용공고를 분석하여, 해당 공고에 최적화된 이력서를 완전히 새로 재구성하세요.

[원본 이력서]
${resume}

[채용공고 — ${company} / ${jobTitle}]
${jobPosting}

## 재구성 원칙
1. 원본 이력서의 사실(경력, 학력, 기술)은 절대 변조하지 않는다
2. 강조점, 서술 방식, 순서를 공고에 맞게 최적화한다
3. 공고 키워드를 자연스럽게 녹여 ATS(지원자 추적 시스템)에 최적화한다
4. 수치와 성과를 최대한 구체화한다 (가능한 경우)
5. 불필요한 내용은 축약하고, 공고 관련 경험은 확장한다

반드시 아래 JSON 형식으로만 응답하세요. 마크다운 없이 순수 JSON:
{
  "generatedResume": "완성된 이력서 전문 (줄바꿈 포함 텍스트)",
  "changes": [
    {
      "section": "변경된 섹션명",
      "type": "reordered | enhanced | added | removed | reworded",
      "description": "변경 내용 설명 (1~2문장)"
    }
  ],
  "optimizationScore": 0~100 사이 정수,
  "atsKeywords": ["공고에서 삽입된 ATS 키워드 목록"],
  "summary": "최적화 요약 (2~3문장)"
}
`

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 })
    }

    const { resume, jobPosting, jobCompany, jobTitle, resumeVersionId } = await req.json()
    if (!resume || !jobPosting) {
      return NextResponse.json({ error: '이력서와 채용공고를 모두 입력해주세요.' }, { status: 400 })
    }

    const message = await client.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 8192,
      messages: [{
        role: 'user',
        content: GENERATE_PROMPT(resume, jobPosting, jobCompany || '회사', jobTitle || '직무'),
      }],
    })

    const raw = message.content
      .filter((b) => b.type === 'text')
      .map((b) => (b as { type: 'text'; text: string }).text)
      .join('')

    const clean = raw.replace(/```json|```/g, '').trim()
    const result = JSON.parse(clean)

    // 생성된 이력서를 새 버전으로 자동 저장
    const label = `[자동생성] ${jobCompany || '공고'} ${jobTitle || ''} 맞춤 v${Date.now().toString().slice(-4)}`
    const { data: newVersion, error: dbError } = await supabase
      .from('resume_versions')
      .insert({
        user_id: user.id,
        label,
        content: result.generatedResume,
        score: result.optimizationScore,
        job_company: jobCompany || null,
        job_title: jobTitle || null,
      })
      .select()
      .single()

    if (dbError) console.error('버전 저장 오류:', dbError)

    // 생성 기록 저장
    await supabase.from('agent_logs').insert({
      user_id: user.id,
      agent_type: 'generate_resume',
      input_summary: `${jobCompany} / ${jobTitle}`,
      output_summary: result.summary,
      score: result.optimizationScore,
      resume_ver_id: newVersion?.id || null,
      source_ver_id: resumeVersionId || null,
    })

    return NextResponse.json({ result, newVersionId: newVersion?.id, newVersionLabel: label })
  } catch (err) {
    console.error('Generate error:', err)
    return NextResponse.json({ error: '이력서 생성 중 오류가 발생했습니다.' }, { status: 500 })
  }
}
