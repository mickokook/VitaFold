import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { ResumeTemplate } from "@vitafold/api-client";
import { useApp } from "./AppProvider";

const templates: { id: ResumeTemplate; name: string; description: string }[] = [
  { id: "standard", name: "标准", description: "单栏经典排版" },
  { id: "modern", name: "现代双栏", description: "信息分区更紧凑" },
  { id: "ats", name: "ATS 友好", description: "便于招聘系统解析" }
];

export function CreateVersionForm() {
  const { api, loadVersions, notify } = useApp();
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [template, setTemplate] = useState<ResumeTemplate>("standard");
  const [busy, setBusy] = useState("");
  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy("创建中");
    try {
      const result = await api.createVersion(title, "", template);
      await loadVersions();
      navigate(`/versions/${result.version.id}`);
    } catch (error) { notify(error instanceof Error ? error.message : "创建失败"); } finally { setBusy(""); }
  };
  const importResume = async (file: File | undefined) => {
    if (!file) return;
    setBusy("导入并解析中");
    try {
      const result = await api.importVersion(file, title.trim(), template);
      await loadVersions();
      notify(result.warning || "简历已导入，请检查解析结果");
      navigate(`/versions/${result.version.id}`);
    } catch (error) { notify(error instanceof Error ? error.message : "导入失败"); } finally {
      setBusy("");
      if (fileInput.current) fileInput.current.value = "";
    }
  };
  return <div className="resume-creator">
    <div className="template-picker" role="group" aria-label="选择简历模板">{templates.map((item) => <button type="button" key={item.id} className={template === item.id ? "selected" : ""} onClick={() => setTemplate(item.id)}><strong>{item.name}</strong><span>{item.description}</span></button>)}</div>
    <form className="create-version" onSubmit={create}><input value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={300} aria-label="简历名称" placeholder="例如：某公司－产品经理" /><button className="primary" disabled={Boolean(busy)}>{busy === "创建中" ? "创建中…" : "创建空白简历"}</button></form>
    <div className="import-resume-row"><label className={`upload-button ${busy ? "disabled" : ""}`}>选择文件并导入<input ref={fileInput} type="file" accept=".pdf,.docx,.md,.markdown,.txt" disabled={Boolean(busy)} onChange={(event) => void importResume(event.target.files?.[0])} /></label><span>使用当前选择的模板，支持 PDF、Word（docx）、Markdown 和 TXT{busy === "导入并解析中" ? " · 正在解析…" : ""}</span></div>
  </div>;
}
