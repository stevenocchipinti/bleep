import { interpret } from "xstate"
import { readCompletions, readPrograms, readSettings } from "lib/savedData"

const storage: Record<string, unknown> = {}
jest.mock("localforage", () => {
  const localforage = {
    getItem: jest.fn((key: string) => Promise.resolve(storage[key] ?? null)),
    setItem: jest.fn((key: string, value: unknown) => {
      storage[key] = value
      return Promise.resolve(value)
    }),
  }
  return { __esModule: true, default: localforage, ...localforage }
})

jest.mock("lib/audio", () => ({
  playTone: jest.fn(),
  speak: jest.fn(() => Promise.resolve()),
}))

// A program part way through being edited: an empty duration and name
const halfEdited = {
  id: "mine",
  name: "My workout",
  description: "",
  blocks: [
    { id: "a", type: "timer", name: "Plank", seconds: 0, leadSeconds: 3 },
    { id: "b", type: "pause", name: "" },
  ],
}
const valid = {
  id: "other",
  name: "Other",
  blocks: [{ type: "timer", name: "Squats", seconds: 30 }],
}

describe("readPrograms", () => {
  it("keeps programs that need fixing, as they were saved", () => {
    const programs = readPrograms([halfEdited, valid])
    expect(programs).toHaveLength(2)
    expect(programs?.[0]).toMatchObject({
      id: "mine",
      blocks: [{ seconds: 0 }, { name: "" }],
    })
    // The valid one still gets its defaults filled in
    expect(programs?.[1].blocks[0]).toMatchObject({ leadSeconds: 3 })
  })

  it("only drops entries that aren't programs at all", () => {
    expect(readPrograms([valid, "junk", null, { blocks: "x" }])).toHaveLength(1)
    expect(readPrograms({ not: "a list" })).toBeNull()
  })
})

describe("readCompletions", () => {
  it("keeps the readable ones rather than wiping the history", () => {
    const good = {
      id: "1",
      programId: "p",
      programName: "P",
      completedAt: "2026-12-01T10:00:00.000Z",
    }
    expect(readCompletions([good, { programId: 5 }])).toEqual([good])
  })
})

describe("readSettings", () => {
  it("resets only the settings that can't be read", () => {
    expect(
      readSettings({ voiceURI: "voice", soundEnabled: "loud" }),
    ).toMatchObject({ voiceURI: "voice", soundEnabled: true })
  })
})

describe("loading saved programs", () => {
  it("doesn't replace them with the defaults when one needs fixing", async () => {
    storage.allPrograms = [halfEdited, valid]
    const { default: timerMachine } = await import("lib/timerMachine")
    const service = interpret(timerMachine).start()
    await new Promise(r => setTimeout(r, 20))

    expect(service.getSnapshot().context.allPrograms.map(p => p.id)).toEqual([
      "mine",
      "other",
    ])
    expect(storage.allPrograms).toEqual([halfEdited, valid])
    service.stop()
  })
})
