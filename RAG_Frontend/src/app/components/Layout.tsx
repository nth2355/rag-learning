import { useNotificationState } from "../hooks/useNotificationState";
import { FolderOpen, History, Library, LayoutDashboard, LogOut, Menu, Moon, PanelLeft, Plus, Sparkles, Sun, X } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { useApp } from "../context/AppContext";
import { listWorkspaces, Workspace } from "../services/api";
import { useTheme } from "next-themes";

export function Layout() {
  const { logout, user, token } = useApp();
  const { resolvedTheme, setTheme } = useTheme();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 768);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [error, setError] = useNotificationState<string>("");
  useEffect(() => {
    let live = true;
    const refresh = () => { if (token) listWorkspaces().then(w => { if (live) { setWorkspaces(w); setError(""); } }).catch(e => { if (live) setError(e.message); }); };
    refresh(); window.addEventListener("workspaces-updated", refresh);
    return () => { live = false; window.removeEventListener("workspaces-updated", refresh); };
  }, [token, location.pathname]);
  const items = [{ to: "/dashboard", label: "Tổng quan", icon: LayoutDashboard }, { to: "/documents", label: "Kho tài liệu", icon: Library }, { to: "/workspaces", label: "Góc học tập", icon: FolderOpen }, { to: "/history", label: "Lịch sử học tập", icon: History }];
  const toggleTheme = () => setTheme(resolvedTheme === "dark" ? "light" : "dark");
  const ThemeIcon = resolvedTheme === "dark" ? Sun : Moon;
  useEffect(() => {
    const handleResize = () => { if (window.innerWidth >= 768) setMobileNavOpen(false); };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);
  return <div className="flex h-screen overflow-hidden bg-background">
    {mobileNavOpen && <button className="fixed inset-0 z-40 bg-scrim md:hidden" aria-label="Đóng điều hướng" onClick={() => setMobileNavOpen(false)} />}
    <aside className={`fixed md:relative z-50 md:z-auto flex flex-col shrink-0 h-full transition-all duration-200 ${mobileNavOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}`} style={{ width: window.innerWidth < 768 ? 248 : sidebarOpen ? 248 : 64, background: "var(--sidebar)", borderRight: "1px solid var(--sidebar-border)" }}>
      <div className="flex items-center gap-3 px-3 py-5 shrink-0 border-b border-sidebar-border"><Sparkles className="shrink-0 text-sidebar-logo" size={24} strokeWidth={1.75} />{(sidebarOpen || window.innerWidth < 768) && <div className="min-w-0 flex-1"><div className="text-sidebar-primary-foreground text-[15px] font-semibold">mnemora</div><div className="text-xs text-sidebar-foreground">AI Learning Workspace</div></div>}<button className="ml-auto flex size-10 items-center justify-center rounded-md text-sidebar-foreground transition-colors duration-150 hover:bg-sidebar-accent md:hidden" aria-label="Đóng điều hướng" onClick={() => setMobileNavOpen(false)}><X size={18} /></button></div>
      <nav className="flex-1 overflow-y-auto px-2 py-4 space-y-1" aria-label="Điều hướng chính">
        {items.map(({ to, label, icon: Icon }) => <NavLink onClick={() => setMobileNavOpen(false)} key={to} to={to} end className={({ isActive }) => `flex items-center gap-3 rounded-md border-l-2 px-2 py-2.5 text-sm transition-colors duration-150 ${isActive ? "border-sidebar-ring bg-sidebar-primary text-sidebar-primary-foreground" : "border-transparent text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"}`} title={label}><Icon size={18} strokeWidth={1.75} className="shrink-0" />{(sidebarOpen || window.innerWidth < 768) && label}</NavLink>)}
        {(sidebarOpen || window.innerWidth < 768) && <div className="pt-4 space-y-1"><p className="text-xs text-sidebar-foreground px-2 mb-2">Góc của bạn</p>{workspaces.map(w => <NavLink onClick={() => setMobileNavOpen(false)} key={w.id} to={`/workspaces/${w.id}`} className={({ isActive }) => `block rounded-md px-3 py-2 text-sm truncate transition-colors duration-150 ${isActive ? "bg-sidebar-primary text-sidebar-primary-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent"}`}>{w.name}</NavLink>)}<NavLink onClick={() => setMobileNavOpen(false)} to="/workspaces" className="flex items-center gap-2 text-sm text-sidebar-foreground p-2 rounded-md hover:bg-sidebar-accent"><Plus size={16} strokeWidth={1.75} /> Tạo góc học tập</NavLink></div>}
      </nav>
      <button aria-label={sidebarOpen ? "Thu gọn thanh điều hướng" : "Mở thanh điều hướng"} title={sidebarOpen ? "Thu gọn thanh điều hướng" : "Mở thanh điều hướng"} className="hidden md:flex border-t border-sidebar-border py-3 justify-center text-sidebar-foreground hover:bg-sidebar-accent" onClick={() => setSidebarOpen(s => !s)}><PanelLeft size={18} strokeWidth={1.75} /></button>
    </aside>
    <div className="flex flex-col flex-1 min-w-0 overflow-hidden"><header className="h-[60px] shrink-0 border-b bg-card px-3 sm:px-6 flex items-center justify-between gap-3"><div className="flex items-center gap-2 min-w-0"><button className="flex size-10 items-center justify-center rounded-md text-foreground transition-colors duration-150 hover:bg-muted md:hidden" aria-label="Mở điều hướng" title="Mở điều hướng" onClick={() => setMobileNavOpen(true)}><Menu size={18} strokeWidth={1.75} /></button><h1 className="text-base font-semibold truncate">{items.find(i => i.to === location.pathname)?.label || "Góc học tập"}</h1></div><div className="flex items-center gap-2 min-w-0"><span className="hidden sm:block text-sm truncate max-w-40">{user?.full_name}</span><button onClick={toggleTheme} title={resolvedTheme === "dark" ? "Chuyển sang light mode" : "Chuyển sang dark mode"} aria-label={resolvedTheme === "dark" ? "Chuyển sang light mode" : "Chuyển sang dark mode"} className="flex size-10 items-center justify-center rounded-md bg-muted text-foreground transition-colors duration-150 hover:bg-accent"><ThemeIcon size={16} strokeWidth={1.75} /></button><button onClick={logout} aria-label="Đăng xuất" title="Đăng xuất" className="flex size-10 items-center justify-center rounded-md bg-muted text-error transition-colors duration-150 hover:bg-error-bg"><LogOut size={16} strokeWidth={1.75} /></button></div></header><main className="flex-1 overflow-y-auto min-w-0"><Outlet /></main></div>
  </div>;
}
