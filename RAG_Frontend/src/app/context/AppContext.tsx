import { useNotificationState } from "../hooks/useNotificationState";
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { DocumentInfo, listDocuments, getDashboardStats, DashboardStats, ActivityEvent } from "../services/api";

export interface Citation {
  deleted?: boolean;
  document_id?: string | null;
  source_marker: string;
  filename: string;
  page: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
  timestamp: string;
  document_ids?: number[];
}



interface UserState {
  full_name: string;
  role: "student" | "teacher";
}

interface AppContextType {
  dataError?: string;
  workspaceId?: number;
  workspaceName?: string;
  selectedDocumentIds: number[];
  setSelectedDocumentIds: (ids: number[]) => void;
  selectedDoc: string;
  setSelectedDoc: (doc: string) => void;
  documentsList: DocumentInfo[];
  loadingDocuments: boolean;
  refreshDocuments: () => Promise<void>;
  chatHistory: ChatMessage[];
  setChatHistory: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  stats: DashboardStats;
  refreshStats: () => void;

  user: UserState | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (token: string, role: "student" | "teacher", name: string) => void;
  logout: () => void;
  authLoading: boolean;
}

export const AppContext = createContext<AppContextType | undefined>(undefined);

export function AppContextProvider({ children }: { children: React.ReactNode }) {
  const [selectedDoc, setSelectedDocState] = useState<string>(() => {
    return sessionStorage.getItem("rag_selected_doc") || "Tất cả tài liệu";
  });
  const [documentsList, setDocumentsList] = useState<DocumentInfo[]>([]);
  const [loadingDocuments, setLoadingDocuments] = useState(false);
  const [dataError, setDataError] = useNotificationState<string>("");
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [stats, setStats] = useState<DashboardStats>({
    totalQuestions: 0,
    totalQuizzes: 0,
    totalFlashcards: 0,
    recentActivity: [],
    chartData: [],
  });


  const [token, setToken] = useState<string | null>(localStorage.getItem("token"));
  const [user, setUser] = useState<UserState | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);


  useEffect(() => {
    const storedToken = localStorage.getItem("token");
    const storedRole = localStorage.getItem("role") as "student" | "teacher";
    const storedName = localStorage.getItem("full_name");

    if (storedToken && storedRole && storedName) {
      setToken(storedToken);
      setUser({ full_name: storedName, role: storedRole });
    }
    setAuthLoading(false);
  }, []);


  const login = (jwtToken: string, role: "student" | "teacher", name: string) => {
    localStorage.setItem("token", jwtToken);
    localStorage.setItem("role", role);
    localStorage.setItem("full_name", name);
    setToken(jwtToken);
    setUser({ full_name: name, role: role });
  };

  const logout = () => {
    for (const key of ["token", "role", "full_name"]) localStorage.removeItem(key);
    for (const key of ["rag_selected_doc", "rag_chat_history", "rag_quiz_session"]) sessionStorage.removeItem(key);
    setToken(null);
    setUser(null);
    window.location.href = "/login";
  };

  useEffect(() => {
    const expired = () => logout();
    const storageChanged = (event: StorageEvent) => {
      if (event.key === "token" && !event.newValue) logout();
    };
    window.addEventListener("auth-expired", expired);
    window.addEventListener("storage", storageChanged);
    return () => {
      window.removeEventListener("auth-expired", expired);
      window.removeEventListener("storage", storageChanged);
    };
  }, []);

  const setSelectedDoc = (doc: string) => {
    setSelectedDocState(doc);
    sessionStorage.setItem("rag_selected_doc", doc);
  };

  const refreshDocuments = async () => {
    if (!localStorage.getItem("token")) return;
    
    setLoadingDocuments(true);
    try {
      const docs = await listDocuments();
      const ready = docs.filter(d => !d.status || ["ready", "indexed"].includes(d.status));
      setDocumentsList(ready);
      setDataError("");
      setSelectedDocState(current => {
        if (current !== "Tất cả tài liệu" && !ready.some(d => d.filename === current)) {
          sessionStorage.setItem("rag_selected_doc", "Tất cả tài liệu");
          return "Tất cả tài liệu";
        }
        return current;
      });
    } catch (err) {
      setDataError(err instanceof Error ? err.message : "Không tải được tài liệu.");
    } finally {
      setLoadingDocuments(false);
    }
  };

  const refreshStats = useCallback(async () => {
    if (!localStorage.getItem("token")) return;
    try {
      const s = await getDashboardStats();
      setStats(s);
      setDataError("");
    } catch (err) {
      setDataError(err instanceof Error ? err.message : "Không tải được thống kê.");
    }
  }, []);

  useEffect(() => {
    if (token) {
      refreshDocuments();
      refreshStats();
    }
  }, [token, refreshStats]);

  return (
    <AppContext.Provider
      value={{
        dataError,
        selectedDocumentIds: [],
        setSelectedDocumentIds: () => {},
        selectedDoc,
        setSelectedDoc,
        documentsList,
        loadingDocuments,
        refreshDocuments,
        chatHistory,
        setChatHistory,
        stats,
        refreshStats,
        user,
        token,
        isAuthenticated: !!token,
        login,
        logout,
        authLoading,
      }}
    >
      {!authLoading && children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used within an AppContextProvider");
  }
  return context;
}
