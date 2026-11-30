import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { ResumeVersion } from "@vitafold/resume-schema";
import { useApp } from "@/components/AppProvider";
import { Editor } from "@/components/Editor";

export default function VersionDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { api, loadVersions, notify } = useApp();
  const [version, setVersion] = useState<ResumeVersion | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setVersion(null);
    setError("");
    api.version(id).then((result) => { if (active) setVersion(result.version); }).catch((reason) => {
      if (!active) return;
      const message = reason instanceof Error ? reason.message : "读取失败";
      setError(message);
      notify(message);
    });
    return () => { active = false; };
  }, [api, id, notify]);
  const deleteVersion = async () => {
    if (!version || !confirm(`删除“${version.title}”及其修订历史？`)) return;
    try {
      await api.deleteVersion(version.id);
      await loadVersions();
      notify("简历已删除");
      navigate("/versions", { replace: true });
    } catch (reason) { notify(reason instanceof Error ? reason.message : "删除失败"); }
  };
  if (error) return <div className="empty-workspace"><h1>无法打开简历</h1><p>{error}</p><Link className="primary" to="/versions">返回我的简历</Link></div>;
  if (!version) return <div className="page-loading">正在打开简历…</div>;
  return <Editor version={version} api={api} onChange={setVersion} onVersionsChanged={loadVersions} onDelete={deleteVersion} notify={notify} />;
}
