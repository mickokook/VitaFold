import { useState } from "react";
import { useApp } from "./AppProvider";

export function AuthScreen() {
  const { authenticate, loading, message } = useApp();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    try { await authenticate(mode, email, password, name); } catch {}
  };
  return <main className="auth-page">
    <section className="auth-brand"><div className="brand-mark">V</div><h1>VitaFold</h1><p>Your story. One page.</p><div><h2>把完整经历，整理成岗位专属的一页。</h2><p>用分支和提交管理每次修改，AI 建议先预览差异，再由你决定是否提交。</p></div><small>一页约束 · 分支提交 · ATS 友好</small></section>
    <section className="auth-card"><h2>{mode === "login" ? "登录工作区" : "创建账号"}</h2><p>{mode === "register" ? "创建后可从空白简历开始，或导入现有文件。" : "回到工作台，继续编辑你的简历。"}</p><form onSubmit={submit}>{mode === "register" && <label>姓名<input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" /></label>}<label>邮箱<input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" /></label><label>密码<input type="password" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} /><small>至少 8 个字符</small></label><button className="primary wide" disabled={Boolean(loading)}>{loading || (mode === "login" ? "登录" : "创建账号")}</button></form><button className="text-button" onClick={() => setMode(mode === "login" ? "register" : "login")}>{mode === "login" ? "没有账号？创建账号" : "已有账号？返回登录"}</button>{message && <p className="analysis-error" role="alert">{message}</p>}</section>
  </main>;
}
