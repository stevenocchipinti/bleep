import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react"
import { Box, Flex, Text, useTheme } from "@chakra-ui/react"

import {
  currentPacing,
  currentPacingClock,
  formatTempo,
  PacingClock,
  PacingPosition,
  pacingPosition,
  repSeconds,
} from "lib/pacing"
import { formatClock } from "lib/duration"
import type { Tempo } from "lib/types"

/*
 * A ring around the block's main visual that fills up from the bottom as you
 * lift, empties as you lower and holds still during the pauses, so you can
 * follow the tempo at a glance.
 *
 * Each side of the fill is a half ring, clipped to its half of the circle and
 * rotated into view, so the movement is just a transform. That's animated
 * with the Web Animations API, lined up with the pacing clock, so the browser
 * runs it off the main thread and it keeps gliding while React re-renders on
 * each timer tick. The text and colour, which change far less often, follow
 * the clock from an animation frame loop.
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

/*
 * A half ring down the right, from 12 to 6 o'clock, with round ends that stay
 * inside that half. Rotated by `level` × 180° and clipped to the left half, it
 * fills the left side from the bottom up.
 */
const CAP = ((STROKE / 2 / RADIUS) * 180) / Math.PI
const pointAt = (degrees: number) => {
  const r = (degrees * Math.PI) / 180
  return `${50 + RADIUS * Math.sin(r)} ${50 - RADIUS * Math.cos(r)}`
}
const HALF_RING = `M ${pointAt(CAP)} A ${RADIUS} ${RADIUS} 0 0 1 ${pointAt(
  180 - CAP,
)}`

const turn = (level: number) => ({ transform: `rotate(${level * 180}deg)` })

/** How full the ring is through one rep: lower, pause, lift, pause. */
const repKeyframes = (tempo: Tempo): Keyframe[] => {
  const total = repSeconds(tempo)
  let at = 0
  const offsets = tempo.map(seconds => (at += seconds) / total)
  return [
    { ...turn(1), offset: 0 },
    { ...turn(0), offset: offsets[0] },
    { ...turn(0), offset: offsets[1] },
    { ...turn(1), offset: offsets[2] },
    { ...turn(1), offset: 1 },
  ]
}

/** Animate `el` through the set, in step with its pacing clock. */
const followClock = (el: HTMLElement, clock: PacingClock) => {
  const animation = el.animate(repKeyframes(clock.tempo), {
    duration: repSeconds(clock.tempo) * 1000,
    iterations: clock.reps ?? Infinity,
    easing: "linear",
    // Empty until the set starts, and full once every rep is done
    fill: "forwards",
  })
  // The document timeline and performance.now() share a time origin
  animation.startTime = clock.start * 1000
  return animation
}

const colourFor = (
  theme: any,
  position: PacingPosition | null,
  paused: boolean,
) => {
  if (!position || paused || position.ready || position.done)
    return theme.colors.gray[500]
  if (position.kind === "lift") return theme.colors.green[300]
  if (position.kind === "lower") return theme.colors.teal[300]
  return theme.colors.orange[200]
}

const describe = (
  position: PacingPosition | null,
  tempo: Tempo,
  countIn: number | null,
  paused: boolean,
) => {
  if (!position && countIn !== null)
    return {
      phase:
        countIn > 0
          ? `Get ready · ${countIn < 60 ? countIn : formatClock(countIn)}`
          : "Get ready",
      rep: formatTempo(tempo),
    }
  if (!position) return { phase: formatTempo(tempo), rep: "Tempo" }
  if (position.ready) return { phase: "Get ready", rep: formatTempo(tempo) }
  const rep = position.reps
    ? `Rep ${position.rep} of ${position.reps}`
    : `Rep ${position.rep}`
  if (paused) return { phase: "Paused", rep }
  if (position.done) return { phase: "Done", rep }
  return { phase: `${position.label} · ${position.secondsLeft}`, rep }
}

interface PacingRingProps {
  tempo: Tempo
  /** Reps in the set, or null when it's open ended. */
  reps?: number | null
  /** Whether the timer is running, so the ring should follow the pacing. */
  active: boolean
  /** Seconds into the set it's paused at, to keep showing where it's up to. */
  pausedAt?: number | null
  /** Show the phase and rep in the middle, when nothing else is there. */
  labelInside?: boolean
  /** Seconds left counting in, or null when not counting in. */
  countIn?: number | null
  /** Rendered inside the ring, given the size it has to fit in (px). */
  children: (size: number) => ReactNode
}

const PacingRing = ({
  tempo,
  reps = null,
  active,
  pausedAt = null,
  countIn = null,
  labelInside = false,
  children,
}: PacingRingProps) => {
  const theme = useTheme()
  const rotors = useRef<(HTMLDivElement | null)[]>([])
  const arcs = useRef<(SVGPathElement | null)[]>([])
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
  // Even, so the two halves meet on a whole pixel
  const size = Math.floor(Math.min(width, MAX_INNER + GAP * 2) / 2) * 2
  const inner = size - GAP * 2

  useEffect(() => {
    let frame = 0
    let following: PacingClock | null = null
    let animations: Animation[] = []
    const stopFollowing = () => {
      animations.forEach(animation => animation.cancel())
      animations = []
    }
    const draw = () => {
      // Start following each new set (e.g. after a pause), or stop
      const clock = active ? currentPacingClock() : null
      if (clock !== following) {
        stopFollowing()
        following = clock
        if (clock)
          animations = rotors.current.flatMap(rotor =>
            rotor?.animate ? [followClock(rotor, clock)] : [],
          )
      }
      // Paused part way, hold still where it'll carry on from
      const paused = !active && !!pausedAt && pausedAt > 0
      const position = active
        ? currentPacing()
        : paused
          ? pacingPosition(tempo, reps, pausedAt)
          : null
      const colour = colourFor(theme, position, paused)
      const rest = turn(paused && position ? position.level : 0).transform
      rotors.current.forEach(rotor => {
        if (rotor && rotor.style.transform !== rest)
          rotor.style.transform = rest
      })
      arcs.current.forEach(arc => {
        if (arc && arc.style.stroke !== colour) arc.style.stroke = colour
      })
      const text = describe(position, tempo, countIn, paused)
      if (phase.current && phase.current.textContent !== text.phase) {
        phase.current.textContent = text.phase
        phase.current.style.color = colour
      }
      if (rep.current && rep.current.textContent !== text.rep)
        rep.current.textContent = text.rep
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => {
      cancelAnimationFrame(frame)
      stopFollowing()
    }
  }, [tempo, reps, theme, countIn, active, pausedAt])

  const label = (
    <Box
      textAlign="center"
      minH="3.5rem"
      aria-live="off"
      {...(labelInside && {
        position: "absolute",
        top: "50%",
        left: "50%",
        transform: "translate(-50%, -50%)",
        w: `${inner * 0.8}px`,
        pointerEvents: "none",
      })}
    >
      <Text
        ref={phase}
        fontSize={labelInside ? "4xl" : "2xl"}
        fontWeight="bold"
        lineHeight={1.2}
      />
      <Text ref={rep} fontSize={labelInside ? "lg" : "md"} color="gray.400" />
    </Box>
  )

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
        </svg>
        {/* Up the left from the bottom, then mirrored, up the right */}
        {[false, true].map((mirrored, i) => (
          <Box
            key={i}
            position="absolute"
            top={0}
            left={mirrored ? "50%" : 0}
            w="50%"
            h="100%"
            overflow="hidden"
            transform={mirrored ? "scaleX(-1)" : undefined}
            aria-hidden
          >
            <Box
              ref={el => {
                rotors.current[i] = el
              }}
              w={`${size}px`}
              h={`${size}px`}
              willChange="transform"
            >
              <svg
                viewBox="0 0 100 100"
                style={{ width: "100%", height: "100%", overflow: "visible" }}
              >
                <path
                  ref={el => {
                    arcs.current[i] = el
                  }}
                  d={HALF_RING}
                  fill="none"
                  strokeWidth={STROKE}
                  strokeLinecap="round"
                  style={{ transition: "stroke 0.2s" }}
                />
              </svg>
            </Box>
          </Box>
        ))}
        <Flex
          position="absolute"
          inset={`${GAP}px`}
          alignItems="center"
          justifyContent="center"
        >
          {children(inner)}
        </Flex>
        {labelInside && label}
      </Box>
      {!labelInside && label}
    </Flex>
  )
}

export default PacingRing
