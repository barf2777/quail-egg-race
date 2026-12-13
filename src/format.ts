import { hashName } from "./rng"
import type { FormulaParams, Stage } from "./types"

const CLAIM_COLORS = [
  "#e0a15a",
  "#d37b6a",
  "#87b56e",
  "#6aabbe",
  "#d08ab4",
  "#d6c36a",
  "#b39be0",
  "#8fbfa8",
]

export function claimColor(name: string): string {
  return CLAIM_COLORS[hashName(name) % CLAIM_COLORS.length]
}

export function formatClock(day: number): string {
  const shifted = Math.max(0, day) + 1e-8
  let whole = Math.floor(shifted)
  let hours = Math.floor((shifted - whole) * 24)
  let mins = Math.floor(((shifted - whole) * 24 - hours) * 60)
  if (mins >= 60) {
    mins = 0
    hours += 1
  }
  if (hours >= 24) {
    whole += 1
    hours = 0
  }
  if (whole <= 0) return `Початок · ${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`
  return `${ordinalDoba(whole)} · ${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`
}

export function formatDay(day: number): string {
  const shifted = Math.max(0, day) + 1e-8
  let whole = Math.floor(shifted)
  let hours = Math.round((shifted - whole) * 24)
  if (hours >= 24) {
    whole += 1
    hours = 0
  }
  if (whole <= 0) return `початок, ${hours} год`
  return `${ordinalDoba(whole)}, ${hours} год`
}

export function stageWord(stage: Stage): string {
  switch (stage) {
    case "internal-pip":
      return "ворушиться"
    case "external-pip":
      return "накльов"
    case "zipping":
      return "обкльов"
    case "hatched":
      return "вилізло"
    case "stalled":
      return "застрягло"
    case "infertile":
      return "пусте"
    case "dead-in-shell":
      return "мовчить"
    case "lockdown":
      return "тиша"
    default:
      return "гріється"
  }
}

const HOUR_FIELDS = new Set<keyof FormulaParams>([
  "clutchShiftDays",
  "eggShiftDays",
  "edgeDelayDays",
])

const RATE_FIELDS = new Set<keyof FormulaParams>([
  "infertileRate",
  "stallRate",
  "deadInShellRate",
])

export function formatParam(key: keyof FormulaParams, value: number): string {
  if (RATE_FIELDS.has(key)) return `${Math.round(value * 100)}%`
  if (key.endsWith("Hours")) return `${trimNum(value)} год`
  if (HOUR_FIELDS.has(key)) return `${Math.round(value * 24)} год`
  return trimNum(value)
}

function trimNum(n: number): string {
  return String(Math.round(n * 100) / 100)
}

export function claimLabel(raw: string): string {
  const clean = raw.trim().slice(0, 18)
  return clean.length ? clean : "Ти"
}

/** How many eggs sit on the tray: 1 яйце, 2 яйця, 5 яєць. */
export function countEggs(n: number): string {
  return `${n} ${plural(n, "яйце", "яйця", "яєць")}`
}

/** Incubation day as a breeder would say it: 17-та доба, not a duration. */
function ordinalDoba(day: number): string {
  return `${ordinalFem(day)} доба`
}

function ordinalFem(n: number): string {
  const abs = Math.abs(Math.trunc(n))
  const mod100 = abs % 100
  const mod10 = abs % 10
  let suffix = "та"
  if (mod100 < 10 || mod100 > 20) {
    if (mod10 === 1) suffix = "ша"
    else if (mod10 === 2) suffix = "га"
    else if (mod10 === 3) suffix = "тя"
    else if (mod10 === 7 || mod10 === 8) suffix = "ма"
  }
  return `${abs}-${suffix}`
}

function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.trunc(n))
  const mod10 = abs % 10
  const mod100 = abs % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}
