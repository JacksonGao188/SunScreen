import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { installUpdate } from "@/services/updateService";
import {
  toastDismiss,
  toastError,
  toastInfo,
  toastLoading,
} from "@/lib/toast";

/**
 * Downloads and installs the pending update. The app restarts automatically
 * when the installer takes over, so a normal return means no update was
 * pending after all.
 */
export function useUpdateInstaller(): () => Promise<void> {
  const { t } = useTranslation();
  return useCallback(async () => {
    const loadingId = toastLoading(t("settings.updateDownloading"));
    try {
      await installUpdate();
      toastDismiss(loadingId);
      toastInfo(t("settings.upToDate"));
    } catch {
      toastDismiss(loadingId);
      toastError(t("settings.updateInstallFailed"));
    }
  }, [t]);
}
