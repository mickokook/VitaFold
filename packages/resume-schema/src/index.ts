import { z } from "zod";

export const profileSchema = z.object({
  name: z.string().max(120),
  role: z.string().max(200),
  email: z.string().max(200),
  phone: z.string().max(100),
  location: z.string().max(200),
  website: z.string().max(300).default("")
});

export const entrySchema = z.object({
  id: z.string(),
  role: z.string().max(500),
  meta: z.string().max(300),
  subtitle: z.string().max(500).default(""),
  bullets: z.array(z.string().max(5000)).default([])
});

export const sectionSchema = z.object({
  id: z.string(),
  type: z.string().min(1).max(80),
  title: z.string().min(1).max(200),
  order: z.number().int().nonnegative(),
  priority: z.enum(["high", "normal", "low"]),
  locked: z.boolean().default(false),
  visible: z.boolean(),
  content: z.string().max(20000).default(""),
  entries: z.array(entrySchema).default([]),
  items: z.array(z.string().max(200)).default([]),
  layout: z.object({
    span: z.union([z.literal(1), z.literal(2)]).default(2),
    align: z.enum(["left", "center", "right"]).default("left")
  }).default({ span: 2, align: "left" }),
  style: z.object({
    icon: z.string().max(40).default("text"),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    spacing: z.number().min(0).max(40).default(10)
  }).default({ icon: "text", spacing: 10 }),
  sourceRefs: z.array(z.string()).default([])
});

export const requirementMatchSchema = z.object({
  ref: z.string(),
  sectionId: z.string(),
  excerpt: z.string(),
  strength: z.enum(["strong", "weak", "missing"])
});

export const requirementSchema = z.object({
  id: z.string(),
  text: z.string(),
  kind: z.enum(["required", "preferred", "responsibility"]),
  keywords: z.array(z.string()),
  matches: z.array(requirementMatchSchema)
});

export const suggestionSchema = z.object({
  id: z.string(),
  requirementId: z.string(),
  sectionId: z.string(),
  entryId: z.string().optional(),
  field: z.enum(["content", "bullet"]),
  lineIndex: z.number().int().nonnegative().optional(),
  original: z.string(),
  proposed: z.string(),
  rationale: z.string(),
  sourceRefs: z.array(z.string()).min(1),
  status: z.enum(["pending", "accepted", "rejected"]).default("pending")
});

export const matchIssueSchema = z.object({
  requirementId: z.string(),
  severity: z.enum(["high", "medium", "low"]),
  title: z.string(),
  detail: z.string(),
  recommendation: z.string()
});

export const matchReportSchema = z.object({
  score: z.number().int().min(0).max(100),
  summary: z.string(),
  strongCount: z.number().int().nonnegative(),
  weakCount: z.number().int().nonnegative(),
  missingCount: z.number().int().nonnegative(),
  issues: z.array(matchIssueSchema)
});

export const fitReportSchema = z.object({
  fits: z.boolean(),
  pageCount: z.number().int().positive(),
  percent: z.number().nonnegative(),
  actions: z.array(z.object({
    type: z.enum(["compact", "hide", "unresolved"]),
    sectionId: z.string().optional(),
    description: z.string()
  })),
  hiddenSectionIds: z.array(z.string()),
  measuredAt: z.string()
});

export const resumeDocumentSchema = z.object({
  profile: profileSchema,
  sections: z.array(sectionSchema),
  theme: z.enum(["forest", "ocean", "clementine", "plum", "graphite"]),
  template: z.enum(["standard", "modern", "ats"]),
  fontPair: z.enum(["modern", "classic", "readable"]),
  density: z.enum(["normal", "compact"]),
  pageSize: z.enum(["A4", "Letter"]).default("A4"),
  fitReport: fitReportSchema.nullable().default(null)
});

export const resumeVersionSchema = resumeDocumentSchema.extend({
  id: z.string(),
  title: z.string().min(1).max(300),
  jd: z.string().max(50000),
  requirements: z.array(requirementSchema).default([]),
  suggestions: z.array(suggestionSchema).default([]),
  matchReport: matchReportSchema.nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const userSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  name: z.string().max(120),
  createdAt: z.string()
});

export const revisionSchema = z.object({
  id: z.string(),
  versionId: z.string(),
  branchId: z.string().nullable().default(null),
  parentId: z.string().nullable().default(null),
  mergeParentId: z.string().nullable().default(null),
  label: z.string(),
  snapshot: resumeVersionSchema,
  createdAt: z.string()
});

export type Profile = z.infer<typeof profileSchema>;
export type Entry = z.infer<typeof entrySchema>;
export type Section = z.infer<typeof sectionSchema>;
export type ResumeDocument = z.infer<typeof resumeDocumentSchema>;
export type ResumeVersion = z.infer<typeof resumeVersionSchema>;
export type Requirement = z.infer<typeof requirementSchema>;
export type Suggestion = z.infer<typeof suggestionSchema>;
export type MatchIssue = z.infer<typeof matchIssueSchema>;
export type MatchReport = z.infer<typeof matchReportSchema>;
export type FitReport = z.infer<typeof fitReportSchema>;
export type User = z.infer<typeof userSchema>;
export type Revision = z.infer<typeof revisionSchema>;

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function normalizeDocument(document: ResumeDocument): ResumeDocument {
  document.sections.forEach((section, index) => { section.order = index; });
  return resumeDocumentSchema.parse(document);
}

export function createEmptyLibrary(): ResumeDocument {
  return {
    profile: { name: "", role: "", email: "", phone: "", location: "", website: "" },
    theme: "forest",
    template: "standard",
    fontPair: "modern",
    density: "normal",
    pageSize: "A4",
    fitReport: null,
    sections: [
      { id: "summary", type: "summary", title: "个人简介", order: 0, priority: "high", locked: false, visible: true, content: "", entries: [], items: [], layout: { span: 2, align: "left" }, style: { icon: "user", spacing: 10 }, sourceRefs: [] },
      { id: "experience", type: "experience", title: "工作经历", order: 1, priority: "high", locked: false, visible: true, content: "", entries: [], items: [], layout: { span: 2, align: "left" }, style: { icon: "briefcase", spacing: 10 }, sourceRefs: [] },
      { id: "projects", type: "projects", title: "项目经历", order: 2, priority: "normal", locked: false, visible: true, content: "", entries: [], items: [], layout: { span: 2, align: "left" }, style: { icon: "folder", spacing: 10 }, sourceRefs: [] },
      { id: "education", type: "education", title: "教育经历", order: 3, priority: "normal", locked: false, visible: true, content: "", entries: [], items: [], layout: { span: 2, align: "left" }, style: { icon: "education", spacing: 10 }, sourceRefs: [] },
      { id: "skills", type: "skills", title: "技能", order: 4, priority: "normal", locked: false, visible: true, content: "", entries: [], items: [], layout: { span: 2, align: "left" }, style: { icon: "spark", spacing: 10 }, sourceRefs: [] },
      { id: "certificates", type: "certificates", title: "证书与奖项", order: 5, priority: "low", locked: false, visible: true, content: "", entries: [], items: [], layout: { span: 2, align: "left" }, style: { icon: "award", spacing: 10 }, sourceRefs: [] }
    ]
  };
}

export function createDemoLibrary(): ResumeDocument {
  const library = createEmptyLibrary();
  library.profile = {
    name: "林知夏",
    role: "产品经理 / B2B SaaS",
    email: "lin.zhixia@email.com",
    phone: "+86 138 0000 2468",
    location: "上海 · 可远程",
    website: ""
  };
  library.sections[0].content = "7 年企业软件产品经验，专注复杂工作流与数据产品。擅长从客户研究、产品策略到落地增长的完整闭环，曾服务 2,000+ 家中大型企业。";
  library.sections[1].entries = [
    { id: "exp-1", role: "高级产品经理 · 云杉协作", meta: "2022.06 — 至今 · 上海", subtitle: "企业协作与流程平台 · 120 人团队", bullets: ["主导审批与知识协作产品线，重构 4 个高频流程；关键任务完成率提升 28%。", "基于 36 次客户访谈建立需求分层机制，推动 3 项企业版能力落地，续费率提升 9 个百分点。"] },
    { id: "exp-2", role: "产品经理 · 轻舟科技", meta: "2019.07 — 2022.05 · 杭州", subtitle: "面向中小团队的项目管理 SaaS", bullets: ["负责从 0 到 1 的项目复盘与报表模块，首年覆盖 800+ 付费团队。", "与设计、研发建立双周验证节奏，将需求交付周期缩短 24%。"] }
  ];
  library.sections[2].entries = [{ id: "project-1", role: "智能工作流搭建器", meta: "2024.02 — 2024.09", subtitle: "产品负责人 · 云杉协作", bullets: ["将 12 类常用审批场景抽象为可配置节点，客户自助搭建比例达到 63%。"] }];
  library.sections[3].entries = [{ id: "edu-1", role: "浙江大学 · 工业设计", meta: "2015 — 2019", subtitle: "工学学士", bullets: [] }];
  library.sections[4].items = ["产品策略", "用户研究", "B 端 SaaS", "SQL", "数据分析", "Figma", "敏捷协作"];
  library.sections[5].content = "PMP 项目管理专业人士认证 · 2021\n云杉协作年度客户价值奖 · 2023";
  return library;
}

export function createVersionFromLibrary(library: ResumeDocument, title = "未命名投递版本", jd = ""): ResumeVersion {
  const now = new Date().toISOString();
  const document = clone(library);
  document.fitReport = null;
  return { ...document, id: makeId("version"), title, jd, requirements: [], suggestions: [], matchReport: null, createdAt: now, updatedAt: now };
}

export function createBlankVersion(title: string, template: ResumeVersion["template"] = "standard"): ResumeVersion {
  const document = createEmptyLibrary();
  document.template = template;
  document.fontPair = template === "ats" ? "readable" : template === "standard" ? "classic" : "modern";
  return createVersionFromLibrary(document, title);
}

export function getEntry(document: ResumeDocument, ref: string): { section: Section; entry: Entry } | undefined {
  for (const section of document.sections) {
    const entry = section.entries.find((item) => item.id === ref);
    if (entry) return { section, entry };
  }
  return undefined;
}

export function entryText(entry: Entry): string {
  return [entry.role, entry.meta, entry.subtitle, ...entry.bullets].filter(Boolean).join("\n");
}

export function applySuggestionToDocument(version: ResumeVersion, suggestion: Suggestion): ResumeVersion {
  const next = clone(version);
  const section = next.sections.find((item) => item.id === suggestion.sectionId);
  if (!section) throw new Error("建议对应的模块不存在");
  if (suggestion.field === "content") {
    section.content = suggestion.proposed;
  } else {
    const entry = section.entries.find((item) => item.id === suggestion.entryId);
    if (!entry || suggestion.lineIndex === undefined || !entry.bullets[suggestion.lineIndex]) {
      throw new Error("建议对应的原始经历不存在");
    }
    entry.bullets[suggestion.lineIndex] = suggestion.proposed;
  }
  section.sourceRefs = [...new Set([...section.sourceRefs, ...suggestion.sourceRefs])];
  next.fitReport = null;
  return next;
}
