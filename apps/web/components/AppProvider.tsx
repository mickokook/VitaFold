import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiClient, type VersionSummary } from "@vitafold/api-client";
import type { User } from "@vitafold/resume-schema";

const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:3001";

type AppContextValue = {
  api: ApiClient;
  token: string;
  initialized: boolean;
  user: User | null;
  versions: VersionSummary[];
  loading: string;
  message: string;
  authenticate: (mode: "login" | "register", email: string, password: string, name?: string) => Promise<void>;
  logout: () => void;
  loadVersions: () => Promise<void>;
  notify: (message: string) => void;
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState("");
  const [initialized, setInitialized] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [versions, setVersions] = useState<VersionSummary[]>([]);
  const [loading, setLoading] = useState("");
  const [message, setMessage] = useState("");
  const messageTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const api = useMemo(() => new ApiClient(apiUrl, () => token || null), [token]);

  const notify = useCallback((text: string) => {
    setMessage(text);
    clearTimeout(messageTimer.current);
    messageTimer.current = setTimeout(() => setMessage(""), 4500);
  }, []);
  const loadVersions = useCallback(async () => {
    const result = await api.versions();
    setVersions(result.versions);
  }, [api]);

  useEffect(() => {
    setToken(localStorage.getItem("vitafold-token") || "");
    setInitialized(true);
    return () => clearTimeout(messageTimer.current);
  }, []);

  useEffect(() => {
    if (!initialized) return;
    if (!token) {
      setUser(null);
      setVersions([]);
      return;
    }
    let active = true;
    setLoading("正在载入工作区");
    api.me().then(async (result) => {
      if (!active) return;
      setUser(result.user);
      const versionsResult = await api.versions();
      if (!active) return;
      setVersions(versionsResult.versions);
    }).catch((error) => {
      if (!active) return;
      localStorage.removeItem("vitafold-token");
      setToken("");
      notify(error instanceof Error ? error.message : "登录已失效");
    }).finally(() => { if (active) setLoading(""); });
    return () => { active = false; };
  }, [api, initialized, token, notify]);

  const authenticate = async (mode: "login" | "register", email: string, password: string, name = "") => {
    setLoading(mode === "login" ? "登录中" : "创建账号中");
    try {
      const result = mode === "login" ? await api.login(email, password) : await api.register(email, password, name);
      localStorage.setItem("vitafold-token", result.token);
      setUser(result.user);
      setToken(result.token);
    } catch (error) {
      notify(error instanceof Error ? error.message : "认证失败");
      throw error;
    } finally { setLoading(""); }
  };
  const logout = () => {
    localStorage.removeItem("vitafold-token");
    setToken("");
    setUser(null);
    setVersions([]);
  };

  return <AppContext.Provider value={{ api, token, initialized, user, versions, loading, message, authenticate, logout, loadVersions, notify }}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp 必须在 AppProvider 中使用");
  return context;
}
