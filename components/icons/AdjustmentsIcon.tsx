import { useId } from "react"
import { chakra } from "@chakra-ui/react"

// Based on "adjustments-horizontal" from Heroicons (https://heroicons.com),
// MIT licence, with knobs that can slide

const ROWS = [
  { y: 6, x: 9 },
  { y: 12, x: 15 },
  { y: 18, x: 9 },
]
/** How far each knob slides when `shifted`. */
const SHIFT = [2, -2, 2]

interface AdjustmentsIconProps {
  /** Slides the knobs along a little, to show a setting has changed. */
  shifted?: boolean
  [key: string]: any
}

const AdjustmentsIcon = ({
  shifted = false,
  ...props
}: AdjustmentsIconProps) => {
  const maskId = `adjustments-${useId()}`
  const knob = (i: number) => ({
    transform: `translateX(${shifted ? SHIFT[i] : 0}px)`,
    transition: "transform 0.6s cubic-bezier(0.34, 1.56, 0.64, 1)",
  })
  return (
    <chakra.svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth="1.5"
      stroke="currentColor"
      strokeLinecap="round"
      aria-hidden="true"
      sx={{
        "@media (prefers-reduced-motion: reduce)": {
          "& *": { transition: "none !important" },
        },
      }}
      {...props}
    >
      <defs>
        {/* Gaps in the tracks around each knob */}
        <mask id={maskId}>
          <rect width="24" height="24" fill="white" />
          {ROWS.map(({ x, y }, i) => (
            <circle
              key={i}
              cx={x}
              cy={y}
              r="2.25"
              fill="black"
              style={knob(i)}
            />
          ))}
        </mask>
      </defs>
      <g mask={`url(#${maskId})`}>
        {ROWS.map(({ y }) => (
          <line key={y} x1="3.75" x2="20.25" y1={y} y2={y} />
        ))}
      </g>
      {ROWS.map(({ x, y }, i) => (
        <circle key={i} cx={x} cy={y} r="1.5" style={knob(i)} />
      ))}
    </chakra.svg>
  )
}

export default AdjustmentsIcon
