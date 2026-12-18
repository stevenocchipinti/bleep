import { interpret } from "xstate"
import timerMachine from "lib/timerMachine"
import { pacingPosition, pacedSeconds, formatTempo } from "lib/pacing"
import {
  PauseBlockSchema,
  ProgramSchema,
  SettingsSchema,
  TimerBlockSchema,
} from "lib/types"

jest.mock("lib/audio", () => ({
  playTone: jest.fn(),
  speak: jest.fn(() => Promise.resolve()),
}))

jest.mock("lib/pacing", () => ({
  ...jest.requireActual("lib/pacing"),
  startPacing: jest.fn(),
  stopPacing: jest.fn(),
}))

const { speak } = require("lib/audio")
const { startPacing, stopPacing } = require("lib/pacing")

beforeEach(() => jest.clearAllMocks())

describe("pacingPosition", () => {
  const tempo: [number, number, number, number] = [3, 1, 1, 0]

  it("walks through each phase of a rep", () => {
    expect(pacingPosition(tempo, 2, 0)).toMatchObject({
      rep: 1,
      label: "Lower",
      level: 1,
      secondsLeft: 3,
    })
    expect(pacingPosition(tempo, 2, 1.5)).toMatchObject({
      label: "Lower",
      level: 0.5,
      secondsLeft: 2,
    })
    expect(pacingPosition(tempo, 2, 3.2)).toMatchObject({
      kind: "pause",
      level: 0,
    })
    expect(pacingPosition(tempo, 2, 4.5)).toMatchObject({
      label: "Lift",
      level: 0.5,
    })
    expect(pacingPosition(tempo, 2, 5)).toMatchObject({
      rep: 2,
      label: "Lower",
    })
  })

  it("is ready before it starts and done after the last rep", () => {
    expect(pacingPosition(tempo, 2, -1).ready).toBe(true)
    expect(pacingPosition(tempo, 2, 10)).toMatchObject({ done: true, rep: 2 })
    expect(pacingPosition(tempo, null, 100).done).toBe(false)
  })

  it("formats tempo and rounds the duration up to whole seconds", () => {
    expect(formatTempo([3, 0, 0.5, 0])).toBe("3-0-X-0")
    expect(pacedSeconds([1, 0, 0.5, 0], 3)).toBe(5)
  })
})

describe("pacing schemas", () => {
  it("leaves existing blocks unpaced", () => {
    const pause = PauseBlockSchema.parse({ type: "pause", name: "Squats" })
    expect(pause.pacing).toBeUndefined()
  })

  it("fills in pacing defaults and drops broken pacing", () => {
    const timer = TimerBlockSchema.parse({
      type: "timer",
      name: "Plank",
      seconds: 30,
      pacing: { enabled: true },
    })
    expect(timer.pacing).toEqual({
      enabled: true,
      tempo: [3, 1, 1, 0],
      leadSeconds: 3,
    })
    const broken = PauseBlockSchema.parse({
      type: "pause",
      name: "Squats",
      pacing: { tempo: "fast" },
    })
    expect(broken.pacing).toBeUndefined()
  })

  it("defaults the pacing sound for existing settings", () => {
    expect(
      SettingsSchema.parse({
        voiceURI: null,
        soundEnabled: true,
        voiceRecognitionEnabled: null,
        breathingHapticsEnabled: true,
      }).pacingSound,
    ).toBe("glide")
  })
})

describe("timerMachine pacing", () => {
  const start = async (blocks: unknown[]) => {
    const program = ProgramSchema.parse({ name: "Paced", blocks })
    const service = interpret(
      timerMachine.withConfig({
        services: {
          loadData: () => Promise.resolve([program]),
          // Ticks are sent by hand
          startTimer: () => () => {},
        },
      }),
    ).start()
    await new Promise(r => setTimeout(r, 0))
    service.send({ type: "SELECT_PROGRAM", id: program.id })
    service.send({ type: "START" })
    return service
  }

  const waitFor = (check: () => boolean, timeout = 2000) =>
    new Promise<void>((resolve, reject) => {
      const started = Date.now()
      ;(function poll() {
        if (check()) return resolve()
        if (Date.now() - started > timeout)
          return reject(new Error("timed out"))
        setTimeout(poll, 5)
      })()
    })

  const inState = (service: any, name: string) =>
    service
      .getSnapshot()
      .toStrings()
      .some((path: string) => path.endsWith(name))

  const tick = (service: any, times: number) => {
    for (let i = 0; i < times; i++) service.send({ type: "TICK" })
  }

  it("counts in, paces each side's reps, then moves on by itself", async () => {
    const service = await start([
      {
        type: "pause",
        name: "Lunges",
        reps: 2,
        sequence: "each side",
        pacing: { enabled: true, tempo: [1, 0, 1, 0], leadSeconds: 2 },
      },
      { type: "message", name: "Rest", message: "Take a breather" },
    ])

    await waitFor(() => inState(service, "Announcing countdown"))
    expect(service.getSnapshot().context.secondsRemaining).toBe(4)
    tick(service, 2)
    expect(inState(service, "Pacing reps")).toBe(true)
    expect(startPacing).toHaveBeenLastCalledWith(
      expect.objectContaining({ tempo: [1, 0, 1, 0], reps: 2, offset: 0 }),
    )

    // Left side done: on to the right, which counts in again
    tick(service, 4)
    expect(stopPacing).toHaveBeenCalled()
    expect(service.getSnapshot().context.currentSide).toBe("right")
    await waitFor(() =>
      speak.mock.calls.some(([text]: [string]) => text.includes("right")),
    )
    await waitFor(() => inState(service, "Announcing countdown"))
    tick(service, 2 + 4)

    await waitFor(() =>
      speak.mock.calls.some(([text]: [string]) =>
        text.includes("Take a breather"),
      ),
    )
    service.stop()
  })

  it("loops the tempo until Continue when there are no reps", async () => {
    const service = await start([
      {
        type: "pause",
        name: "Hold",
        pacing: { enabled: true, tempo: [2, 0, 2, 0], leadSeconds: 0 },
      },
      { type: "message", name: "Rest", message: "Take a breather" },
    ])
    await waitFor(() => inState(service, "Awaiting continue"))
    expect(startPacing).toHaveBeenLastCalledWith(
      expect.objectContaining({ reps: null }),
    )
    service.send({ type: "CONTINUE" })
    await waitFor(() =>
      speak.mock.calls.some(([text]: [string]) =>
        text.includes("Take a breather"),
      ),
    )
    expect(stopPacing).toHaveBeenCalled()
    service.stop()
  })

  it("paces a timer block once its lead time is over", async () => {
    const service = await start([
      {
        type: "timer",
        name: "Push ups",
        seconds: 10,
        leadSeconds: 0,
        pacing: { enabled: true, tempo: [2, 0, 1, 0] },
      },
    ])
    await waitFor(() => inState(service, "counting down"))
    expect(startPacing).toHaveBeenLastCalledWith(
      expect.objectContaining({ tempo: [2, 0, 1, 0], reps: null, offset: 0 }),
    )
    service.stop()
  })

  it("leaves unpaced blocks alone", async () => {
    const service = await start([
      { type: "timer", name: "Plank", seconds: 10, leadSeconds: 0 },
    ])
    await waitFor(() => inState(service, "counting down"))
    expect(startPacing).not.toHaveBeenCalled()
    service.stop()
  })
})
