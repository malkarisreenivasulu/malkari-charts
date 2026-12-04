# Security and data boundaries

This is a client-side chart SDK, not a credential vault or broker gateway. Never ship broker secrets in frontend bundles, URLs, screenshots, layouts or public repositories. A GitHub Pages demo cannot keep a secret. Use your own backend for private credentials and comply with your data provider's display/redistribution agreement.

The demo uses deterministic synthetic bars only. Layouts intentionally include options, studies, drawings and alert levels, not OHLCV, feeds, subscriptions or arbitrary configuration fields. Labels and IDs are user content; do not put secrets in them. The demo stores layouts only when Save layout is clicked, under `malkari-charts-layout-v1` in localStorage. CSV imports are processed locally and are not uploaded.

External data can still consume resources. Apply payload limits before parsing, validate server-side where appropriate, cap history and choose sensible Renko box sizes. `parseCSV` supports a restricted numeric OHLCV format, not arbitrary quoted spreadsheet documents. Feed providers are trusted host code and can run JavaScript; the SDK is not a sandbox for untrusted adapters or scripts.

For a security issue, use GitHub private vulnerability reporting if enabled. Do not post working credentials in a public issue. If exposure is suspected, revoke/rotate affected credentials with the provider; deleting a current file does not erase Git history.

The local secret scan is a heuristic, not proof that every possible secret is absent. Review staged changes and release contents before publishing. Nothing in this project authorizes trade execution.

The v0.2 demo also stores indicator favorites under `malkari-indicator-favorites` when you click a star. Trade inputs, option legs, evidence and benchmark fixtures are synthetic unless you explicitly supply your own data; they are not sent to a backend. Saved layouts do not include trade arrays, option legs or feed objects. Options risk outputs do not represent margin availability or execution permission.
