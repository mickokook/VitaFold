import { clone, type FitReport, type ResumeDocument, type Section } from "@vitafold/resume-schema";

export interface PageMeasurement {
  fits: boolean;
  pageCount: number;
  percent: number;
}

export type MeasurePage = (document: ResumeDocument) => Promise<PageMeasurement>;

export function orderedSections(document: ResumeDocument): Section[] {
  return [...document.sections].sort((a, b) => a.order - b.order);
}

export function nextFitStep(document: ResumeDocument): { document: ResumeDocument; action: FitReport["actions"][number] } | null {
  if (document.density === "normal") {
    const next = clone(document);
    next.density = "compact";
    return { document: next, action: { type: "compact", description: "压缩模块间距和留白，字号保持可读" } };
  }
  const candidates = orderedSections(document)
    .filter((section) => section.visible && !section.locked && section.priority !== "high")
    .sort((a, b) => (a.priority === b.priority ? b.order - a.order : a.priority === "low" ? -1 : 1));
  const section = candidates[0];
  if (!section) return null;
  const next = clone(document);
  const target = next.sections.find((item) => item.id === section.id);
  if (target) target.visible = false;
  return { document: next, action: { type: "hide", sectionId: section.id, description: `隐藏低相关内容：${section.title}` } };
}

export async function fitDocument(source: ResumeDocument, measure: MeasurePage): Promise<{ document: ResumeDocument; report: FitReport }> {
  let document = clone(source);
  document.fitReport = null;
  const actions: FitReport["actions"] = [];
  let measurement = await measure(document);
  const initialHidden = document.sections.filter((section) => !section.visible).map((section) => section.id);
  while (!measurement.fits) {
    const step = nextFitStep(document);
    if (!step) {
      actions.push({ type: "unresolved", description: "锁定或高优先级内容仍超出一页，请手动精简或调整优先级" });
      break;
    }
    document = step.document;
    actions.push(step.action);
    measurement = await measure(document);
  }
  const report: FitReport = {
    fits: measurement.fits,
    pageCount: measurement.pageCount,
    percent: measurement.percent,
    actions,
    hiddenSectionIds: [...new Set([...initialHidden, ...document.sections.filter((section) => !section.visible).map((section) => section.id)])],
    measuredAt: new Date().toISOString()
  };
  document.fitReport = report;
  return { document, report };
}

export function sectionPlainText(section: Section): string {
  if (section.entries.length) {
    return section.entries.map((entry) => [entry.role, entry.subtitle, ...entry.bullets].filter(Boolean).join("\n")).join("\n");
  }
  return section.type === "skills" ? section.items.join("、") : section.content;
}
