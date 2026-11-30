import { useEffect, useState } from "react";
import type { AiSettings, ApiClient } from "@vitafold/api-client";

export function AiSettingsPanel({ api, notify }: { api: ApiClient; notify: (message: string) => void }) {
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [clearApiKey, setClearApiKey] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState("");

  const applySettings = (next: AiSettings) => {
    setSettings(next);
    setBaseUrl(next.baseUrl);
    setModel(next.model);
    setApiKey("");
    setClearApiKey(false);
  };
  useEffect(() => { api.aiSettings().then((result) => applySettings(result.settings)).catch((error) => notify(error instanceof Error ? error.message : "读取模型设置失败")); }, [api]);

  const loadModels = async () => {
    setBusy("正在连接模型服务");
    try {
      const result = await api.fetchAiModels(baseUrl, clearApiKey ? "" : apiKey || undefined);
      setModels(result.models);
      if (!result.models.includes(model)) setModel(result.models[0]);
      notify(`连接成功，获取到 ${result.models.length} 个模型`);
    } catch (error) { notify(error instanceof Error ? error.message : "模型拉取失败"); } finally { setBusy(""); }
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy("正在保存");
    try {
      const result = await api.saveAiSettings({ baseUrl, model, ...(clearApiKey ? { clearApiKey: true } : apiKey ? { apiKey } : {}) });
      applySettings(result.settings);
      notify("模型配置已保存，后续 JD 分析将使用此配置");
    } catch (error) { notify(error instanceof Error ? error.message : "保存失败"); } finally { setBusy(""); }
  };
  const reset = async () => {
    if (!confirm("恢复服务端环境变量中的默认模型配置？")) return;
    setBusy("正在恢复");
    try { const result = await api.resetAiSettings(); applySettings(result.settings); setModels([]); notify("已恢复服务端默认配置"); } catch (error) { notify(error instanceof Error ? error.message : "恢复失败"); } finally { setBusy(""); }
  };

  return <section className="settings-page">
    <div className="page-title"><div><span className="eyebrow">AI 设置</span><h1>模型服务配置</h1><p>配置当前账号使用的 OpenAI 兼容接口。修改后立即应用于下一次 JD 分析。</p></div></div>
    <form className="settings-card" onSubmit={save}>
      <div className="settings-status"><span className="live-dot" /><strong>{settings?.source === "user" ? "当前使用账号自定义配置" : "当前使用服务端环境配置"}</strong><span>{settings?.hasApiKey ? "Key 已配置" : "未配置 Key，将使用本地证据分析"}</span></div>
      <label>Base URL<input type="url" required placeholder="https://api.openai.com/v1" value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} /><small>填写到 API 根路径，例如 `/v1`；模型列表会请求 `/models`。Docker 中的 localhost 会自动映射到宿主机。</small></label>
      <label>API Key<input type="password" autoComplete="new-password" placeholder={settings?.hasApiKey ? "已加密保存，留空表示不更换" : "输入模型服务 API Key"} value={apiKey} disabled={clearApiKey} onChange={(event) => setApiKey(event.target.value)} /><small>Key 经加密后保存在服务端，不会写入浏览器 localStorage，也不会通过接口回显。</small></label>
      {settings?.hasApiKey && <label className="checkbox-label"><input type="checkbox" checked={clearApiKey} onChange={(event) => setClearApiKey(event.target.checked)} />清除已保存的 Key</label>}
      <div className="model-fetch-row"><button type="button" onClick={loadModels} disabled={!baseUrl || Boolean(busy)}>测试连接并拉取模型</button><span>{models.length ? `已获取 ${models.length} 个模型` : "支持 OpenAI 兼容的 /models 接口"}</span></div>
      <label>选择模型<select required value={model} onChange={(event) => setModel(event.target.value)}>{model && !models.includes(model) && <option value={model}>{model}</option>}{models.map((item) => <option value={item} key={item}>{item}</option>)}</select><small>可直接选择拉取结果；未拉取时保留当前模型名称。</small></label>
      <div className="toolbar"><button className="primary" type="submit" disabled={!baseUrl || !model || Boolean(busy)}>保存配置</button><button type="button" onClick={reset} disabled={settings?.source !== "user" || Boolean(busy)}>恢复服务端默认</button></div>
      {busy && <p className="provider" role="status">{busy}…</p>}
    </form>
    <div className="settings-help"><h2>数据与隐私</h2><p>模型列表和生成请求均由 API 服务端发送。JD 分析只发送岗位要求和经历内容，不发送邮箱、电话等联系信息。AI 输出仍需逐条审阅后采纳。</p></div>
  </section>;
}
