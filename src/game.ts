import { countEggs, formatDay } from "./format"
import {
  firstActionDay,
  formulaWarning,
  previewClutch,
  rollClutch,
  sanitizeParams,
  stageAt,
  stallDay,
  trayColumns,
  typicalWindow,
  type EggPlan,
} from "./formula"
import type { Beat, FormulaParams, ListedOutcome, Mode, Phase, PresetId, Stage } from "./types"
import { defaultParams, presets } from "./types"

/**
 * Two ways to run one tray.
 *
 * sim  — rollClutch() writes a schedule, and the clock reveals it.
 * live — that schedule is ignored. mark() is the only way an egg changes.
 *
 * A livestream later should call mark("pip" | "hatch" | "pull") and
 * bumpLiveDay(). The winner rule stays here: earliest hatch, then egg number.
 */

const GUESTS = [
  "Крап",
  "Пух",
  "Дзьоб",
  "Зерно",
  "Пшоно",
  "Жовток",
  "Пісок",
  "Мох",
  "Ґудзик",
  "Вугіль",
  "Квітка",
  "Перо",
  "Мед",
  "Брунька",
  "Шишка",
  "Іскра",
  "Кріп",
  "Тінь",
  "Кашка",
  "Горох",
  "Льон",
  "Птах",
  "Крупа",
  "Нічка",
]

const DAY_KEYS = new Set<keyof FormulaParams>([
  "incubationDays",
  "candleDay",
  "lockdownDay",
  "minHatchDay",
  "maxHatchDay",
])

interface LiveEgg {
  pipDay: number | null
  hatchDay: number | null
  pulled: "infertile" | "dead-in-shell" | null
  order: number
}

interface Note {
  t: number
  n: number
  kind: "pip" | "zip" | "stall" | "hatch"
}

export interface EggView {
  number: number
  claim: string | null
  stage: Stage
  outcome: ListedOutcome
  edge: boolean
  speckleSeed: number
  hatchDay: number | null
  pipDay: number | null
  winner: boolean
}

export interface LogLine {
  id: number
  text: string
}

export interface Snapshot {
  rev: number
  phase: Phase
  mode: Mode | null
  beat: Beat | null
  day: number
  eggCount: number
  columns: number
  seed: number
  paused: boolean
  speedMult: number
  eggs: EggView[]
  events: LogLine[]
  winner: { number: number; claim: string | null; day: number } | null
  typical: ReturnType<typeof typicalWindow>
  preview: ReturnType<typeof previewClutch>
  reveal: boolean
  preset: PresetId | "custom"
  params: FormulaParams
  warning: string | null
  schedule: string[]
  zipping: number
}

export class Game {
  params: FormulaParams = { ...defaultParams }
  seed = randomSeed()
  eggCount = 12
  claims: (string | null)[] = Array(12).fill(null)
  reveal = false
  preset: PresetId | "custom" = "coturnix"
  phase: Phase = "claim"
  mode: Mode | null = null
  beat: Beat | null = null
  day = 0
  paused = false
  speedMult = 1

  private rev = 1
  private plans: EggPlan[] = []
  private events: LogLine[] = []
  private nextEventId = 1
  private beatTimer = 0
  private finishAnchor: number | null = null
  private peeps: ("win" | "soft")[] = []
  private typical = typicalWindow(defaultParams, 12)
  private live = new Map<number, LiveEgg>()
  private markOrder = 1
  private pipLogged = new Set<number>()
  private zipLogged = new Set<number>()
  private stallLogged = new Set<number>()
  private hatchLogged = new Set<number>()
  private crownLogged = false
  private candleLogged = false
  private lockLogged = false

  constructor() {
    this.plans = rollClutch(this.seed, this.eggCount, this.params)
  }

  snapshot(): Snapshot {
    const eggs = this.eggViews()
    const winner = this.currentWinner()
    const preview = previewClutch(this.plans)
    return {
      rev: this.rev,
      phase: this.phase,
      mode: this.mode,
      beat: this.beat,
      day: this.day,
      eggCount: this.eggCount,
      columns: trayColumns(this.eggCount),
      seed: this.seed,
      paused: this.paused,
      speedMult: this.speedMult,
      eggs,
      events: this.events,
      winner: this.phase === "claim" ? null : winner,
      typical: this.typical,
      preview,
      reveal: this.reveal,
      preset: this.preset,
      params: this.params,
      warning: formulaWarning(this.params),
      schedule: this.reveal && this.mode !== "live" ? this.scheduleLines() : [],
      zipping: eggs.filter((egg) => egg.stage === "zipping").length,
    }
  }

  pullPeeps(): ("win" | "soft")[] {
    const queued = this.peeps
    this.peeps = []
    return queued
  }

  setReveal(on: boolean): void {
    this.reveal = on
    this.rev += 1
  }

  setEggCount(count: number): void {
    if (this.phase !== "claim") return
    const next = clampInt(count, 4, 24)
    if (next === this.eggCount) return
    this.claims = Array.from({ length: next }, (_, i) => this.claims[i] ?? null)
    this.eggCount = next
    this.plans = rollClutch(this.seed, this.eggCount, this.params)
    this.typical = typicalWindow(this.params, this.eggCount)
    this.rev += 1
  }

  setSeed(seed: number): void {
    if (this.phase !== "claim") return
    if (!Number.isFinite(seed)) return
    this.seed = Math.abs(Math.floor(seed)) % 1_000_000_000
    this.plans = rollClutch(this.seed, this.eggCount, this.params)
    this.rev += 1
  }

  newSeed(): void {
    if (this.phase !== "claim") return
    this.seed = randomSeed()
    this.plans = rollClutch(this.seed, this.eggCount, this.params)
    this.rev += 1
  }

  updateParam(key: keyof FormulaParams, value: number): void {
    if (this.phase === "running") return
    if (!Number.isFinite(value)) return
    if (key === "incubationDays") {
      const delta = value - this.params.incubationDays
      this.params = sanitizeParams({
        ...this.params,
        incubationDays: value,
        candleDay: this.params.candleDay + delta,
        lockdownDay: this.params.lockdownDay + delta,
        minHatchDay: this.params.minHatchDay + delta,
        maxHatchDay: this.params.maxHatchDay + delta,
      })
    } else {
      this.params = sanitizeParams({ ...this.params, [key]: value })
    }
    if (DAY_KEYS.has(key)) this.preset = "custom"
    this.typical = typicalWindow(this.params, this.eggCount)
    if (this.phase === "claim") this.plans = rollClutch(this.seed, this.eggCount, this.params)
    this.rev += 1
  }

  applyPreset(id: PresetId): void {
    if (this.phase === "running") return
    this.params = sanitizeParams({ ...this.params, ...presets[id].patch })
    this.preset = id
    this.typical = typicalWindow(this.params, this.eggCount)
    if (this.phase === "claim") this.plans = rollClutch(this.seed, this.eggCount, this.params)
    this.rev += 1
  }

  claim(number: number, name: string): void {
    if (this.phase !== "claim") return
    const index = number - 1
    if (index < 0 || index >= this.eggCount) return
    this.claims[index] = this.claims[index] === name ? null : name
    this.rev += 1
  }

  clearClaims(): void {
    if (this.phase !== "claim") return
    this.claims = Array(this.eggCount).fill(null)
    this.rev += 1
  }

  fillGuests(): void {
    if (this.phase !== "claim") return
    const used = new Set(this.claims.filter((name): name is string => Boolean(name)))
    let guest = 0
    for (let i = 0; i < this.claims.length; i++) {
      if (this.claims[i]) continue
      while (guest < GUESTS.length && used.has(GUESTS[guest])) guest += 1
      const name = guest < GUESTS.length ? GUESTS[guest] : `Guest ${i + 1}`
      guest += 1
      used.add(name)
      this.claims[i] = name
    }
    this.rev += 1
  }

  start(mode: Mode): void {
    if (this.phase === "running") return
    this.mode = mode
    this.phase = "running"
    this.day = 0
    this.paused = false
    this.speedMult = 1
    this.events = []
    this.nextEventId = 1
    this.beatTimer = 0
    this.finishAnchor = null
    this.peeps = []
    this.live.clear()
    this.markOrder = 1
    this.pipLogged.clear()
    this.zipLogged.clear()
    this.stallLogged.clear()
    this.hatchLogged.clear()
    this.crownLogged = false
    this.candleLogged = false
    this.lockLogged = false
    if (mode === "sim") {
      this.beat = "to-candle"
      this.plans = rollClutch(this.seed, this.eggCount, this.params)
      this.push(`Заклали ${countEggs(this.eggCount)}. Тепло, іде поворот.`)
    } else {
      this.beat = null
      this.push("Справжня кладка. Познач накльов, вилуп або виймання, коли побачиш.")
    }
    this.rev += 1
  }

  tick(dt: number): void {
    if (this.phase !== "running" || this.mode !== "sim" || this.paused) return
    const step = Math.min(Math.max(dt, 0), 0.1)
    const mult = this.speedMult

    if (this.beat === "to-candle") {
      this.day = Math.min(this.params.candleDay, this.day + step * 4.5 * mult)
      if (this.day >= this.params.candleDay - 1e-4) {
        this.day = this.params.candleDay
        this.beat = "candle"
        this.beatTimer = 0
      }
    } else if (this.beat === "candle") {
      this.beatTimer += step
      if (this.beatTimer >= 2.2 / Math.max(1, Math.sqrt(mult))) this.beat = "to-lock"
    } else if (this.beat === "to-lock") {
      this.day = Math.min(this.params.lockdownDay, this.day + step * 4.5 * mult)
      if (this.day >= this.params.lockdownDay - 1e-4) {
        this.day = this.params.lockdownDay
        this.beat = "cruise"
      }
    } else if (this.beat === "cruise" || this.beat === "action" || this.beat === "finish") {
      const actionAt = firstActionDay(this.plans)
      if (this.beat === "cruise" && actionAt != null && this.day >= actionAt - 0.02) {
        this.beat = "action"
      }
      const rate = this.beat === "finish" ? 0.03 : this.beat === "action" ? 0.028 : 0.22
      this.day += step * rate * mult
    }

    this.markers()
    this.noteStages()
    if (
      this.currentWinner() &&
      this.beat !== "finish" &&
      this.beat !== "to-candle" &&
      this.beat !== "candle"
    ) {
      this.beat = "finish"
      this.finishAnchor = this.day
    }
    const spanDone =
      this.beat === "finish" && this.finishAnchor != null && this.day >= this.finishAnchor + 0.1
    const windowDone = this.day >= this.params.maxHatchDay + 0.35
    if (spanDone || windowDone) this.finishSim()
  }

  togglePause(): void {
    if (this.phase !== "running" || this.mode !== "sim") return
    this.paused = !this.paused
    this.rev += 1
  }

  setSpeed(mult: number): void {
    if (mult !== 1 && mult !== 3 && mult !== 8) return
    this.speedMult = mult
    this.rev += 1
  }

  nudgeHour(): void {
    if (this.phase !== "running" || this.mode !== "sim") return
    if (this.beat !== "cruise" && this.beat !== "action" && this.beat !== "finish") return
    this.day += 1 / 24
    this.markers()
    this.noteStages()
    if (this.currentWinner() && this.beat !== "finish") {
      this.beat = "finish"
      this.finishAnchor = this.day
    }
    this.rev += 1
  }

  setLiveDay(day: number): void {
    if (this.mode !== "live" || this.phase === "claim") return
    if (!Number.isFinite(day)) return
    this.day = Math.min(40, Math.max(0, day))
    this.rev += 1
  }

  bumpLiveDay(delta: number): void {
    this.setLiveDay(this.day + delta)
  }

  mark(number: number, action: "pip" | "hatch" | "pull"): void {
    if (this.mode !== "live" || this.phase !== "running") return
    if (number < 1 || number > this.eggCount) return
    const egg = this.live.get(number) ?? {
      pipDay: null,
      hatchDay: null,
      pulled: null,
      order: 0,
    }
    if (egg.hatchDay != null || egg.pulled) return

    if (action === "pip") {
      if (egg.pipDay == null) {
        egg.pipDay = this.day
        this.push(`Яйце ${number} наклюнулося.`)
      }
    } else if (action === "hatch") {
      if (egg.pipDay == null) egg.pipDay = this.day
      egg.hatchDay = this.day
      egg.order = this.markOrder
      this.markOrder += 1
      this.push(`Яйце ${number} вилізло.`)
      this.peeps.push("soft")
    } else {
      egg.pulled = this.day < this.params.lockdownDay ? "infertile" : "dead-in-shell"
      egg.pipDay = null
      this.push(
        egg.pulled === "infertile"
          ? `Яйце ${number} вийняли. Пусте.`
          : `Яйце ${number} вийняли. Мовчить.`,
      )
    }
    this.live.set(number, egg)
    this.rev += 1
  }

  callRace(): void {
    if (this.mode !== "live" || this.phase !== "running") return
    this.phase = "done"
    const winner = this.currentWinner()
    if (winner) {
      this.push(`Яйце ${winner.number} забирає перемогу.`)
      this.peeps.push("win")
    } else {
      this.push("Забіг закрито. Вилуплення ніхто не позначив.")
    }
    this.rev += 1
  }

  rematch(): void {
    if (this.phase !== "done" || !this.mode) return
    const mode = this.mode
    if (mode === "sim") {
      this.seed = randomSeed()
      this.plans = rollClutch(this.seed, this.eggCount, this.params)
    }
    this.start(mode)
  }

  backToTray(): void {
    this.phase = "claim"
    this.mode = null
    this.beat = null
    this.day = 0
    this.paused = false
    this.events = []
    this.live.clear()
    this.plans = rollClutch(this.seed, this.eggCount, this.params)
    this.rev += 1
  }

  resultJson(): string {
    const eggs = this.eggViews().map((egg) => ({
      egg: egg.number,
      claim: egg.claim,
      outcome: egg.outcome,
      hatchDay: egg.hatchDay,
      pipDay: egg.pipDay,
    }))
    return JSON.stringify(
      {
        mode: this.mode,
        seed: this.mode === "sim" ? this.seed : null,
        params: this.mode === "sim" ? this.params : null,
        winner: this.currentWinner(),
        eggs,
        log: this.events.map((event) => event.text),
      },
      null,
      2,
    )
  }

  private eggViews(): EggView[] {
    const winner = this.phase === "claim" ? null : this.currentWinner()
    if (this.mode === "live") {
      return Array.from({ length: this.eggCount }, (_, index) => {
        const number = index + 1
        const plan = this.plans[index]
        const live = this.liveView(number)
        return {
          number,
          claim: this.claims[index],
          stage: live.stage,
          outcome: live.outcome,
          edge: plan?.edge ?? false,
          speckleSeed: plan?.speckleSeed ?? number,
          hatchDay: live.hatchDay,
          pipDay: live.pipDay,
          winner: winner?.number === number,
        }
      })
    }
    const day = this.phase === "claim" ? 0 : this.day
    return this.plans.map((plan, index) => {
      let stage = stageAt(plan, day, this.params)
      if (this.phase === "done" && plan.outcome === "dead-in-shell" && stage !== "hatched") {
        stage = "dead-in-shell"
      }
      return {
        number: plan.number,
        claim: this.claims[index] ?? null,
        stage,
        outcome: plan.outcome,
        edge: plan.edge,
        speckleSeed: plan.speckleSeed,
        hatchDay: plan.hatchDay,
        pipDay: plan.externalPipDay,
        winner: winner?.number === plan.number && stage === "hatched",
      }
    })
  }

  private liveView(number: number): {
    stage: Stage
    outcome: ListedOutcome
    hatchDay: number | null
    pipDay: number | null
  } {
    const egg = this.live.get(number)
    if (!egg) {
      return {
        stage: this.day >= this.params.lockdownDay ? "lockdown" : "incubating",
        outcome: "open",
        hatchDay: null,
        pipDay: null,
      }
    }
    if (egg.hatchDay != null) {
      return { stage: "hatched", outcome: "hatch", hatchDay: egg.hatchDay, pipDay: egg.pipDay }
    }
    if (egg.pulled === "infertile") {
      return { stage: "infertile", outcome: "infertile", hatchDay: null, pipDay: null }
    }
    if (egg.pulled === "dead-in-shell") {
      return { stage: "dead-in-shell", outcome: "dead-in-shell", hatchDay: null, pipDay: null }
    }
    if (egg.pipDay != null) {
      return { stage: "external-pip", outcome: "open", hatchDay: null, pipDay: egg.pipDay }
    }
    return {
      stage: this.day >= this.params.lockdownDay ? "lockdown" : "incubating",
      outcome: "open",
      hatchDay: null,
      pipDay: null,
    }
  }

  private currentWinner(): { number: number; claim: string | null; day: number } | null {
    if (this.mode === "live") {
      let best: { number: number; day: number; order: number } | null = null
      for (const [number, egg] of this.live) {
        if (egg.hatchDay == null) continue
        if (
          !best ||
          egg.hatchDay < best.day - 1e-9 ||
          (Math.abs(egg.hatchDay - best.day) < 1e-9 && egg.order < best.order)
        ) {
          best = { number, day: egg.hatchDay, order: egg.order }
        }
      }
      if (!best) return null
      return { number: best.number, claim: this.claims[best.number - 1] ?? null, day: best.day }
    }

    let best: { number: number; day: number } | null = null
    for (const plan of this.plans) {
      if (plan.outcome !== "hatch" || plan.hatchDay == null) continue
      if (this.phase === "claim") continue
      if (plan.hatchDay > this.day + 1e-9) continue
      if (
        !best ||
        plan.hatchDay < best.day - 1e-9 ||
        (Math.abs(plan.hatchDay - best.day) < 1e-9 && plan.number < best.number)
      ) {
        best = { number: plan.number, day: plan.hatchDay }
      }
    }
    if (!best) return null
    return { number: best.number, claim: this.claims[best.number - 1] ?? null, day: best.day }
  }

  private markers(): void {
    if (!this.candleLogged && this.day >= this.params.candleDay - 1e-6) {
      this.candleLogged = true
      const clear = this.plans.filter((plan) => plan.outcome === "infertile").map((plan) => plan.number)
      if (clear.length === 0) this.push("Просвітили. В усіх яйцях є зародок.")
      else if (clear.length === 1) this.push(`Просвітили. Яйце ${clear[0]} пусте — знімаємо з перегонів.`)
      else this.push(`Просвітили. Пусті: ${clear.join(", ")}. Знімаємо їх із перегонів.`)
    }
    if (!this.lockLogged && this.day >= this.params.lockdownDay - 1e-6) {
      this.lockLogged = true
      this.push("На вивід. Поворот зупинено, кришку не чіпати.")
    }
  }

  private noteStages(): void {
    const notes: Note[] = []
    for (const plan of this.plans) {
      const stage = stageAt(plan, this.day, this.params)
      const pipNow =
        stage === "external-pip" || stage === "zipping" || stage === "hatched" || stage === "stalled"
      if (pipNow && plan.externalPipDay != null && !this.pipLogged.has(plan.number)) {
        this.pipLogged.add(plan.number)
        notes.push({ t: plan.externalPipDay, n: plan.number, kind: "pip" })
      }
      if ((stage === "zipping" || stage === "hatched") && plan.zipDay != null && !this.zipLogged.has(plan.number)) {
        this.zipLogged.add(plan.number)
        notes.push({ t: plan.zipDay, n: plan.number, kind: "zip" })
      }
      if (stage === "stalled" && !this.stallLogged.has(plan.number)) {
        this.stallLogged.add(plan.number)
        notes.push({ t: stallDay(plan, this.params) ?? this.day, n: plan.number, kind: "stall" })
      }
      if (stage === "hatched" && plan.hatchDay != null && !this.hatchLogged.has(plan.number)) {
        this.hatchLogged.add(plan.number)
        notes.push({ t: plan.hatchDay, n: plan.number, kind: "hatch" })
      }
    }

    const kindOrder = { pip: 0, zip: 1, stall: 2, hatch: 3 }
    notes.sort((a, b) => a.t - b.t || kindOrder[a.kind] - kindOrder[b.kind] || a.n - b.n)
    const winner = this.currentWinner()
    let soft = false
    for (const note of notes) {
      if (note.kind === "pip") this.push(`Яйце ${note.n} наклюнулося.`, note.t)
      else if (note.kind === "zip") this.push(`Яйце ${note.n} пішло в обкльов.`, note.t)
      else if (note.kind === "stall") this.push(`Яйце ${note.n} стало на стопі.`, note.t)
      else if (!this.crownLogged && winner?.number === note.n) {
        this.crownLogged = true
        this.push(`Яйце ${note.n} вилізло. Це перше пташеня.`, note.t)
        this.peeps.push("win")
      } else {
        this.push(`Яйце ${note.n} вилізло.`, note.t)
        if (!soft) {
          soft = true
          this.peeps.push("soft")
        }
      }
    }
  }

  private finishSim(): void {
    if (this.phase !== "running") return
    for (const plan of this.plans) {
      if (plan.outcome === "dead-in-shell") this.push(`Яйце ${plan.number} так і не наклюнулося.`)
    }
    if (!this.currentWinner()) this.push("Вікно виводу закрилось. Пташеняти немає.")
    this.phase = "done"
    this.paused = false
    this.rev += 1
  }

  private scheduleLines(): string[] {
    const rows = this.plans.map((plan) => ({
      plan,
      sort: plan.hatchDay ?? plan.externalPipDay ?? (plan.outcome === "infertile" ? 80 : 70),
    }))
    rows.sort((a, b) => a.sort - b.sort || a.plan.number - b.plan.number)
    return rows.map(({ plan }) => {
      const claim = this.claims[plan.number - 1]
      const who = claim ? ` ${claim}` : ""
      const edge = plan.edge ? " · крайнє" : ""
      if (plan.outcome === "infertile") return `№${plan.number}${who} — пусте на просвіті${edge}`
      if (plan.outcome === "dead-in-shell") return `№${plan.number}${who} — так і лишиться закритим${edge}`
      if (plan.outcome === "stalled-pip" && plan.externalPipDay != null) {
        return `№${plan.number}${who} — накльов ${formatDay(plan.externalPipDay)}, далі стоп${edge}`
      }
      if (plan.hatchDay == null) return `№${plan.number}${who} — без вилупу${edge}`
      return `№${plan.number}${who} — вилуп ${formatDay(plan.hatchDay)}${edge}`
    })
  }

  private push(text: string, day = this.day): void {
    this.events.push({ id: this.nextEventId, text: `${formatDay(day)} — ${text}` })
    this.nextEventId += 1
    if (this.events.length > 120) this.events.splice(0, this.events.length - 120)
  }
}

function randomSeed(): number {
  const buf = new Uint32Array(1)
  crypto.getRandomValues(buf)
  return buf[0] % 1_000_000_000
}

function clampInt(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(n)))
}
