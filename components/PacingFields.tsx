import { useEffect, useState } from "react"
import {
  FormControl,
  FormErrorMessage,
  FormHelperText,
  FormLabel,
  Grid,
  HStack,
  Input,
  Switch,
  Text,
  VStack,
} from "@chakra-ui/react"

import { DurationInput } from "@/components/DurationInput"
import { PHASES, repSeconds } from "lib/pacing"
import { PacingSchema } from "lib/types"
import type { Pacing, Tempo } from "lib/types"

const format = (seconds: number) => (seconds === 0.5 ? "X" : `${seconds}`)

// Number keyboards on phones have no X, so - can be typed instead
const EXPLOSIVE = /^\s*[xX-]\s*$/

/** A phase length as typed: seconds, or X for explosive (half a second). */
const parse = (text: string) => {
  const value = text.trim()
  if (EXPLOSIVE.test(value)) return 0.5
  if (!/^\d+(\.\d+)?$/.test(value)) return null
  const seconds = parseFloat(value)
  return seconds <= 60 ? seconds : null
}

interface PacingFieldsProps {
  pacing?: Pacing
  /** Pause blocks count in here; timer blocks have their own lead time. */
  showLeadTime?: boolean
  isDisabled?: boolean
  onChange: (pacing: Pacing) => void
}

const PacingFields = ({
  pacing: saved,
  showLeadTime = false,
  isDisabled,
  onChange,
}: PacingFieldsProps) => {
  const pacing = saved ?? PacingSchema.parse({})
  // Typed text is kept locally so half-typed values aren't thrown away
  const [phases, setPhases] = useState(pacing.tempo.map(format))

  useEffect(() => {
    setPhases(current =>
      current.map(parse).every((s, i) => s === pacing.tempo[i])
        ? current
        : pacing.tempo.map(format),
    )
  }, [pacing.tempo])

  const parsed = phases.map(parse)
  const invalid = parsed.some(s => s === null)
  const empty = !invalid && repSeconds(parsed as Tempo) <= 0

  const onPhaseChange = (index: number, typed: string) => {
    // Always shown as X, as it's written in tempo notation
    const text = EXPLOSIVE.test(typed) ? "X" : typed
    const next = phases.map((p, i) => (i === index ? text : p))
    setPhases(next)
    const tempo = next.map(parse)
    if (tempo.every(s => s !== null))
      onChange({ ...pacing, tempo: tempo as Tempo })
  }

  return (
    <VStack align="stretch" spacing={4}>
      <FormControl
        as={HStack}
        justifyContent="space-between"
        isDisabled={isDisabled}
      >
        <FormLabel mb={0}>
          Pacing
          <Text as="span" color="gray.400" fontSize="xs" ml={2}>
            (optional)
          </Text>
        </FormLabel>
        <Switch
          aria-label="Pacing"
          isChecked={pacing.enabled}
          onChange={e => onChange({ ...pacing, enabled: e.target.checked })}
        />
      </FormControl>

      {pacing.enabled && (
        <>
          <FormControl isDisabled={isDisabled} isInvalid={invalid || empty}>
            <FormLabel>Tempo</FormLabel>
            <Grid templateColumns="repeat(4, 1fr)" gap={2}>
              {PHASES.map((phase, i) => (
                <VStack key={i} spacing={1}>
                  <Input
                    aria-label={`${phase.label} seconds`}
                    value={phases[i]}
                    onChange={e => onPhaseChange(i, e.target.value)}
                    isInvalid={parsed[i] === null}
                    inputMode="decimal"
                    variant="filled"
                    textAlign="center"
                  />
                  <Text fontSize="xs" color="gray.400">
                    {phase.label}
                  </Text>
                </VStack>
              ))}
            </Grid>
            {invalid ? (
              <FormErrorMessage>
                Use seconds (up to 60), or X (type -) for explosive
              </FormErrorMessage>
            ) : empty ? (
              <FormErrorMessage>A rep needs to take some time</FormErrorMessage>
            ) : (
              <FormHelperText>
                Seconds for each phase, or X for explosive (type -)
              </FormHelperText>
            )}
          </FormControl>

          {showLeadTime && (
            <FormControl isDisabled={isDisabled}>
              <FormLabel>Lead time</FormLabel>
              <DurationInput
                totalSeconds={pacing.leadSeconds}
                onChange={leadSeconds => onChange({ ...pacing, leadSeconds })}
              />
            </FormControl>
          )}
        </>
      )}
    </VStack>
  )
}

export default PacingFields
