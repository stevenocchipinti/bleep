import { Ref, useEffect, useRef } from "react"
import { Box, Flex, keyframes } from "@chakra-ui/react"
import { TimerBlock } from "lib/types"
import { useTimerActor } from "lib/useTimerMachine"
import { blockTimes, currentProgramFrom } from "lib/timerMachine"
import { currentPacingFraction, tempoOf } from "lib/pacing"
import { useBlockAnimation, useProgress } from "./useProgress"

export interface Segment {
  width: number
  percentDone: number
  /** Under way, but with no set length (e.g. waiting for Continue). */
  indeterminate?: boolean
}

// A highlight that sweeps back and forth across the segment
const sweep = keyframes`
  from { left: -40%; }
  to { left: 100%; }
`

interface SegmentedBarProps {
  segments: Segment[]
  isAnimating: boolean
  /** Lets a caller animate one segment's fill directly. */
  fillRef?: { index: number; ref: Ref<HTMLDivElement> }
}

export const SegmentedBar = ({
  segments,
  isAnimating,
  fillRef,
}: SegmentedBarProps) => (
  <Flex justifyContent="space-between" bg="gray.700" gap={1}>
    {segments.map((segment, index) => (
      <Box
        key={index}
        bg="gray.600"
        position="relative"
        flex={segment.width}
        overflow="hidden"
        h="2px"
      >
        <Box
          // A new element once it stops being the current segment, so any
          // fill animated onto it directly can't linger after a skip
          key={fillRef?.index === index ? "current" : "fill"}
          ref={fillRef?.index === index ? fillRef.ref : undefined}
          position="absolute"
          inset={0}
          bg="teal.300"
          transition={isAnimating ? "1s linear" : undefined}
          transform={`scaleX(${segment.percentDone})`}
          transformOrigin="left"
        />
        {segment.indeterminate && (
          <Box
            data-testid="indeterminate-progress"
            position="absolute"
            top={0}
            bottom={0}
            w="40%"
            bg="teal.300"
            borderRadius="full"
            animation={`${sweep} 1.2s ease-in-out infinite alternate`}
            sx={{
              "@media (prefers-reduced-motion: reduce)": {
                animation: "none",
                left: 0,
                width: "100%",
                opacity: 0.5,
              },
            }}
          />
        )}
      </Box>
    ))}
  </Flex>
)

const SegmentedProgressBar = () => {
  const { state, is } = useTimerActor()
  const isRunning = is("running")
  const isPacingReps = is("Pacing reps")
  const { program, activeBlocks, currentBlockIndex, currentBlock } =
    currentProgramFrom(state.context)
  const { percentageLeft } = useProgress()
  const currentFillRef = useRef<HTMLDivElement>(null)

  useBlockAnimation(
    () => currentFillRef.current,
    left => ({ transform: `scaleX(${1 - left})` }),
  )

  // Paced reps have a known length, so they fill up like a timer does
  const pacedReps =
    currentBlock?.type === "reps" && tempoOf(currentBlock) ? currentBlock : null
  const pacedFraction = () => {
    if (!pacedReps) return 0
    // Each side gets half the segment
    const share = pacedReps.sequence === "each side" ? 0.5 : 1
    const offset = state.context.currentSide === "right" ? 0.5 : 0
    const total = blockTimes(pacedReps).seconds
    const done =
      (isPacingReps ? currentPacingFraction() : null) ??
      (total > 0 ? 1 - state.context.secondsRemaining / total : 0)
    return offset + done * share
  }
  const pacedFractionRef = useRef(pacedFraction)
  pacedFractionRef.current = pacedFraction

  // Follow the pacing clock smoothly, rather than jumping each second
  useEffect(() => {
    if (!pacedReps || !isPacingReps) return
    let frame = 0
    const draw = () => {
      const el = currentFillRef.current as HTMLElement | null
      if (el) el.style.transform = `scaleX(${pacedFractionRef.current()})`
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [pacedReps, isPacingReps])

  if (!program) return null

  // One segment per block the run goes through, as switched off ones are skipped
  const blocks = activeBlocks

  const timerBlocks = blocks.filter(
    block => block.type === "timer",
  ) as TimerBlock[]

  const averageBlockSeconds =
    timerBlocks.reduce((acc, block) => acc + block.seconds, 0) /
    timerBlocks.length

  const progressBarData: Segment[] = blocks.map((block, index) => {
    let percentDone = 0
    if (currentBlockIndex === index) {
      percentDone =
        block.type === "timer"
          ? 1 - percentageLeft
          : pacedReps
            ? pacedFraction()
            : 0
    } else {
      percentDone = currentBlockIndex > index ? 1 : 0
    }

    return {
      width: block.type === "timer" ? block.seconds || 0 : averageBlockSeconds,
      percentDone,
      indeterminate:
        isRunning &&
        currentBlockIndex === index &&
        (block.type === "pause" || block.type === "reps") &&
        !pacedReps,
    }
  })

  return (
    <SegmentedBar
      segments={progressBarData}
      isAnimating={false}
      fillRef={{ index: currentBlockIndex, ref: currentFillRef }}
    />
  )
}

export default SegmentedProgressBar
