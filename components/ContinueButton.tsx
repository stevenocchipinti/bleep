import { Box, Button } from "@chakra-ui/react"
import { useTimerActor } from "lib/useTimerMachine"
import SemiCircleProgress from "./SemiCircleProgress"

interface ContinueButtonProps {
  /**
   * Whether to show the side indicators (left/right progress rings).
   * When true, currentSide prop should also be provided.
   */
  showSideIndicators?: boolean
  /** Current side being performed (left or right). Only needed when showSideIndicators is true. */
  currentSide?: "left" | "right" | null
  /** Size of the button/ring in pixels. Defaults to up to 300px, as fits. */
  size?: number
  /**
   * Whether to show the button itself. Paced reps move on by themselves, so
   * they only show the side indicators.
   */
  showButton?: boolean
  /** How much of the current side is done, 0 to 1, for paced reps. */
  sideFraction?: () => number
}

const ContinueButton = ({
  showSideIndicators = false,
  currentSide = null,
  size,
  showButton = true,
  sideFraction,
}: ContinueButtonProps) => {
  const { state, send, is } = useTimerActor()

  // The sequence is under way (or paused) once the timer has started on it,
  // so the side lights up as it's announced and stays lit while paused
  const sequenceStarted = currentSide !== null && !is("stopped")

  // Determine the state for each side indicator
  const getIndicatorState = (
    side: "left" | "right",
  ): "empty" | "active" | "completed" => {
    // If sequence hasn't started, both are empty
    if (!sequenceStarted) {
      return "empty"
    }

    // Left side logic
    if (side === "left") {
      // Left is completed when we've switched to the right side
      if (currentSide === "right") {
        return "completed"
      }
    }

    // A side is active from when it's announced until it's done
    if (currentSide === side) {
      return "active"
    }

    // Default: empty
    return "empty"
  }

  // What it's drawn at, which without a set size is scaled to the room there is
  const ringSize = size ?? 300
  const strokeWidth = 10
  const buttonSize = ringSize - strokeWidth * 2 - 20 // gap between arc and button edge
  const gapAngle = 14

  const button = (
    <Button
      onClick={() => send("CONTINUE")}
      isDisabled={!state.can({ type: "CONTINUE" })}
      variant="unstyled"
      borderRadius="50%"
      h={showSideIndicators ? `${(buttonSize / ringSize) * 100}%` : "100%"}
      w={showSideIndicators ? `${(buttonSize / ringSize) * 100}%` : "100%"}
      fontSize={size ? "3xl" : "clamp(1rem, 10cqi, 1.875rem)"}
      borderWidth={4}
      borderColor="teal.200"
      bgColor="teal.900"
      _active={{
        bgColor: "teal.600",
      }}
      {...(showSideIndicators
        ? {
            position: "absolute" as const,
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
          }
        : {})}
    >
      Continue
    </Button>
  )

  const frame = {
    position: "relative" as const,
    mx: "auto",
    w: size ? `${size}px` : "clamp(8rem, 40dvh, min(300px, 100%))",
    flexShrink: 0,
    sx: { aspectRatio: "1", containerType: "inline-size" },
  }

  if (!showSideIndicators) {
    return showButton ? <Box {...frame}>{button}</Box> : null
  }

  return (
    <Box {...frame}>
      {/* Left semi-circle arc */}
      <SemiCircleProgress
        side="left"
        state={getIndicatorState("left")}
        size={ringSize}
        strokeWidth={strokeWidth}
        gapAngle={gapAngle}
        fraction={sideFraction}
      />

      {/* Right semi-circle arc */}
      <SemiCircleProgress
        side="right"
        state={getIndicatorState("right")}
        size={ringSize}
        strokeWidth={strokeWidth}
        gapAngle={gapAngle}
        fraction={sideFraction}
      />

      {/* Continue button centered inside the ring */}
      {showButton && button}
    </Box>
  )
}

ContinueButton.displayName = "ContinueButton"
export default ContinueButton
