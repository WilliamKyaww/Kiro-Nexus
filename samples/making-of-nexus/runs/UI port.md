# UI port, 26 and 27 November

> Start the UI port.
>
> — Will

Then: "Make sure nothing interferes" with Astra's review. So the port was
built in a separate Git worktree, and every build and test run waited until
Astra's processes had stopped.

## What changed

- Phase 1: tokens, a drawn icon set, the shell, the floating review bar and
  the amber glow (`1d0432f`).
- Each screen's styles moved into its own stylesheet (`d9de83a`).
- Four streams ported the screens: Home and Ask; Notes and Graph; the board
  and issues; Calendar and Notifications (`b625478`).

## How it was checked

- 476 unit tests and 109 browser tests passed.
- Screenshots of every screen, in light and dark, at 1360 and 390 px.
- A fresh design review: the [[UI port design review]].

## What is left

NEX-14: `main` takes the port once the [[R7 review]] is back. Then REV-6, the
port's own review. The decisions are in [[DEC-034 The UI port]].
