// Frontend entry point. The shared design-system stylesheet (tokens + reset +
// base) comes first, so the game's own global styles land on top of it; then the
// game boots itself, and the shell registers. Everything after that belongs to a
// component — <gq-app> owns the router, the header and the session it shows, and
// <gq-play> owns the game surface and the keys and resizes that go with a game.
// The router (@lit-labs/router) matches routes with URLPattern, which Safari only
// ships from 26 on: without it every navigation throws and the shell renders
// nothing but the canvas. The polyfill installs itself only where it is missing,
// and has to run before anything could resolve a route — hence first.
import "urlpattern-polyfill";
import "./design-system/index.css";
import "./game/game.ts"; // the game's own entry: its stylesheet + the celebrations canvas
import "./components/gq-app.ts"; // registers <gq-app> (+ the header and the pages)
