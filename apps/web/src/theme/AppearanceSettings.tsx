// Settings → Appearance (run 6, appearance requirement 2). Choices apply at once; there is no
// Save step. Each palette card previews its own tokens. Choosing a palette switches Nexus to it,
// light or dark, outright; the card in use says Selected, and the other theme's choice, which
// the side bar's Dark mode switch goes to, says so in words.
import type { Appearance } from "@nexus/schema";
import { Icon } from "../components/Icon";
import { setAppearance, useAppearance } from "./appearance";
import { DARK, LIGHT, type PaletteInfo } from "./palettes";

const MODES: Array<{ id: Appearance["mode"]; label: string; hint: string }> = [
  { id: "light", label: "Light", hint: "Always the light theme." },
  { id: "dark", label: "Dark", hint: "Always the dark theme." },
  { id: "system", label: "Match system", hint: "Follows your computer's setting, and changes with it." },
];

export function AppearanceSettings() {
  const { appearance, theme, saveError } = useAppearance();
  return (
    <section aria-labelledby="appearance-h" id="appearance" className="set-group appearance">
      <h2 id="appearance-h">Appearance</h2>
      <fieldset className="mode-choice">
        <legend>Mode</legend>
        {MODES.map((m) => (
          <label key={m.id} className="mode-option">
            <input type="radio" name="appearance-mode" value={m.id} checked={appearance.mode === m.id} onChange={() => setAppearance({ mode: m.id })} />
            <span><strong>{m.label}</strong> <span className="muted">{m.hint}</span></span>
          </label>
        ))}
      </fieldset>
      <p className="appearance-now" role="status" data-testid="appearance-now">
        Showing the {theme} theme{appearance.mode === "system" ? ", as your computer is set to" : ""}. You can also use the Dark mode switch at the foot of the side bar.
      </p>
      {/* A palette of the theme on screen keeps the mode (Match system stays); one of the other
          theme switches to it. */}
      <PaletteGroup theme="light" title="Light palette" hint="Choose one to switch to it." items={LIGHT} value={appearance.light} showing={theme === "light"}
        onPick={(id) => setAppearance(theme === "light" ? { light: id } : { light: id, mode: "light" })} />
      <PaletteGroup theme="dark" title="Dark palette" hint="Choose one to switch to it." items={DARK} value={appearance.dark} showing={theme === "dark"}
        onPick={(id) => setAppearance(theme === "dark" ? { dark: id } : { dark: id, mode: "dark" })} />
      {saveError ? <p className="error" role="alert">Your choice is shown, but Nexus could not save it for next time: {saveError}</p> : null}
    </section>
  );
}

function PaletteGroup<Id extends string>({ theme, title, hint, items, value, showing, onPick }: { theme: "light" | "dark"; title: string; hint: string; items: Array<PaletteInfo<Id>>; value: Id; showing: boolean; onPick: (id: Id) => void }) {
  return (
    <fieldset className="palette-group">
      <legend>{title}</legend>
      <p className="muted palette-hint">{hint}</p>
      <div className="palette-cards">
        {items.map((p) => {
          const chosen = p.id === value;
          const selected = chosen && showing;
          return (
            <label key={p.id} className="palette-card" data-selected={selected ? "true" : "false"} data-kept={chosen && !showing ? "true" : undefined}>
              {/* Clicking the theme's chosen palette while the other theme shows still switches to it. */}
              <input type="radio" className="visually-hidden" name={`${theme}-palette`} value={p.id} checked={chosen} onChange={() => onPick(p.id)}
                onClick={() => { if (chosen && !showing) onPick(p.id); }} />
              <PalettePreview theme={theme} palette={p.id} />
              <span className="palette-name">{p.name}</span>
              <span className="palette-description">{p.description}</span>
              <span className="palette-selected" aria-hidden={!chosen}>
                {selected ? (<><Icon name="check" />Selected</>) : chosen ? `Kept for ${theme} mode` : null}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** A small Nexus screen drawn with the palette's own tokens: shell, panel, text, accent, selection and a pending marker. */
function PalettePreview({ theme, palette }: { theme: "light" | "dark"; palette: string }) {
  return (
    <span className="palette-preview" data-theme={theme} data-palette={palette} aria-hidden="true">
      <span className="pv-rail"><span className="pv-dot" /><span className="pv-nav pv-nav-on" /><span className="pv-nav" /><span className="pv-nav" /></span>
      <span className="pv-panel">
        <span className="pv-title">Kickoff</span>
        <span className="pv-text">Hein builds the <span className="pv-select">calendar</span> view</span>
        <span className="pv-row"><span className="pv-cite">NEX-1</span><span className="pv-pend">Pending</span></span>
        <span className="pv-button">Accept</span>
      </span>
    </span>
  );
}
