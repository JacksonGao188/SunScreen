import { invoke } from "@tauri-apps/api/core";
import type { AppErrorShape } from "@/types";

export function isTauri(): boolean {
  return (
    typeof window !== "undefined" &&
    ("__TAURI_INTERNALS__" in window || "__TAURI__" in window)
  );
}

/**
 * Single bridge to the Rust core. In a plain browser (UI development), a
 * local mock backend keeps every screen functional.
 */
export async function call<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  if (isTauri()) {
    return invoke<T>(command, args);
  }
  const { mockInvoke } = await import("./mockBackend");
  return mockInvoke<T>(command, args);
}

export function normalizeError(error: unknown): AppErrorShape {
  if (typeof error === "object" && error !== null) {
    const maybe = error as Partial<AppErrorShape>;
    if (typeof maybe.code === "string" && typeof maybe.message === "string") {
      return { code: maybe.code, message: maybe.message };
    }
  }
  if (typeof error === "string") {
    return { code: "SYSTEM_API_ERROR", message: error };
  }
  if (error instanceof Error) {
    return { code: "SYSTEM_API_ERROR", message: error.message };
  }
  return { code: "SYSTEM_API_ERROR", message: "Unknown error" };
}
