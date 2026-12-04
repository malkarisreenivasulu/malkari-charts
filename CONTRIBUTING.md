# Contributing

Fork, create a branch and send a focused pull request. Use synthetic minimal fixtures; never attach broker tokens, personal holdings or redistributable-only-by-license exchange captures.

Run `npm ci`, `npm run typecheck`, `npm test`, `npm run site`, `npm run test:browser`, `npm run test:advanced`, `npm run test:mobile`, `npm run test:package` and `npm run scan`. On macOS browser checks use installed Google Chrome; set `CHROME_PATH` to another Chromium binary, or install Playwright Chromium on other platforms. Format with `npx prettier --write src tests scripts demo/*.js demo/*.css demo/*.html`.

For a new indicator, document its exact seed/warm-up/tie/session conventions, add independent hand-computed or properly attributed reference fixtures, test flat/monotone/missing-data cases, and prove prefix causality. Avoid repackaging proprietary code. Respect the MIT license and any separately licensed contributions.

The public API is a preview. Describe compatibility impact in the PR, keep layout schemas versioned and preserve validate-before-mutate behavior. Report bugs with browser/version, chart options and a small synthetic dataset. Be constructive and respectful in issues and reviews.

Flow contributions must conserve volume and never infer aggressor side from OHLCV. Options changes must test global extrema outside the plot window and make unbounded loss explicit. Update the benchmark method when changing performance claims; do not equate renderer CPU with physical-device FPS.
