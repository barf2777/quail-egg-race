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

## Mechanics

A race has three phases: claims (`claim`), the running clock (`running`), and the result (`done`). Two modes share the tray and the winner rule. A simulation rolls a schedule and plays it. A real clutch ignores that schedule and waits for marks.

### Claims

The name sits above the tray. An empty field claims as “Ти”. Click eggs to take them. Click the same egg again to drop it. Unclaimed eggs still run, under the label “вільне”. “Роздати вільні” fills empty cups with guest names. “Скинути” clears every claim. The tray holds 4 to 24 eggs. Claims freeze once a race starts.

### Who wins

The earliest hatch wins. A crack is not a hatch.

In a simulation, two eggs that share a hatch moment are broken by egg number: the lower number wins. In a real clutch, the tie goes to whichever hatch was marked first.

If nobody hatches, a simulation ends with the window closed. A real clutch ends with “Вилуплення ніхто не позначив.”

### What you see on an egg

The word under the egg is its stage right now. The same words are in the guide. The journal is the same race written in time order, newest line at the bottom, and each line starts with the day it happened.

| Stage | On the egg | What it means |
| --- | --- | --- |
| Гріється | `incubating` | Sitting in the heat. Turning is still on. |
| На вивід | `lockdown` | Turning has stopped. Leave the lid alone. |
| Ворушиться | `internal-pip` | Moving inside. The shell is still whole. |
| Накльов | `external-pip` | The first hole. Not a win. Some eggs stop here. |
| Обкльов | `zipping` | The crack is travelling around the shell. |
| Вилізло | `hatched` | The chick is out. This is the only winning stage. |
| Стоп | `stalled` | It pipped, then never finished. |
| Пусте | `infertile` | Clear at candling. Out of the race. |
| Мовчить | `dead-in-shell` | Looked alive, then stayed shut. |

### Simulation

“Запустити симуляцію” rolls the current seed through `src/formula.ts` and plays that schedule. Pause and speed (1×, 3×, 8×) sit on a bar under the tray. “+1 год” is available once the clock has reached lockdown. The rules and the formula are on the Довідка tab.

The clock does not crawl through the quiet days:

1. It runs up to candling and holds there for a short beat.
2. It runs up to lockdown.
3. It cruises until the first twitch or crack on the tray.
4. It slows down for the hatch window.
5. After the first chick is out, it runs a little further, then stops. It also stops if the day passes the latest allowed hatch.

The journal writes the shared moments (eggs set, candling, lockdown) and then each egg’s pip, zip, stall, and hatch in the order they happen. The first hatch is marked “Це перше пташеня.”

#### How an egg is rolled

Every egg on a tray shares one incubator shift: the box ran a little warm or cool. Each egg also gets its own offset. Cups in the first and last column sit against the wall and run a little late. One or two eggs have no rim. The hatch moment is that sum, clamped between the earliest and latest day.

Losses are a separate draw, in this order: clear at candling, pip then stall, alive and still shut, or a real hatch. If those three loss chances add up past 95%, they are scaled down together.

Twitches, the first hole, and the zip are walked backward from the hatch moment, so a pip is a clue. A stalled egg gets a crack and then a give-up time. An egg that stays shut never cracks. A clear egg looks ordinary until candling day.

The “Формула вилуплення” panel edits those knobs for the next simulation. Changing the species sets the day window and leaves the spread and the loss chances alone.

| Preset | Species | About |
| --- | --- | --- |
| Японська | Japanese quail (*Coturnix*) | 17 days |
| Віргінська | Northern bobwhite | 23 days |
| Розписна | Chinese painted quail | 16 days |

“Показати розклад цього жереба” prints this seed. The line about where the first chick usually lands is a sample of many random trays, not this seed.

After a simulated finish, “Та сама кладка” plays the same seed again. “Нова кладка” rolls a new seed. “До ставок” returns to claims and keeps the names.

### Real clutch

“Вести справжню кладку” does not read the rolled schedule. Set the day to match the incubator, then mark only what you see. The day on the clock is what gets stored, so marks can be entered out of hatch order.

| Mark | What it stores |
| --- | --- |
| Накльов | The day the hole appeared. A second press does nothing. |
| Вилуп | The hatch day. If the egg was never pipped, the pip day is the same moment. |
| Вийняти | Pulled. Before lockdown that is a clear egg. After lockdown it died in the shell. |

An egg that has hatched or been pulled cannot be marked again. “−1 год”, “+1 год”, and “+1 доба” move the clock. “Просвіт”, “На вивід”, and “Вікно виводу” jump to candling, lockdown, and the earliest hatch day. “Закрити забіг” ends the race and crowns the earliest hatch.

“Стерти позначки” starts the same real clutch over, with the names kept and the marks gone. “До ставок” returns to claims and keeps the names. It does not crown a winner.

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
