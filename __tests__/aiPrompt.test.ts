import { AI_PROMPT, parseAiPrograms } from "lib/aiPrompt"

const program = {
  name: "Legs",
  blocks: [
    { type: "reps", name: "Squats", reps: 10 },
    { type: "timer", name: "Rest", seconds: 30, leadSeconds: 0 },
  ],
}

const programsFrom = (text: string) => {
  const result = parseAiPrograms(text)
  if (!result.success) throw new Error(result.error)
  return result.programs
}

const errorFrom = (text: string) => {
  const result = parseAiPrograms(text)
  if (result.success) throw new Error("Expected it to fail")
  return result.error
}

describe("parseAiPrograms", () => {
  it("reads a single program", () => {
    const [parsed] = programsFrom(JSON.stringify(program))
    expect(parsed.name).toBe("Legs")
    expect(parsed.blocks).toHaveLength(2)
  })

  it("reads a list of programs", () => {
    const parsed = programsFrom(JSON.stringify([program, program]))
    expect(parsed).toHaveLength(2)
  })

  it("reads JSON from a fenced code block with text around it", () => {
    const reply = `Here you go!\n\n\`\`\`json\n${JSON.stringify(
      program,
      null,
      2,
    )}\n\`\`\`\n\nCopy the code block above and paste it into Bleep.`
    expect(programsFrom(reply)[0].name).toBe("Legs")
  })

  it("reads unfenced JSON with text around it", () => {
    const reply = `Sure: ${JSON.stringify(program)} Enjoy!`
    expect(programsFrom(reply)[0].name).toBe("Legs")
  })

  it("gives fresh ids to programs and blocks", () => {
    const withIds = {
      ...program,
      id: "kaz",
      blocks: program.blocks.map(b => ({ ...b, id: "same" })),
    }
    const [parsed] = programsFrom(JSON.stringify(withIds))
    expect(parsed.id).not.toBe("kaz")
    expect(parsed.blocks[0].id).not.toBe("same")
    expect(parsed.blocks[0].id).not.toBe(parsed.blocks[1].id)
  })

  it("migrates reps on pause blocks like saved data", () => {
    const [parsed] = programsFrom(
      JSON.stringify({
        name: "Old",
        blocks: [{ type: "pause", name: "Squats", reps: 10 }],
      }),
    )
    expect(parsed.blocks[0].type).toBe("reps")
  })

  it("rejects empty input", () => {
    expect(errorFrom("  ")).toMatch(/paste/i)
  })

  it("rejects text without JSON", () => {
    expect(errorFrom("Tell me about your workout")).toMatch(/json/i)
  })

  it("rejects an invalid block, saying where", () => {
    const bad = { name: "Legs", blocks: [{ type: "timer", name: "Plank" }] }
    expect(errorFrom(JSON.stringify(bad))).toMatch(/blocks\.0\.seconds/)
  })

  it("rejects a program without blocks", () => {
    expect(errorFrom(JSON.stringify({ name: "Legs", steps: [] }))).toMatch(
      /no blocks/,
    )
  })

  it("says which program is invalid in a list", () => {
    const bad = { name: "", blocks: program.blocks }
    expect(errorFrom(JSON.stringify([program, bad]))).toMatch(/^Program 2:/)
  })

  it("parses the prompt's own example", () => {
    const programs = programsFrom(AI_PROMPT)
    expect(programs).toHaveLength(1)
    expect(programs[0].blocks.length).toBeGreaterThan(0)
  })
})
