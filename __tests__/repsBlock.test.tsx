import { interpret } from "xstate"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ChakraProvider } from "@chakra-ui/react"

import timerMachine from "lib/timerMachine"
import { BlockSchema, ProgramSchema } from "lib/types"
import PacingFields from "components/PacingFields"

jest.mock("lib/audio", () => ({
  playTone: jest.fn(),
  speak: jest.fn(() => Promise.resolve()),
}))

describe("reps blocks", () => {
  it("reads old pause blocks with reps as reps blocks", () => {
    expect(
      BlockSchema.parse({
        type: "pause",
        name: "Lunges",
        reps: 10,
        sequence: "each side",
      }),
    ).toMatchObject({ type: "reps", reps: 10, sequence: "each side" })
  })

  it("leaves pause blocks without reps as pauses", () => {
    const block = BlockSchema.parse({ type: "pause", name: "Rest", reps: 0 })
    expect(block).toMatchObject({ type: "pause", name: "Rest" })
    expect(block).not.toHaveProperty("reps")
  })

  it("needs a whole number of reps", () => {
    expect(
      BlockSchema.safeParse({ type: "reps", name: "Squats" }).success,
    ).toBe(false)
    expect(
      BlockSchema.parse({ type: "reps", name: "Squats", reps: 5 }),
    ).toMatchObject({ sequence: "once" })
  })

  it("waits for Continue when it isn't paced", async () => {
    const program = ProgramSchema.parse({
      name: "Reps",
      blocks: [{ type: "reps", name: "Squats", reps: 10 }],
    })
    const service = interpret(
      timerMachine.withConfig({
        services: {
          loadData: () => Promise.resolve([program]),
          startTimer: () => () => {},
        },
      }),
    ).start()
    await new Promise(r => setTimeout(r, 0))
    service.send({ type: "SELECT_PROGRAM", id: program.id })
    service.send({ type: "START" })
    await new Promise(r => setTimeout(r, 10))
    expect(
      service
        .getSnapshot()
        .toStrings()
        .some(path => path.endsWith("Awaiting continue")),
    ).toBe(true)
    service.stop()
  })
})

describe("tempo fields", () => {
  it("takes - for X, as phone number keyboards have no X", async () => {
    const onChange = jest.fn()
    render(
      <ChakraProvider>
        <PacingFields
          pacing={{ enabled: true, tempo: [3, 1, 1, 0], leadSeconds: 3 }}
          onChange={onChange}
        />
      </ChakraProvider>,
    )
    const lift = screen.getByLabelText("Lift seconds")
    await userEvent.clear(lift)
    await userEvent.type(lift, "-")
    expect(lift).toHaveValue("X")
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ tempo: [3, 1, 0.5, 0] }),
    )
  })
})
