import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { PresetCard } from "@/components/presets/PresetCard";
import { PresetEditorDialog } from "@/components/presets/PresetEditorDialog";
import { Button } from "@/components/ui/button";
import { usePresetStore } from "@/stores/presetStore";
import {
  useDisplayStore,
  type DisplayPreviewSnapshot,
} from "@/stores/displayStore";
import {
  DEFAULT_COLOR_CONFIG,
  isSameConfig,
  type ColorConfig,
  type Preset,
} from "@/types";
import { toastError, toastSuccess } from "@/lib/toast";

export function EyeCarePage() {
  const { t } = useTranslation();
  const presets = usePresetStore((state) => state.presets);
  const applyPreset = usePresetStore((state) => state.applyPreset);
  const duplicatePreset = usePresetStore((state) => state.duplicate);
  const removePreset = usePresetStore((state) => state.remove);
  const savePreset = usePresetStore((state) => state.save);
  const activePresetId = usePresetStore((state) => state.activePresetId);
  const activeDisplayId = useDisplayStore((state) => state.activeDisplayId);
  const enabled = useDisplayStore((state) => state.enabled);
  const displays = useDisplayStore((state) => state.displays);
  const configs = useDisplayStore((state) => state.configs);
  const previewConfig = useDisplayStore((state) => state.previewConfig);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Preset | null>(null);
  const [deleting, setDeleting] = useState<Preset | null>(null);
  const previewSnapshot = useRef<
    (DisplayPreviewSnapshot & { activePresetId: string | null }) | null
  >(null);
  const previewCommitted = useRef(false);

  useEffect(() => {
    return () => {
      const snapshot = previewSnapshot.current;
      if (!snapshot || previewCommitted.current) return;
      previewSnapshot.current = null;
      void (async () => {
        await useDisplayStore.getState().restorePreview(snapshot);
        usePresetStore.setState({ activePresetId: snapshot.activePresetId });
      })();
    };
  }, []);

  const activeId =
    activeDisplayId ?? displays.find((display) => display.isPrimary)?.id;
  const activeConfig = activeId ? configs[activeId] : undefined;

  const matchingId = useMemo(() => {
    if (!enabled || !activeConfig) return null;
    // Prefer the preset the user just applied. Several built-in presets can
    // share identical parameters (Daylight and Design), so config comparison
    // alone cannot tell them apart.
    if (activePresetId) {
      const preferred = presets.find(
        (preset) =>
          preset.id === activePresetId &&
          isSameConfig(preset.config, activeConfig),
      );
      if (preferred) return preferred.id;
    }
    return (
      presets.find((preset) => isSameConfig(preset.config, activeConfig))?.id ??
      null
    );
  }, [activeConfig, activePresetId, enabled, presets]);

  const systemPresets = presets.filter((preset) => preset.isSystem);
  const customPresets = presets.filter((preset) => !preset.isSystem);

  const displayName = (preset: Preset) =>
    preset.isSystem
      ? t(`modes.${preset.id}.name`, { defaultValue: preset.name })
      : preset.name;

  const handleApply = async (preset: Preset) => {
    try {
      await applyPreset(preset);
      toastSuccess(t("toasts.presetApplied", { name: displayName(preset) }));
    } catch {
      // Reported by the global error toast.
    }
  };

  const handleDuplicate = async (preset: Preset) => {
    const copy = await duplicatePreset(
      preset.id,
      t("eyeCare.copyName", { name: displayName(preset) }),
    );
    if (copy) toastSuccess(t("toasts.presetDuplicated"));
  };

  const handleDelete = async () => {
    if (!deleting) return;
    const success = await removePreset(deleting.id);
    setDeleting(null);
    if (success) {
      toastSuccess(t("eyeCare.deleted"));
    } else {
      const error = usePresetStore.getState().error;
      if (error) toastError(error);
    }
  };

  const startPreview = (preset: Preset | null) => {
    const display = useDisplayStore.getState();
    const initialConfig =
      preset?.config ?? activeConfig ?? DEFAULT_COLOR_CONFIG;
    previewSnapshot.current = {
      configs: { ...display.configs },
      enabled: display.enabled,
      activePresetId: usePresetStore.getState().activePresetId,
    };
    previewCommitted.current = false;
    display.beginPreview();
    display.previewConfig(initialConfig);
  };

  const openCreate = () => {
    startPreview(null);
    setEditing(null);
    setEditorOpen(true);
  };

  const openEdit = (preset: Preset) => {
    startPreview(preset);
    setEditing(preset);
    setEditorOpen(true);
  };

  const handleEditorOpenChange = (open: boolean) => {
    if (open) {
      setEditorOpen(true);
      return;
    }
    const snapshot = previewSnapshot.current;
    const committed = previewCommitted.current;
    previewSnapshot.current = null;
    setEditorOpen(false);
    if (!committed && snapshot) {
      void (async () => {
        await useDisplayStore.getState().restorePreview(snapshot);
        usePresetStore.setState({ activePresetId: snapshot.activePresetId });
      })();
    }
  };

  const handleSave = async (values: {
    id?: string;
    name: string;
    description: string;
    icon: string;
    config: ColorConfig;
  }) => {
    const wasEditing = Boolean(values.id);
    const saved = await savePreset(values);
    if (!saved) {
      const error = usePresetStore.getState().error;
      if (error) toastError(error);
      return false;
    }
    previewCommitted.current = true;
    previewSnapshot.current = null;
    useDisplayStore.getState().endPreview();
    try {
      await usePresetStore.getState().applyPreset(saved);
    } catch {
      // Reported by the global error toast.
    }
    toastSuccess(
      wasEditing
        ? t("eyeCare.updated")
        : t("eyeCare.savedToast", { name: saved.name }),
    );
    return true;
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title={t("eyeCare.title")}
        subtitle={t("eyeCare.subtitle")}
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            {t("eyeCare.createPreset")}
          </Button>
        }
      />

      <section>
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary/80" />
            <h2 className="text-[14px] font-semibold text-foreground">
              {t("eyeCare.builtInModes")}
            </h2>
            <span className="text-[11px] text-muted-foreground">
              {t("eyeCare.systemPresetNote")}
            </span>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {systemPresets.map((preset) => (
            <PresetCard
              key={preset.id}
              preset={preset}
              active={preset.id === matchingId}
              onApply={(item) => void handleApply(item)}
              onDuplicate={(item) => void handleDuplicate(item)}
            />
          ))}
        </div>
      </section>

      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-foreground">
            {t("eyeCare.customPresets")}
          </h2>
          <span className="text-[11px] text-muted-foreground">
            {t("eyeCare.systemCannotEdit")}
          </span>
        </div>

        {customPresets.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title={t("eyeCare.noCustomPresets")}
            description={t("eyeCare.noCustomPresetsHint")}
            action={
              <Button variant="secondary" onClick={openCreate}>
                <Plus className="h-4 w-4" />
                {t("eyeCare.createPreset")}
              </Button>
            }
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {customPresets.map((preset) => (
              <PresetCard
                key={preset.id}
                preset={preset}
                active={preset.id === matchingId}
                onApply={(item) => void handleApply(item)}
                onEdit={openEdit}
                onDuplicate={(item) => void handleDuplicate(item)}
                onDelete={setDeleting}
              />
            ))}
          </div>
        )}
      </section>

      <PresetEditorDialog
        open={editorOpen}
        onOpenChange={handleEditorOpenChange}
        preset={editing}
        initialConfig={activeConfig}
        onPreview={previewConfig}
        onSave={handleSave}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={t("eyeCare.deleteConfirmTitle", {
          name: deleting ? displayName(deleting) : "",
        })}
        description={t("eyeCare.deleteConfirmBody")}
        destructive
        onConfirm={handleDelete}
      />
    </div>
  );
}
