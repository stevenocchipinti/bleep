/** A duration as it's shown on a clock, e.g. 01:30, or just 45. */
export const formatClock = (totalSeconds: number) => {
  const pad = (n: number) => String(n).padStart(2, "0")
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return minutes > 0 ? `${pad(minutes)}:${pad(seconds)}` : pad(seconds)
}

/** A duration as it's said aloud, e.g. "1 minute 30 seconds". */
export const spokenDuration = (totalSeconds: number) => {
  const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return [
    minutes > 0 && count(minutes, "minute"),
    (seconds > 0 || minutes === 0) && count(seconds, "second"),
  ]
    .filter(Boolean)
    .join(" ")
}
