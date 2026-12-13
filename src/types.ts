export type Stage =
  | "incubating"
  | "lockdown"
  | "internal-pip"
  | "external-pip"
  | "zipping"
  | "hatched"
  | "stalled"
  | "infertile"
  | "dead-in-shell"

export type Outcome = "hatch" | "infertile" | "stalled-pip" | "dead-in-shell"

/** Unmarked eggs in a hand-called race. The sim always rolls a real outcome. */
export type ListedOutcome = Outcome | "open"

export type Mode = "sim" | "live"

export type Phase = "claim" | "running" | "done"

export type Beat = "to-candle" | "candle" | "to-lock" | "cruise" | "action" | "finish"

export type PresetId = "coturnix" | "bobwhite" | "button"

/**
 * Knobs for the simulated clutch. Units are days, unless the name says Hours.
 * A hand-called race ignores this object.
 */
export interface FormulaParams {
  /** Center of the hatch window. Coturnix quail sit about 17 days. */
  incubationDays: number
  /** Shared draw for the whole tray. The box ran a little warm or cool. */
  clutchShiftDays: number
  /** Personal draw for each egg. */
  eggShiftDays: number
  /** Extra lateness for eggs sitting on the rim of the tray. */
  edgeDelayDays: number
  /** Chance an egg is clear when candled. */
  infertileRate: number
  /** Chance an egg cracks, then never finishes. */
  stallRate: number
  /** Chance an egg looks alive and then stays shut. */
  deadInShellRate: number
  candleDay: number
  lockdownDay: number
  /** How long before hatch the shell first cracks. */
  externalPipLeadHours: number
  /** How long before that crack the egg starts twitching. */
  internalPipLeadHours: number
  /** How long the crack takes to travel around the shell. */
  zipLeadHours: number
  minHatchDay: number
  maxHatchDay: number
}

export const defaultParams: FormulaParams = {
  incubationDays: 17,
  clutchShiftDays: 0.12,
  eggShiftDays: 0.22,
  edgeDelayDays: 0.06,
  infertileRate: 0.08,
  stallRate: 0.05,
  deadInShellRate: 0.05,
  candleDay: 7,
  lockdownDay: 14,
  externalPipLeadHours: 10,
  internalPipLeadHours: 8,
  zipLeadHours: 3,
  minHatchDay: 16,
  maxHatchDay: 18.6,
}

export interface SpeciesPreset {
  label: string
  blurb: string
  patch: Pick<
    FormulaParams,
    "incubationDays" | "candleDay" | "lockdownDay" | "minHatchDay" | "maxHatchDay"
  >
}

export const presets: Record<PresetId, SpeciesPreset> = {
  coturnix: {
    label: "Японська",
    blurb: "Японська перепілка. Звичайна свійська. Близько 17 діб.",
    patch: {
      incubationDays: 17,
      candleDay: 7,
      lockdownDay: 14,
      minHatchDay: 16,
      maxHatchDay: 18.6,
    },
  },
  bobwhite: {
    label: "Віргінська",
    blurb: "Віргінська перепілка. Сидить довше, близько 23 діб.",
    patch: {
      incubationDays: 23,
      candleDay: 10,
      lockdownDay: 21,
      minHatchDay: 22,
      maxHatchDay: 25,
    },
  },
  button: {
    label: "Розписна",
    blurb: "Китайська розписна перепілка. Близько 16 діб.",
    patch: {
      incubationDays: 16,
      candleDay: 7,
      lockdownDay: 14,
      minHatchDay: 15.2,
      maxHatchDay: 17.4,
    },
  },
}
