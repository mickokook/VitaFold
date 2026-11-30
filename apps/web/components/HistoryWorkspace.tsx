import { useCallback, useEffect, useMemo, useState } from "react";
import type { ApiClient, Branch, ResumeChange } from "@vitafold/api-client";
import type { ResumeVersion, Revision } from "@vitafold/resume-schema";

const laneWidth = 86;
const rowHeight = 76;
const colors = ["#16735f", "#4c7eac", "#b06b9d", "#c48342", "#6c78b8", "#8b6b52", "#4e9189", "#a65f5f"];

type HistoryData = { revisions: Revision[]; branches: Branch[]; currentBranchId: string };

export function HistoryWorkspace({ version, api, dirty, onVersionChange, notify }: {
  version: ResumeVersion;
  api: ApiClient;
  dirty: boolean;
  onVersionChange: (version: ResumeVersion) => void;
  notify: (message: string) => void;
}) {
  const [history, setHistory] = useState<HistoryData>({ revisions: [], branches: [], currentBranchId: "" });
  const [selectedId, setSelectedId] = useState("");
  const [changes, setChanges] = useState<ResumeChange[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.history(version.id);
      setHistory(result);
      setSelectedId((current) => result.revisions.some((revision) => revision.id === current) ? current : result.revisions[0]?.id || "");
    } catch (error) { notify(error instanceof Error ? error.message : "读取历史失败"); } finally { setLoading(false); }
  }, [api, version.id, notify]);
  useEffect(() => { void load(); }, [load, version.updatedAt]);

  const branchById = useMemo(() => new Map(history.branches.map((branch) => [branch.id, branch])), [history.branches]);
  const laneByBranch = useMemo(() => new Map(history.branches.map((branch, index) => [branch.id, index])), [history.branches]);
  const positions = useMemo(() => new Map(history.revisions.map((revision, index) => {
    const lane = laneByBranch.get(revision.branchId || "") ?? 0;
    return [revision.id, { x: 36 + lane * laneWidth, y: 34 + index * rowHeight }];
  })), [history.revisions, laneByBranch]);
  const edges = useMemo(() => history.revisions.flatMap((revision) => {
    const child = positions.get(revision.id);
    if (!child) return [];
    return [{ id: revision.parentId, merge: false }, { id: revision.mergeParentId, merge: true }].flatMap((parent) => {
      if (!parent.id) return [];
      const target = positions.get(parent.id);
      if (!target) return [];
      const lane = laneByBranch.get(revision.branchId || "") ?? 0;
      const middle = (child.y + target.y) / 2;
      return [{ key: `${revision.id}-${parent.id}`, d: `M ${child.x} ${child.y} C ${child.x} ${middle}, ${target.x} ${middle}, ${target.x} ${target.y}`, color: colors[lane % colors.length], merge: parent.merge }];
    });
  }), [history.revisions, laneByBranch, positions]);
  const selected = history.revisions.find((revision) => revision.id === selectedId) || null;
  const graphWidth = Math.max(620, history.branches.length * laneWidth + 330);
  const graphHeight = history.revisions.length * rowHeight + 50;
  const textX = history.branches.length * laneWidth + 94;

  useEffect(() => {
    if (!selectedId) { setChanges([]); return; }
    const revision = history.revisions.find((item) => item.id === selectedId);
    if (!revision) return;
    setBusy("计算差异中");
    api.diff(version.id, revision.snapshot).then((result) => setChanges(result.changes)).catch((error) => notify(error instanceof Error ? error.message : "对比失败")).finally(() => setBusy(""));
  }, [api, history.revisions, selectedId, version.id, version.updatedAt, notify]);

  const restore = async () => {
    if (!selected || !confirm(`将“${selected.label}”恢复为当前草稿？需要另行提交才会推进分支。`)) return;
    setBusy("恢复中");
    try {
      const result = await api.restore(version.id, selected.id);
      onVersionChange(result.version);
      notify("已恢复为草稿，可对比后重新提交");
    } catch (error) { notify(error instanceof Error ? error.message : "恢复失败"); } finally { setBusy(""); }
  };
  const switchBranch = async (branch: Branch) => {
    if (branch.id === history.currentBranchId) return;
    if (dirty && !confirm("切换分支会丢弃未提交草稿，确定继续吗？")) return;
    setBusy("切换分支中");
    try {
      const result = await api.switchBranch(version.id, branch.id);
      onVersionChange(result.version);
      setHistory((current) => ({ ...current, currentBranchId: branch.id }));
      notify(`已切换到 ${branch.name}`);
    } catch (error) { notify(error instanceof Error ? error.message : "切换失败"); } finally { setBusy(""); }
  };

  if (loading && !history.revisions.length) return <div className="page-loading">正在读取提交链路…</div>;
  return <div className="history-workspace">
    <section className="history-graph-panel"><div className="section-heading"><div><span className="eyebrow">全部历史</span><h2>分支与提交链路</h2></div><span className="muted">{history.revisions.length} 个提交 · {history.branches.length} 条分支</span></div><div className="history-legend"><span><i className="solid" />第一父提交</span><span><i className="dashed" />合并父提交</span><span>点击分支标签可切换</span></div><div className="history-graph-scroll"><div className="history-lane-header" style={{ width: graphWidth }}>{history.branches.map((branch, index) => <button type="button" key={branch.id} className={`history-lane-name ${branch.id === history.currentBranchId ? "current" : ""}`} style={{ left: 12 + index * laneWidth, color: colors[index % colors.length] }} onClick={() => void switchBranch(branch)}><i style={{ backgroundColor: colors[index % colors.length] }} />{branch.name}{branch.id === history.currentBranchId && <span>当前</span>}</button>)}<span className="history-lane-title" style={{ left: textX }}>提交说明 / 时间</span></div><div className="history-graph" style={{ width: graphWidth, height: graphHeight }}>
      {history.branches.map((branch, index) => <span className="history-lane-guide" aria-hidden="true" key={branch.id} style={{ left: 36 + index * laneWidth, backgroundColor: `${colors[index % colors.length]}12` }} />)}
      <svg className="history-edges" width={graphWidth} height={graphHeight} aria-hidden="true"><defs><marker id="history-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M 0 0 L 6 3 L 0 6 z" fill="context-stroke" /></marker></defs>{edges.map((edge) => <path key={edge.key} d={edge.d} fill="none" stroke={edge.color} strokeWidth="2.75" strokeDasharray={edge.merge ? "6 4" : undefined} markerEnd="url(#history-arrow)" />)}</svg>
      {history.revisions.map((revision) => {
        const position = positions.get(revision.id)!;
        const lane = laneByBranch.get(revision.branchId || "") ?? 0;
        const branch = branchById.get(revision.branchId || "");
        const headBranches = history.branches.filter((item) => item.headRevisionId === revision.id);
        return <div key={revision.id}>
          {headBranches.map((item) => <button type="button" key={item.id} className={`history-branch-label ${item.id === history.currentBranchId ? "current" : ""}`} style={{ left: position.x + 14, top: position.y - 26, borderColor: colors[(laneByBranch.get(item.id) ?? 0) % colors.length], color: colors[(laneByBranch.get(item.id) ?? 0) % colors.length] }} onClick={() => void switchBranch(item)}>{item.name}</button>)}
          <button type="button" className={`history-node ${selectedId === revision.id ? "selected" : ""}`} style={{ left: position.x - 8, top: position.y - 8, backgroundColor: colors[lane % colors.length] }} onClick={() => setSelectedId(revision.id)} aria-label={`${revision.label}，${revision.id.slice(-7)}`} />
          <span className="history-hash" style={{ left: position.x + 15, top: position.y - 6 }}>{revision.id.slice(-7)}{revision.mergeParentId ? " · merge" : ""}</span>
          <button type="button" className={`history-commit-label ${selectedId === revision.id ? "selected" : ""}`} style={{ left: textX, top: position.y - 14 }} onClick={() => setSelectedId(revision.id)}><strong>{revision.label}</strong><span>{branch?.name || "历史分支"} · {new Date(revision.createdAt).toLocaleString("zh-CN")}</span></button>
        </div>;
      })}
    </div></div></section>
    <aside className="history-detail panel">{selected ? <><span className="eyebrow">所选提交</span><h2>{selected.label}</h2><div className="history-meta"><span>{branchById.get(selected.branchId || "")?.name || "历史分支"}</span><code>{selected.id.slice(-7)}</code><time>{new Date(selected.createdAt).toLocaleString("zh-CN")}</time></div>{selected.mergeParentId && <p className="merge-note">合并提交：{selected.parentId?.slice(-7) || "无"} + {selected.mergeParentId.slice(-7)}</p>}<div className="history-actions"><button type="button" onClick={restore} disabled={Boolean(busy)}>恢复为草稿</button></div><div className="history-diff"><h3>与当前内容的差异 · {changes.length}</h3>{!changes.length && <p className="muted">当前内容与该提交一致。</p>}{changes.map((change) => <details key={change.path}><summary>{change.label}</summary><div className="merge-versions"><section><span>当前</span><pre>{change.before || "（空）"}</pre></section><section><span>提交</span><pre>{change.after || "（空）"}</pre></section></div></details>)}</div></> : <p className="muted">选择一个提交节点查看详情和差异。</p>}{busy && <p className="provider">{busy}…</p>}</aside>
  </div>;
}
