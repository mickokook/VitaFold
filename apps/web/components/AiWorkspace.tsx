import { useEffect, useState } from "react";
import type { ApiClient, ResumeChange } from "@vitafold/api-client";
import type { ResumeVersion } from "@vitafold/resume-schema";

export function AiWorkspace({ version, api, onVersionChange, onCommitted, notify }: {
  version: ResumeVersion;
  api: ApiClient;
  onVersionChange: (version: ResumeVersion) => void;
  onCommitted: () => void;
  notify: (message: string) => void;
}) {
  const [mode, setMode] = useState<"match" | "generate">("match");
  const [jd, setJd] = useState(version.jd);
  const [analysis, setAnalysis] = useState<ResumeVersion | null>(null);
  const [candidate, setCandidate] = useState<ResumeVersion | null>(null);
  const [changes, setChanges] = useState<ResumeChange[]>([]);
  const [appliedCount, setAppliedCount] = useState(0);
  const [provider, setProvider] = useState("");
  const [commitLabel, setCommitLabel] = useState("AI 适配目标岗位");
  const [busy, setBusy] = useState("");
  useEffect(() => { setJd(version.jd); setAnalysis(null); setCandidate(null); setChanges([]); setProvider(""); }, [version.id]);
  const analyze = async () => {
    setBusy("计算匹配度中");
    try {
      const result = await api.analyze(version.id, jd);
      setAnalysis(result.version);
      onVersionChange(result.version);
      setProvider(result.provider);
      setCandidate(null); setChanges([]);
      notify(`匹配度 ${result.version.matchReport?.score ?? 0}%，未修改简历正文`);
    } catch (error) { notify(error instanceof Error ? error.message : "分析失败"); } finally { setBusy(""); }
  };
  const generate = async () => {
    setBusy("生成岗位适配简历中");
    try {
      const result = await api.tailor(version.id, jd);
      setCandidate(result.version);
      setChanges(result.changes);
      setAppliedCount(result.appliedCount);
      setProvider(result.provider);
      setAnalysis(result.version);
      notify(result.changes.length ? `已生成 ${result.changes.length} 处候选修改，确认后才会提交` : "没有可安全生成的修改");
    } catch (error) { notify(error instanceof Error ? error.message : "生成失败"); } finally { setBusy(""); }
  };
  const commitCandidate = async () => {
    if (!candidate || !commitLabel.trim()) return;
    setBusy("提交 AI 修改中");
    try {
      const result = await api.commit(version.id, candidate, commitLabel.trim());
      onVersionChange(result.version);
      setCandidate(null); setChanges([]);
      onCommitted();
      notify("AI 修改已提交到当前分支");
    } catch (error) { notify(error instanceof Error ? error.message : "提交失败"); } finally { setBusy(""); }
  };
  const report = analysis?.matchReport;

  return <div className="ai-workspace">
    <div className="ai-mode-tabs" role="tablist" aria-label="AI 功能模式"><button type="button" className={mode === "match" ? "active" : ""} onClick={() => setMode("match")}>计算匹配度</button><button type="button" className={mode === "generate" ? "active" : ""} onClick={() => setMode("generate")}>生成贴合岗位的简历</button></div>
    <section className="ai-jd-panel"><div><span className="eyebrow">目标岗位</span><h2>{mode === "match" ? "只分析，不修改简历正文" : "先预览差异，确认后提交"}</h2><p>{mode === "match" ? "根据 JD 和当前分支简历计算匹配度，列出经历证据与缺口。" : "AI 生成候选简历，不会直接覆盖当前内容；确认差异后形成当前分支的新提交。"}</p></div><textarea aria-label="目标岗位 JD" placeholder="粘贴完整的岗位职责和任职要求…" value={jd} onChange={(event) => setJd(event.target.value)} /><button type="button" className="primary" disabled={Boolean(busy) || jd.trim().length < 4} onClick={mode === "match" ? analyze : generate}>{busy || (mode === "match" ? "开始计算匹配度" : "生成候选简历")}</button>{provider && <p className="provider">分析引擎：{provider === "local-evidence" ? "本地证据规则（未配置模型）" : provider}</p>}</section>
    {report && <section className="match-report" aria-label={`岗位匹配度 ${report.score}%`}><div className="match-score"><strong>{report.score}<small>%</small></strong><span>{report.score >= 80 ? "高度匹配" : report.score >= 60 ? "基本匹配" : "仍需优化"}</span></div><p>{report.summary}</p><small>匹配度用于定位内容差距，不代表录用概率。</small></section>}
    {mode === "match" && report && <div className="match-issues"><h3>问题与修改建议 · {report.issues.length}</h3>{report.issues.map((issue) => <article key={issue.requirementId} className={`match-issue ${issue.severity}`}><div><strong>{issue.title}</strong><span>{issue.severity === "high" ? "优先处理" : issue.severity === "medium" ? "需要加强" : "表达优化"}</span></div><p>{issue.detail}</p><small>建议：{issue.recommendation}</small></article>)}</div>}
    {mode === "generate" && candidate && <section className="ai-diff-panel"><div className="section-heading"><div><span className="eyebrow">候选修改</span><h2>{changes.length ? `${changes.length} 处差异，应用了 ${appliedCount} 条建议` : "没有可安全生成的修改"}</h2></div></div>{changes.map((change) => <article className="resume-change" key={change.path}><h3>{change.label}</h3><div><section><span>修改前</span><pre>{change.before || "（空）"}</pre></section><section><span>修改后</span><pre>{change.after || "（空）"}</pre></section></div></article>)}{changes.length > 0 && <div className="ai-commit"><label>提交说明<input value={commitLabel} onChange={(event) => setCommitLabel(event.target.value)} maxLength={200} /></label><button type="button" className="primary" onClick={commitCandidate} disabled={Boolean(busy) || !commitLabel.trim()}>确认并提交到当前分支</button></div>}</section>}
  </div>;
}
