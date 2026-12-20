import {
  Box,
  Flex,
  IconButton,
  Popover,
  PopoverArrow,
  PopoverBody,
  PopoverContent,
  PopoverTrigger,
  useDisclosure,
} from "@chakra-ui/react"

import { PROGRAM_COLORS, ProgramColor } from "lib/types"

interface ColourButtonProps {
  value?: ProgramColor
  onChange: (color: ProgramColor | undefined) => void
}

/** A program's colour, shown as a swatch that opens the others to pick from. */
const ColourButton = ({ value, onChange }: ColourButtonProps) => {
  const { isOpen, onOpen, onClose } = useDisclosure()

  const pick = (color: ProgramColor | undefined) => {
    onChange(color)
    onClose()
  }

  return (
    <Popover isOpen={isOpen} onOpen={onOpen} onClose={onClose} isLazy>
      <PopoverTrigger>
        <IconButton
          aria-label="Colour"
          variant="outline"
          icon={<Swatch color={value} size={5} />}
          flexShrink={0}
        />
      </PopoverTrigger>
      <PopoverContent w="auto" maxW="calc(100vw - 2rem)">
        <PopoverArrow />
        <PopoverBody>
          <Flex gap={1.5} wrap="wrap" justify="center">
            <Swatch
              as="button"
              label="No colour"
              selected={!value}
              onClick={() => pick(undefined)}
            />
            {PROGRAM_COLORS.map(c => (
              <Swatch
                key={c}
                as="button"
                label={c}
                color={c}
                selected={value === c}
                onClick={() => pick(c)}
              />
            ))}
          </Flex>
        </PopoverBody>
      </PopoverContent>
    </Popover>
  )
}

interface SwatchProps {
  color?: string
  size?: number
  as?: "button"
  label?: string
  selected?: boolean
  onClick?: () => void
}

/** A dot of colour, or a struck through circle for none. */
const Swatch = ({
  color,
  size = 8,
  as,
  label,
  selected,
  onClick,
}: SwatchProps) => (
  <Box
    as={as}
    type={as && "button"}
    aria-label={label}
    aria-pressed={as && selected}
    onClick={onClick}
    boxSize={size}
    flexShrink={0}
    borderRadius="full"
    bg={color ? `${color}.400` : "transparent"}
    border="2px solid"
    borderColor={selected ? "white" : color ? "transparent" : "gray.600"}
    boxShadow={selected ? "0 0 0 2px var(--chakra-colors-gray-700)" : undefined}
    position="relative"
    overflow="hidden"
    _after={
      color
        ? undefined
        : {
            content: '""',
            position: "absolute",
            inset: "45% -10%",
            bg: "gray.600",
            transform: "rotate(-45deg)",
          }
    }
  />
)

export default ColourButton
