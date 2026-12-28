import { Moon, Sparkles, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import type { ReactNode } from "react";

interface AuthLayoutProps {
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
}

export function AuthLayout({ title, description, children, footer }: AuthLayoutProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const ThemeIcon = resolvedTheme === "dark" ? Sun : Moon;

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-background px-4 py-10 text-foreground">
      <button
        type="button"
        onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
        className="absolute right-4 top-4 rounded-lg border border-border bg-card p-2 text-foreground"
        aria-label={resolvedTheme === "dark" ? "Chuyển sang light mode" : "Chuyển sang dark mode"}
        title={resolvedTheme === "dark" ? "Chuyển sang light mode" : "Chuyển sang dark mode"}
      >
        <ThemeIcon size={16} strokeWidth={1.75} />
      </button>
      <section className="w-full max-w-md rounded-2xl border border-border bg-card p-6 sm:p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-ai-bg text-primary-text">
            <Sparkles size={24} strokeWidth={1.75} />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        {children}
        <div className="mt-4 text-center">{footer}</div>
      </section>
    </main>
  );
}
