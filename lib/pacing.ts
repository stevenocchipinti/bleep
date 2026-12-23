import { audioContext } from "./audio"
import { isTimedPause } from "./types"
import type { Block, PacingSound, Tempo } from "./types"

/*
 * Audible rep pacing.
 *
 * Cues are scheduled a little ahead on the Web Audio clock rather than fired
 * from timers, so they stay in time even when the app is busy re-rendering.
 * The timer screen reads its position from the same clock, so what you see
 * matches what you hear.
 */

export const PHASES = [
  { kind: "lower", label: "Lower" },
  { kind: "pause", label: "Pause" },
  { kind: "lift", label: "Lift" },
  { kind: "pause", label: "Pause" },
] as const

export type PhaseKind = (typeof PHASES)[number]["kind"]

/** The block's tempo, if it's paced and the tempo has any length. */
export const tempoOf = (block?: Block | null): Tempo | null => {
  if (!block || block.type === "message" || isTimedPause(block)) return null
  const pacing = block.pacing
  if (!pacing?.enabled) return null
  return repSeconds(pacing.tempo) > 0 ? pacing.tempo : null
}

export const repSeconds = (tempo: Tempo) => tempo.reduce((a, b) => a + b, 0)

/** How long a paced pause block takes, rounded up to whole timer ticks. */
export const pacedSeconds = (tempo: Tempo, reps: number) =>
  Math.ceil(repSeconds(tempo) * reps)

/** Tempo as it's usually written, e.g. 3-1-X-0. */
export const formatTempo = (tempo: Tempo) =>
  tempo.map(s => (s === 0.5 ? "X" : `${s}`)).join("-")

export interface PacingPosition {
  /** Not started yet (still counting in). */
  ready: boolean
  /** Every rep has been done (only for a set number of reps). */
  done: boolean
  /** 1-based rep number. */
  rep: number
  reps: number | null
  phase: number
  kind: PhaseKind
  label: string
  /** 0 to 1 through the current phase. */
  progress: number
  /** Whole seconds left in the current phase. */
  secondsLeft: number
  /** How extended the movement is: 0 at the bottom, 1 at the top. */
  level: number
}

/** Where `elapsed` seconds into a paced set falls. */
export const pacingPosition = (
  tempo: Tempo,
  reps: number | null,
  elapsed: number,
): PacingPosition => {
  const rep = repSeconds(tempo)
  const base = {
    ready: false,
    done: false,
    reps,
    phase: 0,
    kind: PHASES[0].kind as PhaseKind,
    label: PHASES[0].label as string,
    progress: 0,
    secondsLeft: Math.ceil(tempo[0]),
    level: 1,
  }
  if (elapsed < 0) return { ...base, ready: true, rep: 1 }
  const repIndex = Math.floor(elapsed / rep)
  if (reps !== null && repIndex >= reps)
    return { ...base, done: true, rep: reps, level: 1 }

  let within = elapsed - repIndex * rep
  let phase = 0
  while (phase < 3 && within >= tempo[phase]) within -= tempo[phase++]
  const duration = tempo[phase] || 1
  const progress = Math.min(1, within / duration)
  const level = [1 - progress, 0, progress, 1][phase]

  return {
    ...base,
    rep: repIndex + 1,
    phase,
    kind: PHASES[phase].kind,
    label: PHASES[phase].label,
    progress,
    secondsLeft: Math.max(1, Math.ceil(tempo[phase] - within)),
    level,
  }
}

// ---- Audio ----

interface Session {
  ctx: AudioContext
  tempo: Tempo
  reps: number | null
  sound: PacingSound
  muted: boolean
  /** Audio clock time of the set's start (0s into the first rep). */
  startAt: number
  scheduledUntil: number
  master: GainNode
  cleanup: (() => void)[]
  timers: ReturnType<typeof setTimeout>[]
  interval: ReturnType<typeof setInterval>
  /** Set up per sound when the session starts. */
  segment: (start: number, duration: number, phase: number) => void
  /** Fades out the sound once a set number of reps is done. */
  end: (at: number) => void
}

let session: Session | null = null

const LOOKAHEAD = 1.5
const LOW = 262
const HIGH = 523

const tick = (s: Session, at: number, volume = 0.15) => {
  const { ctx } = s
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.frequency.value = 1400
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(volume, at + 0.003)
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.04)
  o.connect(g).connect(s.master)
  o.start(at)
  o.stop(at + 0.06)
}

const chime = (s: Session, at: number) =>
  [523.25, 659.25, 1046.5].forEach((f, i) => {
    const o = s.ctx.createOscillator()
    const g = s.ctx.createGain()
    const t = at + i * 0.14
    o.type = "triangle"
    o.frequency.value = f
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.4, t + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3)
    o.connect(g).connect(s.master)
    o.start(t)
    o.stop(t + 0.35)
  })

/** Ticks on each whole second of a phase, so the count is still audible. */
const ticksFor = (s: Session, start: number, duration: number) => {
  for (let k = 0; k < duration - 1e-6; k++)
    if (start + k >= s.ctx.currentTime) tick(s, start + k)
}

/**
 * Slide `param` from `from` to `to` between `start` and `end`. If the slide
 * is already under way it picks up from part way, rather than being lost.
 */
const slide = (
  s: Session,
  param: AudioParam,
  from: number,
  to: number,
  start: number,
  end: number,
  exponential = false,
) => {
  const now = s.ctx.currentTime
  let at = start
  let value = from
  if (start < now) {
    const progress = Math.min(1, (now - start) / (end - start))
    value = exponential
      ? from * (to / from) ** progress
      : from + (to - from) * progress
    at = now
  }
  param.setValueAtTime(value, at)
  if (exponential) param.exponentialRampToValueAtTime(to, end)
  else param.linearRampToValueAtTime(to, end)
}

/** Set `param` at `start`, or straight away if that's passed. */
const hold = (s: Session, param: AudioParam, value: number, start: number) =>
  param.setValueAtTime(value, Math.max(start, s.ctx.currentTime))

const sounds: Record<
  PacingSound,
  (s: Session) => (start: number, duration: number, phase: number) => void
> = {
  // A tone that slides down while lowering and up while lifting
  glide: s => {
    const o = s.ctx.createOscillator()
    const filter = s.ctx.createBiquadFilter()
    const g = s.ctx.createGain()
    o.type = "triangle"
    filter.type = "lowpass"
    filter.frequency.value = 2200
    o.frequency.value = HIGH
    g.gain.value = 0.0001
    o.connect(filter).connect(g).connect(s.master)
    o.start()
    s.cleanup.push(() => o.stop())
    s.end = at => g.gain.setTargetAtTime(0, at, 0.05)
    return (start, duration, phase) => {
      const end = start + duration
      if (phase === 0) slide(s, o.frequency, HIGH, LOW, start, end, true)
      else if (phase === 2) slide(s, o.frequency, LOW, HIGH, start, end, true)
      else hold(s, o.frequency, phase === 1 ? LOW : HIGH, start)
      // Quieter during pauses, so they don't sound like a slow rep
      g.gain.setTargetAtTime(
        phase % 2 ? 0.1 : 0.3,
        Math.max(start, s.ctx.currentTime),
        0.03,
      )
      ticksFor(s, start, duration)
    }
  },

  // Filtered noise that swells while lifting and fades while lowering
  whoosh: s => {
    const length = 2 * s.ctx.sampleRate
    const buffer = s.ctx.createBuffer(1, length, s.ctx.sampleRate)
    const data = buffer.getChannelData(0)
    let last = 0
    for (let i = 0; i < length; i++) {
      last = 0.97 * last + 0.03 * (Math.random() * 2 - 1)
      data[i] = last * 6
    }
    const source = s.ctx.createBufferSource()
    const filter = s.ctx.createBiquadFilter()
    const g = s.ctx.createGain()
    source.buffer = buffer
    source.loop = true
    filter.type = "bandpass"
    filter.Q.value = 0.9
    filter.frequency.value = 2400
    g.gain.value = 0.0001
    source.connect(filter).connect(g).connect(s.master)
    source.start()
    s.cleanup.push(() => source.stop())
    s.end = at => g.gain.setTargetAtTime(0, at, 0.05)
    return (start, duration, phase) => {
      const end = start + duration
      if (phase === 2) {
        slide(s, g.gain, 0.08, 0.9, start, end)
        slide(s, filter.frequency, 400, 2400, start, end, true)
      } else if (phase === 0) {
        slide(s, g.gain, 0.9, 0.08, start, end)
        slide(s, filter.frequency, 2400, 400, start, end, true)
      } else {
        hold(s, g.gain, 0.03, start)
      }
      ticksFor(s, start, duration)
    }
  },

  // The phase spoken, then a count of its remaining seconds
  voice: s => (start, duration, phase) => {
    const words = ["down", "hold", "up", "hold"]
    const say = (text: string, at: number) => {
      if (at < s.ctx.currentTime - 0.05) return
      const delay = (at - s.ctx.currentTime) * 1000 - 80
      s.timers.push(
        setTimeout(
          () => {
            if (s.muted || !("speechSynthesis" in window)) return
            const u = new SpeechSynthesisUtterance(text)
            u.rate = 1.35
            speechSynthesis.speak(u)
          },
          Math.max(0, delay),
        ),
      )
    }
    say(words[phase], start)
    for (let k = 1; k < duration - 1e-6; k++)
      say(String(Math.ceil(duration) - k), start + k)
    ticksFor(s, start, duration)
  },
}

/** Schedule every phase that starts before the lookahead window ends. */
const scheduleAhead = (s: Session) => {
  const until = s.ctx.currentTime - s.startAt + LOOKAHEAD
  const rep = repSeconds(s.tempo)
  while (s.scheduledUntil < until) {
    const t = s.scheduledUntil
    const repIndex = Math.floor(t / rep + 1e-9)
    if (s.reps !== null && repIndex >= s.reps) {
      const at = s.startAt + s.reps * rep
      s.end(at)
      if (at > s.ctx.currentTime - 0.1) chime(s, at)
      s.scheduledUntil = Infinity
      return
    }
    let phaseStart = repIndex * rep
    for (let phase = 0; phase < 4; phase++) {
      const duration = s.tempo[phase]
      // Includes a phase already under way, e.g. if the audio was slow to
      // start or the set is resuming, so its glide isn't skipped
      if (duration > 0 && phaseStart + duration > t + 1e-9)
        s.segment(s.startAt + phaseStart, duration, phase)
      phaseStart += duration
    }
    s.scheduledUntil = (repIndex + 1) * rep
  }
}

export interface StartPacingOptions {
  tempo: Tempo
  /** Reps to pace, or null to keep going until stopped. */
  reps: number | null
  sound: PacingSound
  muted?: boolean
  /** Seconds already done, e.g. when resuming after a pause. */
  offset?: number
}

export interface PacingClock {
  tempo: Tempo
  reps: number | null
  /** performance.now() time, in seconds, of the set's start. */
  start: number
}

/** The paced set on screen, timed by the page clock so it works without audio. */
let clock: PacingClock | null = null
/** Muting applies to the set under way, and to sets started before audio is. */
let mutedNow = false

const now = () => performance.now() / 1000

export const startPacing = ({
  tempo,
  reps,
  sound,
  muted = false,
  offset = 0,
}: StartPacingOptions) => {
  stopPacing()
  if (repSeconds(tempo) <= 0) return
  const set = { tempo, reps, start: now() + 0.05 - offset }
  clock = set
  mutedNow = muted

  const ctx = audioContext()
  if (!ctx) return
  // Wait for the audio clock to run, then line it up with the page clock
  ctx
    .resume()
    .catch(() => {})
    .then(() => {
      if (clock !== set || ctx.state !== "running") return
      const master = ctx.createGain()
      master.gain.value = mutedNow ? 0 : 1
      master.connect(ctx.destination)

      // Pick up where the timer is; cues start from the next phase
      const elapsed = now() - set.start
      const s: Session = {
        ctx,
        tempo,
        reps,
        sound,
        muted: mutedNow,
        startAt: ctx.currentTime - elapsed,
        scheduledUntil: Math.max(0, elapsed),
        master,
        cleanup: [],
        timers: [],
        interval: setInterval(() => scheduleAhead(s), 250),
        segment: () => {},
        end: () => {},
      }
      s.segment = sounds[s.sound](s)
      session = s
      scheduleAhead(s)
    })
}

export const stopPacing = () => {
  clock = null
  const s = session
  if (!s) return
  session = null
  clearInterval(s.interval)
  s.timers.forEach(clearTimeout)
  if (s.sound === "voice" && "speechSynthesis" in window)
    speechSynthesis.cancel()
  const t = s.ctx.currentTime
  s.master.gain.cancelScheduledValues(t)
  s.master.gain.setTargetAtTime(0, t, 0.02)
  setTimeout(() => {
    s.cleanup.forEach(fn => {
      try {
        fn()
      } catch {}
    })
    s.master.disconnect()
  }, 200)
}

/** Mute or unmute the paced set under way, without losing its place. */
export const setPacingMuted = (muted: boolean) => {
  mutedNow = muted
  const s = session
  if (!s) return
  s.muted = muted
  const t = s.ctx.currentTime
  s.master.gain.cancelScheduledValues(t)
  s.master.gain.setTargetAtTime(muted ? 0 : 1, t, 0.02)
  if (muted && s.sound === "voice" && "speechSynthesis" in window)
    speechSynthesis.cancel()
}

/** The current paced set's timing, or null when nothing is being paced. */
export const currentPacingClock = (): PacingClock | null => clock

/** Where the current paced set is, or null when nothing is being paced. */
export const currentPacing = (): PacingPosition | null =>
  clock && pacingPosition(clock.tempo, clock.reps, now() - clock.start)

/** How far through a set number of reps the current set is, 0 to 1. */
export const currentPacingFraction = (): number | null => {
  if (!clock?.reps) return null
  const total = repSeconds(clock.tempo) * clock.reps
  return Math.min(1, Math.max(0, (now() - clock.start) / total))
}
