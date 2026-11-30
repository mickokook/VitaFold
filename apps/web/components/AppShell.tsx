import { Link, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useApp } from "./AppProvider";
import { AuthScreen } from "./AuthScreen";

export function AppShell({ children }: { children: ReactNode }) {
  const { api, initialized, user, versions, loading, message, logout, notify } = useApp();
  const pathname = useLocation().pathname;
  if (!initialized) return <div className="center-screen">VitaFold</div>;
  if (!user) return <AuthScreen />;

  const exportAccount = async () => {
    try {
      const data = await api.exportAccount();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "vitafold-personal-data.json";
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) { notify(error instanceof Error ? error.message : "导出失败"); }
  };
  const deleteAccount = async () => {
    if (!confirm("永久删除账号、所有简历、分支提交和上传文件？此操作无法撤销。")) return;
    try { await api.deleteAccount(); logout(); } catch (error) { notify(error instanceof Error ? error.message : "删除失败"); }
  };
  const editorRoute = /^\/versions\/[^/]+/.test(pathname);

  return <div className="app-shell">
    <header className="topbar"><Link className="brand" to="/"><span className="brand-mark">V</span><strong>VitaFold</strong></Link><span className="brand-tagline">Your story. One page.</span><div className="account-actions"><span>{user.name || user.email}</span><Link className={pathname === "/settings" ? "active" : ""} to="/settings">模型设置</Link><button type="button" onClick={exportAccount}>导出个人数据</button><button type="button" onClick={logout}>退出</button></div></header>
    <div className={editorRoute ? "app-body editor-route" : "app-body"}>{!editorRoute && <aside className="sidebar"><nav><Link className={pathname === "/" ? "active" : ""} to="/">工作台</Link><Link className={pathname.startsWith("/versions") ? "active" : ""} to="/versions">我的简历 <span>{versions.length}</span></Link></nav><div className="sidebar-label">最近编辑</div>{versions.slice(0, 6).map((item) => <Link className="recent-version" key={item.id} to={`/versions/${item.id}`}><strong>{item.title}</strong><small>{new Date(item.updatedAt).toLocaleDateString("zh-CN")}</small></Link>)}<div className="sidebar-bottom"><Link className={pathname === "/settings" ? "active" : ""} to="/settings">模型设置</Link><span>数据保存在你的账号中</span><button type="button" className="danger-text" onClick={deleteAccount}>删除账号与全部数据</button></div></aside>}
      <main className="main-area">{children}</main>
    </div>
    {(loading || message) && <div className="toast" role="status">{loading || message}</div>}
  </div>;
}
