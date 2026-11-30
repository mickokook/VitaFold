import { useApp } from "@/components/AppProvider";
import { CreateVersionForm } from "@/components/CreateVersionForm";
import { VersionCard } from "@/components/VersionCard";

export default function VersionsPage() {
  const { versions } = useApp();
  return <section className="versions-page"><div className="page-title"><div><span className="eyebrow">我的简历</span><h1>每份简历，都有独立的版本历史</h1><p>创建空白简历或导入文件，通过分支、提交和合并管理岗位适配过程。</p></div></div><CreateVersionForm />{versions.length ? <div className="version-cards">{versions.map((item) => <VersionCard key={item.id} item={item} />)}</div> : <div className="empty-workspace"><h2>还没有简历</h2><p>选择模板后创建空白简历，或导入现有文件。</p></div>}</section>;
}
