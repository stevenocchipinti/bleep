import { useEffect, useState } from "react"
import {
  Box,
  Button,
  Flex,
  FormControl,
  FormHelperText,
  FormLabel,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  NumberDecrementStepper,
  NumberIncrementStepper,
  NumberInput,
  NumberInputField,
  NumberInputStepper,
  Switch,
  Text,
  useDisclosure,
} from "@chakra-ui/react"

import SegmentedControl from "@/components/SegmentedControl"
import { TargetIcon } from "@/components/icons"
import { describeTarget } from "lib/tracking"
import { PROGRAM_COLORS, Program } from "lib/types"

type Tracking = Partial<Pick<Program, "target" | "color" | "trackCategory">>

interface TrackingButtonProps {
  program: Program
  onChange: (tracking: Tracking) => void
}

/** A program's target, colour and whether it's tracked with its category. */
const TrackingButton = ({ program, onChange }: TrackingButtonProps) => {
  const { isOpen, onOpen, onClose } = useDisclosure()
  const { target, color, trackCategory, category } = program

  // What's typed, so the field can be cleared before typing a new number
  const [countText, setCountText] = useState(String(target?.count ?? ""))
  useEffect(() => {
    setCountText(String(target?.count ?? ""))
  }, [target?.count])

  const summary = [
    target ? describeTarget(target) : "No target",
    trackCategory && category && `with ${category}`,
  ]
    .filter(Boolean)
    .join(" ")

  return (
    <>
      <Button
        variant="outline"
        onClick={onOpen}
        leftIcon={
          <TargetIcon boxSize={4} color={color ? `${color}.300` : undefined} />
        }
        alignSelf="flex-start"
        aria-label="Edit tracking"
      >
        <Text color={target || color ? "whiteAlpha.900" : "gray.500"}>
          {summary}
        </Text>
      </Button>

      <Modal isOpen={isOpen} onClose={onClose} isCentered>
        <ModalOverlay />
        <ModalContent mx={4}>
          <ModalHeader>Tracking</ModalHeader>
          <ModalCloseButton />
          <ModalBody display="flex" flexDirection="column" gap={6}>
            <FormControl>
              <FormLabel>Target</FormLabel>
              <SegmentedControl
                value={target?.period ?? "none"}
                options={[
                  { value: "none", label: "None" },
                  { value: "day", label: "Per day" },
                  { value: "week", label: "Per week" },
                ]}
                onChange={value =>
                  onChange({
                    target:
                      value === "none"
                        ? undefined
                        : {
                            count: target?.count ?? (value === "day" ? 1 : 3),
                            period: value as "day" | "week",
                          },
                  })
                }
              />
              {target && (
                <Flex mt={3} align="center" gap={3}>
                  <NumberInput
                    aria-label="Times"
                    value={countText}
                    min={1}
                    max={99}
                    w="6rem"
                    onChange={(text, count) => {
                      setCountText(text)
                      if (Number.isInteger(count) && count >= 1 && count <= 99)
                        onChange({ target: { ...target, count } })
                    }}
                    onBlur={() => setCountText(String(target.count))}
                  >
                    <NumberInputField />
                    <NumberInputStepper>
                      <NumberIncrementStepper />
                      <NumberDecrementStepper />
                    </NumberInputStepper>
                  </NumberInput>
                  <Text color="gray.400">
                    {target.count === 1 ? "time" : "times"} a {target.period}
                  </Text>
                </Flex>
              )}
              <FormHelperText>
                Shows your progress and streak on the home screen.
              </FormHelperText>
            </FormControl>

            <FormControl>
              <FormLabel>Colour</FormLabel>
              <Flex gap={1.5}>
                <ColorSwatch
                  label="No colour"
                  selected={!color}
                  onClick={() => onChange({ color: undefined })}
                />
                {PROGRAM_COLORS.map(c => (
                  <ColorSwatch
                    key={c}
                    label={c}
                    color={c}
                    selected={color === c}
                    onClick={() => onChange({ color: c })}
                  />
                ))}
              </Flex>
            </FormControl>

            <FormControl
              display="flex"
              alignItems="flex-start"
              justifyContent="space-between"
              gap={4}
              isDisabled={!category}
            >
              <Box>
                <FormLabel htmlFor="track-category" mb={1}>
                  Count the whole category
                </FormLabel>
                <FormHelperText mt={0}>
                  {category
                    ? `Doing any program in “${category}” counts towards this one.`
                    : "Give this program a category first."}
                </FormHelperText>
              </Box>
              <Switch
                id="track-category"
                mt={1}
                isChecked={!!trackCategory && !!category}
                onChange={e =>
                  onChange({ trackCategory: e.target.checked || undefined })
                }
              />
            </FormControl>
          </ModalBody>
          <ModalFooter>
            <Button onClick={onClose}>Done</Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </>
  )
}

interface ColorSwatchProps {
  label: string
  color?: string
  selected: boolean
  onClick: () => void
}

const ColorSwatch = ({ label, color, selected, onClick }: ColorSwatchProps) => (
  <Box
    as="button"
    type="button"
    aria-label={label}
    aria-pressed={selected}
    onClick={onClick}
    flex={1}
    maxW={8}
    sx={{ aspectRatio: "1" }}
    borderRadius="full"
    bg={color ? `${color}.400` : "transparent"}
    border="2px solid"
    borderColor={selected ? "white" : color ? "transparent" : "gray.600"}
    boxShadow={selected ? "0 0 0 2px var(--chakra-colors-gray-700)" : undefined}
    position="relative"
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

export default TrackingButton
