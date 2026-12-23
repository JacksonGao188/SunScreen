import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard } from "lucide-react";
import { cn } from "@/lib/utils";

function keyToken(event: KeyboardEvent): string | null {
  const code = event.code;
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (/^F\d{1,2}$/.test(code)) return code;
  if (code.startsWith("Arrow")) return code.replace("Arrow", "");
  switch (code) {
    case "Space":
      return "Space";
    case "Comma":
      return "Comma";
    case "Period":
      return "Period";
    case "Slash":
      return "Slash";
    case "Semicolon":
      return "Semicolon";
    case "Quote":
      return "Quote";
    case "BracketLeft":
      return "BracketLeft";
    case "BracketRight":
      return "BracketRight";
    case "Backquote":
      return "Backquote";
    case "Backslash":
      return "Backslash";
    case "Minus":
      return "Minus";
    case "Equal":
      return "Equal";
    case "Enter":
      return "Enter";
    case "Backspace":
      return "Backspace";
    case "Delete":
      return "Delete";
    case "Insert":
      return "Insert";
    case "Tab":
      return "Tab";
    case "Home":
      return "Home";
    case "End":
      return "End";
    case "PageUp":
      return "PageUp";
    case "PageDown":
      return "PageDown";
    default:
      return null;
  }
}

function acceleratorFromEvent(
  event: KeyboardEvent,
  isMac: boolean,
): string | null {
  const modifiers: string[] = [];
  // Keep Command/Control (and Windows/Super) distinct. Collapsing them into
  // CmdOrCtrl makes Ctrl+... on macOS register as Command+... instead, so the
  // shortcut the user just pressed would not trigger.
  if (isMac) {
    if (event.metaKey) modifiers.push("Cmd");
    if (event.ctrlKey) modifiers.push("Ctrl");
  } else {
    if (event.ctrlKey) modifiers.push("Ctrl");
    if (event.metaKey) modifiers.push("Super");
  }
  if (event.altKey) modifiers.push("Alt");
  if (event.shiftKey) modifiers.push("Shift");
  if (modifiers.length === 0) return null;
  const key = keyToken(event);
  if (!key) return null;
  return [...modifiers, key].join("+");
}

export function formatShortcut(accelerator: string, isMac: boolean): string {
  if (!accelerator) return "";
  const parts = accelerator.split("+").map((part) => {
    switch (part) {
      case "CmdOrCtrl":
        return isMac ? "⌘" : "Ctrl";
      case "Cmd":
      case "Command":
        return isMac ? "⌘" : "Cmd";
      case "Super":
      case "Meta":
        return isMac ? "⌘" : "Win";
      case "Ctrl":
      case "Control":
        return isMac ? "⌃" : "Ctrl";
      case "Shift":
        return isMac ? "⇧" : "Shift";
      case "Alt":
        return isMac ? "⌥" : "Alt";
      case "ArrowUp":
      case "Up":
        return "↑";
      case "ArrowDown":
      case "Down":
        return "↓";
      case "ArrowLeft":
      case "Left":
        return "←";
      case "ArrowRight":
      case "Right":
        return "→";
      case "Space":
        return "Space";
      case "Equal":
        return "=";
      case "Minus":
        return "-";
      case "BracketLeft":
        return "[";
      case "BracketRight":
        return "]";
      case "Comma":
        return ",";
      case "Period":
        return ".";
      case "Slash":
        return "/";
      case "Semicolon":
        return ";";
      case "Quote":
        return "'";
      case "Backquote":
        return "`";
      case "Backslash":
        return "\\";
      default:
        return part;
    }
  });
  return parts.join(isMac ? "" : " + ");
}

interface ShortcutInputProps {
  value: string;
  onChange: (accelerator: string) => void;
  isMac: boolean;
  disabled?: boolean;
  invalid?: boolean;
}

export function ShortcutInput({
  value,
  onChange,
  isMac,
  disabled,
  invalid,
}: ShortcutInputProps) {
  const { t } = useTranslation();
  const [recording, setRecording] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!recording) return;
    const stop = () => setRecording(false);
    const handler = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") {
        stop();
        return;
      }
      if (
        ["Shift", "Control", "Alt", "Meta", "CapsLock"].includes(event.key)
      ) {
        return;
      }
      const accelerator = acceleratorFromEvent(event, isMac);
      if (accelerator) {
        onChange(accelerator);
        stop();
      }
    };
    // Clicking anywhere outside this button cancels recording; this also keeps
    // only one shortcut row in recording mode at a time.
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        buttonRef.current &&
        target instanceof Node &&
        !buttonRef.current.contains(target)
      ) {
        stop();
      }
    };
    window.addEventListener("keydown", handler, true);
    window.addEventListener("pointerdown", handlePointerDown, true);
    return () => {
      window.removeEventListener("keydown", handler, true);
      window.removeEventListener("pointerdown", handlePointerDown, true);
    };
  }, [recording, onChange, isMac]);

  return (
    <button
      ref={buttonRef}
      type="button"
      dir="ltr"
      disabled={disabled}
      onClick={() => setRecording((current) => !current)}
      className={cn(
        "inline-flex h-8 min-w-[132px] items-center justify-center gap-1.5 rounded-lg border px-2.5 font-mono text-[11.5px] tabular-nums transition-colors",
        recording
          ? "border-primary/50 bg-primary/10 text-primary"
          : invalid
            ? "border-red-400/35 bg-red-400/[0.06] text-red-300"
            : "border-white/[0.08] bg-white/[0.03] text-foreground/85 hover:border-white/[0.15]",
        disabled && "opacity-50",
      )}
    >
      <Keyboard className="h-3 w-3 opacity-60" />
      {recording
        ? t("settings.pressKeys")
        : formatShortcut(value, isMac) || t("settings.recordShortcut")}
    </button>
  );
}
