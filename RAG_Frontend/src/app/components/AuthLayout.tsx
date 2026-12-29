import { Moon, Sparkles, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import type { ReactNode } from "react";

interface AuthLayoutProps {
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
  brand?: ReactNode;
}

export function AuthLayout({ title, description, children, footer, brand }: AuthLayoutProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const ThemeIcon = resolvedTheme === "dark" ? Sun : Moon;

  return (
    <main className={`relative min-h-screen bg-background text-foreground ${brand ? "grid grid-cols-1 md:grid-cols-2" : "flex items-center justify-center px-4 py-10"}`}>
      <button
        type="button"
        onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
        className={brand
          ? "absolute right-4 top-4 z-10 flex size-10 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-accent"
          : "absolute right-4 top-4 rounded-lg border border-border bg-card p-2 text-foreground"}
        aria-label={resolvedTheme === "dark" ? "Chuyển sang light mode" : "Chuyển sang dark mode"}
        title={resolvedTheme === "dark" ? "Chuyển sang light mode" : "Chuyển sang dark mode"}
      >
        <ThemeIcon size={16} strokeWidth={1.75} />
      </button>

      {brand && (
        <aside className="flex min-h-[280px] items-center justify-center bg-surface px-8 py-12 text-center md:min-h-screen md:px-10 lg:px-16">
          <div className="flex max-w-lg flex-col items-center gap-6">
            {brand}
          </div>
        </aside>
      )}

      <section className={brand
        ? "flex w-full items-center justify-center px-6 py-20 sm:px-10"
        : "w-full max-w-md rounded-2xl border border-border bg-card p-6 sm:p-8"}>
        <div className={brand ? "w-full max-w-md" : ""}>
          {!brand && (
            <div className="mb-6 text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                <Sparkles size={24} strokeWidth={1.75} />
              </div>
              <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            </div>
          )}
          {brand && (
            <header className="mb-8">
              <h1 className="text-[26px] font-semibold tracking-tight">{title}</h1>
              <p className="mt-2 text-sm text-muted-foreground">{description}</p>
            </header>
          )}
          {children}
          <div className={brand ? "mt-6 text-center" : "mt-4 text-center"}>{footer}</div>
        </div>
      </section>
    </main>
  );
}
