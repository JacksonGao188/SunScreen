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
  toast.error(errorMessage(error));
}

/** Error toast with one action button, e.g. a shortcut to System Settings. */
export function toastErrorWithAction(
  error: AppErrorShape | string,
  actionLabel: string,
  onAction: () => void,
) {
  const message = typeof error === "string" ? error : errorMessage(error);
  toast.error(message, {
    duration: 12_000,
    action: {
      label: actionLabel,
      onClick: onAction,
    },
  });
}

function errorMessage(error: AppErrorShape): string {
  const key = `errors.${error.code}`;
  return i18n.exists(key)
    ? i18n.t(key)
    : i18n.t("errors.generic", { message: error.message });
}

export function toastInfo(message: string) {
  toast(message);
}

/** Shows a persistent loading toast; returns its id so it can be dismissed. */
export function toastLoading(message: string): string | number {
  return toast.loading(message);
}

export function toastDismiss(id: string | number) {
  toast.dismiss(id);
}

/** A toast with a single action button, used for update notifications. */
export function toastUpdate(
  message: string,
  actionLabel: string,
  onAction: () => void,
) {
  toast(message, {
    duration: 15_000,
    action: {
      label: actionLabel,
      onClick: onAction,
    },
  });
}
