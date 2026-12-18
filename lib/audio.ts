import { useState, useEffect } from "react"

let sharedContext: AudioContext | null = null

/**
 * The one audio context every sound plays through. Starting a new one for
 * each beep delayed them (most noticeably the first), as each takes a moment
 * to get going, and mobile browsers limit how many a page can have.
 */
export const audioContext = () => {
  if (typeof window === "undefined") return null
  const Ctor = window.AudioContext || (window as any).webkitAudioContext
  if (!Ctor) return null
  sharedContext ??= new Ctor()
  return sharedContext
}

/** Call from a tap, so mobile browsers let sounds play later on. */
export const unlockAudio = () => {
  try {
    audioContext()?.resume()
  } catch {}
}

// Overtones (multiple of the pitch, and loudness) that make a beep sound like
// a soft chime rather than a bare sine wave. The upper ones fade out sooner.
const PARTIALS = [
  { ratio: 1, gain: 1, decay: 1 },
  { ratio: 2, gain: 0.25, decay: 0.6 },
  { ratio: 3, gain: 0.08, decay: 0.35 },
]
const PEAK = 0.35

/** A short chime at `frequency`, ringing out over about `duration` seconds. */
function playTone(frequency: number, duration: number): void {
  const ctx = audioContext()
  if (!ctx) return

  const play = () => {
    const start = ctx.currentTime + 0.01
    PARTIALS.forEach(({ ratio, gain, decay }) => {
      const oscillator = ctx.createOscillator()
      const envelope = ctx.createGain()
      const end = start + duration * decay
      oscillator.type = "sine"
      oscillator.frequency.value = frequency * ratio
      // Quick but soft start, so there's no click, then a natural fade
      envelope.gain.setValueAtTime(0.0001, start)
      envelope.gain.exponentialRampToValueAtTime(PEAK * gain, start + 0.008)
      envelope.gain.exponentialRampToValueAtTime(0.0001, end)
      oscillator.connect(envelope).connect(ctx.destination)
      oscillator.start(start)
      oscillator.stop(end + 0.05)
    })
  }

  // It can be suspended again, e.g. after the screen was off
  if (ctx.state === "running") play()
  else ctx.resume().then(play, () => {})
}

// Roughly how long speech can take before we stop waiting for it. Some
// browsers never fire `end` (e.g. when no voices are installed), which would
// otherwise leave the timer stuck waiting on an announcement forever.
const speechTimeoutMs = (text: string) => 1500 + text.length * 120

const speak = (text: string, voiceURI?: string) =>
  new Promise(resolve => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      clearTimeout(timeout)
      resolve(undefined)
    }
    const timeout = setTimeout(finish, speechTimeoutMs(text))

    const allVoices = speechSynthesis.getVoices()
    const defaultVoice = allVoices.find(v => v.default) as SpeechSynthesisVoice

    const utterance = new SpeechSynthesisUtterance(text)
    const voice = voiceURI
      ? allVoices.find(v => v.voiceURI === voiceURI) || defaultVoice
      : defaultVoice

    utterance.voice = voice

    utterance.onend = finish
    utterance.onerror = finish
    speechSynthesis.speak(utterance)
  })

const useVoices = () => {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])

  useEffect(() => {
    setVoices(speechSynthesis.getVoices())
    speechSynthesis.addEventListener("voiceschanged", () => {
      setVoices(speechSynthesis.getVoices())
    })
  }, [])

  return voices
}

export { playTone, speak, useVoices }
