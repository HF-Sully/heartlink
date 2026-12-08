# Contributing

Run `pnpm install --frozen-lockfile`, `pnpm build`, then `pnpm test` with Node.js 24+. Use isolated test accounts. The default public database has no live allowlist entries.

Application issues should include a minimal reproduction, browser/runtime, character/script and expected behavior. Timing reports must identify model, test date and hosting, and distinguish transcript arrival from completed video/audio playback. A screenshot with account details removed is useful.

S3 integration proposals should cite the exact upstream commit and protocol field. The provided Director mapping is a tested protocol sketch, not an operational S3 renderer. Never change a label to S3 without testing the complete model path.

Keep credentials, contact identifiers, private transcripts and camera recordings out of commits and issues. Be respectful of other contributors and character boundaries. The source publication has not yet been assigned a redistribution license; review `LICENSES.md` before reusing assets or code.
