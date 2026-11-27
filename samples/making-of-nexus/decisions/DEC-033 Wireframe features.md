# DEC-033: The wireframe's features, on the existing service

The features the wireframe showed with nothing behind them were built with no
new dependency, because `npm install` is blocked for Kiro here:

- card order from Nexus's own `rankBetween`, not a library;
- native drag and drop, with Alt+Arrow keys;
- events at `GET /calendar/events`, because `GET /events` was already the
  live update stream;
- activity for agent changes, read from the [[DEC-007 Review journal]].

See the [[Wireframe features run]].
