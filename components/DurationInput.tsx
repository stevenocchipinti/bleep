import React, { useEffect, useRef, useState } from "react"
import {
  Flex,
  Text,
  NumberInput,
  NumberInputField,
  Grid,
  Box,
} from "@chakra-ui/react"

// The fields show local state rather than `totalSeconds`, so typing is never
// held up (or dropped) by the parent's round trip through the state machine.
// `totalSeconds` is only synced in while the fields aren't focused, and on
// blur any difference is sent again so the parent ends up with what was typed.

export interface DurationInputProps {
  totalSeconds: number
  onChange?: (totalSeconds: number) => void
}
export const DurationInput = ({
  totalSeconds,
  onChange,
}: DurationInputProps) => {
  const secondsFrom = (totalSeconds: number) => totalSeconds % 60 || 0
  const minutesFrom = (totalSeconds: number) =>
    Math.floor(totalSeconds / 60) || 0

  const [minutes, setMinutes] = useState(`${minutesFrom(totalSeconds)}`)
  const [seconds, setSeconds] = useState(`${secondsFrom(totalSeconds)}`)
  const isFocused = useRef(false)

  const totalFrom = (m: string, s: string) => {
    const mins = parseInt(m) || 0
    const secs = parseInt(s) || 0
    return mins >= 0 && secs >= 0 && secs <= 59 ? mins * 60 + secs : null
  }

  // Follow changes made elsewhere, but never while typing
  useEffect(() => {
    if (isFocused.current) return
    if (totalFrom(minutes, seconds) === totalSeconds) return
    setMinutes(`${minutesFrom(totalSeconds)}`)
    setSeconds(`${secondsFrom(totalSeconds)}`)
    // Only when the value from outside changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalSeconds])

  const update = (m: string, s: string) => {
    setMinutes(m)
    setSeconds(s)
    const total = totalFrom(m, s)
    if (total !== null) onChange?.(total)
  }

  const onBlur = (e: React.FocusEvent) => {
    // Still within the other field
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
    isFocused.current = false
    const total = totalFrom(minutes, seconds)
    if (total !== null && total !== totalSeconds) onChange?.(total)
  }

  return (
    <Grid
      templateColumns="1fr 1fr"
      alignItems="center"
      bg="whiteAlpha.50"
      border="2px solid"
      borderColor="transparent"
      borderRadius="md"
      transition="var(--chakra-transition-duration-normal)"
      onFocus={() => (isFocused.current = true)}
      onBlur={onBlur}
      _focusWithin={{
        bg: "transparent",
        border: "2px solid",
        borderColor: "blue.300",
      }}
    >
      <NumberInput
        as="label"
        display="flex"
        alignItems="center"
        justifyContent="space-around"
        gap={1}
        min={0}
        placeholder="Minutes"
        variant="unstyled"
        onChange={valueString => update(valueString, seconds)}
        value={minutes}
      >
        <NumberInputField
          height="40px"
          px={0}
          textAlign="right"
          bg="transparent"
          flex={1}
        />
        <Box aria-label="minutes" color="gray.400" flex={1} minWidth="1rem">
          m
        </Box>
      </NumberInput>
      <NumberInput
        as="label"
        display="flex"
        alignItems="center"
        justifyContent="space-around"
        gap={1}
        max={59}
        min={0}
        placeholder="Seconds"
        variant="unstyled"
        onChange={valueString => update(minutes, valueString)}
        value={seconds}
      >
        <NumberInputField
          height="40px"
          px={0}
          textAlign="right"
          bg="transparent"
          flex={1}
        />
        <Box aria-label="seconds" color="gray.400" flex={1} minWidth="1rem">
          s
        </Box>
      </NumberInput>
    </Grid>
  )
}
