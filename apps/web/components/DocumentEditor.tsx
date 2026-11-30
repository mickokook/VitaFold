import { clone, makeId, type Entry, type ResumeDocument, type Section } from "@vitafold/resume-schema";
import { orderedSections } from "@vitafold/layout-engine";

interface Props {
  document: ResumeDocument;
  onChange: (document: ResumeDocument) => void;
  selectedSectionId?: string;
  onSelectSection?: (id: string) => void;
}

export function DocumentEditor({ document, onChange, selectedSectionId, onSelectSection }: Props) {
  const update = (recipe: (next: ResumeDocument) => void) => {
    const next = clone(document);
    recipe(next);
    next.fitReport = null;
    onChange(next);
  };
  const updateSection = (id: string, recipe: (section: Section) => void) => update((next) => {
    const section = next.sections.find((item) => item.id === id);
    if (section) recipe(section);
  });
  const updateEntry = (sectionId: string, entryId: string, recipe: (entry: Entry) => void) => updateSection(sectionId, (section) => {
    const entry = section.entries.find((item) => item.id === entryId);
    if (entry) recipe(entry);
  });

  return <div className="document-fields">
    <fieldset className="profile-fields"><legend>个人信息</legend>
      <div className="field-grid">
        {([['name','姓名'],['role','求职方向'],['email','邮箱'],['phone','电话'],['location','地点'],['website','个人网站']] as const).map(([key, label]) => <label key={key}>{label}<input value={document.profile[key]} onChange={(event) => update((next) => { next.profile[key] = event.target.value; })} /></label>)}
      </div>
    </fieldset>
    {orderedSections(document).map((section) => <section className={`section-editor ${selectedSectionId === section.id ? "selected" : ""}`} key={section.id} onClick={() => onSelectSection?.(section.id)}>
      <div className="section-editor-heading"><input aria-label="模块标题" value={section.title} onChange={(event) => updateSection(section.id, (item) => { item.title = event.target.value; })} /><span>{section.type}</span></div>
      {section.entries.map((entry) => <div className="entry-editor" key={entry.id}>
        <div className="field-grid two"><label>标题<input value={entry.role} onChange={(event) => updateEntry(section.id, entry.id, (item) => { item.role = event.target.value; })} /></label><label>时间 / 地点<input value={entry.meta} onChange={(event) => updateEntry(section.id, entry.id, (item) => { item.meta = event.target.value; })} /></label></div>
        <label>副标题<input value={entry.subtitle} onChange={(event) => updateEntry(section.id, entry.id, (item) => { item.subtitle = event.target.value; })} /></label>
        {entry.bullets.map((bullet, index) => <div className="bullet-editor" key={index}><textarea aria-label={`要点 ${index + 1}`} value={bullet} onChange={(event) => updateEntry(section.id, entry.id, (item) => { item.bullets[index] = event.target.value; })} /><button className="icon-button" type="button" title="删除要点" onClick={() => updateEntry(section.id, entry.id, (item) => { item.bullets.splice(index, 1); })}>×</button></div>)}
        <div className="inline-actions"><button type="button" onClick={() => updateEntry(section.id, entry.id, (item) => { item.bullets.push(""); })}>+ 要点</button><button type="button" className="danger-text" onClick={() => updateSection(section.id, (item) => { item.entries = item.entries.filter((candidate) => candidate.id !== entry.id); })}>删除经历</button></div>
      </div>)}
      {["experience", "projects", "education", "custom-entries"].includes(section.type) && <button className="small-button" type="button" onClick={() => updateSection(section.id, (item) => { item.entries.push({ id: makeId("entry"), role: "经历标题", meta: "时间 · 地点", subtitle: "", bullets: [""] }); })}>+ 添加经历</button>}
      {section.type === "skills" && <><div className="skills-editor">{section.items.map((item, index) => <div key={index}><input aria-label={`技能 ${index + 1}`} value={item} onChange={(event) => updateSection(section.id, (target) => { target.items[index] = event.target.value; })} /><button type="button" className="icon-button" title="删除技能" onClick={() => updateSection(section.id, (target) => { target.items.splice(index, 1); })}>×</button></div>)}</div><button className="small-button" type="button" onClick={() => updateSection(section.id, (item) => { item.items.push("新技能"); })}>+ 添加技能</button></>}
      {!section.entries.length && !["experience", "projects", "education", "custom-entries", "skills"].includes(section.type) && <textarea className="section-content" value={section.content} onChange={(event) => updateSection(section.id, (item) => { item.content = event.target.value; })} />}
    </section>)}
  </div>;
}
