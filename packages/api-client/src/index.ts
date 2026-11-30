import type { ResumeDocument, ResumeVersion, Revision, Suggestion, User } from "@vitafold/resume-schema";

export interface AuthResult { token: string; user: User }
export interface VersionSummary { id: string; title: string; updatedAt: string; createdAt: string; fits: boolean | null }
export interface AiSettings { baseUrl: string; model: string; hasApiKey: boolean; source: "user" | "environment"; updatedAt: string | null }
export interface Branch { id: string; versionId: string; name: string; headRevisionId: string | null; isDefault: boolean; createdAt: string; updatedAt: string }
export interface ResumeChange { path: string; label: string; before: string; after: string }
export interface MergeConflict { path: string; label: string; base: string; current: string; incoming: string }
export interface MergeResolution { path: string; choice: "current" | "incoming" | "custom"; value?: string }
export type ResumeTemplate = "standard" | "modern" | "ats";

export class ApiClient {
  constructor(private baseUrl: string, private getToken: () => string | null | Promise<string | null>) {}

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await this.getToken();
    const headers = new Headers(init.headers);
    if (!(init.body instanceof FormData) && init.body) headers.set("content-type", "application/json");
    if (token) headers.set("authorization", `Bearer ${token}`);
    const response = await fetch(`${this.baseUrl}${path}`, { ...init, headers });
    if (!response.ok) {
      const body = await response.json().catch(() => ({ message: `请求失败 (${response.status})` }));
      throw new Error(body.message || `请求失败 (${response.status})`);
    }
    return response.json() as Promise<T>;
  }

  register(email: string, password: string, name: string) {
    return this.request<AuthResult>("/auth/register", { method: "POST", body: JSON.stringify({ email, password, name }) });
  }
  login(email: string, password: string) {
    return this.request<AuthResult>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
  }
  me() { return this.request<{ user: User }>("/auth/me"); }
  library() { return this.request<{ library: ResumeDocument }>("/library"); }
  saveLibrary(library: ResumeDocument) {
    return this.request<{ library: ResumeDocument }>("/library", { method: "PUT", body: JSON.stringify(library) });
  }
  versions() { return this.request<{ versions: VersionSummary[] }>("/versions"); }
  version(id: string) { return this.request<{ version: ResumeVersion }>(`/versions/${id}`); }
  createVersion(title: string, jd = "", template: ResumeTemplate = "standard") {
    return this.request<{ version: ResumeVersion }>("/versions", { method: "POST", body: JSON.stringify({ title, jd, template }) });
  }
  saveVersion(version: ResumeVersion, label = "保存草稿") {
    return this.request<{ version: ResumeVersion }>(`/versions/${version.id}`, { method: "PUT", body: JSON.stringify({ version, label }) });
  }
  deleteVersion(id: string) { return this.request<{ ok: true }>(`/versions/${id}`, { method: "DELETE" }); }
  revisions(id: string) { return this.request<{ revisions: Revision[] }>(`/versions/${id}/revisions`); }
  history(id: string) { return this.request<{ revisions: Revision[]; branches: Branch[]; currentBranchId: string }>(`/versions/${id}/history`); }
  branches(id: string) { return this.request<{ branches: Branch[]; currentBranchId: string }>(`/versions/${id}/branches`); }
  createBranch(id: string, name: string) {
    return this.request<{ version: ResumeVersion; branches: Branch[] }>(`/versions/${id}/branches`, { method: "POST", body: JSON.stringify({ name }) });
  }
  switchBranch(id: string, branchId: string) {
    return this.request<{ version: ResumeVersion; branches: Branch[] }>(`/versions/${id}/branches/${branchId}/switch`, { method: "POST" });
  }
  commit(id: string, version: ResumeVersion, label: string) {
    return this.request<{ version: ResumeVersion; revision: Revision }>(`/versions/${id}/commits`, { method: "POST", body: JSON.stringify({ version, label }) });
  }
  diff(id: string, candidate: ResumeVersion) {
    return this.request<{ changes: ResumeChange[] }>(`/versions/${id}/diff`, { method: "POST", body: JSON.stringify({ candidate }) });
  }
  tailor(id: string, jd: string) {
    return this.request<{ version: ResumeVersion; changes: ResumeChange[]; appliedCount: number; skippedCount: number; provider: string; warning?: string }>(`/versions/${id}/tailor`, { method: "POST", body: JSON.stringify({ jd }) });
  }
  mergePreview(id: string, sourceBranchId: string) {
    return this.request<{ version: ResumeVersion; conflicts: MergeConflict[]; sourceBranchId: string }>(`/versions/${id}/merge-preview`, { method: "POST", body: JSON.stringify({ sourceBranchId }) });
  }
  merge(id: string, sourceBranchId: string, resolutions: MergeResolution[]) {
    return this.request<{ version?: ResumeVersion; revision?: Revision; conflicts?: MergeConflict[] }>(`/versions/${id}/merge`, { method: "POST", body: JSON.stringify({ sourceBranchId, resolutions }) });
  }
  restore(id: string, revisionId: string) {
    return this.request<{ version: ResumeVersion }>(`/versions/${id}/restore/${revisionId}`, { method: "POST" });
  }
  analyze(id: string, jd: string) {
    return this.request<{ version: ResumeVersion; provider: string; warning?: string }>(`/versions/${id}/analyze`, { method: "POST", body: JSON.stringify({ jd }) });
  }
  updateSuggestion(id: string, suggestion: Suggestion) {
    return this.request<{ version: ResumeVersion }>(`/versions/${id}/suggestions/${suggestion.id}`, { method: "PATCH", body: JSON.stringify(suggestion) });
  }
  applyAllSuggestions(id: string) {
    return this.request<{ version: ResumeVersion; appliedCount: number; skippedCount: number }>(`/versions/${id}/suggestions/apply-all`, { method: "POST" });
  }
  fit(id: string) {
    return this.request<{ version: ResumeVersion }>(`/versions/${id}/fit`, { method: "POST" });
  }
  async exportPdf(id: string) {
    const token = await this.getToken();
    const response = await fetch(`${this.baseUrl}/versions/${id}/export`, { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {} });
    if (!response.ok) {
      const body = await response.json().catch(() => ({ message: "PDF 导出失败" }));
      throw new Error(body.message || "PDF 导出失败");
    }
    return { blob: await response.blob(), pageCount: Number(response.headers.get("x-vitafold-pages") || 1) };
  }
  importDocument(file: File) {
    const body = new FormData();
    body.append("file", file);
    return this.request<{ library: ResumeDocument; fileId: string; filename: string; rawText: string; warning?: string }>("/import", { method: "POST", body });
  }
  importVersion(file: File, title: string, template: ResumeTemplate) {
    const body = new FormData();
    body.append("file", file);
    body.append("title", title);
    body.append("template", template);
    return this.request<{ version: ResumeVersion; fileId: string; filename: string; rawText: string; warning?: string }>("/versions/import", { method: "POST", body });
  }
  aiSettings() { return this.request<{ settings: AiSettings }>("/settings/ai"); }
  saveAiSettings(settings: { baseUrl: string; model: string; apiKey?: string; clearApiKey?: boolean }) {
    return this.request<{ settings: AiSettings }>("/settings/ai", { method: "PUT", body: JSON.stringify(settings) });
  }
  fetchAiModels(baseUrl: string, apiKey?: string) {
    return this.request<{ models: string[] }>("/settings/ai/models", { method: "POST", body: JSON.stringify({ baseUrl, apiKey }) });
  }
  resetAiSettings() { return this.request<{ settings: AiSettings }>("/settings/ai", { method: "DELETE" }); }
  async exportAccount() {
    return this.request<{ user: User; library: ResumeDocument; versions: ResumeVersion[] }>("/account/export");
  }
  deleteAccount() { return this.request<{ ok: true }>("/account", { method: "DELETE" }); }
}
