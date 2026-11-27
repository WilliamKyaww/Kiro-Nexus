# Design system

"The Decision Desk": a cool grey shell with one white work panel, hairline
borders, the platform's own fonts and a single iris accent. Agreed in the
[[2026-11-25 wireframe review]] and built into the app in the [[UI port]].

## The rules

- **The Amber Lamp Rule.** Amber is lit only while a change awaits your
  review. It is never used for warnings, priority or hover.
- **The One Iris Rule.** Iris is the only accent: for actions, for where you
  are, and for what opens elsewhere.
- **The Glyph-First Status Rule.** Status is a drawn ring: empty for To do,
  half filled for In progress, filled with a check for Done.
- **The Bar Never Covers Rule.** The review bar never hides the change it is
  showing.

## Palettes

| Light | Dark |
| --- | --- |
| Porcelain | Graphite |
| Linen | Midnight |
| Mist | Plum |

Every text pair passes 4.5:1 and every control boundary 3:1, and tests check
both in all six palettes.

## Changed after review

The [[UI port design review]] made notices neutral instead of iris, and made
the test double's mark a hollow grey square, so that it is not mistaken for
an answer's "Discrepancies" marker.
