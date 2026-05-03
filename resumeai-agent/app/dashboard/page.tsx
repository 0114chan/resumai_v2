'use client'
// app/dashboard/page.tsx — 에이전트 3기능 통합 버전

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import ThemeToggle from '@/components/ThemeToggle'
import type {
  ResumeVersion, AnalysisResult, AnalysisItem,
  GenerateResumeResult, JobInput, MultiCompareResult,
  InterviewGenerateResult, InterviewQuestion, InterviewFeedback,
} from '@/lib/types'

type Tab = 'upload' | 'analyze' | 'generate' | 'compare' | 'interview' | 'editor' | 'history'

export default function DashboardPage() {
  const router = useRouter()
  const supabase = createClient()
  const [tab, setTab] = useState<Tab>('upload')
  const [user, setUser] = useState<{ email?: string } | null>(null)

  // 이력서 버전
  const [versions, setVersions] = useState<ResumeVersion[]>([])
  const [currentVerIdx, setCurrentVerIdx] = useState(0)

  // 업로드 탭
  const [resumeText, setResumeText] = useState('')
  const [pdfStatus, setPdfStatus] = useState('')
  const [uploadLoading, setUploadLoading] = useState(false)

  // 분석 탭 (기존)
  const [company, setCompany] = useState('')
  const [jobTitle, setJobTitle] = useState('')
  const [jobPosting, setJobPosting] = useState('')
  const [analyzing, setAnalyzing] = useState(false)
  const [result, setResult] = useState<AnalysisResult | null>(null)
  const [appliedItems, setAppliedItems] = useState<Set<number>>(new Set())

  // ① 자동 이력서 생성 탭
  const [genCompany, setGenCompany] = useState('')
  const [genJobTitle, setGenJobTitle] = useState('')
  const [genPosting, setGenPosting] = useState('')
  const [generating, setGenerating] = useState(false)
  const [genResult, setGenResult] = useState<GenerateResumeResult | null>(null)
  const [genNewVersionId, setGenNewVersionId] = useState<string | null>(null)

  // ② 멀티 공고 비교 탭
  const [compareJobs, setCompareJobs] = useState<JobInput[]>([
    { company: '', title: '', posting: '' },
    { company: '', title: '', posting: '' },
  ])
  const [comparing, setComparing] = useState(false)
  const [compareResult, setCompareResult] = useState<MultiCompareResult | null>(null)

  // ③ 면접 코치 탭
  const [ivCompany, setIvCompany] = useState('')
  const [ivJobTitle, setIvJobTitle] = useState('')
  const [ivPosting, setIvPosting] = useState('')
  const [ivGenerating, setIvGenerating] = useState(false)
  const [ivSession, setIvSession] = useState<InterviewGenerateResult | null>(null)
  const [ivSessionId, setIvSessionId] = useState<string | null>(null)
  const [ivCurrentQ, setIvCurrentQ] = useState(0)
  const [ivAnswer, setIvAnswer] = useState('')
  const [ivFeedbackLoading, setIvFeedbackLoading] = useState(false)
  const [ivFeedbacks, setIvFeedbacks] = useState<Record<string, InterviewFeedback>>({})

  // 편집기 탭
  const [editorContent, setEditorContent] = useState('')
  const [diffMode, setDiffMode] = useState(false)
  const [compareIdx, setCompareIdx] = useState(1)

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) { router.push('/login'); return }
      setUser(user)
    })
    loadVersions()
  }, [])

  const loadVersions = async () => {
    const res = await fetch('/api/resume-versions')
    if (res.ok) {
      const { versions } = await res.json()
      setVersions(versions ?? [])
      if (versions?.length) setEditorContent(versions[0].content)
    }
  }

  const handlePdf = async (file: File) => {
    setUploadLoading(true)
    setPdfStatus('PDF 읽는 중...')
    const fd = new FormData()
    fd.append('file', file)
    const res = await fetch('/api/upload-pdf', { method: 'POST', body: fd })
    const data = await res.json()
    if (res.ok) {
      setResumeText(data.text)
      setPdfStatus(`✓ ${data.filename} (${data.pages}페이지) 읽기 완료`)
    } else {
      setPdfStatus(`⚠ ${data.error}`)
    }
    setUploadLoading(false)
  }

  const saveResume = async () => {
    if (!resumeText.trim()) { alert('이력서 내용을 입력하거나 PDF를 업로드하세요.'); return }
    const res = await fetch('/api/resume-versions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: '최초 등록', content: resumeText }),
    })
    if (res.ok) { await loadVersions(); setTab('analyze') }
  }

  const runAnalysis = async () => {
    if (!jobPosting.trim()) { alert('채용공고를 입력해주세요.'); return }
    if (!versions.length) { alert('먼저 이력서를 등록해주세요.'); setTab('upload'); return }
    setAnalyzing(true); setResult(null); setAppliedItems(new Set())
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resume: versions[currentVerIdx].content, jobPosting, jobCompany: company, jobTitle, resumeVersionId: versions[currentVerIdx].id }),
    })
    setAnalyzing(false)
    if (res.ok) { const { result } = await res.json(); setResult(result) }
    else { const { error } = await res.json(); alert(error || '분석 실패') }
  }

  const applyItem = (item: AnalysisItem, idx: number) => {
    if (!item.after) return
    let content = versions[currentVerIdx].content
    if (item.before && content.includes(item.before)) content = content.replace(item.before, item.after)
    else content += `\n\n[AI 제안 — ${item.title}]\n${item.after}`
    const updated = [...versions]
    updated[currentVerIdx] = { ...updated[currentVerIdx], content }
    setVersions(updated); setEditorContent(content)
    setAppliedItems(prev => new Set(prev).add(idx))
  }

  const applyAll = async () => {
    if (!result) return
    let content = versions[currentVerIdx].content
    result.items.forEach((item, i) => {
      if (appliedItems.has(i) || !item.after) return
      if (item.before && content.includes(item.before)) content = content.replace(item.before, item.after)
      else content += `\n\n[AI 제안 — ${item.title}]\n${item.after}`
    })
    const label = `${company || '공고'} 최적화 v${versions.length + 1}`
    const res = await fetch('/api/resume-versions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label, content, score: result.score, jobCompany: company, jobTitle }),
    })
    if (res.ok) { await loadVersions(); setCurrentVerIdx(0); setEditorContent(content); setTab('editor') }
  }

  // ① 자동 이력서 생성
  const runGenerate = async () => {
    if (!genPosting.trim()) { alert('채용공고를 입력해주세요.'); return }
    if (!versions.length) { alert('먼저 이력서를 등록해주세요.'); setTab('upload'); return }
    setGenerating(true); setGenResult(null)
    const res = await fetch('/api/generate-resume', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        resume: versions[currentVerIdx].content,
        jobPosting: genPosting, jobCompany: genCompany, jobTitle: genJobTitle,
        resumeVersionId: versions[currentVerIdx].id,
      }),
    })
    setGenerating(false)
    if (res.ok) {
      const { result, newVersionId } = await res.json()
      setGenResult(result); setGenNewVersionId(newVersionId)
      await loadVersions()
    } else { const { error } = await res.json(); alert(error || '생성 실패') }
  }

  // ② 멀티 공고 비교
  const addCompareJob = () => {
    if (compareJobs.length >= 5) return
    setCompareJobs([...compareJobs, { company: '', title: '', posting: '' }])
  }
  const removeCompareJob = (idx: number) => {
    if (compareJobs.length <= 2) return
    setCompareJobs(compareJobs.filter((_, i) => i !== idx))
  }
  const updateCompareJob = (idx: number, field: keyof JobInput, value: string) => {
    const updated = [...compareJobs]
    updated[idx] = { ...updated[idx], [field]: value }
    setCompareJobs(updated)
  }
  const runCompare = async () => {
    const validJobs = compareJobs.filter(j => j.posting.trim())
    if (validJobs.length < 2) { alert('공고 내용이 있는 항목이 2개 이상 필요합니다.'); return }
    if (!versions.length) { alert('먼저 이력서를 등록해주세요.'); setTab('upload'); return }
    setComparing(true); setCompareResult(null)
    const res = await fetch('/api/multi-compare', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resume: versions[currentVerIdx].content, jobs: validJobs, resumeVersionId: versions[currentVerIdx].id }),
    })
    setComparing(false)
    if (res.ok) { const { result } = await res.json(); setCompareResult(result) }
    else { const { error } = await res.json(); alert(error || '비교 실패') }
  }

  // ③ 면접 코치
  const runIvGenerate = async () => {
    if (!ivPosting.trim()) { alert('채용공고를 입력해주세요.'); return }
    if (!versions.length) { alert('먼저 이력서를 등록해주세요.'); setTab('upload'); return }
    setIvGenerating(true); setIvSession(null); setIvFeedbacks({}); setIvCurrentQ(0)
    const res = await fetch('/api/interview-coach', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'generate', resume: versions[currentVerIdx].content,
        jobPosting: ivPosting, jobCompany: ivCompany, jobTitle: ivJobTitle,
        resumeVersionId: versions[currentVerIdx].id,
      }),
    })
    setIvGenerating(false)
    if (res.ok) { const { result, sessionId } = await res.json(); setIvSession(result); setIvSessionId(sessionId) }
    else { const { error } = await res.json(); alert(error || '질문 생성 실패') }
  }
  const submitAnswer = async (q: InterviewQuestion) => {
    if (!ivAnswer.trim()) { alert('답변을 입력해주세요.'); return }
    setIvFeedbackLoading(true)
    const res = await fetch('/api/interview-coach', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'feedback', resume: versions[currentVerIdx]?.content || '',
        question: q.question, questionIntent: q.intent, answer: ivAnswer,
        sessionId: ivSessionId,
      }),
    })
    setIvFeedbackLoading(false)
    if (res.ok) {
      const { feedback } = await res.json()
      setIvFeedbacks(prev => ({ ...prev, [q.id]: feedback }))
      setIvAnswer('')
    }
  }

  const saveEdit = async (asNewVersion = false) => {
    if (asNewVersion) {
      await fetch('/api/resume-versions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: `수동 편집 v${versions.length + 1}`, content: editorContent }),
      })
    } else {
      await fetch('/api/resume-versions', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: versions[currentVerIdx].id, content: editorContent }),
      })
    }
    await loadVersions()
    alert(asNewVersion ? '새 버전으로 저장되었습니다.' : '저장되었습니다.')
  }

  const logout = async () => { await supabase.auth.signOut(); router.push('/login') }

  const typeMap: Record<string, { label: string; color: string; bg: string }> = {
    strength: { label: '강점', color: 'var(--green)', bg: 'var(--green-bg)' },
    weak: { label: '보완', color: 'var(--red)', bg: 'var(--red-bg)' },
    add: { label: '추가', color: 'var(--accent2)', bg: 'var(--accent-bg)' },
    portfolio: { label: '포트폴리오', color: 'var(--teal)', bg: 'var(--teal-bg)' },
    keyword: { label: '키워드', color: 'var(--amber)', bg: 'var(--amber-bg)' },
  }

  const categoryMap: Record<string, { label: string; color: string }> = {
    personality: { label: '인성', color: 'var(--accent2)' },
    technical: { label: '기술', color: 'var(--teal)' },
    experience: { label: '경험', color: 'var(--green)' },
    situational: { label: '상황', color: 'var(--amber)' },
    culture: { label: '문화', color: 'var(--red)' },
  }

  const difficultyMap: Record<string, string> = { easy: '🟢', medium: '🟡', hard: '🔴' }

  const changeTypeMap: Record<string, { label: string; color: string }> = {
    reordered: { label: '순서 변경', color: 'var(--amber)' },
    enhanced: { label: '강화', color: 'var(--green)' },
    added: { label: '추가', color: 'var(--accent2)' },
    removed: { label: '제거', color: 'var(--red)' },
    reworded: { label: '표현 개선', color: 'var(--teal)' },
  }

  const navItems: { key: Tab; icon: string; label: string; badge?: string }[] = [
    { key: 'upload', icon: '📄', label: '이력서 업로드' },
    { key: 'analyze', icon: '🔍', label: '공고 분석' },
    { key: 'generate', icon: '✨', label: '맞춤 이력서 생성', badge: 'AI' },
    { key: 'compare', icon: '⚖️', label: '멀티 공고 비교', badge: 'AI' },
    { key: 'interview', icon: '🎤', label: '면접 코치', badge: 'AI' },
    { key: 'editor', icon: '✏️', label: '이력서 편집기' },
    { key: 'history', icon: '📋', label: '버전 기록' },
  ]

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '230px 1fr', gridTemplateRows: '56px 1fr', height: '100vh', background: 'var(--bg)' }}>

      {/* 상단바 */}
      <div style={{ gridColumn: '1/-1', display: 'flex', alignItems: 'center', gap: 14, padding: '0 24px', borderBottom: '1px solid var(--border)', background: 'var(--bg)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--accent)' }} />
          <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)', letterSpacing: '-0.02em' }}>ResumeAI</span>
        </div>
        <span style={{ fontSize: 11, padding: '3px 9px', borderRadius: 999, background: 'var(--accent-bg)', color: 'var(--accent2)', border: '1px solid rgba(124,110,240,.2)' }}>에이전트 v2</span>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}>
          {versions.length > 0 && <span style={{ fontSize: 12, color: 'var(--text3)' }}>v{versions.length} · {versions[0]?.label}</span>}
          <ThemeToggle />
          <button onClick={logout} className="btn btn-secondary btn-sm">로그아웃</button>
        </div>
      </div>

      {/* 사이드바 */}
      <div style={{ background: 'var(--bg2)', borderRight: '1px solid var(--border)', padding: '16px 12px', display: 'flex', flexDirection: 'column', gap: 3, overflowY: 'auto' }}>
        {navItems.map(n => (
          <div key={n.key} onClick={() => setTab(n.key)} style={{
            display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px',
            borderRadius: 6, cursor: 'pointer', fontSize: 13,
            color: tab === n.key ? 'var(--accent2)' : 'var(--text2)',
            background: tab === n.key ? 'var(--accent-bg)' : 'transparent',
            border: `1px solid ${tab === n.key ? 'rgba(124,110,240,.2)' : 'transparent'}`,
          }}>
            <span>{n.icon}</span>
            <span style={{ flex: 1 }}>{n.label}</span>
            {n.badge && <span style={{ fontSize: 9, fontWeight: 700, padding: '2px 6px', borderRadius: 999, background: 'var(--accent)', color: '#fff' }}>{n.badge}</span>}
          </div>
        ))}

        {versions.length > 0 && <>
          <div style={{ height: 1, background: 'var(--border)', margin: '8px 4px' }} />
          <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--text3)', letterSpacing: '.08em', textTransform: 'uppercase', padding: '4px 12px' }}>버전 기록</div>
          {versions.map((v, i) => (
            <div key={v.id} onClick={() => { setCurrentVerIdx(i); setEditorContent(v.content); setTab('editor') }} style={{
              display: 'flex', alignItems: 'center', gap: 8, padding: '7px 12px',
              borderRadius: 6, cursor: 'pointer', fontSize: 12,
              color: currentVerIdx === i ? 'var(--accent2)' : 'var(--text2)',
              background: currentVerIdx === i ? 'var(--accent-bg)' : 'transparent',
            }}>
              <div style={{ width: 7, height: 7, borderRadius: '50%', background: i === 0 ? 'var(--accent)' : 'var(--border2)', flexShrink: 0 }} />
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.label}</span>
              {v.score != null && <span style={{ fontSize: 10, color: v.score >= 70 ? 'var(--green)' : 'var(--amber)' }}>{v.score}%</span>}
            </div>
          ))}
        </>}
      </div>

      {/* 메인 콘텐츠 */}
      <div style={{ overflowY: 'auto', padding: '28px 32px', background: 'var(--bg)' }}>

        {/* ══════════════ 업로드 탭 ══════════════ */}
        {tab === 'upload' && (
          <div>
            <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>이력서 업로드</div>
            <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 24 }}>PDF 또는 텍스트로 이력서를 등록하세요.</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
              <div
                onClick={() => document.getElementById('pdfInput')?.click()}
                onDragOver={e => { e.preventDefault(); (e.currentTarget as HTMLElement).style.borderColor = 'var(--accent)' }}
                onDragLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = 'var(--border2)' }}
                onDrop={async e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handlePdf(f) }}
                style={{ border: '1.5px dashed var(--border2)', borderRadius: 12, padding: 40, textAlign: 'center', cursor: 'pointer', background: 'var(--bg2)' }}>
                <div style={{ fontSize: 28, marginBottom: 12 }}>📄</div>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)', marginBottom: 4 }}>PDF 업로드</div>
                <div style={{ fontSize: 12, color: 'var(--text2)' }}>클릭하거나 드래그</div>
                <input id="pdfInput" type="file" accept=".pdf" style={{ display: 'none' }} onChange={e => { if (e.target.files?.[0]) handlePdf(e.target.files[0]) }} />
              </div>
              <div className="card">
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 10 }}>텍스트 직접 입력</div>
                <textarea value={resumeText} onChange={e => setResumeText(e.target.value)} rows={10} placeholder="이력서 내용 붙여넣기..." style={{ width: '100%', background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px', color: 'var(--text)', fontSize: 13, resize: 'vertical', outline: 'none', fontFamily: 'inherit' }} />
              </div>
            </div>
            {pdfStatus && <div style={{ fontSize: 12, color: pdfStatus.startsWith('✓') ? 'var(--green)' : 'var(--red)', marginBottom: 12, textAlign: 'center' }}>{pdfStatus}</div>}
            <button className="btn btn-primary" onClick={saveResume} disabled={uploadLoading} style={{ width: '100%', justifyContent: 'center' }}>이력서 저장 후 분석 시작 →</button>
          </div>
        )}

        {/* ══════════════ 분석 탭 (기존) ══════════════ */}
        {tab === 'analyze' && (
          <div>
            <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>채용공고 분석</div>
            <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 24 }}>공고 대비 보완점·강점을 AI가 분석합니다.</div>
            <div className="card" style={{ marginBottom: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                <div><label style={{ fontSize: 12, color: 'var(--text2)', display: 'block', marginBottom: 6 }}>회사명</label>
                  <input value={company} onChange={e => setCompany(e.target.value)} placeholder="카카오페이" style={{ width: '100%', padding: '9px 12px', background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)', fontSize: 13, outline: 'none', fontFamily: 'inherit' }} /></div>
                <div><label style={{ fontSize: 12, color: 'var(--text2)', display: 'block', marginBottom: 6 }}>직무</label>
                  <input value={jobTitle} onChange={e => setJobTitle(e.target.value)} placeholder="백엔드 개발자" style={{ width: '100%', padding: '9px 12px', background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)', fontSize: 13, outline: 'none', fontFamily: 'inherit' }} /></div>
              </div>
              <label style={{ fontSize: 12, color: 'var(--text2)', display: 'block', marginBottom: 6 }}>채용공고 전문</label>
              <textarea value={jobPosting} onChange={e => setJobPosting(e.target.value)} rows={8} placeholder="자격요건, 우대사항 등 공고 전문을 붙여넣으세요..." style={{ width: '100%', background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px', color: 'var(--text)', fontSize: 13, resize: 'vertical', outline: 'none', fontFamily: 'inherit' }} />
            </div>
            <button className="btn btn-primary" onClick={runAnalysis} disabled={analyzing} style={{ width: '100%', justifyContent: 'center', marginBottom: 24 }}>
              {analyzing ? '분석 중...' : 'AI 이력서 분석 시작'}
            </button>
            {analyzing && <div className="card" style={{ textAlign: 'center', padding: 32 }}><div style={{ fontSize: 24, marginBottom: 12 }}>⚙️</div><div style={{ fontSize: 14, color: 'var(--text)' }}>Claude AI가 분석 중입니다...</div></div>}
            {result && (
              <>
                <div style={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 12, padding: '20px 24px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 20 }}>
                  <div style={{ position: 'relative', width: 80, height: 80, flexShrink: 0 }}>
                    <svg viewBox="0 0 80 80" width="80" height="80" style={{ transform: 'rotate(-90deg)' }}>
                      <circle cx="40" cy="40" r="34" fill="none" stroke="rgba(255,255,255,.06)" strokeWidth="7" />
                      <circle cx="40" cy="40" r="34" fill="none" strokeWidth="7" strokeLinecap="round"
                        stroke={result.score >= 75 ? 'var(--green)' : result.score >= 50 ? 'var(--amber)' : 'var(--red)'}
                        strokeDasharray={`${2 * Math.PI * 34 * result.score / 100} ${2 * Math.PI * 34}`} />
                    </svg>
                    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 700 }}>{result.score}%</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)', marginBottom: 4 }}>{result.scoreTitle}</div>
                    <div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.6 }}>{result.scoreSub}</div>
                  </div>
                </div>
                <div className="card" style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 12 }}>키워드 매칭</div>
                  <div style={{ display: 'flex', gap: 20 }}>
                    <div style={{ flex: 1 }}><div style={{ fontSize: 11, color: 'var(--green)', fontWeight: 600, marginBottom: 6 }}>✓ 보유</div><div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>{result.matchKeywords.map(k => <span key={k} className="pill-match">{k}</span>)}</div></div>
                    <div style={{ flex: 1 }}><div style={{ fontSize: 11, color: 'var(--red)', fontWeight: 600, marginBottom: 6 }}>✗ 부족</div><div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>{result.missKeywords.map(k => <span key={k} style={{ background: 'var(--red-bg)', color: 'var(--red)', border: '1px solid rgba(248,113,113,.2)', fontSize: 11, padding: '3px 10px', borderRadius: 999 }}>{k}</span>)}</div></div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>세부 분석 ({result.items.length}개)</span>
                  <button className="btn btn-green btn-sm" onClick={applyAll}>모두 적용 & 새 버전 저장</button>
                </div>
                {result.items.map((item, i) => {
                  const t = typeMap[item.type] || typeMap.add
                  return (
                    <div key={i} style={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 12, padding: 16, marginBottom: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 8 }}>
                        <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: t.bg, color: t.color, flexShrink: 0 }}>{t.label}</span>
                        <div><div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>{item.title}</div><div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.7, marginTop: 3 }}>{item.desc}</div></div>
                      </div>
                      {item.before && <div style={{ background: 'var(--red-bg)', border: '1px solid rgba(248,113,113,.15)', borderRadius: 6, padding: '8px 12px', marginBottom: 6, fontSize: 12, color: 'var(--red)', fontFamily: 'monospace', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{item.before}</div>}
                      {item.after && <div style={{ background: 'var(--green-bg)', border: '1px solid rgba(74,222,128,.15)', borderRadius: 6, padding: '8px 12px', fontSize: 12, color: 'var(--green)', fontFamily: 'monospace', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{item.after}</div>}
                      <div style={{ marginTop: 10 }}>{!appliedItems.has(i) ? <button className="btn btn-green btn-sm" onClick={() => applyItem(item, i)} disabled={!item.after}>이 항목 적용</button> : <span style={{ fontSize: 12, color: 'var(--green)' }}>✓ 적용됨</span>}</div>
                    </div>
                  )
                })}
                <div style={{ background: 'var(--accent-bg)', border: '1px solid rgba(124,110,240,.2)', borderRadius: 12, padding: 20, marginTop: 4 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent2)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 14 }}>포트폴리오 로드맵</div>
                  {result.roadmap.map(r => (
                    <div key={r.step} style={{ display: 'flex', gap: 12, marginBottom: 14 }}>
                      <div style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: '#fff', flexShrink: 0 }}>{r.step}</div>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', marginBottom: 2 }}>{r.title}</div>
                        <div style={{ fontSize: 12, color: 'var(--text2)', lineHeight: 1.6 }}>{r.desc}</div>
                        <span style={{ display: 'inline-block', marginTop: 5, fontSize: 10, fontWeight: 600, padding: '2px 8px', borderRadius: 999, background: r.priority === 'urgent' ? 'var(--red-bg)' : 'var(--teal-bg)', color: r.priority === 'urgent' ? 'var(--red)' : 'var(--teal)' }}>{r.duration} · {r.priority === 'urgent' ? '우선순위 높음' : '권장'}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* ══════════════ ① 맞춤 이력서 자동 생성 ══════════════ */}
        {tab === 'generate' && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text)' }}>✨ 맞춤 이력서 자동 생성</div>
              <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: 'var(--accent)', color: '#fff' }}>AI 에이전트</span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 24 }}>채용공고를 분석해 내 이력서를 공고 맞춤형으로 완전히 재구성합니다. 사실은 유지하고, 표현과 강조점을 최적화합니다.</div>

            <div className="card" style={{ marginBottom: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                <div><label style={{ fontSize: 12, color: 'var(--text2)', display: 'block', marginBottom: 6 }}>회사명</label>
                  <input value={genCompany} onChange={e => setGenCompany(e.target.value)} placeholder="네이버" style={{ width: '100%', padding: '9px 12px', background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)', fontSize: 13, outline: 'none', fontFamily: 'inherit' }} /></div>
                <div><label style={{ fontSize: 12, color: 'var(--text2)', display: 'block', marginBottom: 6 }}>직무</label>
                  <input value={genJobTitle} onChange={e => setGenJobTitle(e.target.value)} placeholder="프론트엔드 개발자" style={{ width: '100%', padding: '9px 12px', background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)', fontSize: 13, outline: 'none', fontFamily: 'inherit' }} /></div>
              </div>
              <label style={{ fontSize: 12, color: 'var(--text2)', display: 'block', marginBottom: 6 }}>채용공고 전문</label>
              <textarea value={genPosting} onChange={e => setGenPosting(e.target.value)} rows={8} placeholder="공고 전문을 붙여넣으세요..." style={{ width: '100%', background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px', color: 'var(--text)', fontSize: 13, resize: 'vertical', outline: 'none', fontFamily: 'inherit' }} />
            </div>

            <button className="btn btn-primary" onClick={runGenerate} disabled={generating} style={{ width: '100%', justifyContent: 'center', marginBottom: 24 }}>
              {generating ? '✨ 이력서 재구성 중...' : '✨ 공고 맞춤 이력서 자동 생성'}
            </button>

            {generating && (
              <div className="card" style={{ textAlign: 'center', padding: 40 }}>
                <div style={{ fontSize: 32, marginBottom: 16 }}>✨</div>
                <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text)', marginBottom: 8 }}>이력서를 재구성하고 있습니다</div>
                <div style={{ fontSize: 13, color: 'var(--text3)' }}>채용공고 핵심 키워드 분석 → ATS 최적화 → 표현 재구성...</div>
              </div>
            )}

            {genResult && (
              <>
                {/* 최적화 점수 */}
                <div style={{ background: 'var(--accent-bg)', border: '1px solid rgba(124,110,240,.3)', borderRadius: 12, padding: '20px 24px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 20 }}>
                  <div style={{ textAlign: 'center', flexShrink: 0 }}>
                    <div style={{ fontSize: 36, fontWeight: 800, color: 'var(--accent2)' }}>{genResult.optimizationScore}</div>
                    <div style={{ fontSize: 11, color: 'var(--text3)' }}>최적화 점수</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>✅ 이력서 재구성 완료</div>
                    <div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.6 }}>{genResult.summary}</div>
                    {genNewVersionId && <div style={{ fontSize: 12, color: 'var(--green)', marginTop: 8 }}>✓ 새 버전으로 자동 저장되었습니다</div>}
                  </div>
                </div>

                {/* ATS 키워드 */}
                <div className="card" style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 10 }}>삽입된 ATS 키워드</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {genResult.atsKeywords.map(k => <span key={k} style={{ background: 'var(--accent-bg)', color: 'var(--accent2)', border: '1px solid rgba(124,110,240,.2)', fontSize: 11, padding: '4px 10px', borderRadius: 999 }}>{k}</span>)}
                  </div>
                </div>

                {/* 변경 내역 */}
                <div className="card" style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 12 }}>변경 내역 ({genResult.changes.length}건)</div>
                  {genResult.changes.map((c, i) => {
                    const ct = changeTypeMap[c.type] || { label: c.type, color: 'var(--text2)' }
                    return (
                      <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 0', borderBottom: i < genResult.changes.length - 1 ? '1px solid var(--border)' : 'none' }}>
                        <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: 'var(--bg3)', color: ct.color, flexShrink: 0, whiteSpace: 'nowrap' }}>{ct.label}</span>
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text)', marginBottom: 2 }}>{c.section}</div>
                          <div style={{ fontSize: 12, color: 'var(--text2)' }}>{c.description}</div>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* 생성된 이력서 */}
                <div className="card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.06em' }}>생성된 이력서 전문</div>
                    <button className="btn btn-secondary btn-sm" onClick={() => { setEditorContent(genResult.generatedResume); setTab('editor') }}>편집기에서 열기 →</button>
                  </div>
                  <pre style={{ fontSize: 12, color: 'var(--text2)', lineHeight: 1.8, whiteSpace: 'pre-wrap', fontFamily: 'monospace', background: 'var(--bg3)', padding: 16, borderRadius: 8, maxHeight: 400, overflowY: 'auto' }}>{genResult.generatedResume}</pre>
                </div>
              </>
            )}
          </div>
        )}

        {/* ══════════════ ② 멀티 공고 비교 ══════════════ */}
        {tab === 'compare' && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text)' }}>⚖️ 멀티 공고 비교 분석</div>
              <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: 'var(--accent)', color: '#fff' }}>AI 에이전트</span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 24 }}>여러 공고를 동시에 분석해 내 이력서에 가장 잘 맞는 공고와 지원 전략을 추천합니다. (최대 5개)</div>

            {compareJobs.map((job, idx) => (
              <div key={idx} className="card" style={{ marginBottom: 12, position: 'relative' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>공고 {idx + 1}</span>
                  {compareJobs.length > 2 && <button onClick={() => removeCompareJob(idx)} style={{ background: 'var(--red-bg)', color: 'var(--red)', border: 'none', borderRadius: 6, padding: '4px 10px', fontSize: 11, cursor: 'pointer', fontFamily: 'inherit' }}>제거</button>}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                  <input value={job.company} onChange={e => updateCompareJob(idx, 'company', e.target.value)} placeholder="회사명" style={{ padding: '8px 12px', background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)', fontSize: 13, outline: 'none', fontFamily: 'inherit' }} />
                  <input value={job.title} onChange={e => updateCompareJob(idx, 'title', e.target.value)} placeholder="직무명" style={{ padding: '8px 12px', background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)', fontSize: 13, outline: 'none', fontFamily: 'inherit' }} />
                </div>
                <textarea value={job.posting} onChange={e => updateCompareJob(idx, 'posting', e.target.value)} rows={5} placeholder="채용공고 전문..." style={{ width: '100%', background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px', color: 'var(--text)', fontSize: 13, resize: 'vertical', outline: 'none', fontFamily: 'inherit' }} />
              </div>
            ))}

            <div style={{ display: 'flex', gap: 10, marginBottom: 24 }}>
              {compareJobs.length < 5 && <button className="btn btn-secondary" onClick={addCompareJob}>+ 공고 추가</button>}
              <button className="btn btn-primary" onClick={runCompare} disabled={comparing} style={{ flex: 1, justifyContent: 'center' }}>
                {comparing ? '⚖️ 병렬 분석 중...' : `⚖️ ${compareJobs.filter(j => j.posting.trim()).length}개 공고 동시 비교 분석`}
              </button>
            </div>

            {comparing && (
              <div className="card" style={{ textAlign: 'center', padding: 40 }}>
                <div style={{ fontSize: 32, marginBottom: 16 }}>⚖️</div>
                <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text)', marginBottom: 8 }}>모든 공고를 병렬로 분석 중</div>
                <div style={{ fontSize: 13, color: 'var(--text3)' }}>각 공고를 동시에 분석 → 적합도 비교 → 최적 전략 도출...</div>
              </div>
            )}

            {compareResult && (
              <>
                {/* 최우선 추천 */}
                <div style={{ background: 'linear-gradient(135deg, var(--accent-bg) 0%, var(--teal-bg) 100%)', border: '1px solid rgba(124,110,240,.3)', borderRadius: 12, padding: '20px 24px', marginBottom: 16 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent2)', textTransform: 'uppercase', letterSpacing: '.08em', marginBottom: 8 }}>🏆 AI 최우선 추천</div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)', marginBottom: 4 }}>{compareResult.comparison.topRecommendation.company} — {compareResult.comparison.topRecommendation.title}</div>
                  <div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.7 }}>{compareResult.comparison.topRecommendation.strategicReason}</div>
                </div>

                {/* 순위표 */}
                <div className="card" style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 12 }}>적합도 순위</div>
                  {compareResult.comparison.ranking.map((r) => (
                    <div key={r.rank} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: r.rank < compareResult.comparison.ranking.length ? '1px solid var(--border)' : 'none' }}>
                      <div style={{ width: 28, height: 28, borderRadius: '50%', background: r.rank === 1 ? 'var(--amber)' : r.rank === 2 ? 'var(--border2)' : 'var(--bg3)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800, color: r.rank <= 2 ? '#000' : 'var(--text3)', flexShrink: 0 }}>{r.rank}</div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{r.company} · {r.title}</div>
                        <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 2 }}>{r.reason}</div>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div style={{ fontSize: 20, fontWeight: 800, color: r.fitScore >= 70 ? 'var(--green)' : r.fitScore >= 50 ? 'var(--amber)' : 'var(--red)' }}>{r.fitScore}</div>
                        <div style={{ fontSize: 10, color: 'var(--text3)' }}>적합도</div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* 개별 공고 상세 */}
                {compareResult.individualAnalyses.map((a, i) => (
                  <div key={i} className="card" style={{ marginBottom: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{a.company} · {a.title}</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                          <span style={{ fontSize: 11, color: 'var(--text3)' }}>{difficultyMap[a.difficulty]} {a.difficulty === 'easy' ? '입문' : a.difficulty === 'medium' ? '중간' : '어려움'}</span>
                          <span style={{ fontSize: 11, color: 'var(--text3)' }}>·</span>
                          <span style={{ fontSize: 11, color: 'var(--text3)' }}>{a.difficultyReason}</span>
                        </div>
                      </div>
                      <div style={{ fontSize: 28, fontWeight: 800, color: a.fitScore >= 70 ? 'var(--green)' : a.fitScore >= 50 ? 'var(--amber)' : 'var(--red)' }}>{a.fitScore}</div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                      <div style={{ background: 'var(--green-bg)', borderRadius: 8, padding: 12 }}>
                        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--green)', marginBottom: 6 }}>💪 강점</div>
                        {a.strengthPoints.map((s, j) => <div key={j} style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 3 }}>• {s}</div>)}
                      </div>
                      <div style={{ background: 'var(--red-bg)', borderRadius: 8, padding: 12 }}>
                        <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--red)', marginBottom: 6 }}>⚠ 약점</div>
                        {a.gapPoints.map((g, j) => <div key={j} style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 3 }}>• {g}</div>)}
                      </div>
                    </div>
                    <div style={{ background: 'var(--accent-bg)', borderRadius: 8, padding: 12, marginBottom: 8 }}>
                      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--accent2)', marginBottom: 4 }}>🎯 이력서 강조 포인트</div>
                      <div style={{ fontSize: 12, color: 'var(--text2)' }}>{a.recommendedFocus}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--teal)', marginBottom: 6 }}>⚡ 2주 안에 가능한 개선</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{a.quickWins.map((q, j) => <span key={j} style={{ background: 'var(--teal-bg)', color: 'var(--teal)', border: '1px solid rgba(45,212,191,.2)', fontSize: 11, padding: '3px 10px', borderRadius: 999 }}>{q}</span>)}</div>
                    </div>
                  </div>
                ))}

                {/* 전략 요약 */}
                <div style={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 12, padding: 20 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 14 }}>📋 종합 전략</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                    <div><div style={{ fontSize: 11, fontWeight: 600, color: 'var(--accent2)', marginBottom: 4 }}>포트폴리오 전략</div><div style={{ fontSize: 12, color: 'var(--text2)', lineHeight: 1.7 }}>{compareResult.comparison.portfolioStrategy}</div></div>
                    <div><div style={{ fontSize: 11, fontWeight: 600, color: 'var(--amber)', marginBottom: 4 }}>지원 타이밍</div><div style={{ fontSize: 12, color: 'var(--text2)', lineHeight: 1.7 }}>{compareResult.comparison.timelineAdvice}</div></div>
                  </div>
                  <div style={{ marginBottom: 12 }}><div style={{ fontSize: 11, fontWeight: 600, color: 'var(--teal)', marginBottom: 6 }}>공통 핵심 키워드</div><div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{compareResult.comparison.commonKeywords.map(k => <span key={k} style={{ background: 'var(--teal-bg)', color: 'var(--teal)', fontSize: 11, padding: '3px 10px', borderRadius: 999 }}>{k}</span>)}</div></div>
                  <div><div style={{ fontSize: 11, fontWeight: 600, color: 'var(--green)', marginBottom: 4 }}>전체 조언</div><div style={{ fontSize: 12, color: 'var(--text2)', lineHeight: 1.7 }}>{compareResult.comparison.overallAdvice}</div></div>
                </div>
              </>
            )}
          </div>
        )}

        {/* ══════════════ ③ 면접 코치 ══════════════ */}
        {tab === 'interview' && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text)' }}>🎤 AI 면접 코치</div>
              <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: 'var(--accent)', color: '#fff' }}>AI 에이전트</span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 24 }}>이력서와 공고를 기반으로 예상 면접 질문을 생성하고, 내 답변에 STAR 기법 기반 피드백을 제공합니다.</div>

            {!ivSession ? (
              <>
                <div className="card" style={{ marginBottom: 16 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                    <div><label style={{ fontSize: 12, color: 'var(--text2)', display: 'block', marginBottom: 6 }}>회사명</label>
                      <input value={ivCompany} onChange={e => setIvCompany(e.target.value)} placeholder="삼성전자" style={{ width: '100%', padding: '9px 12px', background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)', fontSize: 13, outline: 'none', fontFamily: 'inherit' }} /></div>
                    <div><label style={{ fontSize: 12, color: 'var(--text2)', display: 'block', marginBottom: 6 }}>직무</label>
                      <input value={ivJobTitle} onChange={e => setIvJobTitle(e.target.value)} placeholder="데이터 엔지니어" style={{ width: '100%', padding: '9px 12px', background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)', fontSize: 13, outline: 'none', fontFamily: 'inherit' }} /></div>
                  </div>
                  <label style={{ fontSize: 12, color: 'var(--text2)', display: 'block', marginBottom: 6 }}>채용공고 전문</label>
                  <textarea value={ivPosting} onChange={e => setIvPosting(e.target.value)} rows={8} placeholder="공고 전문을 붙여넣으세요..." style={{ width: '100%', background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px', color: 'var(--text)', fontSize: 13, resize: 'vertical', outline: 'none', fontFamily: 'inherit' }} />
                </div>
                <button className="btn btn-primary" onClick={runIvGenerate} disabled={ivGenerating} style={{ width: '100%', justifyContent: 'center' }}>
                  {ivGenerating ? '🎤 면접 질문 생성 중...' : '🎤 AI 면접 질문 생성'}
                </button>
                {ivGenerating && (
                  <div className="card" style={{ textAlign: 'center', padding: 40, marginTop: 16 }}>
                    <div style={{ fontSize: 32, marginBottom: 16 }}>🎤</div>
                    <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text)', marginBottom: 8 }}>면접 질문을 생성하고 있습니다</div>
                    <div style={{ fontSize: 13, color: 'var(--text3)' }}>이력서 분석 → 공고 핵심 파악 → 예상 질문 생성...</div>
                  </div>
                )}
              </>
            ) : (
              <>
                {/* 면접 전략 + 레드플래그 */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
                  <div style={{ background: 'var(--accent-bg)', border: '1px solid rgba(124,110,240,.2)', borderRadius: 12, padding: 16 }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--accent2)', marginBottom: 6 }}>🧭 면접 전략</div>
                    <div style={{ fontSize: 12, color: 'var(--text2)', lineHeight: 1.7 }}>{ivSession.interviewStrategy}</div>
                  </div>
                  <div style={{ background: 'var(--red-bg)', border: '1px solid rgba(248,113,113,.15)', borderRadius: 12, padding: 16 }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--red)', marginBottom: 6 }}>⚠ 면접관이 파고들 포인트</div>
                    {ivSession.redFlags.map((f, i) => <div key={i} style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 4 }}>• {f}</div>)}
                  </div>
                </div>

                {/* 질문 탭 네비 */}
                <div style={{ display: 'flex', gap: 4, overflowX: 'auto', marginBottom: 16, paddingBottom: 4 }}>
                  {ivSession.questions.map((q, i) => {
                    const hasFeedback = !!ivFeedbacks[q.id]
                    return (
                      <button key={q.id} onClick={() => { setIvCurrentQ(i); setIvAnswer('') }} style={{
                        flexShrink: 0, padding: '6px 12px', borderRadius: 6, cursor: 'pointer', fontFamily: 'inherit',
                        fontSize: 12, fontWeight: 600, border: 'none',
                        background: ivCurrentQ === i ? 'var(--accent)' : hasFeedback ? 'var(--green-bg)' : 'var(--bg3)',
                        color: ivCurrentQ === i ? '#fff' : hasFeedback ? 'var(--green)' : 'var(--text2)',
                      }}>
                        Q{i + 1} {hasFeedback && '✓'}
                      </button>
                    )
                  })}
                  <button onClick={() => setIvSession(null)} style={{ flexShrink: 0, padding: '6px 12px', borderRadius: 6, cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, fontWeight: 600, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text3)', marginLeft: 8 }}>새로 시작</button>
                </div>

                {/* 현재 질문 */}
                {(() => {
                  const q = ivSession.questions[ivCurrentQ]
                  const cat = categoryMap[q.category] || { label: q.category, color: 'var(--text2)' }
                  const feedback = ivFeedbacks[q.id]
                  return (
                    <div>
                      <div className="card" style={{ marginBottom: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                          <span style={{ fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: 'var(--bg3)', color: cat.color }}>{cat.label}</span>
                          <span style={{ fontSize: 10, color: 'var(--text3)' }}>{difficultyMap[q.difficulty]} {q.difficulty === 'easy' ? '쉬움' : q.difficulty === 'medium' ? '보통' : '어려움'}</span>
                        </div>
                        <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)', marginBottom: 8, lineHeight: 1.6 }}>Q{ivCurrentQ + 1}. {q.question}</div>
                        <div style={{ fontSize: 12, color: 'var(--text3)', background: 'var(--bg3)', borderRadius: 6, padding: '8px 12px' }}>💡 {q.tip}</div>
                      </div>

                      {!feedback ? (
                        <div className="card">
                          <label style={{ fontSize: 12, color: 'var(--text2)', display: 'block', marginBottom: 8 }}>내 답변 입력</label>
                          <textarea value={ivAnswer} onChange={e => setIvAnswer(e.target.value)} rows={6} placeholder="면접에서 실제로 할 답변을 입력하세요..." style={{ width: '100%', background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px', color: 'var(--text)', fontSize: 13, resize: 'vertical', outline: 'none', fontFamily: 'inherit', marginBottom: 10 }} />
                          <button className="btn btn-primary" onClick={() => submitAnswer(q)} disabled={ivFeedbackLoading} style={{ width: '100%', justifyContent: 'center' }}>
                            {ivFeedbackLoading ? '🤖 피드백 분석 중...' : '🤖 AI 피드백 받기'}
                          </button>
                        </div>
                      ) : (
                        <div>
                          {/* 점수 */}
                          <div style={{ background: feedback.score >= 75 ? 'var(--green-bg)' : feedback.score >= 50 ? 'var(--amber-bg)' : 'var(--red-bg)', border: `1px solid ${feedback.score >= 75 ? 'rgba(74,222,128,.2)' : feedback.score >= 50 ? 'rgba(251,191,36,.2)' : 'rgba(248,113,113,.2)'}`, borderRadius: 12, padding: '16px 20px', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 16 }}>
                            <div style={{ textAlign: 'center', flexShrink: 0 }}>
                              <div style={{ fontSize: 32, fontWeight: 800, color: feedback.score >= 75 ? 'var(--green)' : feedback.score >= 50 ? 'var(--amber)' : 'var(--red)' }}>{feedback.score}</div>
                              <div style={{ fontSize: 10, color: 'var(--text3)' }}>점수</div>
                            </div>
                            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>{feedback.scoreLabel}</div>
                          </div>

                          {/* STAR 분석 */}
                          <div className="card" style={{ marginBottom: 12 }}>
                            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 10 }}>STAR 분석</div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                              {(['situation', 'task', 'action', 'result'] as const).map(key => {
                                const labels = { situation: '상황(S)', task: '과제(T)', action: '행동(A)', result: '결과(R)' }
                                const val = feedback.starAnalysis[key]
                                return (
                                  <div key={key} style={{ background: val ? 'var(--green-bg)' : 'var(--red-bg)', borderRadius: 8, padding: 10 }}>
                                    <div style={{ fontSize: 10, fontWeight: 700, color: val ? 'var(--green)' : 'var(--red)', marginBottom: 4 }}>{val ? '✓' : '✗'} {labels[key]}</div>
                                    <div style={{ fontSize: 11, color: 'var(--text2)' }}>{val || '답변에서 발견되지 않음'}</div>
                                  </div>
                                )
                              })}
                            </div>
                            {feedback.starAnalysis.missing.length > 0 && (
                              <div style={{ marginTop: 8, fontSize: 11, color: 'var(--amber)' }}>⚠ 누락: {feedback.starAnalysis.missing.join(', ')}</div>
                            )}
                          </div>

                          {/* 강점 / 개선점 */}
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                            <div className="card">
                              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--green)', marginBottom: 8 }}>✓ 잘한 점</div>
                              {feedback.strengths.map((s, i) => <div key={i} style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 4 }}>• {s}</div>)}
                            </div>
                            <div className="card">
                              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--red)', marginBottom: 8 }}>↑ 개선할 점</div>
                              {feedback.improvements.map((s, i) => <div key={i} style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 4 }}>• {s}</div>)}
                            </div>
                          </div>

                          {/* 핵심 문구 */}
                          <div className="card" style={{ marginBottom: 12 }}>
                            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--accent2)', marginBottom: 8 }}>💬 어필할 핵심 문구</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                              {feedback.keyPhrases.map((p, i) => <span key={i} style={{ background: 'var(--accent-bg)', color: 'var(--accent2)', border: '1px solid rgba(124,110,240,.2)', fontSize: 11, padding: '4px 10px', borderRadius: 999 }}>"{p}"</span>)}
                            </div>
                          </div>

                          {/* 모범 답변 */}
                          <div className="card">
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--teal)' }}>🤖 AI 모범 답변 제안</div>
                            </div>
                            <div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.8, background: 'var(--teal-bg)', borderRadius: 8, padding: 14 }}>{feedback.improvedAnswer}</div>
                          </div>

                          {/* 다음 질문 */}
                          {ivCurrentQ < ivSession.questions.length - 1 && (
                            <button className="btn btn-primary" onClick={() => { setIvCurrentQ(ivCurrentQ + 1); setIvAnswer('') }} style={{ width: '100%', justifyContent: 'center', marginTop: 12 }}>
                              다음 질문 → Q{ivCurrentQ + 2}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })()}

                {/* 전체 진행률 */}
                <div style={{ marginTop: 16, padding: '12px 16px', background: 'var(--bg2)', borderRadius: 8, border: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ fontSize: 11, color: 'var(--text3)' }}>면접 진행률</span>
                    <span style={{ fontSize: 11, color: 'var(--text3)' }}>{Object.keys(ivFeedbacks).length} / {ivSession.questions.length}</span>
                  </div>
                  <div style={{ height: 4, background: 'var(--border)', borderRadius: 2, overflow: 'hidden' }}>
                    <div style={{ height: '100%', background: 'var(--accent)', borderRadius: 2, width: `${Object.keys(ivFeedbacks).length / ivSession.questions.length * 100}%`, transition: 'width .3s' }} />
                  </div>
                  {Object.keys(ivFeedbacks).length === ivSession.questions.length && (
                    <div style={{ marginTop: 8, fontSize: 12, color: 'var(--green)', textAlign: 'center' }}>
                      🎉 모든 질문 완료! 평균 점수: {Math.round(Object.values(ivFeedbacks).reduce((s, f) => s + f.score, 0) / Object.keys(ivFeedbacks).length)}점
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* ══════════════ 편집기 탭 ══════════════ */}
        {tab === 'editor' && (
          <div>
            <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>이력서 편집기</div>
            <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 20 }}>현재 이력서를 직접 수정하거나 버전을 비교하세요.</div>
            <div style={{ display: 'flex', gap: 4, marginBottom: 16, background: 'var(--bg2)', padding: 4, borderRadius: 8, border: '1px solid var(--border)' }}>
              {['편집', '버전 비교'].map((t, i) => (
                <button key={t} onClick={() => setDiffMode(i === 1)} style={{ flex: 1, padding: '7px', fontSize: 12, fontWeight: 600, border: 'none', borderRadius: 6, cursor: 'pointer', fontFamily: 'inherit', background: diffMode === (i === 1) ? 'var(--bg4)' : 'transparent', color: diffMode === (i === 1) ? 'var(--text)' : 'var(--text2)' }}>{t}</button>
              ))}
            </div>
            {!diffMode ? (
              <div style={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text2)', flex: 1 }}>{versions[currentVerIdx]?.label ?? '이력서'}</span>
                  <button className="btn btn-secondary btn-sm" onClick={() => saveEdit(false)}>저장</button>
                  <button className="btn btn-green btn-sm" onClick={() => saveEdit(true)}>새 버전으로 저장</button>
                </div>
                <textarea value={editorContent} onChange={e => setEditorContent(e.target.value)} style={{ width: '100%', minHeight: 460, background: 'transparent', border: 'none', padding: 16, color: 'var(--text)', fontSize: 13, fontFamily: 'monospace', lineHeight: 1.7, outline: 'none', resize: 'vertical' }} />
              </div>
            ) : (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                  <span style={{ fontSize: 12, color: 'var(--text2)' }}>비교 버전:</span>
                  <select value={compareIdx} onChange={e => setCompareIdx(Number(e.target.value))} style={{ background: 'var(--bg3)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 8, padding: '6px 10px', fontSize: 13, fontFamily: 'inherit', outline: 'none' }}>
                    {versions.map((v, i) => i !== currentVerIdx && <option key={v.id} value={i}>{v.label}</option>)}
                  </select>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1, background: 'var(--border)', borderRadius: 12, overflow: 'hidden' }}>
                  {[versions[compareIdx], versions[currentVerIdx]].map((v, pi) => {
                    const other = pi === 0 ? versions[currentVerIdx] : versions[compareIdx]
                    const lines = (v?.content ?? '').split('\n')
                    const otherLines = (other?.content ?? '').split('\n')
                    return (
                      <div key={pi} style={{ background: 'var(--bg2)', padding: 16 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 12 }}>{pi === 0 ? '이전 버전' : '현재 버전'} — {v?.label}</div>
                        <div style={{ fontSize: 12, color: 'var(--text2)', lineHeight: 1.8, fontFamily: 'monospace' }}>
                          {lines.map((l, i) => (
                            <div key={i} style={{ background: !otherLines.includes(l) ? (pi === 0 ? 'rgba(248,113,113,.08)' : 'rgba(74,222,128,.08)') : 'transparent', color: !otherLines.includes(l) ? (pi === 0 ? 'var(--red)' : 'var(--green)') : 'var(--text2)', textDecoration: pi === 0 && !otherLines.includes(l) ? 'line-through' : 'none' }}>{l || '\u00a0'}</div>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ══════════════ 히스토리 탭 ══════════════ */}
        {tab === 'history' && (
          <div>
            <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>버전 기록</div>
            <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 24 }}>저장된 모든 이력서 버전을 확인하고 되돌릴 수 있습니다.</div>
            {versions.length === 0
              ? <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text3)' }}>아직 저장된 버전이 없습니다.</div>
              : <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                {versions.map((v, i) => (
                  <div key={v.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderBottom: i < versions.length - 1 ? '1px solid var(--border)' : 'none', cursor: 'pointer', background: currentVerIdx === i ? 'var(--accent-bg)' : 'transparent' }}
                    onClick={() => { setCurrentVerIdx(i); setEditorContent(v.content); setTab('editor') }}>
                    <div style={{ width: 10, height: 10, borderRadius: '50%', flexShrink: 0, background: i === 0 ? 'var(--accent)' : v.generated_by === 'ai_generate' ? 'var(--teal)' : 'var(--border2)', boxShadow: i === 0 ? '0 0 6px var(--accent)' : 'none' }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{v.label}</div>
                      <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
                        <span style={{ fontSize: 11, color: 'var(--text3)' }}>{new Date(v.created_at).toLocaleString('ko-KR')}</span>
                        {v.generated_by === 'ai_generate' && <span style={{ fontSize: 10, color: 'var(--teal)', background: 'var(--teal-bg)', padding: '1px 6px', borderRadius: 999 }}>AI 생성</span>}
                      </div>
                    </div>
                    {v.score != null && <span style={{ fontSize: 12, fontWeight: 700, padding: '3px 9px', borderRadius: 999, background: v.score >= 70 ? 'var(--green-bg)' : 'var(--amber-bg)', color: v.score >= 70 ? 'var(--green)' : 'var(--amber)' }}>{v.score}%</span>}
                    <button className="btn btn-secondary btn-sm" onClick={e => { e.stopPropagation(); setCurrentVerIdx(i); setEditorContent(v.content); setTab('editor') }}>불러오기</button>
                  </div>
                ))}
              </div>
            }
          </div>
        )}
      </div>
    </div>
  )
}
