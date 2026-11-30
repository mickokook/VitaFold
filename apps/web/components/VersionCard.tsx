import { Link } from "react-router-dom";
import type { VersionSummary } from "@vitafold/api-client";

export function VersionCard({ item }: { item: VersionSummary }) {
  return <Link to={`/versions/${item.id}`}><span className="version-card-icon">V</span><strong>{item.title}</strong><small>更新于 {new Date(item.updatedAt).toLocaleString("zh-CN")}</small><span className={item.fits === false ? "status-bad" : "status-ok"}>{item.fits === null ? "尚未测量" : item.fits ? "已适配一页" : "需要取舍"}</span></Link>;
}
