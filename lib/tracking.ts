import { Completion, Program, Target } from "./types"

/*
 * Tracking how often a program gets done against its target, e.g. a streak
 * of weeks with at least 3 workouts. Periods use local time, and weeks start
 * on Monday to match the heatmap.
 */

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate())

/** Whether two times fall on the same day, in local time. */
export const isSameLocalDay = (a: Date | string, b: Date | string) =>
  startOfDay(new Date(a)).getTime() === startOfDay(new Date(b)).getTime()

const startOfWeek = (date: Date) => {
  const day = startOfDay(date)
  const sinceMonday = (day.getDay() + 6) % 7
  day.setDate(day.getDate() - sinceMonday)
  return day
}

const startOfPeriod = (date: Date, period: Target["period"]) =>
  period === "day" ? startOfDay(date) : startOfWeek(date)

const previousPeriod = (start: Date, period: Target["period"]) =>
  new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate() - (period === "day" ? 1 : 7),
  )

/**
 * Which completions count towards a program: its own, or those of every
 * program in its category when it's tracked with the category.
 */
export const completionMatcher = (
  program: Program,
  allPrograms: Program[],
): ((completion: Completion) => boolean) => {
  if (!program.trackCategory || !program.category) {
    return c => c.programId === program.id
  }
  const ids = new Set(
    allPrograms
      .filter(p => p.category === program.category)
      .map(p => p.id)
      .concat(program.id),
  )
  return c => ids.has(c.programId)
}

/**
 * How many times a day a program's tick stands for: its daily target, or
 * once a day.
 */
export const dailyGoal = (program: Program) =>
  program.target?.period === "day" ? program.target.count : 1

/** A program's own completions today. */
export const completionsToday = (
  completions: Completion[],
  programId: string,
  now = new Date(),
) =>
  completions.filter(
    c => c.programId === programId && isSameLocalDay(c.completedAt, now),
  )

export interface TargetProgress {
  /** Completions so far in the current day or week. */
  count: number
  /** Whether the current period's target has been met. */
  met: boolean
  /**
   * Periods in a row that met the target. The current period only counts
   * once it's met, but doesn't break the streak while it's under way.
   */
  streak: number
}

/** Progress of already matched completions against a target. */
export const targetProgress = (
  completions: Completion[],
  target: Target,
  now = new Date(),
): TargetProgress => {
  const counts = new Map<number, number>()
  let earliest = Infinity
  completions.forEach(c => {
    const date = new Date(c.completedAt)
    if (isNaN(date.getTime())) return
    const key = startOfPeriod(date, target.period).getTime()
    counts.set(key, (counts.get(key) ?? 0) + 1)
    earliest = Math.min(earliest, key)
  })
  const countFor = (start: Date) => counts.get(start.getTime()) ?? 0

  const current = startOfPeriod(now, target.period)
  const count = countFor(current)
  const met = count >= target.count

  let streak = 0
  let cursor = met ? current : previousPeriod(current, target.period)
  while (cursor.getTime() >= earliest && countFor(cursor) >= target.count) {
    streak++
    cursor = previousPeriod(cursor, target.period)
  }

  return { count, met, streak }
}

/** e.g. "Daily", "Twice a day", "3 times a week". */
export const describeTarget = ({ count, period }: Target) => {
  if (count === 1) return period === "day" ? "Daily" : "Weekly"
  const times = count === 2 ? "Twice" : `${count} times`
  return `${times} a ${period}`
}

/** e.g. "2/3 this week · 4-week streak". */
export const progressCaption = (progress: TargetProgress, target: Target) => {
  const period = target.period === "day" ? "today" : "this week"
  return [
    `${Math.min(progress.count, target.count)}/${target.count} ${period}`,
    progress.streak > 1 && `${progress.streak}-${target.period} streak`,
  ]
    .filter(Boolean)
    .join(" · ")
}
