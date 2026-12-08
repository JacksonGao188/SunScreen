import { Outlet } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { useAppStore } from "@/stores/appStore";
import { useDisplayStore } from "@/stores/displayStore";
import { inAppFilter, previewTint } from "@/services/colorService";

export function AppShell() {
  const platform = useAppStore((state) => state.info?.platform);
  const enabled = useDisplayStore((state) => state.enabled);
  const config = useDisplayStore((state) =>
    state.activeDisplayId ? state.configs[state.activeDisplayId] : undefined,
  );

  const appOnly = platform === "ipados";
  const filter = appOnly && enabled && config ? inAppFilter(config) : undefined;
  const tint = appOnly && enabled && config ? previewTint(config) : null;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background">
      <div
        className="pointer-events-none fixed inset-0 -z-10 opacity-80"
        style={{
          backgroundImage:
            "radial-gradient(60% 50% at 15% 0%, rgba(244,166,93,0.10) 0%, transparent 60%), radial-gradient(50% 45% at 85% 10%, rgba(100,140,220,0.055) 0%, transparent 60%)",
        }}
      />
      <Sidebar />
      <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <div
          data-tauri-drag-region
          className="app-drag-region flex h-8 shrink-0 items-center justify-end px-5"
        >
          <span className="text-[10.5px] uppercase tracking-[0.18em] text-muted-foreground/30">
            SunScreen
          </span>
        </div>
        <div
          className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
          style={filter ? { filter } : undefined}
        >
          <div className="mx-auto w-full max-w-[1120px] px-8 pb-12 pt-2">
            <Outlet />
          </div>
        </div>
        {tint ? (
          <div
            className="pointer-events-none absolute inset-0 z-40 mix-blend-multiply"
            style={{ backgroundColor: tint }}
            aria-hidden
          />
        ) : null}
      </main>
    </div>
  );
}
