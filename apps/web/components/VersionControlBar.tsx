import { useCallback, useEffect, useState } from "react";
import type { ApiClient, Branch, MergeConflict, MergeResolution } from "@vitafold/api-client";
import type { ResumeVersion } from "@vitafold/resume-schema";

export function VersionControlBar({ version, api, dirty, onVersionChange, onCommitted, notify }: {
  version: ResumeVersion;
  api: ApiClient;
  dirty: boolean;
  onVersionChange: (version: ResumeVersion) => void;
  onCommitted: () => void;
  notify: (message: string) => void;
}) {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [currentBranchId, setCurrentBranchId] = useState("");
  const [sourceBranchId, setSourceBranchId] = useState("");
  const [conflicts, setConflicts] = useState<MergeConflict[]>([]);
  const [resolutions, setResolutions] = useState<Record<string, MergeResolution>>({});
  const [previewing, setPreviewing] = useState(false);
  const [busy, setBusy] = useState("");
  const refresh = useCallback(async () => {
    const result = await api.branches(version.id);
    setBranches(result.branches);
    setCurrentBranchId(result.currentBranchId);
  }, [api, version.id]);
  useEffect(() => { refresh().catch((error) => notify(error instanceof Error ? error.message : "读取分支失败")); }, [refresh, notify]);
  const currentBranch = branches.find((branch) => branch.id === currentBranchId);
  const run = async (label: string, work: () => Promise<void>) => {
    setBusy(label);
    try { await work(); } catch (error) { notify(error instanceof Error ? error.message : "版本操作失败"); } finally { setBusy(""); }
  };
  const commit = () => run("提交中", async () => {
    const label = prompt("填写本次提交说明", "更新简历内容");
    if (!label?.trim()) return;
    const result = await api.commit(version.id, version, label.trim());
    onVersionChange(result.version);
    await refresh();
    onCommitted();
    notify(`已提交到 ${currentBranch?.name || "当前分支"}：${label.trim()}`);
  });
  const createBranch = () => run("创建分支中", async () => {
    if (dirty && !confirm("新分支从当前提交创建，未提交草稿不会带入。仍要继续吗？")) return;
    const name = prompt("输入新分支名称（字母、数字、短横线）", "feature/job-tailoring");
    if (!name?.trim()) return;
    const result = await api.createBranch(version.id, name.trim());
    setBranches(result.branches);
    setCurrentBranchId(result.branches.find((branch) => branch.name === name.trim())?.id || "");
    onVersionChange(result.version);
    notify(`已创建并切换到 ${name.trim()}`);
  });
  const switchTo = (branchId: string) => run("切换分支中", async () => {
    if (branchId === currentBranchId) return;
    if (dirty && !confirm("切换分支会丢弃未提交草稿，确定继续吗？")) return;
    const result = await api.switchBranch(version.id, branchId);
    setBranches(result.branches);
    setCurrentBranchId(branchId);
    setConflicts([]); setPreviewing(false);
    onVersionChange(result.version);
    notify(`已切换到 ${result.branches.find((branch) => branch.id === branchId)?.name || "目标分支"}`);
  });
  const previewMerge = () => run("计算合并差异中", async () => {
    if (!sourceBranchId) return;
    const result = await api.mergePreview(version.id, sourceBranchId);
    setConflicts(result.conflicts);
    setResolutions(Object.fromEntries(result.conflicts.map((conflict) => [conflict.path, { path: conflict.path, choice: "current" as const, value: conflict.current }])));
    setPreviewing(true);
    notify(result.conflicts.length ? `有 ${result.conflicts.length} 处冲突需要逐条选择` : "没有冲突，可以直接合并");
  });
  const merge = () => run("合并分支中", async () => {
    const result = await api.merge(version.id, sourceBranchId, Object.values(resolutions));
    if (result.conflicts?.length) { setConflicts(result.conflicts); notify("仍有未处理的冲突"); return; }
    if (!result.version) throw new Error("合并没有返回简历");
    onVersionChange(result.version);
    setPreviewing(false); setConflicts([]); setSourceBranchId("");
    await refresh();
    onCommitted();
    notify("分支已合并并生成提交");
  });

  return <section className="version-control" aria-label="分支与提交">
    <div className="git-controls"><label>当前分支<select value={currentBranchId} disabled={Boolean(busy)} onChange={(event) => void switchTo(event.target.value)}>{branches.map((branch) => <option value={branch.id} key={branch.id}>{branch.name}</option>)}</select></label><button type="button" onClick={createBranch} disabled={Boolean(busy)}>新建分支</button><button type="button" className="primary" onClick={commit} disabled={Boolean(busy)}>提交当前修改</button><span className="merge-label">合并到 {currentBranch?.name || "当前分支"}</span><select aria-label="来源分支" value={sourceBranchId} disabled={Boolean(busy)} onChange={(event) => { setSourceBranchId(event.target.value); setPreviewing(false); }}><option value="">选择来源分支</option>{branches.filter((branch) => branch.id !== currentBranchId).map((branch) => <option value={branch.id} key={branch.id}>{branch.name}</option>)}</select><button type="button" onClick={previewMerge} disabled={!sourceBranchId || Boolean(busy)}>预览合并</button>{previewing && <button type="button" className="primary" onClick={merge} disabled={Boolean(busy)}>确认合并</button>}{busy && <span className="muted">{busy}…</span>}</div>
    {previewing && <div className="merge-preview"><strong>{conflicts.length ? `逐条处理 ${conflicts.length} 处冲突` : "无冲突，确认后生成合并提交"}</strong>{conflicts.map((conflict) => <article className="merge-conflict" key={conflict.path}><h3>{conflict.label}</h3><div className="merge-versions"><section><span>当前分支</span><pre>{conflict.current || "（空）"}</pre></section><section><span>来源分支</span><pre>{conflict.incoming || "（空）"}</pre></section></div><label>处理方式<select value={resolutions[conflict.path]?.choice || "current"} onChange={(event) => setResolutions({ ...resolutions, [conflict.path]: { path: conflict.path, choice: event.target.value as MergeResolution["choice"], value: resolutions[conflict.path]?.value || conflict.current } })}><option value="current">保留当前分支</option><option value="incoming">使用来源分支</option><option value="custom">手动编辑</option></select></label>{resolutions[conflict.path]?.choice === "custom" && <textarea aria-label={`自定义 ${conflict.label}`} value={resolutions[conflict.path]?.value || ""} onChange={(event) => setResolutions({ ...resolutions, [conflict.path]: { path: conflict.path, choice: "custom", value: event.target.value } })} />}</article>)}</div>}
  </section>;
}
