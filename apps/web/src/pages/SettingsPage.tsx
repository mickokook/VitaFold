import { AiSettingsPanel } from "@/components/AiSettingsPanel";
import { useApp } from "@/components/AppProvider";

export default function SettingsPage() {
  const { api, notify } = useApp();
  return <AiSettingsPanel api={api} notify={notify} />;
}
