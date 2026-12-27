# Contributing to Corrupt Music

Use Node.js 24.17+ and pnpm 11.25.0. Fork the project and branch from `main`.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
pnpm demo
```

The test suite needs no Discord credentials. Audio tests generate temporary noise files and run the same decoder, crossfade and Opus encoder used by the bot.

## Where to make a change

- `src/dj.js` owns scheduling, radio curves, voting and request limits.
- `src/library.js` indexes audio, estimates energy and caches analysis.
- `src/mixer.js` processes 20 ms stereo frames and encodes Opus.
- `src/session.js` manages the voice connection and player lifecycle.
- `src/panel.js` defines commands, buttons and embeds.
- `src/bot.js` handles Discord interactions and access checks.

Include a test for behavior changes and describe what a listener will notice in the pull request. For audio changes, include a short reproducible test using generated noise or your own permitted audio. Keep music, credentials, transcripts and server identifiers out of patches.

For a manual check in a private test server, join voice with two accounts, start radio, cast opposite votes and try a skip. Confirm that a second vote advances the set, that the host can pause and that leaving the room empty ends the set after 30 seconds. Check that controls from a previous track are rejected.

For a sensitive report, use the repository's private vulnerability reporting option if enabled or contact a maintainer privately. Omit tokens and personal data.
