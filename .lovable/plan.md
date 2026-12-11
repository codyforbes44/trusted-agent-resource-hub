# App update recommendations

## Review findings

- The working tree was clean during this review. Gemini summary and voice code, a Gemini cron authentication helper, and regression tests are present. The roadmap still lists final Gemini verification as unfinished.
- The dependency scan reported four production dependency advisories: three cross-spawn advisories through the MCP package, and one ws memory-exhaustion advisory through the AI Gateway package. The cross-spawn advisories concern Windows command execution; their presence alone does not demonstrate an exploitable path in the published worker.
- Project monitoring returned no pending findings. Saved security results contained no findings, but the database result was marked out of date. These are not a fresh comprehensive security audit.
- The inspected development startup log showed a running server and a redundant vite-tsconfig-paths warning. No build-errors or runtime-errors log was available for this review, and the published server-log lookup returned no worker entries. This does not establish that every feature is working.
- Lovable Cloud currently has no HTTP schedules. The new Gemini cron helper is referenced only by its tests. The platform-generated legacy helper remains separate; there is no evidence here that a running scheduled endpoint uses it.
- New package releases are available compared with installed versions. In particular: Google SDK 3.8.0 → 3.9.0; MCP 3.6.0 → 3.7.0; AI Gateway 0.1.15 → 0.2.1; React/React DOM 19.2.8 → 19.3.1; Vite 8.1.7 → 8.4.2. TanStack packages also have newer releases. Vitest 4.1.12 → 5.1.2 is a major upgrade and should be deferred unless needed.

## Recommended order

### 1. Establish a verified baseline

Run the full existing test suite and the prescribed typecheck in build mode, followed by a production build. Fix any failures before introducing package updates. Reconcile the Gemini roadmap with verified results rather than treating existing test files as passing tests.

### 2. Address dependency advisories first

Update the vulnerable transitive cross-spawn and ws copies within their declaring ranges. If a parent excludes a fixed release, update that parent to the lowest compatible version allowing the fix. Do not introduce overrides or unused direct dependencies to mask vulnerable copies. Rescan after each package group and report anything remaining, including runtime relevance.

Review whether the AI Gateway package can be removed after the Gemini switch. Source search found generated type references but no application runtime import; validate platform/build requirements before deciding. Leave generated files and platform-managed helpers untouched.

### 3. Finish Gemini verification

Verify configured model availability with the owner's Google account without exposing credentials. Exercise a real summary and an authorized agent voice call: start, audio in/out, interruption, granted tool use, mute, end, then navigate away. Confirm microphone tracks, sockets, audio playback and timers stop. Repeat the console navigation that previously produced the effect-cleanup crash; do not claim that old crash is resolved without exercising the affected owner flow.

Keep the existing agent permission checks, file-directory boundaries, protected secrets and Meta-model controls unchanged. Do not add schedules when none are required.

### 4. Apply compatible maintenance updates

Update the Google SDK and other justified compatible releases in small groups. Treat the TanStack router, Start and router plugin as a compatibility-tested group, not as packages that must share one version number. Review React and Vite release changes before updating. Defer the Vitest major upgrade to a separate task unless required by a fix.

The startup warning about vite-tsconfig-paths is low priority. Consider native path resolution only after compatibility with the platform configuration is confirmed.

### 5. Verify and publish

Repeat the full suite, typecheck, production build and affected signed-in browser flows after the final changes. Test owner and linked-agent boundaries without weakening access for testing. Include the game panel's real two-visitor friendship/chat flow if this release is intended to validate the Amber Cove integration; Hub checks alone cannot establish that a Unity player displays the panel.

Run the quick security check before publishing. Publish only after verification succeeds, then check the custom domain and the affected live flows. A full deep security audit is a separate optional review, not something this dependency/update scan has completed.

## Scope and approval

This review changes no application code, dependencies, data, permissions, secrets or schema. Implementation begins only after approval. Real owner-session and voice tests depend on authorized owner access and microphone capability; record any unavailable checks explicitly rather than reporting them as successful.
