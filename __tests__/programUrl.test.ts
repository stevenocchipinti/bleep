import { ProgramSchema, ProgramUrlSchema } from "lib/types"

describe("program url", () => {
  it("still parses programs saved before links existed", () => {
    const program = ProgramSchema.parse({ name: "Legs", blocks: [] })
    expect(program.url).toBeUndefined()
  })

  it("keeps a valid link", () => {
    const url = "https://www.youtube.com/watch?v=abc123"
    expect(ProgramSchema.parse({ name: "Legs", url }).url).toBe(url)
  })

  it("drops a bad link rather than rejecting the whole program", () => {
    const program = ProgramSchema.parse({ name: "Legs", url: "not a link" })
    expect(program.name).toBe("Legs")
    expect(program.url).toBeUndefined()
  })

  it("only accepts web links", () => {
    expect(ProgramUrlSchema.safeParse("https://example.com").success).toBe(true)
    expect(ProgramUrlSchema.safeParse("javascript:alert(1)").success).toBe(
      false,
    )
  })
})
