import { interpret } from "xstate"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ChakraProvider } from "@chakra-ui/react"

import timerMachine from "lib/timerMachine"
import { formatClock, spokenDuration } from "lib/duration"
import { BlockSchema, ProgramSchema } from "lib/types"
import TimerScreen from "screens/TimerScreen"

jest.mock("lib/audio", () => ({
  playTone: jest.fn(),
  unlockAudio: jest.fn(),
  speak: jest.fn(() => Promise.resolve()),
}))

let mockService: any
jest.mock("lib/useTimerMachine", () => ({
  useTimerActor: () => {
    const state = mockService.getSnapshot()
    return {
      state,
      send: mockService.send,
      is: (name: string) =>
        state
          .toStrings()
          .some((path: string) => path.split(".").includes(name)),
    }
  },
}))
// jsdom can't parse a selector the real modal's focus trap uses
jest.mock("components/NotesModal", () => ({
  __esModule: true,
  default: ({ isOpen, notes }: any) => (isOpen ? <p>{notes}</p> : null),
}))
jest.mock("components/SwipeableView", () => ({
  SwipeableChild: ({ children }: any) => <div>{children}</div>,
  FooterButton: () => null,
}))

const { speak, playTone } = require("lib/audio")
const spoken = () => speak.mock.calls.map(([text]: [string]) => text)
const settle = () => new Promise(r => setTimeout(r, 10))

/** Runs a program, with ticks sent by hand. */
const start = async (blocks: unknown[]) => {
  const program = ProgramSchema.parse({ name: "Test", blocks })
  let tick = () => {}
  const service = interpret(
    timerMachine.withConfig({
      services: {
        loadData: () => Promise.resolve([program]),
        startTimer: () => send => {
          tick = () => send("TICK")
          return () => {}
        },
      },
    }),
  ).start()
  mockService = service
  await settle()
  service.send({ type: "SELECT_PROGRAM", id: program.id })
  service.send({ type: "START" })
  await settle()
  return {
    service,
    context: () => service.getSnapshot().context,
    tick: (times: number) => {
      for (let i = 0; i < times; i++) tick()
    },
  }
}

const show = () =>
  render(
    <ChakraProvider>
      <TimerScreen goBack={() => {}} openSettingsModal={() => {}} />
    </ChakraProvider>,
  )

beforeEach(() => jest.clearAllMocks())
afterEach(() => mockService?.stop())

const squats = { type: "reps", name: "Squats", reps: 15, notes: "Chest up" }

describe("durations", () => {
  it.each([
    [1, "1 second", "01"],
    [45, "45 seconds", "45"],
    [60, "1 minute", "01:00"],
    [90, "1 minute 30 seconds", "01:30"],
    [120, "2 minutes", "02:00"],
  ])("reads %s seconds", (seconds, aloud, clock) => {
    expect(spokenDuration(seconds)).toBe(aloud)
    expect(formatClock(seconds)).toBe(clock)
  })
})

describe("timed pause blocks", () => {
  it("wait for Continue without a set time", async () => {
    const { service, context } = await start([
      { type: "pause", name: "Set up" },
      squats,
    ])
    expect(spoken()).toEqual(["Set up"])
    show()
    expect(screen.queryByText("Next up")).toBeNull()
    expect(screen.getByText("Continue")).toBeInTheDocument()
    service.send({ type: "CONTINUE" })
    expect(context().currentBlockIndex).toBe(1)
  })

  it("read rests from when they were their own type", () => {
    const rest = { type: "rest", name: "Hidden name", seconds: 90 }
    expect(BlockSchema.parse(rest)).toMatchObject({
      type: "pause",
      name: "Rest",
      seconds: 90,
    })
    expect(BlockSchema.parse({ ...rest, seconds: 0 })).toMatchObject({
      seconds: 60,
    })
  })

  it("ignore pacing with a set time", async () => {
    const { tick, context } = await start([
      {
        type: "pause",
        name: "Rest",
        seconds: 10,
        pacing: { enabled: true, tempo: [3, 1, 1, 0], leadSeconds: 5 },
      },
      squats,
    ])
    expect(spoken()).toHaveLength(1)
    tick(10)
    expect(context().currentBlockIndex).toBe(1)
  })

  it("announce what's next, count down quietly, then move on", async () => {
    const { context, tick } = await start([
      { type: "pause", name: "Rest", seconds: 90 },
      squats,
    ])
    expect(spoken()).toEqual([
      "Rest for 1 minute 30 seconds. Next: Squats for 15 reps",
    ])

    tick(89)
    expect(speak).toHaveBeenCalledTimes(1)
    expect(playTone).toHaveBeenCalledTimes(3)
    expect(context().currentBlockIndex).toBe(0)

    tick(1)
    await settle()
    expect(context().currentBlockIndex).toBe(1)
    expect(spoken()[1]).toBe("Squats for 15 reps")
  })

  it("look past messages and switched off blocks", async () => {
    await start([
      { type: "pause", name: "Rest", seconds: 30 },
      { type: "message", name: "Last round", message: "Last round!" },
      { type: "timer", name: "Off", seconds: 10, disabled: true },
      { ...squats, sequence: "each side" },
    ])
    expect(spoken()).toEqual([
      "Rest for 30 seconds. Next: Squats for 15 reps on each side",
    ])
  })

  it("just rest when nothing comes next", async () => {
    await start([{ type: "pause", name: "Rest", seconds: 30 }])
    expect(spoken()).toEqual(["Rest for 30 seconds"])
    show()
    expect(screen.getByRole("heading", { name: "Rest" })).toBeInTheDocument()
    expect(screen.queryByText("Next up")).toBeNull()
  })

  it("can be cut short", async () => {
    const { service, context, tick } = await start([
      { type: "pause", name: "Rest", seconds: 90 },
      squats,
    ])
    tick(5)
    service.send({ type: "NEXT" })
    expect(context().currentBlockIndex).toBe(1)
  })

  it("say what's left when resumed", async () => {
    const { service, tick } = await start([
      { type: "pause", name: "Rest", seconds: 90 },
    ])
    tick(50)
    service.send({ type: "PAUSE" })
    service.send({ type: "START" })
    await settle()
    expect(spoken()[1]).toBe("Rest for 40 seconds")
  })

  it("show the next exercise under their own name", async () => {
    await start([{ type: "pause", name: "Water break", seconds: 90 }, squats])
    show()
    expect(
      screen.getByRole("heading", { name: "Water break" }),
    ).toBeInTheDocument()
    expect(screen.getByText("Next up")).toBeInTheDocument()
    expect(screen.getByText("15⨯ Squats")).toBeInTheDocument()
    expect(screen.getByText("01:30")).toBeInTheDocument()
  })

  it("keep their notes apart from the next exercise's", async () => {
    await start([
      { type: "pause", name: "Rest", seconds: 90, notes: "Drink" },
      squats,
    ])
    show()
    await userEvent.click(screen.getByLabelText("View next exercise's notes"))
    expect(await screen.findByText("Chest up")).toBeInTheDocument()
    expect(screen.queryByText("Drink")).toBeNull()
    await userEvent.click(screen.getByLabelText("View block notes"))
    expect(await screen.findByText("Drink")).toBeInTheDocument()
  })
})

describe("lead time", () => {
  const plank = { type: "timer", name: "Plank", seconds: 45 }

  it("only counts the last few seconds of a long one", async () => {
    const { tick } = await start([{ ...plank, leadSeconds: 90 }])
    expect(spoken()).toEqual([
      "Plank for 45 seconds",
      "Starting in 1 minute 30 seconds",
    ])
    show()
    expect(screen.getByText("Starting in 01:30")).toBeInTheDocument()

    tick(86)
    expect(speak).toHaveBeenCalledTimes(2)
    tick(3)
    expect(spoken().slice(2)).toEqual(["3", "2", "1"])
  })

  it("still counts every second of a short one", async () => {
    const { tick } = await start([{ ...plank, leadSeconds: 5 }])
    tick(4)
    expect(spoken().slice(1)).toEqual(["Starting in", "5", "4", "3", "2", "1"])
    show()
    expect(screen.queryByText(/^Starting in/)).toBeNull()
  })
})
