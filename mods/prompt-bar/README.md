# prompt-bar

A Claude Code mod that adds one bar above the prompt box:

1. **Rings** – how full the context window is, and how much of the 5-hour and 7-day usage limits is used (green < 60 %, amber < 85 %, red above). The desktop app draws real rings (SVG); the terminal draws ring glyphs `○ ◔ ◑ ◕ ●`.
2. **Prompt cache** – `cache warm · 42 min` with the minutes left, or `cache cold`. The expiry comes from Claude Code itself (1 h TTL after the last request on a subscription).
3. **✦ Master prompt** – rewrites the draft in the prompt box into a stronger, more ambitious prompt and puts it back in the box, so you can read it before sending. If you edit the draft while it runs, your text is left alone.

The bar only reads Claude Code's own numbers (`session.measure`, `$.session.usage()`) and makes no model calls. Only a press of *Master prompt* calls the model (the session's current model).

The 5h/7d rings show `–` until the first response of a session, or when you are not on a Claude subscription.

## Install

Clone the repository and add the mod's folder as a marketplace, then install it (works for the terminal and for the Desktop app, which uses the same installed plugins):

```sh
git clone -b claude/mods-bauen-03u54i https://github.com/tim-knittel/sonarqube_demo.git
claude plugin marketplace add ./sonarqube_demo/mods/prompt-bar
claude plugin install prompt-bar@prompt-bar-mods
```

Then restart Claude Code (or run `/reload-plugins` in a running session).

Just trying it for one terminal session: `claude --plugin-dir ./sonarqube_demo/mods/prompt-bar`

In the terminal, ctrl+x tab focuses the bar; Enter presses the button. ctrl+x ctrl+a collapses the bar.

## Develop

```sh
claude plugin validate ./mods/prompt-bar
claude plugin test ./mods/prompt-bar
```
