# Notes for AI agents working on Mini Poker

More than one agent (Claude Code, Freebuff) works on this repo. To avoid clashes:

- **Before you start:** `git pull`. Before you release, pull again.
- **Release only with** `./scripts/release.sh <new-version> "<message>"`. It refuses to run if
  someone else pushed, if the version is not newer than package.json and npm, or if any
  test fails. Never bump the version, push, `railway up` or `npm publish` by hand.
- **Tests:** `npm test` must pass. Slot machines must pay back 94–100% (players must
  never gain chips over time); tune paytables and write the numbers into `src/casino/machines.js`.
- **Never commit** secrets: `~/.mini-poker-gift-key`, admin tokens, `.env`.
- **Money rules:** cosmetic-only monetization; never sell chips; no gambling sponsors.
- **Style:** the player is a poker beginner, so explain jargon. Keep all art original. Chips stay
  plain `●`. Instant games (Plinko, Dice, Hi-Lo, Keno, Mines…) use `drawStage` or their
  own board, never the card-table `drawFelt`.
