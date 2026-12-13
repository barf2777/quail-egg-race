import { isMuted, primeAudio, setMuted } from "./audio"
import { claimColor, claimLabel, countEggs, formatClock, formatDay, formatParam, stageWord } from "./format"
import type { EggView, Game, Snapshot } from "./game"
import { mulberry32 } from "./rng"
import type { FormulaParams } from "./types"
import { presets } from "./types"

const PARAM_KEYS: (keyof FormulaParams)[] = [
  "incubationDays",
  "clutchShiftDays",
  "eggShiftDays",
  "edgeDelayDays",
  "infertileRate",
  "stallRate",
  "deadInShellRate",
  "candleDay",
  "lockdownDay",
  "externalPipLeadHours",
  "internalPipLeadHours",
  "zipLeadHours",
  "minHatchDay",
  "maxHatchDay",
]

export function mount(game: Game, advance: (dt: number) => void): void {
  const tray = must<HTMLDivElement>("tray")
  const nameInput = must<HTMLInputElement>("name")
  const seedInput = must<HTMLInputElement>("seed")
  const liveDay = must<HTMLInputElement>("live-day")
  const log = must<HTMLOListElement>("log")
  const schedule = must<HTMLOListElement>("schedule")
  const movers = must<HTMLUListElement>("movers")
  const overlay = must<HTMLDivElement>("overlay")
  const params = [...document.querySelectorAll<HTMLInputElement>("[data-param]")]
  const presetButtons = [...document.querySelectorAll<HTMLButtonElement>("[data-preset]")]
  const speedButtons = [...document.querySelectorAll<HTMLButtonElement>("[data-speed]")]

  let trayKey = ""
  let paintedRev = -1
  let logKey = ""
  let scheduleKey = ""
  let moverKey = ""
  let howFolded = false
  let announced = false
  let last = performance.now()

  must<HTMLButtonElement>("count-dec").addEventListener("click", () => {
    game.setEggCount(game.eggCount - 1)
  })
  must<HTMLButtonElement>("count-inc").addEventListener("click", () => {
    game.setEggCount(game.eggCount + 1)
  })
  must<HTMLButtonElement>("fill").addEventListener("click", () => game.fillGuests())
  must<HTMLButtonElement>("clear").addEventListener("click", () => game.clearClaims())
  must<HTMLButtonElement>("start-sim").addEventListener("click", () => game.start("sim"))
  must<HTMLButtonElement>("start-live").addEventListener("click", () => game.start("live"))
  must<HTMLButtonElement>("pause").addEventListener("click", () => game.togglePause())
  must<HTMLButtonElement>("nudge").addEventListener("click", () => game.nudgeHour())
  must<HTMLButtonElement>("hour-back").addEventListener("click", () => game.bumpLiveDay(-1 / 24))
  must<HTMLButtonElement>("hour-fwd").addEventListener("click", () => game.bumpLiveDay(1 / 24))
  must<HTMLButtonElement>("day-fwd").addEventListener("click", () => game.bumpLiveDay(1))
  must<HTMLButtonElement>("jump-candle").addEventListener("click", () => game.setLiveDay(game.params.candleDay))
  must<HTMLButtonElement>("jump-lock").addEventListener("click", () => game.setLiveDay(game.params.lockdownDay))
  must<HTMLButtonElement>("jump-window").addEventListener("click", () => game.setLiveDay(game.params.minHatchDay))
  must<HTMLButtonElement>("call-race").addEventListener("click", () => game.callRace())
  must<HTMLButtonElement>("leave").addEventListener("click", () => game.backToTray())
  must<HTMLButtonElement>("replay").addEventListener("click", () => game.start("sim"))
  must<HTMLButtonElement>("rematch").addEventListener("click", () => game.rematch())
  must<HTMLButtonElement>("back").addEventListener("click", () => game.backToTray())
  must<HTMLButtonElement>("new-seed").addEventListener("click", () => game.newSeed())
  must<HTMLButtonElement>("mute").addEventListener("click", () => {
    setMuted(!isMuted())
    paintMute()
  })

  must<HTMLButtonElement>("copy").addEventListener("click", async () => {
    const button = must<HTMLButtonElement>("copy")
    try {
      await navigator.clipboard.writeText(game.resultJson())
      button.textContent = "Скопійовано"
    } catch {
      button.textContent = "Не вдалося"
    }
    window.setTimeout(() => {
      button.textContent = "Скопіювати підсумок"
    }, 1400)
  })

  tray.addEventListener("click", (event) => {
    const target = event.target
    if (!(target instanceof Element)) return
    const card = target.closest("[data-egg]")
    if (!(card instanceof HTMLElement)) return
    const number = Number(card.dataset.egg)
    const act = target.closest("[data-act]")
    if (act instanceof HTMLElement) {
      const action = act.dataset.act
      if (action === "pip" || action === "hatch" || action === "pull") game.mark(number, action)
      return
    }
    if (target.closest(".shell-btn")) game.claim(number, claimLabel(nameInput.value))
  })

  for (const input of params) {
    input.addEventListener("input", () => {
      const key = input.dataset.param
      if (!key || !isParam(key)) return
      const value = Number(input.value)
      if (!Number.isFinite(value)) return
      game.updateParam(key, value)
    })
  }

  for (const button of presetButtons) {
    button.addEventListener("click", () => {
      const id = button.dataset.preset
      if (id === "coturnix" || id === "bobwhite" || id === "button") game.applyPreset(id)
    })
  }

  for (const button of speedButtons) {
    button.addEventListener("click", () => {
      const speed = Number(button.dataset.speed)
      if (speed === 1 || speed === 3 || speed === 8) game.setSpeed(speed)
    })
  }

  must<HTMLInputElement>("reveal").addEventListener("change", () => {
    game.setReveal(must<HTMLInputElement>("reveal").checked)
  })

  seedInput.addEventListener("change", () => {
    const value = Number(seedInput.value)
    if (Number.isFinite(value)) game.setSeed(value)
  })

  liveDay.addEventListener("change", () => {
    const value = Number(liveDay.value)
    if (Number.isFinite(value)) game.setLiveDay(value)
  })

  document.body.addEventListener("pointerdown", () => primeAudio())

  window.addEventListener("keydown", (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
    if (event.code !== "Space") return
    event.preventDefault()
    game.togglePause()
  })

  paintMute()
  requestAnimationFrame(frame)

  function paintMute(): void {
    const button = must<HTMLButtonElement>("mute")
    const muted = isMuted()
    button.textContent = muted ? "Без звуку" : "Зі звуком"
    button.setAttribute("aria-pressed", muted ? "true" : "false")
  }

  function frame(now: number): void {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    advance(dt)
    paint(game.snapshot())
    requestAnimationFrame(frame)
  }

  function paint(snap: Snapshot): void {
    document.body.dataset.phase = snap.phase
    document.body.dataset.mode = snap.mode ?? "setup"
    document.body.dataset.reveal = snap.reveal ? "true" : "false"
    document.body.dataset.paused = snap.paused ? "true" : "false"

    must<HTMLParagraphElement>("day-readout").textContent =
      snap.phase === "claim" ? "Ще не закладено" : formatClock(snap.day)
    must<HTMLParagraphElement>("phase-readout").textContent = phaseLabel(snap)
    tray.style.gridTemplateColumns = `repeat(${snap.columns}, minmax(0, 1fr))`

    const key = `${snap.eggCount}:${snap.seed}`
    if (key !== trayKey) {
      trayKey = key
      tray.replaceChildren(...snap.eggs.map(renderEgg))
    }
    const yours = claimLabel(nameInput.value)
    for (const egg of snap.eggs) updateEgg(egg, yours, snap.phase)

    must<HTMLElement>("claim-panel").hidden = snap.phase !== "claim"
    must<HTMLElement>("race-panel").hidden = snap.phase !== "running"
    const how = must<HTMLDetailsElement>("how")
    if (snap.phase === "running") {
      if (!howFolded) {
        how.open = false
        howFolded = true
      }
    } else if (snap.phase === "claim" && howFolded) {
      how.open = true
      howFolded = false
    }
    if (snap.phase === "done") {
      if (!announced) {
        announced = true
        overlay.scrollIntoView({ block: "start" })
      }
    } else {
      announced = false
    }
    must<HTMLElement>("sim-controls").hidden = snap.mode !== "sim"
    must<HTMLElement>("live-controls").hidden = snap.mode !== "live"
    must<HTMLButtonElement>("nudge").disabled =
      snap.beat !== "cruise" && snap.beat !== "action" && snap.beat !== "finish"
    must<HTMLButtonElement>("pause").textContent = snap.paused ? "Далі" : "Пауза"
    for (const button of speedButtons) {
      button.setAttribute("aria-pressed", button.dataset.speed === String(snap.speedMult) ? "true" : "false")
    }
    must<HTMLParagraphElement>("hint").textContent =
      snap.mode === "sim"
        ? "Пробіл — пауза. Тихі доби пролітають, а коли яйце ворухнеться — час сповільнюється. Дірка ще не перемога: деякі так і застрягають."
        : "Постав добу як на інкубаторі й познач лише те, що бачиш."

    if (document.activeElement !== liveDay) liveDay.value = String(Math.round(snap.day * 1000) / 1000)

    paintMovers(snap)
    paintLog(snap)
    paintLab(snap)
    paintOverlay(snap)
  }

  function paintMovers(snap: Snapshot): void {
    const hot = snap.eggs
      .filter((egg) =>
        ["internal-pip", "external-pip", "zipping", "hatched", "stalled"].includes(egg.stage),
      )
      .sort((a, b) => rank(b.stage) - rank(a.stage) || a.number - b.number)
      .slice(0, 6)
    const signature = hot.map((egg) => `${egg.number}:${egg.stage}:${egg.claim ?? ""}`).join("|")
    if (signature === moverKey) return
    moverKey = signature
    movers.replaceChildren(
      ...hot.map((egg) => {
        const li = document.createElement("li")
        li.textContent = `№${egg.number} ${egg.claim ?? "вільне"} — ${stageWord(egg.stage)}`
        return li
      }),
    )
  }

  function paintLog(snap: Snapshot): void {
    const lastId = snap.events.length ? String(snap.events[snap.events.length - 1].id) : ""
    if (lastId === logKey) return
    logKey = lastId
    log.replaceChildren(
      ...snap.events.map((event) => {
        const li = document.createElement("li")
        li.textContent = event.text
        return li
      }),
    )
    log.scrollTop = log.scrollHeight
  }

  function paintLab(snap: Snapshot): void {
    const locked = snap.phase === "running"
    if (snap.rev !== paintedRev) {
      paintedRev = snap.rev
      for (const input of params) {
        const key = input.dataset.param
        if (!key || !isParam(key)) continue
        if (document.activeElement !== input) input.value = String(snap.params[key])
        input.disabled = locked
      }
      for (const button of presetButtons) {
        button.disabled = locked
        button.setAttribute("aria-pressed", button.dataset.preset === snap.preset ? "true" : "false")
      }
      must<HTMLButtonElement>("new-seed").disabled = snap.phase !== "claim"
      seedInput.disabled = snap.phase !== "claim"
      if (document.activeElement !== seedInput) seedInput.value = String(snap.seed)
      must<HTMLInputElement>("reveal").checked = snap.reveal
    } else {
      for (const input of params) input.disabled = locked
    }

    for (const input of params) {
      const key = input.dataset.param
      if (!key || !isParam(key)) continue
      const readout = document.querySelector(`[data-for="${key}"]`)
      if (readout) readout.textContent = formatParam(key, snap.params[key])
    }

    const blurb =
      snap.preset === "custom"
        ? "Своє вікно. Розкид і втрати не збиваються, коли міняєш вид."
        : presets[snap.preset].blurb
    must<HTMLParagraphElement>("preset-blurb").textContent = blurb

    const windowText =
      snap.typical.p10 == null || snap.typical.p90 == null
        ? "З такими параметрами пташеня майже не виводиться."
        : `На випадкових лотках перше пташеня здебільшого між «${formatDay(snap.typical.p10)}» і «${formatDay(snap.typical.p90)}». Виводиться близько ${snap.typical.avgHatchers.toFixed(1).replace(".", ",")} із ${snap.eggCount}.`
    must<HTMLParagraphElement>("typical").textContent = windowText

    const clear = snap.eggCount - snap.preview.alive
    const lateFail = snap.preview.alive - snap.preview.hatchers
    must<HTMLParagraphElement>("this-seed").textContent =
      snap.mode === "live"
        ? "Цей забіг ведеш вручну. Жереб тут лише малює крап на шкаралупі."
        : `Цей жереб: вилуплень ${snap.preview.hatchers}, завмерлих ${lateFail}, пустих ${clear}.`

    const warning = must<HTMLParagraphElement>("formula-warning")
    warning.hidden = !snap.warning
    warning.textContent = snap.warning ?? ""

    must<HTMLParagraphElement>("knob-note").hidden = snap.phase === "claim"
    must<HTMLSpanElement>("egg-count").textContent = countEggs(snap.eggCount)
    const claimed = snap.eggs.filter((egg) => egg.claim).length
    must<HTMLParagraphElement>("claim-count").textContent = claimed
      ? `Обрано ${claimed}, вільно ${snap.eggCount - claimed}.`
      : "Поки ніхто не обрав."

    schedule.hidden = !snap.reveal || snap.mode === "live"
    const signature = snap.schedule.join("\n")
    if (signature !== scheduleKey) {
      scheduleKey = signature
      schedule.replaceChildren(
        ...snap.schedule.map((line) => {
          const li = document.createElement("li")
          li.textContent = line
          return li
        }),
      )
    }
  }

  function paintOverlay(snap: Snapshot): void {
    overlay.hidden = snap.phase !== "done"
    if (snap.phase !== "done") return
    const title = must<HTMLHeadingElement>("card-title")
    const replay = must<HTMLButtonElement>("replay")
    const rematch = must<HTMLButtonElement>("rematch")
    replay.hidden = snap.mode !== "sim"
    rematch.textContent = snap.mode === "live" ? "Стерти позначки" : "Нова кладка"
    must<HTMLButtonElement>("back").classList.toggle("primary", snap.mode === "live")
    if (!snap.winner) {
      must<HTMLParagraphElement>("card-kicker").textContent = "Без пташеняти"
      title.textContent = snap.mode === "live" ? "Забіг закрито" : "Вікно закрилось"
      title.classList.add("small")
      must<HTMLParagraphElement>("card-name").textContent = ""
      must<HTMLParagraphElement>("card-day").textContent = ""
      must<HTMLParagraphElement>("card-extra").textContent =
        snap.mode === "live"
          ? "Вилуплення ніхто не позначив."
          : "Усі яйця були пусті, застрягли або так і не наклюнулися."
      return
    }
    title.classList.remove("small")
    must<HTMLParagraphElement>("card-kicker").textContent = "Перше пташеня"
    title.textContent = `Яйце ${snap.winner.number}`
    must<HTMLParagraphElement>("card-name").textContent = snap.winner.claim ?? "Ніхто його не взяв"
    must<HTMLParagraphElement>("card-day").textContent = `Вилізло: ${formatDay(snap.winner.day)}`
    const extra = snap.zipping
      ? stillZipping(snap.zipping)
      : snap.winner.claim
        ? "Ставка зіграла."
        : "На нього ніхто не ставив."
    must<HTMLParagraphElement>("card-extra").textContent = extra
  }
}

function updateEgg(egg: EggView, yours: string, phase: Snapshot["phase"]): void {
  const card = document.querySelector(`[data-egg="${egg.number}"]`)
  if (!(card instanceof HTMLElement)) return
  card.dataset.stage = egg.stage
  card.dataset.winner = egg.winner ? "true" : "false"
  card.dataset.yours = egg.claim === yours ? "true" : "false"
  card.dataset.edge = egg.edge ? "true" : "false"
  const who = card.querySelector(".who")
  if (who) {
    who.textContent = egg.claim ?? "вільне"
    if (who instanceof HTMLElement) who.style.color = egg.claim ? claimColor(egg.claim) : ""
  }
  const shell = card.querySelector(".shell-btn")
  if (shell instanceof HTMLButtonElement) {
    shell.disabled = phase !== "claim"
    const whoName = egg.claim ?? "вільне"
    shell.setAttribute("aria-label", `Яйце ${egg.number}, ${whoName}, ${stageWord(egg.stage)}`)
  }
  const acts = card.querySelector(".acts")
  if (acts instanceof HTMLElement) {
    const retired = egg.stage === "hatched" || egg.stage === "infertile" || egg.stage === "dead-in-shell"
    acts.hidden = retired
  }
}

function renderEgg(egg: EggView): HTMLElement {
  const card = document.createElement("div")
  card.className = "egg"
  card.dataset.egg = String(egg.number)
  const delay = ((egg.number * 0.37) % 2.4).toFixed(2)
  card.innerHTML = `
    <button type="button" class="shell-btn">
      <span class="shell-face" style="animation-delay:-${delay}s">
        ${speckles(egg.speckleSeed)}
        <svg class="crack" viewBox="0 0 80 100" aria-hidden="true">
          <path class="pip" d="M46 30 L51 36 L48 39 L56 47" />
          <path class="zip" d="M34 34 C52 24 66 42 60 58 C54 74 38 78 28 64" />
        </svg>
        <span class="num">${egg.number}</span>
        <span class="flag"></span>
      </span>
      ${chick(egg.speckleSeed)}
    </button>
    <span class="who"></span>
    <div class="acts">
      <button type="button" data-act="pip">Накльов</button>
      <button type="button" data-act="hatch">Вилуп</button>
      <button type="button" data-act="pull">Вийняти</button>
    </div>
  `
  return card
}

function speckles(seed: number): string {
  const rng = mulberry32(seed || 1)
  const dots: string[] = []
  const count = 16 + Math.floor(rng() * 10)
  for (let i = 0; i < count; i++) {
    const x = 14 + rng() * 52
    const y = 16 + rng() * 68
    const dx = (x - 40) / 26
    const dy = (y - 50) / 34
    if (dx * dx + dy * dy > 0.92) continue
    const r = (0.6 + rng() * 1.8).toFixed(2)
    const a = (0.25 + rng() * 0.55).toFixed(2)
    dots.push(
      `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="rgba(92,54,28,${a})"/>`,
    )
  }
  return `<svg class="specks" viewBox="0 0 80 100" aria-hidden="true">${dots.join("")}</svg>`
}

function chick(seed: number): string {
  const hue = 28 + (seed % 20)
  const body = `hsl(${hue} 58% 56%)`
  const head = `hsl(${hue} 68% 68%)`
  const stripe = `hsl(${hue} 36% 34%)`
  return `<svg class="chick" viewBox="0 0 64 48" aria-hidden="true">
    <ellipse cx="30" cy="32" rx="16" ry="12" fill="${body}"/>
    <path d="M18 30 q8 3 14 0" stroke="${stripe}" fill="none" stroke-width="2"/>
    <path d="M20 35 q8 3 13 0" stroke="${stripe}" fill="none" stroke-width="2"/>
    <ellipse cx="40" cy="20" rx="11" ry="10" fill="${head}"/>
    <polygon points="48,19 60,22 48,25" fill="#e07a2f"/>
    <circle cx="43" cy="18" r="1.5" fill="#24180f"/>
  </svg>`
}

function phaseLabel(snap: Snapshot): string {
  if (snap.paused) return "Пауза"
  if (snap.phase === "claim") return "Обери яйце"
  if (snap.phase === "done") return "Забіг закрито"
  if (snap.mode === "live") return "Ведеш кладку"
  switch (snap.beat) {
    case "to-candle":
    case "to-lock":
      return "Тепло, іде поворот"
    case "candle":
      return "Просвічування"
    case "cruise":
      return "На вивід"
    case "action":
      return "Вікно виводу"
    case "finish":
      return "Перше пташеня"
    default:
      return "На лотку"
  }
}

function stillZipping(n: number): string {
  if (n === 1) return "Ще одне обкльовувало шкаралупу, коли забіг закрили."
  return `Ще ${n} обкльовували шкаралупу, коли забіг закрили.`
}

function rank(stage: EggView["stage"]): number {
  switch (stage) {
    case "hatched":
      return 5
    case "zipping":
      return 4
    case "stalled":
    case "external-pip":
      return 3
    case "internal-pip":
      return 2
    default:
      return 0
  }
}

function isParam(key: string): key is keyof FormulaParams {
  return (PARAM_KEYS as string[]).includes(key)
}

function must<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id)
  if (!node) throw new Error(`Missing #${id}`)
  return node as T
}
