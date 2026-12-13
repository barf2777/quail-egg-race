# Перше пташеня

A browser race about which quail egg hatches first. Pick a name, claim eggs on the tray, and watch the clutch. The first chick out of the shell wins. Unclaimed eggs still run.

The interface is in Ukrainian. The hatch math lives in TypeScript and can be tuned without touching the tray.

## Run

Requires Node.js.

```bash
npm install
npm run dev
```

Open the URL Vite prints (port 5173).

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Typecheck, then write `dist/` |
| `npm run preview` | Serve the production build |

## Two ways to run a tray

**Simulation.** “Запустити симуляцію” rolls a schedule from the current seed and formula, then plays it. The clock skips ahead to candling and lockdown, then slows down once eggs start twitching. Pause, change speed (1×, 3×, 8×), or jump an hour. A crack is a clue, not a promise: some eggs stall, some stay quiet, some were clear at candling.

**Real clutch.** “Вести справжню кладку” ignores the rolled schedule. You set the day and mark what you see: pip, hatch, or pulled. The journal records the day that is set, so marks do not have to be entered in hatch order. The earliest hatch still wins; a tie goes to whichever egg was marked first. Close the race when you are done.

Before either start, type a name and click eggs to claim them. Click again to drop a claim. “Роздати вільні” fills empty cups with guest names. The tray holds 4 to 24 eggs.

After a finish you can replay the same clutch, roll a new one, go back to claims, or copy a summary.

## Hatch formula

`src/formula.ts` builds the simulated schedule. A hand-called race never reads it.

Each tray shares one incubator shift (the box ran a little warm or cool) plus a personal offset on every egg. Cups on the rim of the tray run a little late. Losses are rolled separately: clear at candling, pip then stall, or alive-looking and still shut. Twitches, cracks, and the zip around the shell are walked backward from the hatch moment.

The “Формула вилуплення” panel edits those knobs for the next simulated tray. Presets set the day window for three species:

| Preset | Species | About |
| --- | --- | --- |
| Японська | Japanese quail (*Coturnix*) | 17 days |
| Віргінська | Northern bobwhite | 23 days |
| Розписна | Chinese painted quail | 16 days |

“Показати розклад цього жереба” prints the current seed’s schedule. The typical-window line is a separate sample of many random trays, not this seed.

## Layout

```
index.html        tray, claims, journal, formula panel
src/main.ts       boots the game and the peep sounds
src/game.ts       claims, clock, live marks, winner
src/formula.ts    simulated clutch
src/types.ts      stages, presets, default knobs
src/ui.ts         renders the snapshot
src/format.ts     days, stages, claim colors
src/rng.ts        mulberry32 and the normal draw
src/audio.ts      hatch chirps
```

The winner rule is in `Game`: earliest hatch day, then egg number in a simulation, or mark order in a live race. A later livestream can drive the live tray through `mark("pip" | "hatch" | "pull")` and `bumpLiveDay()` without changing that rule.
