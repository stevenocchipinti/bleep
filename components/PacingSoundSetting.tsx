import { useEffect, useRef, useState } from "react"
import {
  FormControl,
  FormHelperText,
  FormLabel,
  HStack,
  IconButton,
  Select,
} from "@chakra-ui/react"

import { PlayIcon, StopIcon } from "components/icons"
import { currentPacing, startPacing, stopPacing, PhaseKind } from "lib/pacing"
import { unlockAudio } from "lib/audio"
import type { PacingSound, Tempo } from "lib/types"

// Long enough phases to hear how each one sounds
const PREVIEW_TEMPO: Tempo = [2, 1, 2, 1]

const ARROWS: Record<PhaseKind, string> = { lower: "↓", lift: "↑", pause: "–" }

interface PacingSoundSettingProps {
  sound: PacingSound
  onChange: (sound: PacingSound) => void
}

/** Picks the pacing sound, with a preview that plays until it's stopped. */
const PacingSoundSetting = ({ sound, onChange }: PacingSoundSettingProps) => {
  const [playing, setPlaying] = useState(false)
  const [caption, setCaption] = useState<string | null>(null)
  const playingRef = useRef(false)

  const play = (withSound: PacingSound) => {
    unlockAudio()
    startPacing({ tempo: PREVIEW_TEMPO, reps: null, sound: withSound })
    playingRef.current = true
    setPlaying(true)
  }

  const stop = () => {
    stopPacing()
    playingRef.current = false
    setPlaying(false)
    setCaption(null)
  }

  // Show the phase being played, and notice if something else stops it
  useEffect(() => {
    if (!playing) return
    const interval = setInterval(() => {
      const position = currentPacing()
      if (!position) {
        playingRef.current = false
        setPlaying(false)
        setCaption(null)
        return
      }
      setCaption(
        position.ready
          ? "Starting…"
          : `${ARROWS[position.kind]} ${position.label} · ${position.secondsLeft}`,
      )
    }, 100)
    return () => clearInterval(interval)
  }, [playing])

  // Don't leave it playing once the settings are closed
  useEffect(
    () => () => {
      if (playingRef.current) stopPacing()
    },
    [],
  )

  return (
    <FormControl>
      <FormLabel htmlFor="pacing-sound">Pacing sound</FormLabel>
      <HStack>
        <Select
          id="pacing-sound"
          value={sound}
          onChange={e => {
            const next = e.target.value as PacingSound
            onChange(next)
            if (playing) play(next)
          }}
        >
          <option value="glide">Gliding tone</option>
          <option value="whoosh">Breath whoosh</option>
          <option value="voice">Spoken count</option>
        </Select>
        <IconButton
          aria-label={playing ? "Stop preview" : "Play preview"}
          icon={playing ? <StopIcon maxH={5} /> : <PlayIcon maxH={5} />}
          colorScheme={playing ? "teal" : undefined}
          onClick={() => (playing ? stop() : play(sound))}
        />
      </HStack>
      <FormHelperText
        fontWeight={caption ? "bold" : undefined}
        color={caption ? "teal.200" : undefined}
      >
        {caption ?? "Paced blocks use this to keep time with each rep"}
      </FormHelperText>
    </FormControl>
  )
}

export default PacingSoundSetting
