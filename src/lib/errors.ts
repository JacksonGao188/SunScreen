import type { TFunction } from "i18next";
import type { AppErrorShape } from "@/types";
import i18n from "@/locales";

export function errorMessage(t: TFunction, error: AppErrorShape): string {
  const key = `errors.${error.code}`;
  if (i18n.exists(key)) {
    return t(key);
  }
  return t("errors.generic", { message: error.message });
}
