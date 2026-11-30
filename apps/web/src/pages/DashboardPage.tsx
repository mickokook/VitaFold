import { Link } from "react-router-dom";
import { useApp } from "@/components/AppProvider";
import { CreateVersionForm } from "@/components/CreateVersionForm";
import { VersionCard } from "@/components/VersionCard";

export default function DashboardPage() {
  const { user, versions } = useApp();
  return <section className="dashboard-page">
    <div className="page-title"><div><span className="eyebrow">工作台</span><h1>{user?.name ? `${user.name}，继续你的投递` : "继续你的岗位投递"}</h1><p>创建或导入一份简历，再用分支、提交和 AI 完成岗位适配。</p></div></div>
    <div className="dashboard-grid">
      <section className="dashboard-create"><span className="eyebrow">新建或导入简历</span><h2>从一份简历开始</h2><p>选择模板后创建空白简历，或导入现有文件。每份简历默认创建 main 分支。</p><CreateVersionForm /></section>
      <section className="dashboard-library"><span className="eyebrow">版本管理</span><h2>像管理代码一样管理简历</h2><p>手动编辑保存为草稿，确认后提交。为不同岗位创建分支，比较修改内容，再逐条解决冲突并合并。</p><Link className="primary" to="/versions">管理我的简历</Link></section>
    </div>
    <section className="dashboard-recent"><div className="section-heading"><div><span className="eyebrow">最近编辑</span><h2>{versions.length ? "继续一份简历" : "从第一份简历开始"}</h2></div>{versions.length > 0 && <Link to="/versions">查看全部 {versions.length} 份简历</Link>}</div>{versions.length ? <div className="version-cards">{versions.slice(0, 3).map((item) => <VersionCard key={item.id} item={item} />)}</div> : <div className="dashboard-empty"><p>还没有简历。选择模板后创建空白简历，或直接导入现有文件。</p></div>}</section>
    <div className="dashboard-steps"><div><span>1</span><strong>创建或导入</strong><p>选择三种模板之一，建立 main 分支。</p></div><div><span>2</span><strong>编辑与 AI 分析</strong><p>保存草稿、计算匹配度或生成岗位适配修改。</p></div><div><span>3</span><strong>提交与合并</strong><p>确认差异后提交，合并分支并导出 PDF。</p></div></div>
  </section>;
}
