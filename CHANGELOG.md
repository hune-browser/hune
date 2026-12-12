# Changelog

What changed in each Hune release, newest first. Written by
`deno task release` (gecko/hune/release-cut.ts) from the commit subjects and
the merged pull requests, then reworded by hand where it helps people. The
GitHub release and the site's release notes are made from the same text.

## 1.0.0 (2026-12-12)

Hune 1.0.0 is the first public release: a Gecko browser with its own interface, vertical tabs, spaces with their own colours, folders, compact modes, day and night themes, tracking blocked by default, and an import from other browsers.

**This build is not code-signed yet.** Windows SmartScreen will warn: choose "More info", then "Run anyway". Check the SHA-256 in `SHA256SUMS` if you want to be sure of the file. A signed build comes with the next release.

- Runs on Firefox 161.0 (162 comes in 1.0.1).
- The command palette is on F2.
- Hune updates itself: a card tells you when a new version is ready, and only the changed files are downloaded.
- Known limit: the history count of a Chromium import is approximate.

Built on Firefox 161.0, with its security fixes: https://www.mozilla.org/security/known-vulnerabilities/firefox/

The first public release of Hune.
