import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { ApiClient } from "@vitafold/api-client";
import { clone, type ResumeDocument, type ResumeVersion } from "@vitafold/resume-schema";
import { ResumePreview } from "./ResumePreview";
import { DocumentEditor } from "./DocumentEditor";
import { ModulePanel } from "./ModulePanel";
import { AiWorkspace } from "./AiWorkspace";
import { VersionControlBar } from "./VersionControlBar";
import { HistoryWorkspace } from "./HistoryWorkspace";

export function Editor({ version, api, onChange, onVersionsChanged, onDelete, notify }: {
  version: ResumeVersion;
  api: ApiClient;
  onChange: (version: ResumeVersion) => void;
  onVersionsChanged: () => Promise<void>;
  onDelete: () => Promise<void>;
  notify: (message: string) => void;
}) {
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [mainTab, setMainTab] = useState<"preview" | "content" | "ai" | "history">("preview");
  const [inspectorTab, setInspectorTab] = useState<"page" | "content">("page");
  const [selectedId, setSelectedId] = useState(version.sections[0]?.id || "");

  useEffect(() => {
    setDirty(false);
    setSelectedId(version.sections[0]?.id || "");
  }, [version.id]);

  const change = (next: ResumeVersion) => { onChange(next); setDirty(true); };
  const persist = async () => {
    if (!dirty) return version;
    const result = await api.saveVersion(version);
    onChange(result.version);
    setDirty(false);
    await onVersionsChanged();
    return result.version;
  };
  const run = async (label: string, work: () => Promise<void>) => {
    setBusy(label);
    try { await work(); } catch (error) { notify(error instanceof Error ? error.message : "操作失败"); } finally { setBusy(""); }
  };
  const save = () => run("保存中", async () => { await persist(); notify("草稿已保存，尚未形成提交"); });
  const applyServerVersion = (next: ResumeVersion) => {
    onChange(next);
    setDirty(false);
    void onVersionsChanged();
  };
  const fit = () => run("适配中", async () => {
    const saved = await persist();
    const result = await api.fit(saved.id);
    onChange(result.version);
    setDirty(false);
    notify(result.version.fitReport?.fits ? "一页适配完成" : "内容仍超出一页，请手动取舍");
  });
  const exportPdf = () => run("导出中", async () => {
    const saved = await persist();
    const result = await api.exportPdf(saved.id);
    const url = URL.createObjectURL(result.blob);
    const anchor = window.document.createElement("a");
    anchor.href = url;
    anchor.download = `${saved.title}.pdf`;
    anchor.click();
    URL.revokeObjectURL(url);
    setDirty(false);
    notify(`PDF 已生成，共 ${result.pageCount} 页`);
  });
  const handleCommitted = () => {
    void onVersionsChanged();
  };

  const selected = version.sections.find((section) => section.id === selectedId);
  const inspectorDocument: ResumeDocument = { ...version, sections: selected ? [selected] : [] };
  const selectSection = (id: string) => { setSelectedId(id); setInspectorTab("content"); };
  const selectProfile = () => { setSelectedId("profile"); setInspectorTab("content"); };
  const updateInspectorDocument = (document: ResumeDocument) => {
    const next = clone(version);
    next.profile = document.profile;
    const editedSection = document.sections[0];
    if (editedSection) next.sections = next.sections.map((section) => section.id === editedSection.id ? editedSection : section);
    next.fitReport = null;
    change(next);
  };
  const updateDocument = (document: ResumeDocument) => change({ ...version, ...document, fitReport: null });
  const updateSelected = (recipe: (section: NonNullable<typeof selected>) => void) => {
    const next = clone(version);
    const section = next.sections.find((item) => item.id === selectedId);
    if (section) recipe(section);
    next.fitReport = null;
    change(next);
  };

  const showFlow = (flow: "design" | "preview" | "ai" | "history") => {
    setMainTab(flow === "design" ? "content" : flow);
    setInspectorTab("page");
  };

  return <div className="editor-shell">
    <div className="editor-heading">
      <div><nav className="breadcrumb" aria-label="页面位置"><Link className="back-link" to="/versions">返回我的简历</Link><span>/</span><span>简历编辑器</span></nav><input className="version-title" aria-label="简历名称" value={version.title} onChange={(event) => change({ ...version, title: event.target.value, fitReport: null })} /></div>
      <div className="toolbar"><span className={dirty ? "unsaved" : "saved"}>{dirty ? "有未提交草稿" : "已保存草稿"}</span><button type="button" onClick={save} disabled={Boolean(busy)}>保存草稿</button><button type="button" className="primary" onClick={exportPdf} disabled={Boolean(busy)}>导出 PDF</button><button type="button" className="danger-text" onClick={() => void onDelete()}>删除</button></div>
    </div>
    <VersionControlBar version={version} api={api} dirty={dirty} onVersionChange={applyServerVersion} onCommitted={handleCommitted} notify={notify} />
    <nav className="editor-flow" aria-label="编辑流程"><button type="button" className={mainTab === "content" ? "active" : ""} onClick={() => showFlow("design")}>1 内容与版式</button><button type="button" className={mainTab === "ai" ? "active" : ""} onClick={() => showFlow("ai")}>2 AI 分析</button><button type="button" className={mainTab === "preview" ? "active" : ""} onClick={() => showFlow("preview")}>3 预览与导出</button><button type="button" className={mainTab === "history" ? "active" : ""} onClick={() => showFlow("history")}>4 历史链路</button></nav>
    <div className="editor-grid">
      <ModulePanel version={version} onChange={change} selectedId={selectedId} onSelect={setSelectedId} />
      <section className="workspace-panel">
        <div className="workspace-tabs"><button type="button" className={mainTab === "preview" ? "active" : ""} onClick={() => setMainTab("preview")}>页面预览</button><button type="button" className={mainTab === "content" ? "active" : ""} onClick={() => setMainTab("content")}>结构化内容编辑</button><button type="button" className={mainTab === "ai" ? "active" : ""} onClick={() => setMainTab("ai")}>AI 分析</button><button type="button" className={mainTab === "history" ? "active" : ""} onClick={() => setMainTab("history")}>历史链路</button></div>
        {mainTab === "preview" ? <ResumePreview document={version} selectedSectionId={selectedId} onSelectSection={selectSection} onSelectProfile={selectProfile} /> : mainTab === "content" ? <div className="content-editor-scroll"><DocumentEditor document={version} onChange={updateDocument} selectedSectionId={selectedId} onSelectSection={setSelectedId} /></div> : mainTab === "ai" ? <AiWorkspace version={version} api={api} onVersionChange={applyServerVersion} onCommitted={handleCommitted} notify={notify} /> : <HistoryWorkspace version={version} api={api} dirty={dirty} onVersionChange={applyServerVersion} notify={notify} />}
      </section>
      <aside className="inspector panel">
        <div className="inspector-tabs"><button type="button" className={inspectorTab === "page" ? "active" : ""} onClick={() => setInspectorTab("page")}>页面</button><button type="button" className={inspectorTab === "content" ? "active" : ""} onClick={() => setInspectorTab("content")}>内容</button></div>
        {inspectorTab === "page" && <div className="inspector-content">
          <h2>页面与模板</h2>
          <label>纸张<select value={version.pageSize} onChange={(event) => change({ ...version, pageSize: event.target.value as ResumeVersion["pageSize"], fitReport: null })}><option value="A4">A4</option><option value="Letter">Letter</option></select></label>
          <label>模板<select value={version.template} onChange={(event) => change({ ...version, template: event.target.value as ResumeVersion["template"], fitReport: null })}><option value="standard">标准</option><option value="modern">现代双栏</option><option value="ats">ATS 友好</option></select></label>
          <label>字体组合<select value={version.fontPair} onChange={(event) => change({ ...version, fontPair: event.target.value as ResumeVersion["fontPair"], fitReport: null })}><option value="modern">现代无衬线</option><option value="classic">经典衬线</option><option value="readable">ATS 清晰字体</option></select></label>
          <div className="control-group"><span>主题色</span><div className="theme-options">{(["forest", "ocean", "clementine", "plum", "graphite"] as const).map((theme) => <button type="button" key={theme} data-theme={theme} className={version.theme === theme ? "selected" : ""} aria-label={theme} onClick={() => change({ ...version, theme, fitReport: null })} />)}</div></div>
          {selected && <div className="selected-style"><h3>{selected.title} · 模块样式</h3>
            <label>内置图标<select value={selected.style.icon} onChange={(event) => updateSelected((section) => { section.style.icon = event.target.value; })}>{["none", "user", "briefcase", "folder", "education", "spark", "award", "text"].map((icon) => <option key={icon} value={icon}>{icon}</option>)}</select></label>
            <label>模块强调色<input type="color" value={selected.style.color || "#207561"} onChange={(event) => updateSelected((section) => { section.style.color = event.target.value; })} /></label>
            <label>模块间距<input type="range" min="0" max="30" value={selected.style.spacing} onChange={(event) => updateSelected((section) => { section.style.spacing = Number(event.target.value); })} /><span>{selected.style.spacing}px</span></label>
            <label>对齐<select value={selected.layout.align} onChange={(event) => updateSelected((section) => { section.layout.align = event.target.value as typeof section.layout.align; })}><option value="left">左对齐</option><option value="center">居中</option><option value="right">右对齐</option></select></label>
            <label>栏宽<select value={selected.layout.span} onChange={(event) => updateSelected((section) => { section.layout.span = Number(event.target.value) as 1 | 2; })}><option value={2}>整栏</option><option value={1}>半栏（现代模板）</option></select></label>
          </div>}
          <div className={`fit-card ${version.fitReport?.fits === false ? "bad" : ""}`}><strong>{version.fitReport ? version.fitReport.fits ? `已测量 · 占用 ${version.fitReport.percent}%` : "仍超出一页" : "尚未进行服务端测量"}</strong><p>先压缩间距，再按优先级隐藏未锁定内容；不会无限缩小字号。</p>{version.fitReport?.actions.map((action, index) => <small key={index}>{action.description}</small>)}</div>
          <button type="button" className="primary wide" onClick={fit} disabled={Boolean(busy)}>自动适配一页</button>
        </div>}
        {inspectorTab === "content" && <div className="inspector-content inspector-document-editor">
          <h2>{selectedId === "profile" ? "编辑个人信息" : selected ? `编辑 · ${selected.title}` : "内容编辑"}</h2>
          <p className="muted">当前仅编辑选中的内容，修改会立即反映到左侧预览。保存版本后同步到服务端。</p>
          {selectedId ? <DocumentEditor document={inspectorDocument} onChange={updateInspectorDocument} selectedSectionId={selectedId} /> : <p className="muted">点击预览中的模块开始编辑。</p>}
        </div>}
      </aside>
    </div>
    {busy && <div className="busy-bar" role="status">{busy}…</div>}
  </div>;
}
