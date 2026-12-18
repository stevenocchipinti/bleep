import { playTone } from "lib/audio"

class FakeParam {
  value = 0
  setValueAtTime = jest.fn()
  exponentialRampToValueAtTime = jest.fn()
}

class FakeNode {
  connect = jest.fn((node: FakeNode) => node)
}

class FakeOscillator extends FakeNode {
  type = ""
  frequency = new FakeParam()
  start = jest.fn()
  stop = jest.fn()
}

class FakeGain extends FakeNode {
  gain = new FakeParam()
}

const created: FakeAudioContext[] = []

class FakeAudioContext {
  state = "running"
  currentTime = 0
  destination = new FakeNode()
  oscillators: FakeOscillator[] = []
  resume = jest.fn(() => Promise.resolve())
  constructor() {
    created.push(this)
  }
  createOscillator() {
    const oscillator = new FakeOscillator()
    this.oscillators.push(oscillator)
    return oscillator
  }
  createGain() {
    return new FakeGain()
  }
}

beforeAll(() => {
  ;(window as any).AudioContext = FakeAudioContext
})

afterAll(() => {
  delete (window as any).AudioContext
})

test("countdown beeps all play through one shared audio context", () => {
  playTone(440, 0.3)
  playTone(440, 0.3)
  playTone(440, 0.3)
  playTone(880, 0.8)

  expect(created).toHaveLength(1)
  const pitches = created[0].oscillators.map(o => o.frequency.value)
  // Three short beeps, then the higher one (each with its overtones)
  expect(pitches.filter(p => p === 440)).toHaveLength(3)
  expect(pitches.filter(p => p === 880 * 3)).toHaveLength(1)
  // Each beep stops by itself, so none are left ringing
  created[0].oscillators.forEach(o => expect(o.stop).toHaveBeenCalled())
})

test("a suspended context is resumed before the beep plays", async () => {
  const ctx = created[0]
  ctx.state = "suspended"
  const before = ctx.oscillators.length

  playTone(440, 0.3)
  expect(ctx.resume).toHaveBeenCalled()
  await Promise.resolve()
  expect(ctx.oscillators.length).toBeGreaterThan(before)
})
