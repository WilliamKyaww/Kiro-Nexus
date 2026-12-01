// A small on/off switch (nexus-refresh): a real switch for assistive technology, named by its
// label, with the state shown by the knob's position and fill, not by colour alone.
export function Toggle({ checked, onChange, label, disabled, size = "md", title }: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
  size?: "sm" | "md";
  title?: string;
}) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} aria-label={label} title={title ?? label} disabled={disabled}
      className={`toggle toggle-${size}${checked ? " is-on" : ""}`}
      onClick={(e) => { e.stopPropagation(); onChange(!checked); }}
    >
      <span className="toggle-knob" aria-hidden="true" />
    </button>
  );
}
