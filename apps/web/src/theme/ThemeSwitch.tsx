// The quick switch in the top bar (run 6, appearance requirement 1; UI port, phase 1). A real
// switch: its name is "Dark mode" and aria-checked says whether dark is shown. The sun or moon,
// the knob and the words On or Off show the state without relying on colour; on a phone only the
// icon and the knob stay on screen. Focus stays on the button, since nothing remounts.
import { Icon } from "../components/Icon";
import { toggleTheme, useAppearance } from "./appearance";

export function ThemeSwitch() {
  const { theme } = useAppearance();
  const dark = theme === "dark";
  return (
    <button type="button" role="switch" aria-checked={dark} className="theme-switch" onClick={toggleTheme} title={dark ? "Switch to the light theme" : "Switch to the dark theme"}>
      <Icon name="sun" className="theme-sun" />
      <Icon name="moon" className="theme-moon" />
      <span className="theme-switch-label">Dark mode</span>
      <span className="theme-switch-track" aria-hidden="true"><span className="theme-switch-knob" /></span>
      <span className="theme-switch-state" aria-hidden="true">{dark ? "On" : "Off"}</span>
    </button>
  );
}
