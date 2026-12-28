# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added (Hyperliquid perp order surface, matched to the back-end and gdex.pro)

- **`hlModifyOrder`** (`POST /v1/hl/modify_order`, MCP `modify_perp_order`): change an open order. Send `triggerPrice` to move a TP/SL, `price` to re-price a resting limit, `size` to change the remaining size; fields left out keep their value. HyperLiquid replaces the order, so the result carries the new `orderId` and the `previousOrderId`.
- **`hlAddPositionTpsl`** (`POST /v1/hl/add_position_tpsl`, MCP `add_position_tpsl`): add a missing take-profit and/or stop-loss to an open position. It only adds: a side that already has a trigger is refused (move it with `hlModifyOrder`, remove it with `hlCancelOrder`).
- **`hlClosePosition`**: the gdex.pro Close button (`POST /v1/hl/place_order`) under an honest name. Closes `size` of the live position at market.
- Both new actions are validated before anything is signed (positive plain decimals, numeric order id, at least one field, an execution price needs its trigger), and their ABI encodings are pinned byte-for-byte to the back-end decoder in tests.

### Changed

- **`hlPlaceOrder` now refuses anything that is not `reduceOnly: true`**, before signing. It was documented as a simple limit order, but `/v1/hl/place_order` only closes positions: the back-end rejects non-reduce-only orders, ignores the `price` and `isLong` sent, and closes at market. The method is kept as a deprecated alias of `hlClosePosition`. For a limit order (including a reduce-only limit close) use `hlCreateOrder` with `isMarket: false`.
- **`hlUpdateLeverage` now throws a clear error instead of posting.** The back-end has no `/v1/hl/update_leverage` route. Leverage is set with the `leverage` field of `hlCreateOrder`.
- **`closePerpPosition` closes through `/v1/hl/place_order`**, as gdex.pro does, instead of a reduce-only `create_order`. The back-end sets leverage on every `create_order` (the market's maximum when none is sent), so the old path changed the leverage of the position it was closing. Side and size are still resolved from the live position first. `ClosePerpPositionParams.price` is ignored by the back-end.
- **`getHlMarkPrice` returns the mark price** (HyperLiquid `markPx` from `metaAndAssetCtxs`, read from the market's own dex for `dex:ASSET` symbols). It used to return the order-book mid, and could not price builder-DEX markets. `hlCreateOrder` with `price: '0'` therefore now sends the mark.
- **HyperLiquid reads no longer load `@gdexsdk/hyper-liquid-trader`.** `getHlMarkPrice`, `getHlAccountState`, `getPerpPositions`, `getHlUsdcBalance`, `getHlOpenOrders`, `getHlAllMids`, `getHlTradeHistory`, `getHlSpotState` and `getHlTraderLeverageContext` are plain HTTP requests to the HyperLiquid info API. A failed read now throws `GdexNetworkError`; before, it was logged and returned as an empty account, a zero price or an empty list.
- MCP `place_perp_order` sends limit orders through `create_order` (they used to go to `place_order`, which cannot rest a limit) and accepts `leverage`. `set_leverage` is marked deprecated and always errors.

### Fixed

- **Positions on builder (HIP-3) dexes were missing** (#73). `getHlAccountState` and `getPerpPositions` read only the main perp dex, so an open `xyz:NVDA` position came back as `[]`, as if it had never filled. They now read every dex, and margin figures are summed. `withdrawable` still covers the main dex only. If any dex cannot be read, the call throws instead of leaving it out.
- **`getHlUsdcBalance` missed USDC on builder dexes, and counted the same USDC twice on unified and portfolio-margin accounts.** It now adds USDC-margined builder dexes, and returns the spot USDC balance for accounts that share one balance.
- **`closePerpPosition`, market `hlCreateOrder` and every HyperLiquid read failed on Node 20** with `require() of ES Module …/@noble/hashes/sha3.js … not supported`: reads went through a CommonJS package that `require()`s an ESM-only dependency. They no longer touch it. Direct private-key execution (`hlExecuteCrossPerp`, `hlExecuteIsolatedPerp`, `hlExecuteSpot`, `hlDirectCancelOrder`, `createHlTrader`) still needs it and now fails with an error that names the Node requirement (22.12 or newer).
- **Docs said an omitted `leverage` means "HL's 20x default".** The back-end applies the market's maximum leverage when the field is omitted, on reduce-only orders too. The docs, types and tool descriptions now say so and tell callers to always pass it. Also corrected: the leverage range (1 up to each market's maximum, not 1–50), "xyz stock perps open at 3× isolated" (builder markets are always isolated, at the leverage sent), the "Simple Order" example that used `hlPlaceOrder` as a limit order, and "3% below mid" on a market close.
- `gdex-perp-trading` skill: new sections on limit entries and the mark rule, limit close, cross vs isolated, editing / adding / removing TP/SL on an open position, how gdex.pro's percent TP/SL maps to price, and reusing the session (sign-in is limited to 10 per 15 minutes per account).

### Changed

- **Challenge messages put setup first.** A shared challenge now lists how to install before the capsule: the Claude Code plugin commands (`/plugin marketplace add GemachDAO/gdex-skill`, `/plugin install gdex@gemachdao`), then `npx @gemachdao/gdex-mcp-server init` for other agents. Before, the install line came last, after a capsule a new user could not run yet.

## [5.4.0] - 2026-11-05

### Added (trade replay and agent challenges)

- **`gdex_replay_trade`:** a private, read-only replay of a Hyperliquid perp trade, built from the account's fills, order history and funding, plus fresh position and open-order reads and the local operation journal.
  - States: `full_close`, `full_close_unconfirmed`, `partial_close`, `open`, `incomplete_history`, `unsupported`.
  - Exact decimals; `net = closedPnl − fees + funding`, and the builder fee is never counted twice.
  - It says "flat" or "stop canceled" only from a fresh read. Unknowns stay unknown.
  - It asks which account or trade when the choice is ambiguous.
- **`gdex_make_challenge`:** preview, then confirm, then copy. Turns a verified full close (or a standalone scenario) into a capsule that names a packaged synthetic practice scenario.
  - The capsule carries no wallet or account ids, balances, size, fills, order ids, exact times or P&L.
  - The exported message is byte-identical to the preview.
  - The sender's plan and the invite are opt-in.
- **`gdex_run_challenge`:** practice mode with no account. Strict capsule validation (allow-listed fields, ≤600 chars, version gate with upgrade guidance).
  - The outcome tape is hidden until a decision is submitted.
  - Scoring is deterministic: gaps, same-bar ambiguity resolved stop-first, time exit, drawdown, risk breaches.
  - Each plan's debrief shows exit, costs, drawdown, net and breaches. Plans are compared side by side, never ranked on P&L alone.
- **`gdex_invite`:** the user's existing GDEX invite link and program status (accrued, claimed, awaiting payout). Read-only.
- **`gdex_connect { create: true, inviteCode }`:** opt-in. The invite is sent only at a new account's first sign-in, and the result reports GDEX's own attribution (`attributed`, `already_attributed`, `not_attributed`).
- **New skill:** `gdex-trade-replay`, with `SCORING.md` (scenario and capsule schema, scoring rules, golden cases).
- **Demo:** `scripts/practice-demo.mjs` runs a two-host demo over MCP stdio.
- **Flags:** `GDEX_PRACTICE=off` and `GDEX_INVITES=off` turn these features off; core trading is unaffected.

### Added (just-works flow of funds)

- **Honest readiness:** `gdex_status` reads live balances per account and reports `funded`, `unfunded`, `funding_pending` or `unreachable` with one next step. Unknown balances are never shown as zero or ready.
- **Balance summary:** `gdex_positions` returns `summary`: cash per chain, Hyperliquid USDC (free vs. margin or on hold), in positions, pending and available to withdraw.
- **`gdex_add_funds`:** Apple Pay or card through Meld (the provider gdex.pro uses), or a crypto deposit, bound to the account's GDEX wallet and USDC network. It returns a funding operation that `gdex_operation` follows to `credited` only once the USDC is in the wallet; a pending funding is resumed instead of asking for a second payment, and it expires after 48 h. Money leaving the wallet meanwhile does not hide or shrink the arrival. Meld does not pre-fill or lock the destination for non-partners, so the steps tell the user exactly what to enter.
- **Total budgets:** `gdex_preview_trade { budget: "total" }` never signs more than the amount; routing comes out of the trade. A gas top-up is priced only when the destination has no gas, and the USDC already on the chain is used alone when bridging a small shortfall would cost more than it adds. Default (`"trade"`) previews now state the full signed cap as the **total maximum debit**.
- **`gdex_preview_withdraw`:** USDC or native from a GDEX wallet to an address the user gives (gas and balance checked), or free Hyperliquid USDC to the Arbitrum GDEX wallet (1 USDC fee, arrival confirmed on Arbitrum). Withdrawals always need the user's approval; a delegated policy never covers them.
- **Sell by share:** `gdex_manage_position` sell accepts `"all"`, `"half"` or `"25%"` of the live holding.
- Bridge quotes are reused for 30 s and retried once after a pause (Relay rejects back-to-back quotes).

Verified live 2026-10-20: a $3 total-budget GMAC buy on Ethereum bridged from Arbitrum (filled in 23 s, $1.86 debited), a 1 USDC Base withdrawal to the control wallet (confirmed on-chain), and a 2 USDC Hyperliquid withdrawal (1 USDC arrived on Arbitrum in ~4 min and an open crypto funding operation reported it as credited).

### Fixed

- `tests/actions/hlOutcomes.test.ts` failed once its live fixture's market expired on the wall clock; the mocked-client block now runs at the fixture's capture time.

### Fixed (backend browser-session hardening)

- **Every sign-in and trade failed with 403 `SESSION_ORIGIN_DENIED`** after backend PR #382 (deployed 2026-10-28). The client now sends `X-Gdex-Client: web` and an allow-listed `Origin` (default `https://gdex.pro`, configurable with `origin`), captures the `gdex_session` cookie set by sign-in and sends it on every later call, and signs `GET /v1/user` and private `/v1/agents/*` requests with the session key (`X-Gdex-Nonce` / `X-Gdex-Signature`). Verified live: sign-in, signed `/v1/user`, and a write passing the session gate.
- New: `signInWithComputedData(params, { sessionPrivateKey })`, `getBrowserSession()` / `setBrowserSession()` to carry a session across processes, and `setSessionSigningKey()`. The cookie idles out after 30 minutes and expires after 8 hours; a session key saved before 2026-10-28 needs a new sign-in.
- MCP server: `gdex_connect` stores the cookie with the account; tools using `accountRef` restore it and sign in again when it is stale.

### Fixed (agent-trading work order, phase 3)

- **Standalone MCP perp tools were broken in 5.0.0.** `get_mark_price`, `get_account_state`, `get_perp_positions` and the other Hyperliquid reads failed in every `npx` install and the Docker image (`ERR_MODULE_NOT_FOUND`). The Hyperliquid libraries are now real dependencies of `@gemachdao/gdex-mcp-server` and are installed in the image. Verified from a clean `npm install` of the packed package on Node 22.
- **Node 22 is now required** (`engines` was `>=18`). On Node 20 the Hyperliquid client has no WebSocket.
- **`update_order` deleted the limit order** instead of updating it: `isDelete` was ABI-encoded as a string. It is now encoded as `bool`, with TP/SL as `uint64`. An update now requires amount, price and TP/SL together.
- **Token transfers sent the wrong amount:** the amount was encoded as a string, which the backend decoded as a fixed small number. Structured `transferToken` used the native layout. Both are fixed, and `chainId` is now required.
- **Stricter validation:**
  - bridge and limit-order amounts are raw integers;
  - perp price, size and TP/SL are strict decimals, and TP and SL must be set together;
  - market orders refuse a zero mark price;
  - copy-trade and collateral-swap amounts are checked.
- **`getWalletInfo`** is an authenticated managed read; `get_wallet_info` accepts `accountRef`.
- **Agent flow:**
  - session rejections refresh once and retry (reads and pre-execution submits); ambiguous failures are never retried;
  - operations are restart-safe;
  - `hl_outcomes` returns compact pages (`limit`, `offset`, `sortBy`, `detail`).
- **Release checks:** CI packs and installs the root SDK into a clean project, starts its bin over stdio, and runs a release secret scan. It also builds and runs the Docker image, validates every plugin manifest and version pin, and `skill.json` now follows the release version.
- `docs/AGENT-READINESS.md`: capability matrix with live / live-read / offline evidence, and Claude Code playthrough results.

### Added / Fixed (agent-trading work order, pass 2)

- **Agent flow tools:** `gdex_status`, `gdex_preview_trade`, `gdex_execute_trade`, `gdex_operation`, `gdex_positions`, `gdex_manage_position`.
  - Previews are exact and hash-bound, with a 60 s expiry.
  - Execution needs user approval of that preview, or a user-edited delegated policy (`~/.gdex/policies/<accountRef>.json`). The policy's daily cap counts pending operations.
  - A moved or expired quote returns a revised preview instead of trading.
  - Operations are journaled before submit; `submission_unknown` is reconciled, never resent.
  - Perp operations resolve from the live position change (pre-trade size is recorded). They report the effective margin mode and leverage; the backend uses cross margin on core perps and isolated on builder-DEX or isolated-only markets.
  - New skill `gdex-agent-trading`.
  - **Verified live (21/21):**
    - $1 AERO buy and sell on Base: filled, AERO back to zero.
    - $20 BTC long at 2x: opened (cross) and closed to flat.
    - HIP-4 outcome limit order: resting, then cancelled.
- **Tool annotations:** all 154 tools are annotated (read-only, non-financial write, destructive write).
- **GDX-05:** the MCP bundle embeds all skills and their companion files, so the published `npx` server and Docker image serve real guides. New `get_skill_file`. A packed-artifact test runs in CI.
- **GDX-06:** about 45 wrong doc examples are fixed (nonexistent methods, wrong params, missing credentials). Guides moved to `workflowGuides.ts`. New doc test type-checks 141 snippets against the built SDK and checks MCP tool names.
- **GDX-09:** spot `buyToken`/`sellToken` always sign `purchase`/`sell`.
  - Percentage sells use the real holding with exact integer math.
  - Options the backend ignores or clamps are rejected before signing.
  - New `waitForTrade` / `wait_for_trade`.
  - **Breaking:** both return `ManagedSpotTradeResult`.
- **GDX-10:** portfolio, balances, trading funds and history are authenticated managed reads with a required `chain`. A malformed or refused response throws instead of returning zero. **Breaking:** `getTradeHistory` returns a page.
- **GDX-13/14:** HIP-4 outcome markets come normalized from `outcomeMeta`: real side labels, coins, quote token, state, tick/size, and settlement facts.
  - Orders are validated against the discovered market, and mixing structured fields with `computedData` is rejected.
  - Volume reports coverage (`complete`/`partial`/`unavailable`), keeps a true zero, and can't block discovery.
- **GDX-15 (bug):** every copy-trade settings update deleted the config. The SDK sent typed ABI slots as strings, so `isDelete` decoded true. Encoders are now typed, with explicit update/delete/pause/resume. Pause never deletes, and delete leaves positions open.
- **OpenCode:** `init --client opencode` writes `opencode.json`/`.jsonc` (`mcp` key), which OpenCode actually reads.

### Fixed (agent-trading work order, pass 1)

- **GDX-01** `close_perp_position` read no position and always sent a sell, so "closing" a short added to it. It now resolves the live position (signed `szi`, builder-dex aware), sends the opposite reduce-only side, supports exact partial closes, and rejects flat, ambiguous or oversized closes. SDK: `closePerpPosition` / `resolvePerpClose`.
- **GDX-02** The client retried 429/503 for POSTs, so one signed order could be sent twice. Only GET/HEAD/OPTIONS are retried now. An ambiguous write raises `GdexSubmissionUnknownError` (`SUBMISSION_UNKNOWN`).
- **GDX-03** `init --client` overwrote the whole client config. It now merges only the GDEX entry (JSON, JSONC, TOML), keeps a `.bak`, writes atomically, is idempotent, refuses invalid files, and needs `--force` to replace a different GDEX entry.
- **GDX-04** Secrets out of the conversation: `gdex_connect`, `gdex_accounts` and `gdex_disconnect` keep keys under `~/.gdex/accounts`, and every credential-taking tool accepts `accountRef`. `generate_session_keypair` and `generate_evm_wallet` no longer return private keys unless asked. The published dev-wallet mnemonic was removed from the scripts (read from `GDEX_TEST_MNEMONIC`), and `scripts/` is no longer in the npm package. **That wallet must be treated as compromised.**
- **GDX-07** One chain normalizer (`normalizeChain`): numeric and string Solana/Sui validate the same, wSOL under `622112261` is accepted, and Solana addresses must base58-decode to 32 bytes.
- **GDX-08** Strict amounts: no `1abc`, `Infinity`, `1e3` or `50oops%`. `parseAmountUnits` rejects excess precision instead of rounding. `perpDeposit` uses exact integer conversion. The priority-fee unit is documented as lamports.
- **GDX-11** MCP failures return `isError: true` with a JSON envelope (`code`, `submission`, `retryable`, `next`), with no stacks (unless `GDEX_DEBUG=1`) and key-like hex redacted.
- **GDX-12** `place_perp_order` no longer drops `isMarket`; market orders go through `hlCreateOrder`. The `close_all_positions` and `set_leverage` descriptions now state their backend limits.
- CI runs the MCP server type-check and test suite.

### Added

- **Unified USDC wallet** (backend `feat-unified-usdc`). A user's USDC on Ethereum, Optimism, BSC, Sonic,
  Base, Arbitrum and Solana works as one balance.
  - SDK: `getUsdcBalances`, `getUsdcTradeQuote`, `buyWithUsdc`, `sellToUsdc`, `buyWithNative`,
    `retryUsdcSell`, `convertNativeToUsdc`, `getUsdcConvertQuote`, `estimateUsdcBridge`,
    `executeUsdcBridge`, `getUsdcBridgeStatus`, `getUsdcBridgeOrders`, `getUsdcFundingStatus`,
    `getUsdcDeferredTrade`, `getUsdcPendingTrades`; helpers `buildUsdcComputedData`,
    `buildGdexReadSessionData`, `deriveMaxSourceSpendRaw`.
  - Uses the v2 signed actions only (chain bound in the signature). Buys run with automatic funding
    (USDC + gas from other chains) by default and sign gdex.pro's budget `ceil((amount + gas headroom) × 1.2)`;
    sells settle on their own chain and never auto-fund, as on gdex.pro. Bridges sign an explicit max
    source spend and add a $1 destination gas top-up for EVM destinations by default.
  - `watchUsdcTrade` / `usdc_wait_for_trade`: follow a pending trade's funding steps (bridge legs, gas
    top-up, swap) to its result, the way gdex.pro's live progress note does.
  - MCP: 16 `usdc_*` tools (133 tools total).
  - New skill `gdex-usdc-wallet`, linked from spot trading, bridge, portfolio and onboarding.

## [4.11.0] - 2026-10-01

### Changed

- **`gdex-hl-anomaly` events now carry the 15-column anomaly contract shape.** The model, thresholds and
  backtest results are unchanged (`model_version` stays `gemach-hl-anomaly/robust-baseline-v2`).
  - **Added:** `anomaly_id` (stable), `entity_type` (`market`), `chain` (`hyperliquid`),
    `detection_method` (`statistical`), `baseline_window` (`7d`), `observed_metric`, `observed_value`,
    `expected_value`, `summary` and `detected_at_utc`.
  - **Breaking:** `detected_at` is now **epoch seconds** (was an ISO string; the ISO form moves to
    `detected_at_utc`). `score` (0–1) is replaced by **`anomaly_score` (0–100)**, the same mapping ×100.
  - `confidence` is deliberately not emitted. The score is a ranking, not a calibrated probability.
  - Vendored script affected: `skills/gdex-hl-anomaly/scripts/hl_anomaly.py`. The other vendored
    scripts are unchanged.

## [4.10.0] - 2026-09-25

Released from `main`. **4.8.0 and 4.9.0 were cut from a side branch that never merged into
`main`**, so their changes (wallet-forensics `reverseEngineerWinners`, the `close_perp_position`
short fix, bounded trade history, the `coins` filter on `get_hl_meta_and_asset_ctxs`) are **not in
this release**. Package versions were also out of step (4.5.0 / 4.6.0 / 4.7.0 across the SDK, MCP
server and lockfiles); all are 4.10.0 now.

### Added

- **Risk & market data skills** (#42). Each is a standard-library Python script that prints NDJSON: no API
  key, and every figure is read by the script, never produced by a model.
  - `gdex-hl-market-risk`: funding, open interest, oracle premium and leverage caps for ~234
    HyperLiquid core perps.
  - `gdex-token-risk`: a token screen on 12 chains; missing security data is emitted as `null`,
    never as "safe".
  - `gvault`: GVault NAV, share price, holdings and returns, from Enzyme's accounting.
- **`gdex-hl-anomaly`** (#44). Scored, time-stamped HyperLiquid anomaly events: `oracle_divergence`,
  `funding_extremity` (always emitted with the premium) and `liquidity_shock`, each measured against
  per-market learned baselines. Every run ends with a coverage record (`detector_window_start` /
  `_end`, the markets scored and not scored). It ships with `APPROACH.md`, a backtest over three real
  events, a calibration script, offline tests and a sample payload.
- **`harness/`** (#42): runs the skills with Claude on the caller's own Anthropic API key. `export` runs
  with no model and fails closed; `ask` can only quote script output. Every script run is audited
  with a sha256 of its output.
- **Robinhood Chain (4663)** across the SDK and skills (#41).
- **`gdex-xstocks` skill.** Documents `getXstocks()`, the tokenised-equities listing. The method
  shipped with no skill, no tests and no typed response.
- **`gdex-content-coins` skill.** Documents `getZoraTokens()`, the Zora content-coin and
  creator-coin listing on Base. Same gap as above.
- **Chain warning in the README.** The `ChainId` enum defines Avalanche, Polygon, zkSync Era,
  Linea, Blast and Scroll, none of which are in the backend's `supportedChainIds`. Calls against
  those ids do not route.

### Changed

- **MCP tool count corrected from 116 to 117** (109 execution + 8 documentation) in the README,
  ARTICLE, and `gdex-onboarding`. Counted from `mcp-server/src/tools/*.ts` plus the eight
  documentation tools registered in `mcp-server/src/index.ts`.
- **`skill.json` chain claim corrected** from "12+ EVM chains" to "9 EVM chains" — the count that
  the backend actually supports and that the README table has always listed.

### Fixed

- **MCP server bundle rebuilt** (#43). The committed `mcp-server/dist/index.js` was plain `tsc` output
  that failed at start with `ERR_MODULE_NOT_FOUND`; it is the esbuild bundle again (117 tools).
- **README**: lists every skill and all 109 MCP execution tools; drops the removed root router
  skill; core HyperLiquid leverage is 40x (50x is only on builder-DEX FX pairs).

## [4.5.0] - 2026-06-13

### Added

- **24h volume for outcome (HIP-3 prediction) markets.** Outcome coins
  (`#<outcomeId><sideIndex>`) carry no volume in any REST meta/ctx endpoint — their
  `dayNtlVlm` is only published over the HyperLiquid WS `activeAssetCtx` subscription.
  New `fetchHlOutcomeVolumes(coins)` reads it over the WS; `GdexSkill.getHlOutcomeVolumes()`
  returns a `{ coin: volumeUsd }` map and `getHlOutcomesWithVolume()` returns the markets
  with `volume24hUsd` per market (sum of side coins). Exposed via MCP: `hl_outcomes` gains a
  `withVolume` flag and a new `get_hl_outcome_volumes` tool. Matches the GDEX web app's
  figures (e.g. NBA Finals Game 5 ≈ $30.9K). Adds `ws` as a dependency.

## [4.4.0] - 2026-06-07

### Added

- **Official Gemach branding.** `assets/brand/` ships the white Gemach lion mark and a brand
  reference (palette, logo usage, typography). The `gdex-ui-theming` skill now carries the
  official brand tokens — Rich Black `#060A17`, Majorelle `#704FF6`, Argentinian `#61B8FF`,
  Emerald `#49B875`, Rojo `#DF2E2E`, navy ramp, Inter — with the dark theme as the Gemach default.
- **`examples/gemach-agent-demo/`** — a full reference UI (Express + SDK backend, Vite/React
  dashboard from the `gdex-ui-*` patterns, Playwright recorder) that runs a fully live
  HyperLiquid flow end to end: leverage open/close + limit, HL collateral swap, and CPI
  outcome-market orders. Verified with real funds.

## [4.3.1] - 2026-06-07

### Fixed

- `gdex-mcp-server init` now works via the documented one-liner
  `npx -y github:GemachDAO/gdex-skill gdex-mcp-server init --client <c>`.
  `npx` auto-selects the package's single bin and forwards the `gdex-mcp-server`
  token as the first argument, so the server saw `argv[0] === 'gdex-mcp-server'`
  (not `'init'`) and silently started instead of writing the config. The entry
  now skips a leading bin-name token before checking for the `init` subcommand.

## [4.3.0] - 2026-06-07

### Added

- **One-command MCP auto-config, no npm account required.**
  `npx -y github:GemachDAO/gdex-skill gdex-mcp-server init --client <claude|cursor|vscode|codex|opencode>`
  writes the agent's MCP config wired to launch the 116-tool server straight from GitHub
  with the shared API key. The root package exposes the `gdex-mcp-server` bin and ships the
  MCP server as a prebuilt, self-contained bundle (`mcp-server/dist/index.js`, built with
  esbuild), so the whole MCP stack runs from one GitHub install with no install-time build
  of the server.
- `SECURITY.md` documenting the shared-key-by-design model, the build-on-install
  (`prepare`) flag, and the upstream-only transitive advisories.

### Changed

- MCP `init` now targets the GitHub source instead of the unpublished
  `@gdexsdk/mcp-server` npm package, and injects `GDEX_API_KEY` into the generated config.

### Removed

- The cosmetic `postinstall` banner script (flagged by supply-chain scanners as an
  install script; provided no functionality).

## [4.2.0] - 2026-06-07

### Changed

- **skills.sh now installs all 27 skills individually** instead of one umbrella skill.
  Removed the root `SKILL.md` (which made the skills CLI treat the whole repo as a
  single `gdex-trading` skill) so `npx skills add GemachDAO/gdex-skill` discovers each
  skill (`gdex-spot-trading`, `gdex-perp-trading`, …) as a separate, installable unit.
- The root skill's live-tested operational playbook (backend param quirks, endpoints
  that don't work, HL signature/error codes, E2E results) was migrated into
  `gdex-onboarding` so nothing is lost.

### Added

- `skills.sh.json` manifest grouping the 27 skills into categories for the skills.sh
  listing (Getting Started, Trading, Data & Discovery, Copy Trading & Bridge, …).

## [4.1.1] - 2026-06-07

### Fixed

- The SDK is now installable directly from GitHub: added a `prepare` script so
  `npm install github:GemachDAO/gdex-skill` builds `dist/` on install. Previously
  `dist/` was gitignored and there was no build-on-install hook, so a GitHub install
  produced no runnable build. Install docs updated (the package was never published
  to the npm registry, so the old `npm install @gdexsdk/gdex-skill` line did not work).

## [4.1.0] - 2026-06-06

### Added

- `scripts/archive/gen-fund-wallet.js` — generates a fresh control wallet via the
  SDK, signs in per chain, and prints the managed-custody deposit addresses to fund.
- `tests/utils/apiAliases.test.ts` — covers numeric and string-alias chain mapping.
- `toBackendSlippage` helper (`src/utils/slippage.ts`) + tests.
- HyperLiquid outcome-market (HIP-3) write support. `hlEnableTrading`, `hlSwapCollateral`,
  `createHlOutcomeOrder`, `cancelHlOutcomeOrder`, and `closeHlOutcomeOrder` now build the
  encrypted `computedData` from structured params (previously every outcome write required
  a hand-built payload with no SDK builder). Adds the `hl_enable_trading`, `hl_swap_token`,
  `hl_outcome_create_order`, `hl_outcome_cancel_order`, and `hl_outcome_close_order` ABI
  encoders to `encodeHlActionData`, plus round-trip tests. Live-verified end to end
  (enable_trading → resting outcome order → cancel).

### Changed

### Fixed

- `generateGdexNonce` now returns a strictly-increasing millisecond nonce. The old
  `floor(Date.now()/1000) + random(1000)` scheme collided constantly when several
  managed-custody actions were sent within the same second (rapid trade sequences),
  causing the backend to reject them as "Invalid params" (reused nonce).
- API errors now surface the backend's actual message. The client read only
  `response.data.message`, but the backend returns `error` (and sometimes `code`),
  so every failure showed as a generic "Request failed with status code 400".
- MCP outcome/HIP-3 tools (`hl_create_outcome_order`, `hl_cancel_outcome_order`,
  `hl_close_outcome_order`, `hl_enable_trading`, `hl_swap_collateral`) now accept
  structured params and build the payload via the SDK — previously they required a
  pre-built `computedData` no agent could produce. `hl_outcome_account` now takes
  `outcomeId`. SKILL docs for `gdex-hl-outcomes` and `gdex-perp-funding` updated.
- `getHlOutcomeAccount` now sends the required `outcomeId` (the backend rejects the
  previous `dex`-only query with 400).
- HyperLiquid market orders now work with the documented `price: '0'`. `hlCreateOrder`
  resolves the current mark price for market orders before sending, because the backend
  multiplies the supplied price by a slippage factor and enforces a min-notional check
  (`price * size >= $11`) — so `price: '0'` previously failed with "Min order size value
  is 11$" even for adequately-sized positions.
- Spot trades now apply slippage correctly. `buyToken`, `sellToken`,
  `submitManagedPurchase`, and `submitManagedSell` send the `slippage` percent to the
  `purchase_v2` / `sell_v2` endpoints as basis points (×100). The backend trade worker
  reads the wire value as the numerator of `[slippage, 10000]`, so the documented
  `slippage: 5` (5%) was previously sent as 5 → 0.05%, ~100x too tight, causing Raydium
  to revert managed sells with "exceeds desired slippage limit" (custom error 0x1e).
- `buildChainAliases` now sends a numeric `chainId` for the `'solana'` and `'sui'`
  string aliases. Previously only numeric chain inputs got a `chainId`, so documented
  calls like `getTrendingTokens({ chain: 'solana' })` (and other discovery endpoints)
  silently returned empty results because the backend filters on numeric `chainId`.
- `scripts/e2e-full.js` wraps the section 4 and section 6 managed-custody sign-ins in
  try/catch. A transient sign-in failure previously threw uncaught and aborted the
  whole suite before later sections ran.
- Resolved fixable dependency advisories via `npm audit fix` (root 13 → 6, mcp-server
  7 → 0). Remaining root advisories require breaking upgrades and were left untouched.

### Removed

## [3.3.1] - 2026-05-22

### Added

- `buildWatchListComputedData` and `buildImportTokenComputedData` helpers in `src/utils/gdexManagedCrypto.ts`, exported from `src/index.ts`.
- Round-trip and wire-shape tests in `tests/utils/gdexManagedCrypto.test.ts` and `tests/actions/social.test.ts`.

### Changed

- `changeWatchList` and `importToken` in `src/actions/social.ts` now accept either a structured payload or a pre-encoded `{ computedData, chainId? }` shape and always send `{ computedData, chainId? }` over the wire.
- Top-of-file comment in `src/actions/social.ts` updated so only `addComment` and `voteSentiment` are listed as plain-JSON endpoints.
- `change_watchlist` and `import_token` MCP tool schemas in `mcp-server/src/tools/v110.ts` reduced to `{ computedData, chainId? }`.
- SKILL examples in `skills/gdex-watchlist-social/SKILL.md` and `skills/gdex-token-import/SKILL.md` updated to the encrypted shape.

### Fixed

- Lands PR #10 changes that were referenced by the 3.3.0 CHANGELOG but never merged onto main.

## [3.3.0] - 2026-05-22

Backend contract verified against
[`TheArcadiaGroup/gbotTradingDashboardBackend@7b25715`](https://github.com/TheArcadiaGroup/gbotTradingDashboardBackend/commit/7b25715).

This release wraps up the v1.1.0 backend-contract sweep landed across PRs
#7, #8, #9, and #10. It is a minor (not patch) bump because PR #10
changed the wire format of `change_watchlist` and `import_token` from
plain JSON to encrypted `computedData` — any caller pinned to 3.2.x that
was passing the old shape will break. See **Migration from 3.2.x** below.

### Added
- `buildAssociateEmailComputedData`, `buildTransferComputedData`,
  `buildWatchListComputedData`, `buildImportTokenComputedData`
  managed-custody helpers in `src/utils/gdexManagedCrypto.ts`. (#8, #9, #10)
- Structured-or-raw call shape for `transferNative`, `transferToken`,
  `changeWatchList`, `importToken` — pass `{ recipient, amount, managed }`
  etc. and the SDK builds `computedData` for you. (#9, #10)
- Tests: `tests/actions/auth.test.ts`, `tests/actions/transfers.test.ts`,
  `tests/actions/social.test.ts`, expanded `tests/utils/gdexManagedCrypto.test.ts`.

### Changed
- `oauthLogin` body is now `{ idToken, chainId? }`. Google ID tokens
  only; `provider` / `accessToken` fields removed. (#8)
- `associateEmail` body is now `{ computedData, idToken }`. The email
  is extracted server-side from the verified Google ID token — the
  client never sends a raw email. (#8)
- MCP `oauth_login` and `associate_email` tool schemas + descriptions
  rewritten to reflect the Google-only, associate-email-first flow. (#8)
- `change_watchlist` and `import_token` now post
  `{ computedData, chainId? }` instead of plain JSON. (#10)
- Endpoint constants in `src/client/endpoints.ts` reconciled with
  backend routes: `/v1/portfolio` (balances embedded),
  `/v1/user_history`, `tradeStatusPath(requestId)`, parameterized
  `tradingView*` helpers. (#9)
- MCP server bumped 3.1.0 → 3.2.0 (PR #9), now 3.3.0.
- README tool count corrected from 76 to 116. (#9)
- SKILL.md docs updated across `gdex-authentication`,
  `gdex-watchlist-social`, `gdex-token-import`,
  `gdex-portfolio`, `gdex-sdk-debugging`,
  `gdex-ui-portfolio-dashboard`. (#7, #8, #9, #10)

### Fixed
- `change_watchlist` and `import_token` were silently falling back to
  header-based identity on the backend because the SDK was sending
  plain JSON; both endpoints actually require `serverDecryptData` /
  `computedData`. (#10)

### Removed
- Phantom endpoint constants that don't exist on the backend
  (`/v1/auth/nonce`, `/v1/auth/login`, `/v1/auth/refresh`,
  `/v1/auth/logout`, `/v1/user/update`, `/v1/wallet/info`,
  `/v1/balances`, `/v1/token/search`, fixed `/v1/trading_view/*` paths,
  duplicate `/v1/trending/list`, old `/v1/user_trade_history`). (#9)
- `provider`, `accessToken`, `email`, `refSourceCode` from
  `OAuthLoginParams`; `userId`, `email`, `data`, `verificationToken`
  from `AssociateEmailParams`. (#8)

### Migration from 3.2.x

Minimum diff a caller needs to upgrade:

- `oauth_login`:        `{ provider, token, email? }`   → `{ idToken, chainId? }`
- `associate_email`:    `{ userId, email, data? }`      → `{ computedData, idToken }`
- `change_watchlist`:   `{ userId, tokenAddress, … }`   → `{ computedData, chainId? }`
                        (or structured `{ tokenAddress, chainId, action, managed }`)
- `import_token`:       `{ userId, tokenAddress, … }`   → `{ computedData, chainId? }`
                        (or structured `{ tokenAddress, chainId, managed }`)
- `transfer_native` /
  `transfer_token`:     unchanged on the wire; structured shape now
                        available via `managed: {...}`.

[Unreleased]: https://github.com/GemachDAO/gdex-skill/compare/v4.5.0...HEAD
[4.5.0]: https://github.com/GemachDAO/gdex-skill/compare/v4.4.0...v4.5.0
[4.4.0]: https://github.com/GemachDAO/gdex-skill/compare/v4.3.1...v4.4.0
[4.3.1]: https://github.com/GemachDAO/gdex-skill/compare/v4.3.0...v4.3.1
[4.3.0]: https://github.com/GemachDAO/gdex-skill/compare/v4.2.0...v4.3.0
[4.2.0]: https://github.com/GemachDAO/gdex-skill/compare/v4.1.1...v4.2.0
[4.1.1]: https://github.com/GemachDAO/gdex-skill/compare/v4.1.0...v4.1.1
[4.1.0]: https://github.com/GemachDAO/gdex-skill/compare/v4.0.0...v4.1.0
[3.3.0]: https://github.com/GemachDAO/gdex-skill/releases/tag/v3.3.0
