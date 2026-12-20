import { useEffect, useState } from "react"
import {
  Button,
  Flex,
  FormControl,
  FormHelperText,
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
  Text,
  useDisclosure,
} from "@chakra-ui/react"

import SegmentedControl from "@/components/SegmentedControl"
import { TargetIcon } from "@/components/icons"
import { describeTarget } from "lib/tracking"
import { Program } from "lib/types"

interface TargetButtonProps {
  program: Program
  onChange: (tracking: Pick<Program, "target">) => void
}

/** A program's target: how often it should be done. */
const TargetButton = ({ program, onChange }: TargetButtonProps) => {
  const { isOpen, onOpen, onClose } = useDisclosure()
  const { target, color } = program

  // What's typed, so the field can be cleared before typing a new number
  const [countText, setCountText] = useState(String(target?.count ?? ""))
  useEffect(() => {
    setCountText(String(target?.count ?? ""))
  }, [target?.count])

  const summary = target ? describeTarget(target) : "No target"

  return (
    <>
      <Button
        variant="outline"
        onClick={onOpen}
        leftIcon={
          <TargetIcon boxSize={4} color={color ? `${color}.300` : undefined} />
        }
        alignSelf="flex-start"
        aria-label="Edit target"
      >
        <Text color={target ? "whiteAlpha.900" : "gray.500"}>{summary}</Text>
      </Button>

      <Modal isOpen={isOpen} onClose={onClose} isCentered>
        <ModalOverlay />
        <ModalContent mx={4}>
          <ModalHeader>Target</ModalHeader>
          <ModalCloseButton />
          <ModalBody display="flex" flexDirection="column" gap={6}>
            <FormControl>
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
          </ModalBody>
          <ModalFooter>
            <Button onClick={onClose}>Done</Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </>
  )
}

export default TargetButton
