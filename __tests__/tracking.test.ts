import {
  completionMatcher,
  describeTarget,
  isSameLocalDay,
  progressCaption,
  targetProgress,
} from "lib/tracking"
import { Completion, Program, ProgramSchema } from "lib/types"

// Thursday 3 December 2026, 9pm local time
const now = new Date(2026, 11, 3, 21, 0)

let nextId = 0
const done = (daysAgo: number, programId = "a"): Completion => ({
  id: String(nextId++),
  programId,
  programName: programId,
  completedAt: new Date(2026, 11, 3 - daysAgo, 8, 0).toISOString(),
})

const program = (id: string, extra: Partial<Program> = {}): Program => ({
  id,
  name: id,
  description: "",
  blocks: [],
  ...extra,
})

describe("targetProgress", () => {
  it("has nothing to show without completions", () => {
    expect(targetProgress([], { count: 1, period: "day" }, now)).toEqual({
      count: 0,
      met: false,
      streak: 0,
    })
  })

  it("counts consecutive days, including today once it's done", () => {
    const completions = [done(0), done(1), done(2), done(4)]
    expect(
      targetProgress(completions, { count: 1, period: "day" }, now),
    ).toEqual({ count: 1, met: true, streak: 3 })
  })

  it("keeps yesterday's streak going while today is under way", () => {
    const completions = [done(1), done(2)]
    expect(
      targetProgress(completions, { count: 1, period: "day" }, now),
    ).toEqual({ count: 0, met: false, streak: 2 })
  })

  it("needs the target count in each day", () => {
    const completions = [done(0), done(1), done(1), done(2), done(2)]
    expect(
      targetProgress(completions, { count: 2, period: "day" }, now),
    ).toEqual({ count: 1, met: false, streak: 2 })
  })

  it("counts weeks starting on Monday", () => {
    // This week: Mon 30 Nov, Wed 2 Dec. Last week: 3 workouts. Week before: 3.
    const completions = [
      done(3),
      done(1),
      done(4),
      done(6),
      done(9),
      done(11),
      done(12),
      done(17),
    ]
    expect(
      targetProgress(completions, { count: 3, period: "week" }, now),
    ).toEqual({ count: 2, met: false, streak: 2 })
  })

  it("breaks the streak on a missed week", () => {
    const completions = [done(0), done(14), done(21)]
    expect(
      targetProgress(completions, { count: 1, period: "week" }, now),
    ).toEqual({ count: 1, met: true, streak: 1 })
  })
})

describe("completionMatcher", () => {
  const all = [
    program("a", { category: "Gym", trackCategory: true }),
    program("b", { category: "Gym" }),
    program("c", { category: "Yoga" }),
  ]

  it("only matches the program's own completions by default", () => {
    const matches = completionMatcher(all[1], all)
    expect(matches(done(0, "b"))).toBe(true)
    expect(matches(done(0, "a"))).toBe(false)
  })

  it("matches the whole category when tracked with it", () => {
    const matches = completionMatcher(all[0], all)
    expect(matches(done(0, "a"))).toBe(true)
    expect(matches(done(0, "b"))).toBe(true)
    expect(matches(done(0, "c"))).toBe(false)
  })

  it("ignores tracking with the category when there isn't one", () => {
    const solo = program("d", { trackCategory: true })
    const matches = completionMatcher(solo, [...all, solo])
    expect(matches(done(0, "d"))).toBe(true)
    expect(matches(done(0, "c"))).toBe(false)
  })
})

describe("captions", () => {
  it("describes targets", () => {
    expect(describeTarget({ count: 1, period: "day" })).toBe("Daily")
    expect(describeTarget({ count: 1, period: "week" })).toBe("Weekly")
    expect(describeTarget({ count: 2, period: "day" })).toBe("Twice a day")
    expect(describeTarget({ count: 3, period: "week" })).toBe("3 times a week")
  })

  it("shows progress, and a streak once there is one", () => {
    const target = { count: 3, period: "week" } as const
    expect(progressCaption({ count: 2, met: false, streak: 1 }, target)).toBe(
      "2/3 this week",
    )
    expect(progressCaption({ count: 5, met: true, streak: 4 }, target)).toBe(
      "3/3 this week · 4-week streak",
    )
  })
})

describe("ProgramSchema tracking fields", () => {
  it("keeps programs saved before tracking existed", () => {
    const parsed = ProgramSchema.parse({ name: "Old", blocks: [] })
    expect(parsed.target).toBeUndefined()
    expect(parsed.color).toBeUndefined()
  })

  it("drops bad tracking values rather than rejecting the program", () => {
    const parsed = ProgramSchema.safeParse({
      name: "Odd",
      blocks: [],
      target: { count: 0, period: "fortnight" },
      color: "chartreuse",
      trackCategory: "yes",
    })
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.target).toBeUndefined()
      expect(parsed.data.color).toBeUndefined()
      expect(parsed.data.trackCategory).toBeUndefined()
    }
  })
})

describe("isSameLocalDay", () => {
  it("compares local days, not UTC ones", () => {
    const earlyMorning = new Date(2026, 11, 3, 0, 30)
    const lateNight = new Date(2026, 11, 3, 23, 30)
    expect(isSameLocalDay(earlyMorning.toISOString(), lateNight)).toBe(true)
    expect(isSameLocalDay(earlyMorning, new Date(2026, 11, 2, 23, 59))).toBe(
      false,
    )
  })
})
