import { useState } from "react"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ChakraProvider } from "@chakra-ui/react"

import { DurationInput } from "components/DurationInput"

const inputs = () => screen.getAllByRole("spinbutton") as HTMLInputElement[]

describe("DurationInput", () => {
  it("keeps every keystroke even when the parent hasn't caught up", async () => {
    const onChange = jest.fn()
    // The parent never updates totalSeconds, like a state machine that's
    // still busy saving the previous change
    render(
      <ChakraProvider>
        <DurationInput totalSeconds={60} onChange={onChange} />
      </ChakraProvider>,
    )
    const [minutes, seconds] = inputs()

    await userEvent.clear(minutes)
    await userEvent.type(minutes, "125")
    await userEvent.clear(seconds)
    await userEvent.type(seconds, "45")

    expect(minutes.value).toBe("125")
    expect(seconds.value).toBe("45")
    expect(onChange).toHaveBeenLastCalledWith(125 * 60 + 45)
  })

  it("follows changes made elsewhere while not focused", async () => {
    const Parent = () => {
      const [total, setTotal] = useState(60)
      return (
        <ChakraProvider>
          <DurationInput totalSeconds={total} onChange={setTotal} />
          <button onClick={() => setTotal(90)}>Set 1m 30s</button>
        </ChakraProvider>
      )
    }
    render(<Parent />)
    await userEvent.click(screen.getByText("Set 1m 30s"))

    const [minutes, seconds] = inputs()
    expect(minutes.value).toBe("1")
    expect(seconds.value).toBe("30")
  })
})
