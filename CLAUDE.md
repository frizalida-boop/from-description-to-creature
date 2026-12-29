# Project rules

## Free model swarm (tools/swarm.py)
- When `OPENROUTER_API_KEY` is set, use `py tools/swarm.py` first for boilerplate, shader and geometry drafts, Blender scripts, tests and multi-angle ideas. Then write, check and integrate the final code yourself.
- Swarm answers are drafts only. Never copy them in without reading and testing them.
- Only send game code and design questions to the swarm, never keys, personal data or private files.
- Never print, log or commit the key. It is read only from the `OPENROUTER_API_KEY` environment variable.

## Online copy (claude.ai artifact)
- Build it only with `powershell -ExecutionPolicy Bypass -File tools/build_web.ps1`. Never copy the PC index.html into the web build by hand: it loads lib/*.js, which the online copy does not have.
- Before saying an update is live, serve the web build (`py -m http.server 8767 --directory <web build>`), start a game in it, and check there are no errors.
