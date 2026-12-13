let ctx: AudioContext | null = null
let muted = false

export function isMuted(): boolean {
  return muted
}

export function setMuted(next: boolean): void {
  muted = next
}

export function primeAudio(): void {
  const context = contextOrNull()
  if (context?.state === "suspended") void context.resume()
}

export function playPeep(kind: "win" | "soft"): void {
  if (muted) return
  const context = contextOrNull()
  if (!context) return
  if (context.state === "suspended") void context.resume()
  chirp(context, kind === "win" ? 1760 : 1320, kind === "win" ? 0.08 : 0.035)
  if (kind === "win") {
    window.setTimeout(() => chirp(context, 1180, 0.05), 110)
  }
}

function contextOrNull(): AudioContext | null {
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return null
  if (!ctx) ctx = new Ctx()
  return ctx
}

function chirp(context: AudioContext, freq: number, gain: number): void {
  const osc = context.createOscillator()
  const amp = context.createGain()
  const now = context.currentTime
  osc.type = "sine"
  osc.frequency.setValueAtTime(freq, now)
  osc.frequency.exponentialRampToValueAtTime(Math.max(180, freq * 0.52), now + 0.09)
  amp.gain.setValueAtTime(0.0001, now)
  amp.gain.exponentialRampToValueAtTime(gain, now + 0.012)
  amp.gain.exponentialRampToValueAtTime(0.0001, now + 0.14)
  osc.connect(amp)
  amp.connect(context.destination)
  osc.start()
  osc.stop(now + 0.16)
}
