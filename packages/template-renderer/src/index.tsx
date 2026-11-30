import React, { type CSSProperties } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { fontPairs, themes } from "@vitafold/design-tokens";
import { orderedSections } from "@vitafold/layout-engine";
import type { Entry, ResumeDocument, Section } from "@vitafold/resume-schema";

const iconText: Record<string, string> = {
  none: "", user: "●", briefcase: "▣", folder: "▤", education: "◆", spark: "✦", award: "★", text: "§"
};

function EntryView({ entry }: { entry: Entry }) {
  return <div className="vf-entry">
    <div className="vf-entry-top"><strong>{entry.role}</strong><span>{entry.meta}</span></div>
    {entry.subtitle && <p className="vf-subtitle">{entry.subtitle}</p>}
    {entry.bullets.length > 0 && <ul>{entry.bullets.map((bullet, index) => <li key={index}>{bullet}</li>)}</ul>}
  </div>;
}

interface PreviewInteraction {
  selectedSectionId?: string;
  onSelectSection?: (id: string) => void;
  onSelectProfile?: () => void;
}

function SectionView({ section, ats, selectedSectionId, onSelectSection }: { section: Section; ats: boolean } & PreviewInteraction) {
  const style = {
    textAlign: section.layout.align,
    marginBottom: `${section.style.spacing}px`,
    "--vf-section-accent": section.style.color || "var(--vf-accent)"
  } as CSSProperties;
  const selected = selectedSectionId === section.id;
  return <section
    className={`vf-section vf-span-${section.layout.span}${onSelectSection ? " vf-preview-selectable" : ""}${selected ? " vf-preview-selected" : ""}`}
    style={style}
    data-section-id={section.id}
    onClick={onSelectSection ? () => onSelectSection(section.id) : undefined}
    onKeyDown={onSelectSection ? (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelectSection(section.id); } } : undefined}
    role={onSelectSection ? "button" : undefined}
    tabIndex={onSelectSection ? 0 : undefined}
    aria-label={onSelectSection ? `编辑${section.title}` : undefined}
  >
    <h3>{!ats && section.style.icon !== "none" && <span className="vf-icon" aria-hidden="true">{iconText[section.style.icon] || "§"}</span>}{section.title}</h3>
    {section.entries.length > 0 && section.entries.map((entry) => <EntryView entry={entry} key={entry.id} />)}
    {section.type === "skills" && <div className="vf-skills">{section.items.map((item, index) => <span key={index}>{item}</span>)}</div>}
    {!section.entries.length && section.type !== "skills" && <p className="vf-copy">{section.content}</p>}
  </section>;
}

export function ResumeDocumentView({ document, selectedSectionId, onSelectSection, onSelectProfile, flowMode = "single", previewOverflow = false }: { document: ResumeDocument } & PreviewInteraction & { flowMode?: "single" | "preview" | "multi"; previewOverflow?: boolean }) {
  const theme = themes[document.theme];
  const style = {
    "--vf-accent": theme.accent,
    "--vf-soft": theme.soft,
    "--vf-font": fontPairs[document.fontPair],
    "--vf-page-height": document.pageSize === "A4" ? "297mm" : "279.4mm"
  } as CSSProperties;
  const ats = document.template === "ats";
  const profileSelected = selectedSectionId === "profile";
  const flowClass = flowMode === "single" ? "" : ` vf-flow vf-flow-${flowMode}`;
  return <article id="resume-sheet" className={`vf-page vf-${document.template} vf-density-${document.density} vf-${document.pageSize.toLowerCase()}${flowClass}${previewOverflow ? " vf-preview-overflow" : ""}`} style={style} aria-label="简历页面">
    <header
      className={`vf-header${onSelectProfile ? " vf-preview-selectable" : ""}${profileSelected ? " vf-preview-selected" : ""}`}
      data-profile-editor="true"
      onClick={onSelectProfile}
      onKeyDown={onSelectProfile ? (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelectProfile(); } } : undefined}
      role={onSelectProfile ? "button" : undefined}
      tabIndex={onSelectProfile ? 0 : undefined}
      aria-label={onSelectProfile ? "编辑个人信息" : undefined}
    >
      <div><h1>{document.profile.name}</h1><p className="vf-role">{document.profile.role}</p></div>
      {!ats && <div className="vf-monogram" aria-hidden="true">{document.profile.name.slice(0, 1) || "V"}</div>}
      <div className="vf-contact">
        {document.profile.email && <span>{!ats && "✉ "}{document.profile.email}</span>}
        {document.profile.phone && <span>{!ats && "☎ "}{document.profile.phone}</span>}
        {document.profile.location && <span>{!ats && "⌖ "}{document.profile.location}</span>}
        {document.profile.website && <span>{document.profile.website}</span>}
      </div>
    </header>
    <div className="vf-rule" />
    <main id="resume-content" className="vf-content">
      {orderedSections(document).filter((section) => section.visible).map((section) => <SectionView section={section} ats={ats} selectedSectionId={selectedSectionId} onSelectSection={onSelectSection} key={section.id} />)}
    </main>
  </article>;
}

export const resumeCss = `
*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff}.vf-page{--vf-accent:#207561;--vf-soft:#e9f2ed;width:210mm;height:297mm;padding:14mm 15mm 11mm;display:flex;flex-direction:column;overflow:hidden;color:#263a3c;background:#fff;font-family:var(--vf-font);font-size:10.5pt;line-height:1.45;print-color-adjust:exact;-webkit-print-color-adjust:exact}.vf-page.vf-letter{width:215.9mm;height:279.4mm}.vf-header{display:grid;grid-template-columns:minmax(0,1fr) 12mm;gap:2mm 4mm;align-items:start}.vf-header h1{margin:0;color:#183638;font-size:25pt;line-height:1.15;letter-spacing:.01em}.vf-role{margin:1.5mm 0 0;color:var(--vf-accent);font-size:11.5pt;font-weight:650}.vf-monogram{width:11mm;height:11mm;display:grid;place-items:center;border:1px solid var(--vf-accent);border-radius:50%;color:var(--vf-accent);background:var(--vf-soft);font-size:15pt;font-weight:700}.vf-contact{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:1mm 4mm;margin-top:2mm;color:#657779;font-size:8.5pt}.vf-rule{height:1px;flex:none;margin:4mm 0 3mm;background:#dce6e1;border-top:1px solid var(--vf-accent)}.vf-content{flex:1 1 auto;min-height:0;overflow:hidden}.vf-section{margin:0 0 10px;break-inside:avoid;page-break-inside:avoid}.vf-preview-selectable{cursor:pointer;outline:2px solid transparent;outline-offset:2mm;border-radius:1mm}.vf-preview-selectable:hover{outline-color:#9ac3b2}.vf-preview-selectable:focus-visible,.vf-preview-selected{outline-color:var(--vf-accent)!important}.vf-section h3{display:flex;align-items:center;gap:2mm;margin:0 0 2mm;padding-bottom:1mm;border-bottom:1px solid #e1e8e4;color:var(--vf-section-accent,var(--vf-accent));font-size:11pt;line-height:1.2}.vf-icon{width:4mm;text-align:center;font-size:8pt}.vf-entry{margin:0 0 3mm}.vf-entry:last-child{margin-bottom:0}.vf-entry-top{display:flex;justify-content:space-between;align-items:baseline;gap:3mm}.vf-entry-top strong{color:#2d4447;font-size:10.5pt}.vf-entry-top span{flex:none;color:#7c898b;font-size:8.5pt}.vf-subtitle{margin:.5mm 0 0;color:#657779;font-size:9pt}.vf-entry ul{margin:1mm 0 0;padding-left:4.5mm;color:#4d6165;font-size:9.5pt;line-height:1.45}.vf-entry li{margin:.4mm 0;padding-left:.5mm}.vf-entry li::marker{color:var(--vf-section-accent,var(--vf-accent))}.vf-copy{margin:0;color:#4d6165;font-size:9.5pt;line-height:1.55;white-space:pre-wrap}.vf-skills{display:flex;flex-wrap:wrap;gap:1.5mm}.vf-skills span{padding:1mm 2mm;border-radius:1mm;color:#405b58;background:var(--vf-soft);font-size:8.5pt}.vf-modern{background:linear-gradient(to bottom,var(--vf-soft) 0,var(--vf-soft) 58mm,#fff 58mm)}.vf-modern .vf-header{padding-top:2mm}.vf-modern .vf-content{display:grid;grid-template-columns:1fr 1fr;grid-auto-flow:dense;align-content:start;gap:0 7mm}.vf-modern .vf-span-2{grid-column:1/-1}.vf-modern .vf-span-1{grid-column:span 1}.vf-modern .vf-section h3{border-bottom:2px solid var(--vf-section-accent,var(--vf-accent))}.vf-ats{background:#fff;font-family:Arial,"Microsoft YaHei",sans-serif}.vf-ats .vf-header{display:block}.vf-ats .vf-header h1{font-size:23pt}.vf-ats .vf-contact{margin-top:2mm}.vf-ats .vf-rule{margin:3mm 0;border-color:#333}.vf-ats .vf-section h3{padding-bottom:1mm;border-bottom:1px solid #777;color:#263a3c;font-size:10.5pt}.vf-ats .vf-skills{display:block}.vf-ats .vf-skills span{padding:0;background:transparent}.vf-ats .vf-skills span:not(:last-child)::after{content:", "}.vf-density-compact{padding-top:11mm;padding-bottom:9mm}.vf-density-compact .vf-rule{margin-top:2.5mm;margin-bottom:2mm}.vf-density-compact .vf-section{margin-bottom:6px!important}.vf-density-compact .vf-entry{margin-bottom:2mm}.vf-density-compact .vf-entry ul,.vf-density-compact .vf-copy{font-size:9pt;line-height:1.4}.vf-flow{height:auto;min-height:297mm;position:relative;overflow:visible}.vf-flow.vf-letter{min-height:279.4mm}.vf-flow .vf-content{flex:none;overflow:visible}.vf-preview-overflow::after{content:"单页边界 · 以下内容仍会保留，可继续编辑或导出多页";position:absolute;top:var(--vf-page-height);right:0;left:0;padding-top:2mm;border-top:1px dashed #c86b50;color:#a84f47;font-size:8pt;pointer-events:none}@media print{html,body{width:auto;height:auto}.vf-page{box-shadow:none;margin:0}.vf-preview-overflow::after{display:none}}
`;

export function renderResumeHtml(document: ResumeDocument, flowMode: "single" | "multi" = "single"): string {
  const markup = renderToStaticMarkup(<ResumeDocumentView document={document} flowMode={flowMode} />);
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VitaFold</title><style>@page{size:${document.pageSize};margin:0}${resumeCss}</style></head><body>${markup}</body></html>`;
}
