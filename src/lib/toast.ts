import { toast } from "sonner";
import type { AppErrorShape } from "@/types";
import i18n from "@/locales";

export function toastSuccess(message: string) {
  toast.success(message);
}

export function toastError(error: AppErrorShape | string) {
  if (typeof error === "string") {
    toast.error(error);
    return;
  }
  const key = `errors.${error.code}`;
  const message = i18n.exists(key)
    ? i18n.t(key)
    : i18n.t("errors.generic", { message: error.message });
  toast.error(message);
}

export function toastInfo(message: string) {
  toast(message);
}
