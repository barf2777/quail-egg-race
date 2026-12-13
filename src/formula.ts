import { hashSeed, mulberry32, normal, type Rng } from "./rng"
import type { FormulaParams, Outcome, Stage } from "./types"

/**
 * Simulated hatch schedule.
 *
 * The tray shares one incubator shift (the whole box ran warm or cool)
 * plus a personal offset on each egg. Losses are rolled separately:
 * clear at candling, pip-then-stall, or quiet and closed.
 * Cracks and twitches are walked backward from the hatch moment,
 * so a pip is a clue, not a promise.
 *
 * Hand-called races never import this file. They only mark what someone saw.
 */

export interface EggPlan {
  number: number
  outcome: Outcome
  /** Day the chick is fully out. Null when this egg does not hatch. */
  hatchDay: number | null
  internalPipDay: number | null
  externalPipDay: number | null
  zipDay: number | null
  edge: boolean
  speckleSeed: number
}

export interface ClutchPreview {
  alive: number
  hatchers: number
  earliest: number | null
  latest: number | null
}

export interface TypicalWindow {
  p10: number | null
  p50: number | null
  p90: number | null
  avgHatchers: number
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

export function trayColumns(count: number): number {
  if (count <= 4) return count
  if (count <= 8) return 4
  if (count <= 18) return 6
  return 8
}

/** End cups sit against the wall and run a little late. A two-row tray still has a middle. */
export function isEdge(index: number, columns: number): boolean {
  if (columns < 3) return false
  const col = index % columns
  return col === 0 || col === columns - 1
}

export function sanitizeParams(p: FormulaParams): FormulaParams {
  const incubationDays = clamp(p.incubationDays, 10, 40)
  let minHatchDay = clamp(p.minHatchDay, 5, incubationDays)
  let maxHatchDay = clamp(p.maxHatchDay, incubationDays, 50)
  if (maxHatchDay < minHatchDay + 0.2) maxHatchDay = minHatchDay + 0.2
  const candleDay = clamp(p.candleDay, 1, Math.max(1.2, incubationDays - 1))
  const lockdownDay = clamp(p.lockdownDay, candleDay + 0.2, incubationDays)
  const externalPipLeadHours = clamp(p.externalPipLeadHours, 1, 48)
  const zipLeadHours = clamp(p.zipLeadHours, 0.4, Math.max(0.5, externalPipLeadHours - 0.3))
  const internalPipLeadHours = clamp(p.internalPipLeadHours, 1, 36)
  let infertileRate = clamp(p.infertileRate, 0, 0.9)
  let stallRate = clamp(p.stallRate, 0, 0.9)
  let deadInShellRate = clamp(p.deadInShellRate, 0, 0.9)
  const sum = infertileRate + stallRate + deadInShellRate
  if (sum > 0.95) {
    const scale = 0.95 / sum
    infertileRate *= scale
    stallRate *= scale
    deadInShellRate *= scale
  }
  return {
    incubationDays,
    clutchShiftDays: clamp(p.clutchShiftDays, 0, 2),
    eggShiftDays: clamp(p.eggShiftDays, 0.01, 2),
    edgeDelayDays: clamp(p.edgeDelayDays, 0, 1),
    infertileRate,
    stallRate,
    deadInShellRate,
    candleDay,
    lockdownDay,
    externalPipLeadHours,
    internalPipLeadHours,
    zipLeadHours,
    minHatchDay,
    maxHatchDay,
  }
}

export function formulaWarning(p: FormulaParams): string | null {
  if (p.lockdownDay > p.minHatchDay) {
    return "«На вивід» стоїть пізніше за найраніше вилуплення. Посунь його раніше, інакше фініш проскочить у прискорені доби."
  }
  return null
}

function sampleOutcome(rng: Rng, p: FormulaParams): Outcome {
  const x = rng()
  if (x < p.infertileRate) return "infertile"
  if (x < p.infertileRate + p.stallRate) return "stalled-pip"
  if (x < p.infertileRate + p.stallRate + p.deadInShellRate) return "dead-in-shell"
  return "hatch"
}

export function rollClutch(seed: number, count: number, raw: FormulaParams): EggPlan[] {
  const params = sanitizeParams(raw)
  const rng = mulberry32(seed || 1)
  const columns = trayColumns(count)
  const clutchShift = normal(rng) * params.clutchShiftDays
  const plans: EggPlan[] = []

  for (let i = 0; i < count; i++) {
    const edge = isEdge(i, columns)
    const outcome = sampleOutcome(rng, params)
    const personal = normal(rng) * params.eggShiftDays
    const edgeDelay = edge ? params.edgeDelayDays : 0
    const moment = clamp(
      params.incubationDays + clutchShift + personal + edgeDelay,
      params.minHatchDay,
      params.maxHatchDay,
    )
    const speckleSeed = hashSeed((seed || 1) ^ Math.imul(i + 1, 0x9e3779b1))
    const ext = params.externalPipLeadHours / 24
    const zip = params.zipLeadHours / 24
    const internal = params.internalPipLeadHours / 24
    const visible = outcome === "hatch" || outcome === "stalled-pip"

    plans.push({
      number: i + 1,
      outcome,
      hatchDay: outcome === "hatch" ? moment : null,
      internalPipDay: visible ? moment - ext - internal : null,
      externalPipDay: visible ? moment - ext : null,
      zipDay: outcome === "hatch" ? moment - zip : null,
      edge,
      speckleSeed,
    })
  }

  return plans
}

export function stallDay(plan: EggPlan, params: FormulaParams): number | null {
  if (plan.outcome !== "stalled-pip" || plan.externalPipDay == null) return null
  return plan.externalPipDay + Math.max(params.zipLeadHours, 4) / 24 + 0.15
}

export function stageAt(plan: EggPlan, day: number, params: FormulaParams): Stage {
  if (plan.outcome === "infertile") {
    return day >= params.candleDay ? "infertile" : "incubating"
  }
  if (plan.outcome === "hatch" && plan.hatchDay != null && day >= plan.hatchDay) return "hatched"
  if (plan.outcome === "hatch" && plan.zipDay != null && day >= plan.zipDay) return "zipping"
  if (
    plan.externalPipDay != null &&
    day >= plan.externalPipDay &&
    (plan.outcome === "hatch" || plan.outcome === "stalled-pip")
  ) {
    if (plan.outcome === "stalled-pip") {
      const giveUp = stallDay(plan, params) ?? plan.externalPipDay
      return day >= giveUp ? "stalled" : "external-pip"
    }
    return "external-pip"
  }
  if (plan.internalPipDay != null && day >= plan.internalPipDay && plan.outcome !== "dead-in-shell") {
    return "internal-pip"
  }
  if (day >= params.lockdownDay) return "lockdown"
  return "incubating"
}

/** First twitch or crack on this tray. The clock eases off when it gets here. */
export function firstActionDay(plans: EggPlan[]): number | null {
  let min: number | null = null
  for (const plan of plans) {
    const mark = plan.internalPipDay ?? plan.externalPipDay
    if (mark == null) continue
    if (min == null || mark < min) min = mark
  }
  return min
}

export function previewClutch(plans: EggPlan[]): ClutchPreview {
  const hatching = plans.filter((plan) => plan.outcome === "hatch" && plan.hatchDay != null)
  const days = hatching.map((plan) => plan.hatchDay as number)
  return {
    alive: plans.filter((plan) => plan.outcome !== "infertile").length,
    hatchers: hatching.length,
    earliest: days.length ? Math.min(...days) : null,
    latest: days.length ? Math.max(...days) : null,
  }
}

/** Where the first chick usually lands, across many random trays. Not this seed. */
export function typicalWindow(params: FormulaParams, count: number, samples = 240): TypicalWindow {
  const firsts: number[] = []
  let hatchers = 0
  for (let s = 1; s <= samples; s++) {
    const plans = rollClutch(1000 + s * 997, count, params)
    const preview = previewClutch(plans)
    hatchers += preview.hatchers
    if (preview.earliest != null) firsts.push(preview.earliest)
  }
  firsts.sort((a, b) => a - b)
  const pick = (q: number) =>
    firsts.length ? firsts[Math.min(firsts.length - 1, Math.floor(q * (firsts.length - 1)))] : null
  return {
    p10: pick(0.1),
    p50: pick(0.5),
    p90: pick(0.9),
    avgHatchers: hatchers / samples,
  }
}
