import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react"
import { Box, Flex, Text, useTheme } from "@chakra-ui/react"

import { currentPacing, formatTempo, PacingPosition } from "lib/pacing"
import type { Tempo } from "lib/types"

/*
 * A ring around the block's main visual that fills up from the bottom as you
 * lift, empties as you lower and holds still during the pauses, so you can
 * follow the tempo at a glance.
 *
 * It follows the pacing clock every frame by writing to the DOM directly, as
 * re-rendering React 60 times a second would be wasteful.
 */

const STROKE = 3
/** Space between the ring and what's inside it, in px. */
const GAP = 16
/** The largest the inside gets, to match the usual Continue button. */
const MAX_INNER = 300

// useLayoutEffect warns when rendered on the server
const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect
const RADIUS = 50 - STROKE / 2

const colourFor = (theme: any, position: PacingPosition | null) => {
  if (!position || position.ready || position.done)
    return theme.colors.gray[500]
  if (position.kind === "lift") return theme.colors.green[300]
  if (position.kind === "lower") return theme.colors.teal[300]
  return theme.colors.orange[200]
}

const describe = (
  position: PacingPosition | null,
  tempo: Tempo,
  countIn: number | null,
) => {
  if (!position && countIn !== null)
    return {
      phase: countIn > 0 ? `Get ready · ${countIn}` : "Get ready",
      rep: formatTempo(tempo),
    }
  if (!position) return { phase: formatTempo(tempo), rep: "Tempo" }
  if (position.ready) return { phase: "Get ready", rep: formatTempo(tempo) }
  const rep = position.reps
    ? `Rep ${position.rep} of ${position.reps}`
    : `Rep ${position.rep}`
  if (position.done) return { phase: "Done", rep }
  return { phase: `${position.label} · ${position.secondsLeft}`, rep }
}

interface PacingRingProps {
  tempo: Tempo
  /** Whether the timer is running, so the ring should follow the pacing. */
  active: boolean
  /** Seconds left counting in, or null when not counting in. */
  countIn?: number | null
  /** Rendered inside the ring, given the size it has to fit in (px). */
  children: (size: number) => ReactNode
}

const PacingRing = ({
  tempo,
  active,
  countIn = null,
  children,
}: PacingRingProps) => {
  const theme = useTheme()
  const arcs = useRef<(SVGCircleElement | null)[]>([])
  const phase = useRef<HTMLParagraphElement>(null)
  const rep = useRef<HTMLParagraphElement>(null)
  const container = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(MAX_INNER + GAP * 2)

  // Fit the ring to the screen, keeping what's inside centred within it
  useIsomorphicLayoutEffect(() => {
    const el = container.current
    if (!el) return
    const measure = () => setWidth(el.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const size = Math.min(width, MAX_INNER + GAP * 2)
  const inner = size - GAP * 2

  useEffect(() => {
    let frame = 0
    const draw = () => {
      const position = active ? currentPacing() : null
      const level = position && !position.ready ? position.level : 0
      const colour = colourFor(theme, position)
      arcs.current.forEach(arc => {
        if (!arc) return
        // Each arc covers half the fill, one up either side from the bottom
        arc.style.strokeDasharray = `${level * 50} 100`
        arc.style.stroke = colour
        arc.style.opacity = level > 0.001 ? "1" : "0"
      })
      const text = describe(position, tempo, countIn)
      if (phase.current && phase.current.textContent !== text.phase) {
        phase.current.textContent = text.phase
        phase.current.style.color = colour
      }
      if (rep.current && rep.current.textContent !== text.rep)
        rep.current.textContent = text.rep
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [tempo, theme, countIn, active])

  return (
    <Flex ref={container} direction="column" alignItems="center" gap={3}>
      <Box position="relative" w={`${size}px`} h={`${size}px`} flexShrink={0}>
        <svg
          viewBox="0 0 100 100"
          aria-hidden
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            overflow: "visible",
          }}
        >
          <circle
            cx={50}
            cy={50}
            r={RADIUS}
            fill="none"
            stroke={theme.colors.whiteAlpha[200]}
            strokeWidth={STROKE}
          />
          {[false, true].map((mirrored, i) => (
            <circle
              key={i}
              ref={el => {
                arcs.current[i] = el
              }}
              cx={50}
              cy={50}
              r={RADIUS}
              fill="none"
              strokeWidth={STROKE}
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray="0 100"
              // Start at the bottom and go up the left, or mirrored, the right
              transform={`${mirrored ? "translate(100 0) scale(-1 1) " : ""}rotate(90 50 50)`}
              style={{ transition: "stroke 0.2s, opacity 0.2s" }}
            />
          ))}
        </svg>
        <Flex
          position="absolute"
          inset={`${GAP}px`}
          alignItems="center"
          justifyContent="center"
        >
          {children(inner)}
        </Flex>
      </Box>
      <Box textAlign="center" minH="3.5rem" aria-live="off">
        <Text ref={phase} fontSize="2xl" fontWeight="bold" lineHeight={1.2} />
        <Text ref={rep} fontSize="md" color="gray.400" />
      </Box>
    </Flex>
  )
}

export default PacingRing
