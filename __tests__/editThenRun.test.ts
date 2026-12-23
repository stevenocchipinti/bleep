import { interpret } from "xstate"
import timerMachine, { currentProgramFrom } from "lib/timerMachine"
import { ProgramSchema } from "lib/types"

jest.mock("lib/audio", () => ({
  playTone: jest.fn(),
  speak: jest.fn(() => Promise.resolve()),
}))

const settle = () => new Promise(r => setTimeout(r, 10))

const open = async (blocks: unknown[]) => {
  const program = ProgramSchema.parse({ name: "Test", blocks })
  const service = interpret(
    timerMachine.withConfig({
      services: {
        loadData: () => Promise.resolve([program]),
        saveAllPrograms: () => Promise.resolve(),
        startTimer: () => () => {},
      },
    }),
  ).start()
  await settle()
  service.send({ type: "SELECT_PROGRAM", id: program.id })
  return { service, program }
}

const squats = { type: "reps", name: "Squats", reps: 15 }

describe("running a program after editing it", () => {
  it("uses the first block's new duration", async () => {
    const { service, program } = await open([
      { type: "pause", name: "Rest" },
      squats,
    ])
    service.send({
      type: "UPDATE_BLOCK",
      index: 0,
      block: { ...program.blocks[0], seconds: 60 } as any,
    })
    await settle()
    expect(service.getSnapshot().context.secondsRemaining).toBe(60)

    service.send({ type: "START" })
    await settle()
    const { currentBlock } = currentProgramFrom(service.getSnapshot().context)
    expect(currentBlock.name).toBe("Rest")
    service.stop()
  })

  it("stays on the block it was moved to", async () => {
    const { service } = await open([
      { type: "timer", name: "Plank", seconds: 30 },
      { ...squats, sequence: "each side" },
    ])
    service.send({ type: "NEXT" })
    service.send({ type: "NEXT" })
    service.send({ type: "UPDATE_BLOCK_NOTES", index: 1, notes: "Slowly" })
    await settle()
    expect(service.getSnapshot().context).toMatchObject({
      currentBlockIndex: 1,
      currentSide: "right",
    })
    service.stop()
  })

  it("goes back to the start if that block is gone", async () => {
    const { service } = await open([
      { type: "timer", name: "Plank", seconds: 30 },
      squats,
    ])
    service.send({ type: "NEXT" })
    service.send({ type: "DELETE_BLOCK", index: 1 })
    await settle()
    expect(service.getSnapshot().context).toMatchObject({
      currentBlockIndex: 0,
      secondsRemaining: 30,
    })
    service.stop()
  })
})
