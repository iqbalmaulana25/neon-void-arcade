# NEON VOID — Starfall Defender

[![make.fun bounty](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/c/best-arcade-game-20261201-2000)
[![rank](https://make.fun/badge/best-arcade-game-20261201-2000/iqbalmaulana25/neon-void-arcade/rank.svg)](https://make.fun/c/best-arcade-game-20261201-2000)
[![reward](https://make.fun/badge/best-arcade-game-20261201-2000/iqbalmaulana25/neon-void-arcade/reward.svg)](https://make.fun/c/best-arcade-game-20261201-2000)

A complete arcade space shooter that runs offline in desktop Chrome: five-wave
cycles ending in a boss fight against the Void Leviathan, three enemy classes
(drone, weaver, carrier), aimed enemy fire, particle combat, a parallax
starfield, synthesised sound effects with no audio assets, and three power-ups
dropped by carriers — wide cannon, rapid fire and shield.

Play it locally:

```
node serve.ts
```

then open http://localhost:8080. Move with WASD or the arrow keys (or hold the
mouse to steer), hold Space to fire, P pauses.

`main.ts` is the entrypoint: it copies `game/` and `screenshots/` to the output
directory and writes `dossier.json` with the kit's vendored library.
