/**
 * Normalizes shortcut strings from different sources into a comparable form.
 * The Rust plugin emits strings like `super+shift+KeyE`, while stored
 * accelerators use `CmdOrCtrl+Shift+E`.
 */
export function normalizeAccelerator(accelerator: string, isMac = true): string {
  if (!accelerator) return "";
  const modifiers = new Set<string>();
  let key = "";

  for (const raw of accelerator.split("+")) {
    const token = raw.trim().toLowerCase();
    if (!token) continue;
    switch (token) {
      case "cmdorctrl":
      case "commandorcontrol":
      case "commandorctrl":
      case "cmdorcontrol":
        modifiers.add(isMac ? "meta" : "ctrl");
        break;
      case "cmd":
      case "command":
      case "super":
      case "meta":
        modifiers.add("meta");
        break;
      case "ctrl":
      case "control":
        modifiers.add("ctrl");
        break;
      case "shift":
        modifiers.add("shift");
        break;
      case "alt":
      case "option":
        modifiers.add("alt");
        break;
      default:
        key = normalizeKey(token);
    }
  }

  const ordered = ["meta", "ctrl", "alt", "shift"].filter((mod) =>
    modifiers.has(mod),
  );
  return [...ordered, key].filter(Boolean).join("+");
}

function normalizeKey(token: string): string {
  if (token.startsWith("key") && token.length === 4) {
    return token.slice(3);
  }
  if (token.startsWith("digit") && token.length === 6) {
    return token.slice(5);
  }
  switch (token) {
    case "arrowup":
      return "up";
    case "arrowdown":
      return "down";
    case "arrowleft":
      return "left";
    case "arrowright":
      return "right";
    case "escape":
      return "esc";
    default:
      return token;
  }
}
