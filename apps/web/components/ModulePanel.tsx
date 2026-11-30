import { useState } from "react";
import { clone, makeId, type ResumeVersion, type Section } from "@vitafold/resume-schema";
import { orderedSections } from "@vitafold/layout-engine";

export function ModulePanel({ version, onChange, selectedId, onSelect }: { version: ResumeVersion; onChange: (version: ResumeVersion) => void; selectedId: string; onSelect: (id: string) => void }) {
  const [dragged, setDragged] = useState("");
  const [newType, setNewType] = useState("custom-text");
  const update = (recipe: (next: ResumeVersion) => void) => {
    const next = clone(version);
    recipe(next);
    next.sections.forEach((section, index) => { section.order = index; });
    next.fitReport = null;
    onChange(next);
  };
  const reorder = (targetId: string) => update((next) => {
    const sections = orderedSections(next);
    const from = sections.findIndex((section) => section.id === dragged);
    const to = sections.findIndex((section) => section.id === targetId);
    if (from < 0 || to < 0 || from === to) return;
    const [section] = sections.splice(from, 1);
    sections.splice(to, 0, section);
    next.sections = sections;
  });
  const add = () => update((next) => {
    const id = makeId("section");
    const section: Section = { id, type: newType, title: newType === "custom-entries" ? "补充经历" : newType === "skills" ? "技能与标签" : "补充信息", order: next.sections.length, priority: "low", locked: false, visible: true, content: newType === "custom-text" ? "补充与目标岗位相关的信息。" : "", entries: [], items: newType === "skills" ? ["新技能"] : [], layout: { span: 2, align: "left" }, style: { icon: "text", spacing: 10 }, sourceRefs: [] };
    next.sections.push(section);
    onSelect(id);
  });

  return <aside className="module-panel panel">
    <div className="panel-title"><div><h2>内容模块</h2><p>拖拽排序，按岗位取舍</p></div><span>{version.sections.filter((section) => section.visible).length}</span></div>
    <ol className="module-list">
      {orderedSections(version).map((section, index) => <li key={section.id} className={`${selectedId === section.id ? "selected" : ""} ${section.visible ? "" : "hidden"}`} draggable onDragStart={() => setDragged(section.id)} onDragOver={(event) => event.preventDefault()} onDrop={() => reorder(section.id)}>
        <button type="button" className="module-name" onClick={() => onSelect(section.id)}><span className="drag-handle">⠿</span><strong>{section.title}</strong><small>{section.locked ? "已锁定" : section.priority === "high" ? "高优先级" : section.priority === "low" ? "低优先级" : "中优先级"}</small></button>
        <div className="module-controls">
          <select aria-label={`${section.title}优先级`} value={section.priority} onChange={(event) => update((next) => { next.sections.find((item) => item.id === section.id)!.priority = event.target.value as Section["priority"]; })}><option value="high">高</option><option value="normal">中</option><option value="low">低</option></select>
          <button type="button" title={section.locked ? "解锁" : "锁定"} onClick={() => update((next) => { const item = next.sections.find((candidate) => candidate.id === section.id)!; item.locked = !item.locked; })}>{section.locked ? "开" : "锁"}</button>
          <button type="button" title={section.visible ? "隐藏" : "显示"} onClick={() => update((next) => { const item = next.sections.find((candidate) => candidate.id === section.id)!; item.visible = !item.visible; })}>{section.visible ? "显" : "隐"}</button>
        </div>
        <div className="module-order"><button type="button" disabled={index === 0} onClick={() => update((next) => { const sections = orderedSections(next); [sections[index - 1], sections[index]] = [sections[index], sections[index - 1]]; next.sections = sections; })}>↑</button><button type="button" disabled={index === version.sections.length - 1} onClick={() => update((next) => { const sections = orderedSections(next); [sections[index], sections[index + 1]] = [sections[index + 1], sections[index]]; next.sections = sections; })}>↓</button></div>
      </li>)}
    </ol>
    <div className="add-module"><select value={newType} onChange={(event) => setNewType(event.target.value)}><option value="custom-text">文字模块</option><option value="custom-entries">经历模块</option><option value="skills">技能模块</option></select><button type="button" onClick={add}>+ 添加</button></div>
    {selectedId && <div className="module-actions"><button type="button" onClick={() => update((next) => { const source = next.sections.find((section) => section.id === selectedId); if (!source) return; const copy = clone(source); copy.id = makeId("section"); copy.title += " 副本"; copy.entries.forEach((entry) => { entry.id = makeId("entry"); }); next.sections.push(copy); onSelect(copy.id); })}>复制所选模块</button><button type="button" className="danger-text" onClick={() => { if (confirm("删除该模块？此操作可通过历史版本恢复。")) update((next) => { next.sections = next.sections.filter((section) => section.id !== selectedId); }); }}>删除所选模块</button></div>}
    <p className="panel-note">隐藏内容仍保留在当前简历和提交快照中。锁定模块不会被自动隐藏。</p>
  </aside>;
}
