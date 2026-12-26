import { useNotificationState } from "../hooks/useNotificationState";
import { Brain, ChevronRight, FileText, LayoutDashboard, BookOpen, History, LogOut, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { useApp } from "../context/AppContext";
import { listWorkspaces, Workspace } from "../services/api";

export function Layout() {
  const { logout, user, token } = useApp();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 768);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [error, setError] = useNotificationState<string>("");
  useEffect(() => {
    let live = true;
    const refresh = () => { if (token) listWorkspaces().then(w => { if (live) { setWorkspaces(w); setError(""); } }).catch(e => { if (live) setError(e.message); }); };
    refresh(); window.addEventListener("workspaces-updated", refresh);
    return () => { live = false; window.removeEventListener("workspaces-updated", refresh); };
  }, [token, location.pathname]);
  const items = [{ to: "/dashboard", label: "Tổng quan", icon: LayoutDashboard }, { to: "/documents", label: "Kho tài liệu", icon: FileText }, { to: "/workspaces", label: "Góc học tập", icon: BookOpen }, { to: "/history", label: "Lịch sử học tập", icon: History }];
  return <div className="flex h-screen overflow-hidden bg-background">
    <aside className="flex flex-col shrink-0 transition-all duration-300" style={{ width: sidebarOpen ? 240 : 56, background: "var(--sidebar)", borderRight: "1px solid var(--sidebar-border)" }}>
      <div className="flex items-center gap-3 px-3 py-5 shrink-0 border-b border-sidebar-border"><Brain className="text-white shrink-0" size={24} />{sidebarOpen && <div><div className="text-white text-[15px] font-semibold">LearnSphere</div><div className="text-xs text-neutral-400">Personalized AI Learning</div></div>}</div>
      <nav className="flex-1 overflow-y-auto px-2 py-4 space-y-1" aria-label="Điều hướng chính">
        {items.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end className={({ isActive }) => `flex gap-3 items-center rounded-lg px-2 py-2.5 text-sm ${isActive ? "bg-sidebar-primary text-white" : "text-sidebar-foreground hover:bg-sidebar-accent"}`} title={label}><Icon size={18} className="shrink-0" />{sidebarOpen && label}</NavLink>)}
        {sidebarOpen && <div className="pt-4 space-y-1"><p className="text-xs text-neutral-400 px-2 mb-2">GÓC CỦA BẠN</p>{workspaces.map(w => <NavLink key={w.id} to={`/workspaces/${w.id}`} className={({ isActive }) => `block rounded-lg px-3 py-2 text-sm truncate ${isActive ? "bg-sidebar-primary text-white" : "text-sidebar-foreground"}`}>{w.name}</NavLink>)}<NavLink to="/workspaces" className="flex items-center gap-2 text-sm text-neutral-300 p-2"><Plus size={15} /> Tạo góc học tập</NavLink></div>}
      </nav>
      <button aria-label={sidebarOpen ? "Thu gọn thanh điều hướng" : "Mở thanh điều hướng"} className="border-t border-sidebar-border py-3 flex justify-center text-neutral-400" onClick={() => setSidebarOpen(s => !s)}><ChevronRight size={16} style={{ transform: sidebarOpen ? "rotate(180deg)" : undefined }} /></button>
    </aside>
    <div className="flex flex-col flex-1 min-w-0 overflow-hidden"><header className="h-[60px] shrink-0 border-b bg-card px-4 sm:px-6 flex items-center justify-between gap-3"><h1 className="text-base font-semibold truncate">{items.find(i => i.to === location.pathname)?.label || "Góc học tập"}</h1><div className="flex items-center gap-3 min-w-0"><span className="text-sm truncate max-w-40">{user?.full_name}</span><button onClick={logout} aria-label="Đăng xuất" className="rounded-lg bg-muted p-2 text-destructive"><LogOut size={17} /></button></div></header><main className="flex-1 overflow-y-auto min-w-0"><Outlet /></main></div>
  </div>;
}
