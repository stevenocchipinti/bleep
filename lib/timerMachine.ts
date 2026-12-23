import { createMachine, assign, raise } from "xstate"
import { assign as immerAssign } from "@xstate/immer"
import localforage from "localforage"

import defaultData from "./defaultData"
import {
  AllProgramsSchema,
  BlockSchema,
  ProgramSchema,
  SettingsSchema,
  CompletionSchema,
  isTimedPause,
} from "./types"
import type {
  Block,
  Program,
  PauseBlock,
  TimerBlock,
  Settings,
  PacingSound,
  Completion,
  AllCompletions,
} from "./types"
import { playTone, speak as speakFn } from "./audio"
import { spokenDuration } from "./duration"
import { completionsToday, dailyGoal } from "./tracking"
import {
  pacedSeconds,
  setPacingMuted,
  startPacing,
  stopPacing,
  tempoOf,
} from "./pacing"
import {
  backUp,
  lostSome,
  readCompletions,
  readPrograms,
  readSettings,
} from "./savedData"

declare global {
  interface Window {
    SpeechRecognition: any
    webkitSpeechRecognition: any
  }
}

// Program events
type AllProgramsLoadedEvent = { type: "PROGRAMS_LOADED"; data: Program[] }
type SelectProgramEvent = { type: "SELECT_PROGRAM"; id: string }
type DeselectProgramEvent = { type: "DESELECT_PROGRAM" }
type NewProgramEvent = { type: "NEW_PROGRAM" }
/** Adds already-validated programs to the end of the list. */
type ImportProgramsEvent = { type: "IMPORT_PROGRAMS"; programs: Program[] }
type MoveProgramEvent = {
  type: "MOVE_PROGRAM"
  fromIndex: number
  toIndex: number
}
type RenameProgramEvent = {
  type: "RENAME_PROGRAM"
  name: string
}
type UpdateProgramDescriptionEvent = {
  type: "UPDATE_PROGRAM_DESCRIPTION"
  description: string
}
type UpdateProgramUrlEvent = {
  type: "UPDATE_PROGRAM_URL"
  /** An empty string removes the link. */
  url: string
}
type UpdateProgramCategoryEvent = {
  type: "UPDATE_PROGRAM_CATEGORY"
  category: string
}
/** Sets the given tracking fields; undefined clears one. */
type UpdateProgramTrackingEvent = {
  type: "UPDATE_PROGRAM_TRACKING"
  tracking: Partial<Pick<Program, "target" | "color" | "trackCategory">>
}
type DuplicateProgramEvent = { type: "DUPLICATE_PROGRAM" }
type DeleteProgramEvent = { type: "DELETE_PROGRAM" }

// Block events
type AddBlockEvent = { type: "ADD_BLOCK" }
type MoveBlockEvent = {
  type: "MOVE_BLOCK"
  fromIndex: number
  toIndex: number
}
type UpdateBlockEvent = {
  type: "UPDATE_BLOCK"
  index: number
  block: Block
}
type DeleteBlockEvent = { type: "DELETE_BLOCK"; index: number }
type DuplicateBlockEvent = { type: "DUPLICATE_BLOCK"; index: number }
type UpdateBlockNotesEvent = {
  type: "UPDATE_BLOCK_NOTES"
  index: number
  notes: string
}

// Timer events
type StartEvent = { type: "START" }
type ResetEvent = { type: "RESET" }
type PauesEvent = { type: "PAUSE" }
type TickEvent = { type: "TICK" }
type LeadTickEvent = { type: "LEAD_TICK" }
type FinishLeadIn = { type: "FINISH_LEAD_IN" }
type ContinueEvent = { type: "CONTINUE" }
type NextEvent = { type: "NEXT" }
type PreviousEvent = { type: "PREVIOUS" }

// Settings events
type AllSettingsLoadedEvent = { type: "SETTINGS_LOADED"; data: Settings }
type SetVoiceEvent = { type: "SET_VOICE"; voiceURI: string }
type SetSoundEnabledEvent = { type: "SET_SOUND_ENABLED"; enabled: boolean }
type SetPacingSoundEvent = { type: "SET_PACING_SOUND"; sound: PacingSound }
type SetBreathingHapticsEnabledEvent = {
  type: "SET_BREATHING_HAPTICS_ENABLED"
  enabled: boolean
}
type SetVoiceRecognitionEnabledEvent = {
  type: "SET_VOICE_RECOGNITION_ENABLED"
  enabled: boolean
}
type SetAllProgramsEvent = { type: "SET_ALL_PROGRAMS"; allPrograms: Program[] }
type ResetAllProgramsEvent = { type: "RESET_ALL_PROGRAMS" }

// Voice recognition
type StartListeningEvent = { type: "START_LISTENING" }
type StopListeningEvent = { type: "STOP_LISTENING" }
type DenyListeningEvent = { type: "DENY_LISTENING" }
type AllowListeningEvent = { type: "ALLOW_LISTENING" }

// Completions
type AllCompletionsLoadedEvent = {
  type: "COMPLETIONS_LOADED"
  data: AllCompletions
}
type AddCompletionEvent = {
  type: "ADD_COMPLETION"
  completion: Completion
}
type UpdateCompletionEvent = {
  type: "UPDATE_COMPLETION"
  completionId: string
  completedAt: string
  // Optional so existing callers that only change the time keep working
  programId?: string
  programName?: string
  /** A number sets the duration, null clears it, undefined leaves it alone. */
  durationSeconds?: number | null
}
type DeleteCompletionEvent = { type: "DELETE_COMPLETION"; completionId: string }
type SetAllCompletionsEvent = {
  type: "SET_ALL_COMPLETIONS"
  completions: AllCompletions
}
type SaveCompletionsEvent = { type: "SAVE_COMPLETIONS" }
type ToggleProgramCompletionEvent = {
  type: "TOGGLE_PROGRAM_COMPLETION"
  programId: string
}

type Events =
  // Program events
  | AllProgramsLoadedEvent
  | SelectProgramEvent
  | DeselectProgramEvent
  | NewProgramEvent
  | ImportProgramsEvent
  | MoveProgramEvent
  | RenameProgramEvent
  | UpdateProgramDescriptionEvent
  | UpdateProgramUrlEvent
  | UpdateProgramCategoryEvent
  | UpdateProgramTrackingEvent
  | DuplicateProgramEvent
  | DeleteProgramEvent
  // Block events
  | AddBlockEvent
  | MoveBlockEvent
  | UpdateBlockEvent
  | DeleteBlockEvent
  | DuplicateBlockEvent
  | UpdateBlockNotesEvent
  // Timer events
  | StartEvent
  | ResetEvent
  | PauesEvent
  | TickEvent
  | LeadTickEvent
  | FinishLeadIn
  | ContinueEvent
  | NextEvent
  | PreviousEvent
  // Settings events
  | AllSettingsLoadedEvent
  | SetAllProgramsEvent
  | ResetAllProgramsEvent
  | SetVoiceEvent
  | SetSoundEnabledEvent
  | SetPacingSoundEvent
  | SetBreathingHapticsEnabledEvent
  | SetVoiceRecognitionEnabledEvent
  // Voice recognition
  | StartListeningEvent
  | StopListeningEvent
  | DenyListeningEvent
  | AllowListeningEvent
  // Completions
  | AllCompletionsLoadedEvent
  | AddCompletionEvent
  | UpdateCompletionEvent
  | DeleteCompletionEvent
  | SetAllCompletionsEvent
  | SaveCompletionsEvent
  | ToggleProgramCompletionEvent

type Context = {
  allPrograms: Program[]
  completions: Completion[]
  settings: Settings
  selectedProgramId: string | null
  currentBlockIndex: number
  secondsRemaining: number
  leadSecondsRemaining: number
  currentSide: "left" | "right" | null
}

// Helpers

export const speakerFrom =
  ({ settings }: Context) =>
  (text: string) =>
    settings.soundEnabled
      ? speakFn(text, settings.voiceURI || undefined)
      : Promise.resolve()

/** Lead times longer than this only count the last few seconds aloud. */
const LONG_LEAD_SECONDS = 5
const SPOKEN_LEAD_SECONDS = 3

export interface CurrentProgram {
  program: Program | null
  /** Every block, as edited. */
  blocks: Block[]
  /** The blocks a run goes through, which `currentBlockIndex` counts. */
  activeBlocks: Block[]
  currentBlockIndex: number
  currentBlock: Block
  secondsRemaining: number
  leadSecondsRemaining: number
}
/**
 * How long a block runs and counts in for. Paced reps blocks run for as long
 * as their reps take; paced pause blocks wait for Continue.
 */
export const blockTimes = (block?: Block) => {
  if (block?.type === "timer")
    return { seconds: block.seconds, leadSeconds: block.leadSeconds }
  if (isTimedPause(block)) return { seconds: block.seconds, leadSeconds: 0 }
  const tempo = tempoOf(block)
  if ((block?.type === "pause" || block?.type === "reps") && tempo)
    return {
      seconds: block.type === "reps" ? pacedSeconds(tempo, block.reps) : 0,
      leadSeconds: block.pacing?.leadSeconds ?? 0,
    }
  return { seconds: 0, leadSeconds: 0 }
}

/** Whether a block's lead time is long enough to wait through quietly. */
export const hasLongLead = (block?: Block) =>
  blockTimes(block).leadSeconds > LONG_LEAD_SECONDS

/** Whether a block counts down a set time, then moves on. */
export const isTimed = (
  block?: Block | null,
): block is TimerBlock | (PauseBlock & { seconds: number }) =>
  block?.type === "timer" || isTimedPause(block)

/** The exercise a timed pause leads up to, looking past any messages. */
export const exerciseAfterPause = ({
  activeBlocks,
  currentBlockIndex,
}: Pick<CurrentProgram, "activeBlocks" | "currentBlockIndex">) =>
  isTimedPause(activeBlocks[currentBlockIndex])
    ? activeBlocks
        .slice(currentBlockIndex + 1)
        .find(block => block.type !== "message" && !isTimedPause(block))
    : undefined

/** A block as it's read aloud, e.g. "Squats for 15 reps". */
const spokenBlock = (block: Block, side?: "left" | "right" | null) => {
  const name = block.pronunciation ?? block.name
  if (block.type === "timer")
    return `${name} for ${spokenDuration(block.seconds)}`
  if (block.type !== "reps") return name
  if (!isEachSide(block)) return `${name} for ${block.reps} reps`
  return `${name} for ${block.reps} reps on ${side ? `the ${side}` : "each"} side`
}

/** Whether a block is done on the left, then the right. */
export const isEachSide = (block?: Block) =>
  block?.type === "reps" && block.sequence === "each side"

/** The side to start a block on, if it's done on each side. */
const startingSide = (block?: Block) =>
  isEachSide(block) ? ("left" as const) : null

export const currentProgramFrom = (context: Context): CurrentProgram => {
  const {
    allPrograms,
    selectedProgramId,
    currentBlockIndex,
    secondsRemaining,
    leadSecondsRemaining,
  } = context
  const program = allPrograms.find(p => p.id === selectedProgramId) || null
  const blocks = program ? program.blocks : []
  // Switched off blocks are left out of a run
  const activeBlocks = blocks.filter(b => !b.disabled)
  const currentBlock = activeBlocks[currentBlockIndex]
  return {
    program,
    blocks,
    activeBlocks,
    currentBlockIndex,
    currentBlock,
    secondsRemaining,
    leadSecondsRemaining,
  }
}

/**
 * TEMPORARY MIGRATION — added 2026-02-22
 *
 * Renames old completion fields to new names introduced in the habit→program
 * refactor. Safe to remove once this has been in the wild for a while and
 * users are unlikely to still have the old data format in LocalForage.
 *
 * Old shape: { trackableId, trackableName, trackableType, ... }
 * New shape: { programId, programName, ... }
 */
function migrateCompletions(data: unknown[]): unknown[] {
  return data.map(c => {
    if (c && typeof c === "object" && "trackableId" in c) {
      const { trackableId, trackableName, trackableType, ...rest } = c as any
      return { ...rest, programId: trackableId, programName: trackableName }
    }
    return c
  })
}

const timerMachine = createMachine(
  {
    /** @xstate-layout N4IgpgJg5mDOIC5QEMAOqB0AXAlgWzACcMAbAe2QhwDsoBiCM6sDGgNzIGsW1NcDi5SjSgJ2ZAMbJcTANoAGALoLFiUKjKwcM6mpAAPRAHYATBiNGALAE4TANgCM86wFYAHC5NGANCACeiF6WGNYOYSbWliY2DnYeAL7xvrzY+ESkFFS0dESEZMSoJNIAZvl4GCn86UJZouJSOioqehpaOnqGCADMThjylnbWXS5dll1uJvJuvgEIDi7yIdbLy-1GtiZeicnoqQIZlJB0ALIA8gBqAKIA+gAKAEqnAOL3AILHzUggrdo4TB2BLqRPqWKy2OIOIxueYzQKWFwhaFQzxuNx2KxGOzbECVNKCTJHADKlwAMpcAMIAFTujxe70+6k0v3+X06YTsCKcXW5HgmnhcdlhCBMkIw8OsmNMdkGlnmbmxuP2NSOADlLgB1GnPN4fJQtJntVmBJyLSJGJxudZDKxC6II6xIjwmVHoyzypI43ZVfGHCAYVB5KCEZB4AAEsDAJDAEiwRwAIpdiWSqVq6brVF8fobQJ0ulCQptZUMous4pYhTYjBhNi53A4vF1pZEugqvXiDhBIP7A8GwxGozGu7AsGR0ETKa97pSGd8DX9dEa5s5FrEOU4HG4BvILEKwpa+iYXPN4dFBhZW3x28q-QGyEGQ+HI9HY37h6PUEcHpdzgBJU4AVUJGcs3nAFukbDB3DsN1zQ3S0bX8RBoQcDAJmGExRjscZnGsC89mqAkbx7B9+2fIcRzHCA6DVAANac9UzOcWRzRBBjcatoOhVEwlrQVEIQZDUIwzxMPGBw8O9Dsu1ve8+yfQdXwoj8-R-CAozoV44zja4ACESVOckAGlgKYhcWO6FxrD6M95C6CJD0bPjZnrcYxWiaERJFTwJKvQjuzvXtHwHF8MDfSiMFU9SEzJSkbj0gzjIYxk2lAxdMPMOJrCmaIsphfiHDGLoMEbeR6wcHogXkLCfKVPyZMC0iFNCpSu0isATguOL9KMkyUuYgxEHQjKwgcFZ0XrIwXF3bkERcLdJrcCV5AWIwaoI31-NkoKyMU99WrU9r7kuFV3huB5tXpJLZz6syBvAxYxjiSbnA5FwjCq3cRis2tljmyxloWZY1p9TsiICkj5JCsLlIig66H-W441eWLUx1a4E0Jcl7h-W5KT-FVeuZW7Oi8dj2QFVw7MmSEfHy6x0WKgUpmlAY4hMYGpLBrbGqhlqVLhuMEZJH9yWRs7aR1QnszuuzFkbewRPehZSt3SaioK0IN36Eajw569NoayHyL2-motJS4UfOtMpdS8zuSK2x61cCw7MtDxdw8Ky7HsCI2bszE9bq4i5OC43wra+HEbF3TusSjNkqJsDRgROzhglf6ok8fpd2guxzC8JwBktUFt0Djb6oh0PdvC2BkDYEQGCYFhxG4Co21q8vg+2proaHOuRDEagOAaecmiukD+s6TxglrdweVcNw8xMXcnZCUbUSqkVuW9svQYNyudowQgAFdqGoBvbleQDLhtyfEHmSaxTBcYFmGTcnPvqFgihb2xnsJwRS72kl3HmXYT5nwbkdYk9F47XUToueY3IMCjVcG6YYphZ67lBHnJsbpFqYgKo2IBXNDZVyPqfc+2Qvy-gAkBcepkwKjXKsglEUw0RYU2B-ASoonC2DdBCHoWIPSKnWnvCuIdD7gMofQWiMD9Q3TApsIY1YNxAgWF4Kq1ghRImQc4dyAjYjEP3hIpqUiG632JvfFaII7JDHmNBTEU18p5iKkCZ0XR+juAwatYR7dRHAPBiYkKZjaAYAkGQU+uBaChkYAAd2oHQPGPV6EKMXBEHoblPCHlzu9aY+V1hmDcGsaEGEBiWXZr4y8HcxEgKNn6EJUAwkROoFEqAMSyDxLoBYpOvDkEAKGA6RsAxyz5XkBhfOzoqqvSGLWIx4ju7BIoSIDArwz7NIkCIUMAAjcgEhOCN2YKwIeXAeB+JBgE7mdTyEQNCas6g6zNk7MkJwQew9pCjyUN0tJOUJmvyiJrZau4RTsSlKVDkPIBQVJ2FU-xJCD6mKWbctZp8NnRKeXsg5zdjmtxEecuFQSwGIsaXch5aLdkvPqO8uQnyHCwInpY4UCsxSQg8rKKEYRabOTsihRwIwPBxCKVMFwczalkIaSs5F1BUVtPRfsxghyW6nJhXi4xCzCU3OJZK6V2zyWvMkFS6gTQTB0oYd8gUqEehoiKfbIZWCMlAjCJEJw0osItkqfhFV8zQH1KJRK+5KLHnksxUcjgOKzmc1Vd6650i-WkplbqyljRPldBNak8ynC84EIFEeWW3JPpRD6NvCmTr6xCOhR6iNXqrnipJQG6J4TIlxISUkuO8j4HpsiFZLK71oL-XNMMLoWCFiIi+v0TcllTAisCWqn1GrY11raQ2lpTaukpPbXdewrhIIeIwotdwtZl75XcFZK0Hj7HyGysK91kl9ZVrFb614sTkC-HrUwKJx92rklOCqPGKp-w3zXdLEmy12LlIiK4SYm4hgr1clBIEDq5RhCnZc+9c7a1Ss2QQWAtcYDBsVW3ZVlbRWSIfVqzDcAcNgD1SPalyhAO2zupCdwqFYjsqcOaGwXCAFmAlKTaIe42HIdISRtDyLtXDmQIQVpoYaB4exUqitt7iMItE-68TWBJPSZoNRg1Y9U3rpJoMHjy13EFQWtNesxVNz1gchhMZuFr2+U7tOqNqBkDHwjFRKBFsvnmSdurESkJlhOAFCM5ym4qwTHKs2CEYyy2ekI0plzVy3MefHJOORjE02MZGGYCdDopiWDdG6Jx4XQRCWi49aEYz3TlpvUHZLZDUueeopcOivnGOjGCIMSEjhIg1bCLaWyKENZhBKsMuIQn4UhWa5+I6NDAIdbZD0YIRTFp2GWu9PcXG+EYGlCiKIspRjOim2Ge5WAZ2rv00BqxRURKlX6F4KwbpD2zA2yhbNIGXGZx8XV9s9zQziNgHJ0NCnJIA6BzppNdHrsMdzL0fogwB1jAmFMXcDpIIXuBSMbK9g8IRiwK02AHYG7yqxaDgjoUwCE5EMTmoA9E0fJh22m7CB-pFVRFlKLzoIi2TC4gAAtGxSCBdkS-1rJYfH1Oick+yLkfI-oihYFKIQcoKQCcy-p7QKHTOlusSPIiNW5VZTOnhEKAXXFIKjSsOiV6sQr3lo17TzmdBoHXHOKcEWAHYd3wQEMRYEw4h2UcO9TEr3BfYItbypEjhGwOcd9L5315XcW2uISACKptLHVeHpS4cY9dzC5E-Ra8GPEeAFObyPi9o+9fKoMeL6vE+0Dp4ROg3nqSvBJCSVG7w6E+4ZZiDivIcKQn6KMSv5q8xKw8FTSd7qnfN5d27zv3erY6j7yzuHn87LmBQTZjbVhbKV4sFb7kzoHSuG9pNKXNPF-J7dx7r31wjpfqeCqH8eNv3XGz7n-P9HfflQQQbbLRdblRY55KzAC5V6NjlTOg-yjBuoJ635QDE61z1zRIL4oEg4nKU6YGoH9wYFN4oE660YF77rmBMxHhoiNjrCcqC4bgoSYhAhG7bilRjA34y4A54HYFhqYB4EYBcFEGwAkGGqfL-4MrexkwTCLyTC1imBeDm4WAPRHYeBjKH6OAcHO6EBwBEGA7BzA5k4ho4GN7IHE7aGYF6GBLCGM6kHiFgSLTmAuL2Co6kzlTm6yGoQ4TOBhDbiuBAzz5CGhQEFtJA48EKb8FoGbKQ42GiHM5ZYGb3zex5yeCjReD2RRDojm4MFij+70wDqwGbh4QcA4ASBgChjaHhJQDnw6ACFkAXYkA4DDhgDSKu4ThTjXDCyEixTv4qhPAF6Hioh7amDrxwbch0EIAC7HosZQhVRvRrh47urFGlHlHRh3jVHzi1H1GNGxgtFdEZYdE-hdHHQ-i9GyC0qb6+6Hi2B9Jpw-Tl6Ar8RQGODVh2QUwcgOijQN67BLFlEVFrFEykDbHNENxdGnC3AHFHE9F9F2FpQAwhBYS+H0ykylaC7jCuIciuoo5FahBFFkAlG-GrFVEAm3h4CoCtJ0AJgqgACaEJ3RJx0J-eiiEQVYzqT0h4kwHiKJEx5oCINgoQcQ3slk-08eCWGAPxKxlR6xTA-kpJ5JK+pwmonRdJpxMJ6aEQKEF6R4wKbKFejxxW1Y3htYqIxcCx5a4pfxRJNRkRhBphYRlO5phJUp1AQR6BbSeBIhemFxDKh4UwqEkozoZUI05ussxUcolo-u8Ib0iQHo9ynY8AXwvAXpYEAuh4yCVgXgdiaIYKH0jxywd2nxWOowRSh4wMSZ3yQkb0kwAigykQQonge2dmUQmwHkdkkujm1SIgZZ5k70FZpgVU0IQIm4WCK4SimUV+SJUKop9WvoXZd0EwB470HiWENgOUg6-Ewp+cIwYwhCcB8wp2M6s5y2iwahtkVUowfC0G-EpgwQqczoIw3IJYv2U5TmNSjWh8vcEAh5n87EJ5S555q5QokQwQRYBCUQ1q9Y+5UaH5sMUYX5jKecv5Z5K5Nga5zkzqyCbERgeYEoX0bZf21SFywmPcfMLpnZ8RrOTByC1mrgY6HiO4+Uhca8DoVopSloiBz5BF+KM60aZFCcrOsQyw1ktiwx729ggFwwT8d5AoFg9uIpuKRGb5KmMaS60mTacFGiVYmIAwGioIPQupzkbMa8jY6iXEgekF1apG-qGGZKzy6l9sLGSR22lBu4NWqElo7kVUBUso5lqGMa6G2qKlal5FW+wotukEvKWOhUqiw5Zgd5Ml9spUmwPlImflT6L6i6b6NAH66lYyZg-0doFggei04ecw7ie2x4shFgHxyVSlyy-l5G2GyAMAcFkI5WZ5zJIoolXGsoiw6w4QgifOBUNViyqmES6mmmmyNA6l6IVk4weRfhi0oI4xHK30mw7IpUQIeRw10k7mnmLVJuzKy0o+fI0IHs5WUWQIR2eYus7ZsKqq52B5wVAB9ZkyUIoeAloQ4xWcBpIoqCC8tWHF6QEO+hcFRpfQ24UorqiCJVBUI5vs62GZ3sk5JhRO6l7Ea170UQ24lkZUXCAuWUCFnxWFys8w9Mmhd+mQvFcCrOlUxUWFW4GRvGeNOinOmsPI-GeFop-B14cFRWPGEuk0lY9Mo05uc81YCsjYYxzgN1SBMu1pbpQhcFHGbkxV6wIBIwXJUBIo1Y-0PhaCHI-Q5NKBtRj4phcFloecLk6I28tgxl5uLNi0bN4wHNRtZhOhyBlhsk8ZfFIVg+GNj22NoQmwwZAwIQnlUIe611ANKNzu8tntvY3t1NIVkImwFq70Eooei8R+jxycoZx6i0awW2T5KQDpkp669KTJEEb08w7gkGZo9t5q6w-CEQi0RSRWuJ+JEp-xNRD1DRTR0i6lWF6sRWaIvWA5Iwihgw1YZoRSch6p0d3xeJyxFpTpgJ-dVNFdaS8hUe9gK225DgIdGps9RW6IgeW8Hdy9jpxJeQspG9pq6arxYoRZ3KG2kyeNUxjoIBE0b8F9BJZdVpwRptqNT13ppukEPJtdUw9dOd8IedrdWUS1pU0Z8QQAA */
    id: "app",

    schema: {
      context: {} as Context,
      events: {} as Events,
    },

    context: {
      allPrograms: [],
      completions: [],
      // Settings
      settings: {
        voiceURI: null,
        soundEnabled: true,
        voiceRecognitionEnabled: null,
        breathingHapticsEnabled: true,
        pacingSound: "glide",
      },
      // Timer
      selectedProgramId: null,
      currentBlockIndex: 0,
      secondsRemaining: 0,
      leadSecondsRemaining: 0,
      currentSide: null,
    },

    states: {
      timer: {
        states: {
          loading: {
            invoke: {
              src: "loadData",

              onDone: {
                target: "loaded",
                actions: "assignAllPrograms",
              },

              onError: "no programs",
            },
          },

          loaded: {
            states: {
              "program selected": {
                states: {
                  stopped: {
                    on: {
                      START: {
                        target: "running",
                        cond: "isValid",
                      },

                      // On the second side of an each side block, go back to the first
                      PREVIOUS: [
                        {
                          target: "stopped",
                          cond: "onSecondSide",
                          actions: "switchToFirstSide",
                          internal: true,
                        },
                        {
                          cond: "previousBlockAvailable",
                          target: "stopped",
                          internal: true,
                          actions: "previousBlock",
                        },
                      ],

                      // On the first side of an each side block, skip to the other side
                      NEXT: [
                        {
                          target: "stopped",
                          cond: "shouldSwitchSides",
                          actions: "switchSides",
                          internal: true,
                        },
                        {
                          cond: "nextBlockAvailable",
                          target: "stopped",
                          internal: true,
                          actions: "nextBlock",
                        },
                      ],
                    },

                    entry: ["resetTimer", "stopTalking"],

                    states: {
                      Idle: {
                        on: {
                          ADD_BLOCK: {
                            target: "saving",
                            actions: ["addBlock"],
                          },

                          DELETE_BLOCK: {
                            target: "saving",
                            actions: ["deleteBlock"],
                          },

                          DUPLICATE_BLOCK: {
                            target: "saving",
                            actions: ["duplicateBlock"],
                          },

                          MOVE_BLOCK: {
                            target: "saving",
                            actions: ["moveBlock"],
                          },

                          RENAME_PROGRAM: {
                            target: "saving",
                            actions: ["renameProgram"],
                          },

                          UPDATE_PROGRAM_DESCRIPTION: {
                            target: "saving",
                            actions: ["updateProgramDescription"],
                          },

                          UPDATE_PROGRAM_URL: {
                            target: "saving",
                            actions: ["updateProgramUrl"],
                          },

                          UPDATE_PROGRAM_CATEGORY: {
                            target: "saving",
                            actions: ["updateProgramCategory"],
                          },

                          UPDATE_PROGRAM_TRACKING: {
                            target: "saving",
                            actions: ["updateProgramTracking"],
                          },

                          DUPLICATE_PROGRAM: {
                            target: "saving",
                            actions: ["duplicateProgram"],
                          },

                          DELETE_PROGRAM: {
                            target: "saving",
                            actions: [
                              "deleteProgram",
                              "deleteCompletionsForProgram",
                            ],
                          },

                          UPDATE_BLOCK: {
                            target: "saving",
                            actions: "updateBlock",
                          },

                          UPDATE_BLOCK_NOTES: {
                            target: "saving",
                            actions: "updateBlockNotes",
                          },
                        },

                        description: `Stopped, but valid and ready to start.`,
                      },

                      saving: {
                        // Every edit comes through here
                        entry: "syncTimer",
                        invoke: {
                          src: "saveAllPrograms",
                          onDone: "Idle",
                        },
                      },
                    },

                    initial: "Idle",
                  },

                  running: {
                    on: {
                      PAUSE: {
                        target: "paused",
                      },

                      RESET: {
                        target: "stopped",
                      },

                      // On the second side of an each side block, go back to the first
                      PREVIOUS: [
                        {
                          target: "running",
                          cond: "onSecondSide",
                          actions: "switchToFirstSide",
                          internal: true,
                        },
                        {
                          target: "running",
                          cond: "previousBlockAvailable",
                          actions: "previousBlock",
                          internal: true,
                        },
                      ],

                      // On the first side of an each side block, skip to the other side
                      NEXT: [
                        {
                          target: "running",
                          cond: "shouldSwitchSides",
                          actions: "switchSides",
                          internal: true,
                        },
                        {
                          target: "running",
                          cond: "nextBlockAvailable",
                          actions: "nextBlock",
                          internal: true,
                        },
                      ],
                    },

                    states: {
                      "counting down": {
                        invoke: {
                          src: "startTimer",
                        },

                        on: {
                          TICK: [
                            {
                              target: "counting down",
                              internal: true,
                              actions: ["decrementTimer", "beep"],
                            },
                          ],
                        },

                        always: {
                          target: "Announcing block",
                          cond: "blockFinished",
                          actions: "nextBlock",
                        },

                        entry: "startPacing",
                        exit: ["stopTalking", "stopPacing"],
                      },

                      "Pacing reps": {
                        invoke: {
                          src: "startTimer",
                        },

                        on: {
                          TICK: {
                            target: "Pacing reps",
                            internal: true,
                            actions: "decrementTimer",
                          },
                          CONTINUE: [
                            {
                              target: "Announcing block",
                              cond: "shouldSwitchSides",
                              actions: "switchSides",
                            },
                            {
                              target: "Announcing block",
                              actions: ["resetRepCounter", "nextBlock"],
                            },
                          ],
                        },

                        always: [
                          {
                            target: "Announcing block",
                            cond: "pacedRepsFinishedOnFirstSide",
                            actions: "switchSides",
                          },
                          {
                            target: "Announcing block",
                            cond: "pacedRepsFinished",
                            actions: ["resetRepCounter", "nextBlock"],
                          },
                        ],

                        entry: ["startPacing", "startListening"],
                        exit: ["stopPacing", "stopListening"],
                      },

                      "Announcing block": {
                        invoke: {
                          src: "announceBlock",

                          onDone: [
                            {
                              target: "Annoucing starting in",
                              cond: "isTimerBlockWithLeadIn",
                            },
                            {
                              target: "Annoucing starting in",
                              cond: "isPacedWithLeadIn",
                            },
                            {
                              target: "Pacing reps",
                              cond: "isPacedReps",
                            },
                            {
                              target: "Awaiting continue",
                              cond: "awaitsContinue",
                            },
                            {
                              target: "Announcing message",
                              cond: "isMessageBlock",
                            },
                            {
                              target: "counting down",
                              cond: "isTimedBlock",
                            },
                          ],
                        },

                        exit: "stopTalking",
                      },

                      "Announcing countdown": {
                        invoke: [
                          {
                            src: "startTimer",
                          },
                        ],

                        exit: "stopTalking",

                        on: {
                          TICK: {
                            target: "Announcing countdown",
                            internal: true,
                            actions: [
                              "decrementLeadTimer",
                              "announceCountdown",
                            ],
                          },
                        },

                        entry: "announceCountdown",

                        always: [
                          {
                            target: "counting down",
                            cond: "timerLeadCountdownFinished",
                          },
                          {
                            target: "Pacing reps",
                            cond: "pacedRepsLeadCountdownFinished",
                          },
                          {
                            target: "Awaiting continue",
                            cond: "leadCountdownFinished",
                          },
                        ],
                      },

                      "Awaiting continue": {
                        on: {
                          CONTINUE: [
                            {
                              target: "Announcing block",
                              cond: "shouldSwitchSides",
                              actions: "switchSides",
                            },
                            {
                              target: "Announcing block",
                              actions: ["resetRepCounter", "nextBlock"],
                            },
                          ],
                        },

                        entry: ["startListening", "startPacing"],
                        exit: ["stopListening", "stopPacing"],
                      },

                      "Announcing message": {
                        invoke: {
                          src: "announceMessage",
                          onDone: {
                            target: "Announcing block",
                            actions: "nextBlock",
                          },
                        },
                      },

                      "Annoucing starting in": {
                        invoke: {
                          src: "announceStartingIn",
                          onDone: "Announcing countdown",
                        },
                      },
                    },

                    initial: "Announcing block",
                    always: {
                      target: "stopped",
                      cond: "timerFinished",
                      actions: [
                        "celebration",
                        "recordCompletion",
                        raise("SAVE_COMPLETIONS"),
                      ],
                    },
                  },

                  paused: {
                    on: {
                      RESET: "stopped",
                      START: "running",

                      // Stays paused, as going to "stopped" would reset to the
                      // first block. On the first side of an each side block,
                      // skips to the other side.
                      NEXT: [
                        {
                          cond: "shouldSwitchSides",
                          actions: "switchSides",
                        },
                        {
                          cond: "nextBlockAvailable",
                          actions: "nextBlock",
                        },
                      ],

                      PREVIOUS: [
                        {
                          cond: "onSecondSide",
                          actions: "switchToFirstSide",
                        },
                        {
                          cond: "previousBlockAvailable",
                          actions: "previousBlock",
                        },
                      ],
                    },
                  },
                },

                on: {
                  DESELECT_PROGRAM: {
                    target: "program not selected",
                    actions: "unassignProgram",
                  },
                },

                initial: "stopped",
              },

              "program not selected": {
                always: {
                  target: "program selected",
                  cond: "hasProgramSelected",
                },
              },
            },

            initial: "program not selected",

            on: {
              MOVE_PROGRAM: {
                target: "loaded",
                internal: true,
                actions: ["moveProgram", "saveAllPrograms"],
              },

              SELECT_PROGRAM: {
                target: "loaded",
                actions: "assignProgram",
                internal: true,
                description: `A program can be selected regardless of being currently selected or unselected`,
              },

              NEW_PROGRAM: {
                target: "loaded",
                internal: true,
                actions: ["newProgram", "saveAllPrograms"],
              },

              IMPORT_PROGRAMS: {
                target: "loaded",
                internal: true,
                actions: ["importPrograms", "saveAllPrograms"],
              },
            },
          },

          "no programs": {
            invoke: {
              src: "saveDefaultData",
              onDone: "loading",
            },
          },
        },

        initial: "loading",
      },

      settings: {
        states: {
          loading: {
            invoke: {
              src: "loadSettings",
              onDone: {
                target: "loaded",
                actions: "setAllSettings",
              },
              onError: "no settings",
            },
          },

          loaded: {
            on: {
              SET_VOICE: {
                target: "saving settings",
                actions: "setVoiceURI",
              },

              SET_SOUND_ENABLED: {
                target: "saving settings",
                actions: ["setSoundEnabled", "applySoundEnabled"],
              },

              SET_PACING_SOUND: {
                target: "saving settings",
                actions: "setPacingSound",
              },

              SET_BREATHING_HAPTICS_ENABLED: {
                target: "saving settings",
                actions: "setBreathingHapticsEnabled",
              },

              RESET_ALL_PROGRAMS: "resetting programs",

              SET_ALL_PROGRAMS: {
                target: "saving programs",
                actions: "setAllPrograms",
              },

              SET_VOICE_RECOGNITION_ENABLED: {
                target: "saving settings",
                actions: "setVoiceRecognitionEnabled",
              },
            },
          },

          "saving settings": {
            invoke: {
              src: "saveSettings",
              onDone: "loaded",
            },
          },

          "no settings": {
            invoke: {
              src: "saveDefaultSettings",
              onDone: "loading",
            },
          },

          "resetting programs": {
            invoke: {
              src: "saveDefaultData",
              onDone: {
                target: "loaded",
                actions: "assignAllPrograms",
              },
            },
          },

          "saving programs": {
            invoke: {
              src: "saveAllPrograms",
              onDone: "loaded",
            },
          },
        },

        initial: "loading",
      },

      "voice recognition": {
        states: {
          "not listening": {
            on: {
              START_LISTENING: [
                {
                  target: "prompting",
                  cond: "voiceRecognitionNotConfigured",
                },
                {
                  target: "listening",
                  cond: "voiceRecognitionEnabled",
                },
              ],
            },
          },

          listening: {
            on: {
              STOP_LISTENING: "not listening",
            },

            invoke: {
              src: "listen",
            },
          },

          prompting: {
            on: {
              DENY_LISTENING: {
                target: "not listening",
                actions: "denyListening",
              },

              ALLOW_LISTENING: {
                target: "saving settings",
                actions: "allowListening",
              },
            },
          },

          "saving settings": {
            invoke: {
              src: "saveSettings",
              onDone: "listening",
            },
          },
        },

        initial: "not listening",
      },

      completions: {
        states: {
          loading: {
            invoke: {
              src: "loadCompletions",
              onDone: {
                target: "loaded",
                actions: assign({
                  completions: (_, event) => event.data,
                }),
              },
              onError: {
                target: "loaded",
                actions: assign({
                  completions: () => [],
                }),
              },
            },
          },

          loaded: {
            on: {
              ADD_COMPLETION: {
                target: "saving",
                actions: "addCompletion",
              },
              UPDATE_COMPLETION: {
                target: "saving",
                actions: "updateCompletion",
              },
              DELETE_COMPLETION: {
                target: "saving",
                actions: "deleteCompletion",
              },
              SET_ALL_COMPLETIONS: {
                target: "saving",
                actions: "setAllCompletions",
              },
              SAVE_COMPLETIONS: {
                target: "saving",
              },
              TOGGLE_PROGRAM_COMPLETION: {
                target: "saving",
                actions: ["toggleProgramCompletion"],
              },
            },
          },

          saving: {
            invoke: {
              src: "saveCompletions",
              onDone: "loaded",
              onError: "loaded",
            },
            // Changes that arrive mid-save restart it so they aren't dropped
            on: {
              ADD_COMPLETION: {
                target: "saving",
                actions: "addCompletion",
              },
              UPDATE_COMPLETION: {
                target: "saving",
                actions: "updateCompletion",
              },
              DELETE_COMPLETION: {
                target: "saving",
                actions: "deleteCompletion",
              },
              SET_ALL_COMPLETIONS: {
                target: "saving",
                actions: "setAllCompletions",
              },
              SAVE_COMPLETIONS: {
                target: "saving",
              },
              // e.g. tapping a habit's tick quickly to count up to its target
              TOGGLE_PROGRAM_COMPLETION: {
                target: "saving",
                actions: ["toggleProgramCompletion"],
              },
            },
          },
        },

        initial: "loading",
      },
    },

    predictableActionArguments: true,
    preserveActionOrder: true,
    type: "parallel",
  },
  {
    guards: {
      hasProgramSelected: ({ selectedProgramId }): boolean =>
        !!selectedProgramId,
      timerFinished: (context): boolean => {
        const {
          program,
          activeBlocks: blocks,
          secondsRemaining,
          currentBlockIndex,
        } = currentProgramFrom(context)
        return (
          !!program &&
          secondsRemaining <= 0 &&
          currentBlockIndex >= blocks.length
        )
      },
      blockFinished: context => {
        const {
          program,
          activeBlocks: blocks,
          currentBlockIndex,
          secondsRemaining,
        } = currentProgramFrom(context)
        return (
          !!program &&
          secondsRemaining <= 0 &&
          currentBlockIndex <= blocks.length
        )
      },
      leadCountdownFinished: context =>
        currentProgramFrom(context).leadSecondsRemaining <= 0,
      timerLeadCountdownFinished: context => {
        const { currentBlock, leadSecondsRemaining } =
          currentProgramFrom(context)
        return currentBlock?.type === "timer" && leadSecondsRemaining <= 0
      },
      pacedRepsLeadCountdownFinished: context => {
        const { currentBlock, leadSecondsRemaining } =
          currentProgramFrom(context)
        return (
          leadSecondsRemaining <= 0 &&
          currentBlock?.type === "reps" &&
          !!tempoOf(currentBlock)
        )
      },
      // Only counts in when starting the block, not when resuming it
      isPacedWithLeadIn: context => {
        const { currentBlock, leadSecondsRemaining } =
          currentProgramFrom(context)
        return (
          (currentBlock?.type === "pause" || currentBlock?.type === "reps") &&
          !!tempoOf(currentBlock) &&
          leadSecondsRemaining > 0
        )
      },
      isPacedReps: context => {
        const { currentBlock } = currentProgramFrom(context)
        return currentBlock?.type === "reps" && !!tempoOf(currentBlock)
      },
      pacedRepsFinished: context =>
        currentProgramFrom(context).secondsRemaining <= 0,
      pacedRepsFinishedOnFirstSide: context => {
        if (currentProgramFrom(context).secondsRemaining > 0) return false
        const { currentBlock } = currentProgramFrom(context)
        return (
          isEachSide(currentBlock) &&
          (context.currentSide === "left" || context.currentSide === null)
        )
      },
      isTimerBlockWithLeadIn: context => {
        const { program, currentBlock } = currentProgramFrom(context)
        return (
          !!program &&
          currentBlock.type === "timer" &&
          currentBlock.leadSeconds > 0
        )
      },
      isTimedBlock: context => {
        const { program, currentBlock } = currentProgramFrom(context)
        return !!program && isTimed(currentBlock)
      },
      // Pause blocks without a set time, and reps blocks that aren't paced
      awaitsContinue: context => {
        const { program, currentBlock } = currentProgramFrom(context)
        return (
          !!program &&
          !isTimedPause(currentBlock) &&
          (currentBlock.type === "pause" || currentBlock.type === "reps")
        )
      },
      isMessageBlock: context => {
        const { program, currentBlock } = currentProgramFrom(context)
        return !!program && currentBlock.type === "message"
      },
      previousBlockAvailable: context => {
        const {
          program,
          activeBlocks: blocks,
          currentBlockIndex,
        } = currentProgramFrom(context)
        return !!program && blocks.length > 0 && currentBlockIndex > 0
      },
      nextBlockAvailable: context => {
        const {
          program,
          activeBlocks: blocks,
          currentBlockIndex,
        } = currentProgramFrom(context)
        return !!program && currentBlockIndex < blocks.length - 1
      },
      shouldSwitchSides: context => {
        const { currentBlock } = currentProgramFrom(context)
        if (isEachSide(currentBlock)) {
          const { currentSide } = context
          // If currentSide is null we haven't switched yet — treat as "left"
          return currentSide === "left" || currentSide === null
        }
        return false
      },
      onSecondSide: context =>
        isEachSide(currentProgramFrom(context).currentBlock) &&
        context.currentSide === "right",
      isValid: context => {
        const { program } = currentProgramFrom(context)
        return !!program && ProgramSchema.safeParse(program).success
      },
      voiceRecognitionEnabled: ({ settings }) =>
        !!settings.voiceRecognitionEnabled && navigator.onLine,
      voiceRecognitionNotConfigured: ({ settings }) =>
        settings.voiceRecognitionEnabled === null,
    },

    actions: {
      // Timer actions
      decrementTimer: assign({
        secondsRemaining: ({ secondsRemaining }) => secondsRemaining - 1,
      }),
      decrementLeadTimer: assign({
        leadSecondsRemaining: ({ leadSecondsRemaining }) =>
          leadSecondsRemaining - 1,
      }),
      beep: ({ settings, secondsRemaining }) => {
        if (!settings.soundEnabled) return
        if (secondsRemaining === 3) playTone(440, 0.3)
        if (secondsRemaining === 2) playTone(440, 0.3)
        if (secondsRemaining === 1) playTone(440, 0.3)
        if (secondsRemaining === 0) playTone(880, 0.8)
      },
      announceCountdown: context => {
        const { currentBlock, leadSecondsRemaining } =
          currentProgramFrom(context)
        if (
          hasLongLead(currentBlock) &&
          leadSecondsRemaining > SPOKEN_LEAD_SECONDS
        )
          return
        const speak = speakerFrom(context)
        speak(`${leadSecondsRemaining}`)
      },
      nextBlock: assign({
        currentBlockIndex: ({ currentBlockIndex }) => currentBlockIndex + 1,
        currentSide: context => {
          const { activeBlocks: blocks, currentBlockIndex } =
            currentProgramFrom(context)
          const block = blocks[currentBlockIndex + 1]
          return startingSide(block)
        },
        leadSecondsRemaining: context => {
          const { activeBlocks: blocks, currentBlockIndex } =
            currentProgramFrom(context)
          return blockTimes(blocks[currentBlockIndex + 1]).leadSeconds
        },
        secondsRemaining: context => {
          const { activeBlocks: blocks, currentBlockIndex } =
            currentProgramFrom(context)
          return blockTimes(blocks[currentBlockIndex + 1]).seconds
        },
      }),
      previousBlock: assign({
        currentBlockIndex: ({ currentBlockIndex }) => currentBlockIndex - 1,
        currentSide: context => {
          const { activeBlocks: blocks, currentBlockIndex } =
            currentProgramFrom(context)
          const block = blocks[currentBlockIndex - 1]
          return startingSide(block)
        },
        leadSecondsRemaining: context => {
          const { activeBlocks: blocks, currentBlockIndex } =
            currentProgramFrom(context)
          return blockTimes(blocks[currentBlockIndex - 1]).leadSeconds
        },
        secondsRemaining: context => {
          const { activeBlocks: blocks, currentBlockIndex } =
            currentProgramFrom(context)
          return blockTimes(blocks[currentBlockIndex - 1]).seconds
        },
      }),
      resetTimer: assign({
        currentBlockIndex: 0,
        currentSide: context => {
          const { activeBlocks: blocks } = currentProgramFrom(context)
          const block = blocks[0]
          return startingSide(block)
        },
        leadSecondsRemaining: context =>
          blockTimes(currentProgramFrom(context).activeBlocks[0]).leadSeconds,
        secondsRemaining: context =>
          blockTimes(currentProgramFrom(context).activeBlocks[0]).seconds,
      }),
      // Before a run, picks up changes to the block it's on, which would
      // otherwise start with the times it had before being edited
      syncTimer: assign(context => {
        const { activeBlocks, currentBlockIndex } = currentProgramFrom(context)
        const index = activeBlocks[currentBlockIndex] ? currentBlockIndex : 0
        const block = activeBlocks[index]
        const { seconds, leadSeconds } = blockTimes(block)
        return {
          currentBlockIndex: index,
          currentSide:
            (isEachSide(block) && context.currentSide) || startingSide(block),
          secondsRemaining: seconds,
          leadSecondsRemaining: leadSeconds,
        }
      }),
      switchSides: assign({
        currentSide: () => "right" as const,
        // A paced block runs (and counts in) again for the second side
        leadSecondsRemaining: context =>
          blockTimes(currentProgramFrom(context).currentBlock).leadSeconds,
        secondsRemaining: context =>
          blockTimes(currentProgramFrom(context).currentBlock).seconds,
      }),
      switchToFirstSide: assign({
        currentSide: () => "left" as const,
        // Starts the block over, counting in again
        leadSecondsRemaining: context =>
          blockTimes(currentProgramFrom(context).currentBlock).leadSeconds,
        secondsRemaining: context =>
          blockTimes(currentProgramFrom(context).currentBlock).seconds,
      }),
      resetRepCounter: assign({
        currentSide: context => {
          const { activeBlocks: blocks, currentBlockIndex } =
            currentProgramFrom(context)
          const nextBlock = blocks[currentBlockIndex + 1]
          return startingSide(nextBlock)
        },
      }),
      stopTalking: () => {
        speechSynthesis.cancel()
      },
      startPacing: context => {
        const { currentBlock, secondsRemaining } = currentProgramFrom(context)
        const tempo = tempoOf(currentBlock)
        if (!tempo) return
        const reps = currentBlock.type === "reps" ? currentBlock.reps : null
        startPacing({
          tempo,
          reps,
          sound: context.settings.pacingSound,
          muted: !context.settings.soundEnabled,
          // Resuming part way through carries on from the same point
          offset: Math.max(
            0,
            blockTimes(currentBlock).seconds - secondsRemaining,
          ),
        })
      },
      stopPacing: () => stopPacing(),
      startListening: raise("START_LISTENING"),
      stopListening: raise("STOP_LISTENING"),
      denyListening: raise({
        type: "SET_VOICE_RECOGNITION_ENABLED",
        enabled: false,
      }),
      allowListening: raise({
        type: "SET_VOICE_RECOGNITION_ENABLED",
        enabled: true,
      }),
      celebration: () => {
        // Do nothing, can be provided by the consuming code
      },

      // Program actions
      assignProgram: assign({
        selectedProgramId: (_context, { id }: SelectProgramEvent) => id,
      }),
      unassignProgram: assign({ selectedProgramId: null }),
      assignAllPrograms: assign({
        allPrograms: (_, event: AllProgramsLoadedEvent) => event.data,
      }),
      newProgram: immerAssign(context => {
        context.allPrograms.push(
          ProgramSchema.parse({
            name: "Untitled program",
            description: "",
            blocks: [],
          }),
        )
      }),
      importPrograms: immerAssign(
        (context, { programs }: ImportProgramsEvent) => {
          context.allPrograms.push(...programs)
        },
      ),
      deleteProgram: immerAssign(context => {
        context.allPrograms = context.allPrograms.filter(
          program => program.id !== context.selectedProgramId,
        )
        context.selectedProgramId = null
      }),
      moveProgram: immerAssign(
        ({ allPrograms }, { fromIndex, toIndex }: MoveProgramEvent) => {
          allPrograms.splice(toIndex, 0, allPrograms.splice(fromIndex, 1)[0])
        },
      ),
      duplicateProgram: immerAssign(context => {
        const { program } = currentProgramFrom(context)
        if (!program) return
        // Copies programs that still need fixing too, rather than throwing
        const [newProgram] = readPrograms([
          {
            ...program,
            id: undefined,
            name: `Copy of ${program.name}`,
            blocks: [...program.blocks.map(b => ({ ...b, id: undefined }))],
          },
        ]) ?? [program]
        if (!newProgram) return
        context.allPrograms.push(newProgram)
        context.selectedProgramId = newProgram.id
      }),
      renameProgram: immerAssign((context, { name }: RenameProgramEvent) => {
        const { program } = currentProgramFrom(context)
        if (!program) return
        program.name = name
      }),
      updateProgramDescription: immerAssign(
        (context, { description }: UpdateProgramDescriptionEvent) => {
          const { program } = currentProgramFrom(context)
          if (!program) return
          program.description = description
        },
      ),

      updateProgramUrl: immerAssign(
        (context, { url }: UpdateProgramUrlEvent) => {
          const { program } = currentProgramFrom(context)
          if (!program) return
          program.url = url || undefined
        },
      ),

      updateProgramCategory: immerAssign(
        (context, { category }: UpdateProgramCategoryEvent) => {
          const { program } = currentProgramFrom(context)
          if (!program) return
          program.category = category || undefined
        },
      ),

      updateProgramTracking: immerAssign(
        (context, { tracking }: UpdateProgramTrackingEvent) => {
          const { program } = currentProgramFrom(context)
          if (!program) return
          Object.assign(program, tracking)
        },
      ),

      // Block actions
      updateBlock: immerAssign(
        (context, { index, block }: UpdateBlockEvent) => {
          currentProgramFrom(context).blocks[index] = block
        },
      ),
      updateBlockNotes: immerAssign(
        (context, { index, notes }: UpdateBlockNotesEvent) => {
          const block = currentProgramFrom(context).blocks[index]
          if (block) {
            block.notes = notes || undefined
          }
        },
      ),
      addBlock: immerAssign(context => {
        currentProgramFrom(context).blocks.push(
          BlockSchema.parse({
            type: "message",
            name: "Untitled block",
            message: "A new block",
          }),
        )
      }),
      deleteBlock: immerAssign((context, event: DeleteBlockEvent) => {
        currentProgramFrom(context).blocks.splice(event.index, 1)
      }),
      duplicateBlock: immerAssign((context, event: DuplicateBlockEvent) => {
        const blocks = currentProgramFrom(context).blocks
        const blockToDuplicate = blocks[event.index]
        if (!blockToDuplicate) return

        // Create a copy of the block with a new ID and modified name
        const duplicatedBlock = BlockSchema.parse({
          ...blockToDuplicate,
          id: undefined, // Will generate a new ID via the schema default
          name: `${blockToDuplicate.name} (copy)`,
        })

        // Insert the duplicated block right after the original
        blocks.splice(event.index + 1, 0, duplicatedBlock)
      }),
      moveBlock: immerAssign(
        (context, { fromIndex, toIndex }: MoveBlockEvent) => {
          const program = currentProgramFrom(context)
          program.blocks.splice(
            toIndex,
            0,
            program.blocks.splice(fromIndex, 1)[0],
          )
        },
      ),

      // Settings actions
      setAllPrograms: assign({
        allPrograms: (_, { allPrograms }: SetAllProgramsEvent) =>
          AllProgramsSchema.parse(allPrograms),
      }),
      setAllSettings: assign({
        settings: (_, event: AllSettingsLoadedEvent) => event.data,
      }),
      setVoiceURI: immerAssign((context, event: SetVoiceEvent) => {
        context.settings.voiceURI = event.voiceURI
      }),
      setSoundEnabled: immerAssign((context, event: SetSoundEnabledEvent) => {
        context.settings.soundEnabled = event.enabled
      }),
      // Takes effect straight away, mid-set included
      applySoundEnabled: (_, event) => {
        const { enabled } = event as SetSoundEnabledEvent
        setPacingMuted(!enabled)
        if (!enabled) speechSynthesis.cancel()
      },
      setPacingSound: immerAssign((context, event: SetPacingSoundEvent) => {
        context.settings.pacingSound = event.sound
      }),
      setBreathingHapticsEnabled: immerAssign(
        (context, event: SetBreathingHapticsEnabledEvent) => {
          context.settings.breathingHapticsEnabled = event.enabled
        },
      ),
      setVoiceRecognitionEnabled: immerAssign(
        (context, event: SetVoiceRecognitionEnabledEvent) => {
          context.settings.voiceRecognitionEnabled = event.enabled
        },
      ),

      // Completion actions
      recordCompletion: immerAssign(context => {
        const program = context.allPrograms.find(
          p => p.id === context.selectedProgramId,
        )
        if (!program) return

        const completion = CompletionSchema.parse({
          programId: context.selectedProgramId,
          programName: program.name,
          completedAt: new Date().toISOString(),
        })
        context.completions.push(completion)
      }),

      addCompletion: immerAssign((context, event: AddCompletionEvent) => {
        context.completions.push(event.completion)
      }),

      updateCompletion: immerAssign((context, event: UpdateCompletionEvent) => {
        const completion = context.completions.find(
          c => c.id === event.completionId,
        )
        if (completion) {
          completion.completedAt = event.completedAt
          if (event.programId !== undefined)
            completion.programId = event.programId
          if (event.programName !== undefined)
            completion.programName = event.programName
          if (event.durationSeconds === null) delete completion.durationSeconds
          else if (event.durationSeconds !== undefined)
            completion.durationSeconds = event.durationSeconds
        }
      }),

      deleteCompletion: immerAssign((context, event: DeleteCompletionEvent) => {
        context.completions = context.completions.filter(
          c => c.id !== event.completionId,
        )
      }),

      deleteCompletionsForProgram: immerAssign(context => {
        context.completions = context.completions.filter(
          c => c.programId !== context.selectedProgramId,
        )
      }),

      setAllCompletions: immerAssign(
        (context, event: SetAllCompletionsEvent) => {
          context.completions = event.completions
        },
      ),

      toggleProgramCompletion: immerAssign(
        (context, event: ToggleProgramCompletionEvent) => {
          const program = context.allPrograms.find(
            p => p.id === event.programId,
          )
          if (!program) return

          // Each tick adds one until the daily goal (usually 1) is met,
          // then the next clears the day, like a toggle
          const now = new Date()
          const today = completionsToday(
            context.completions,
            event.programId,
            now,
          )

          if (today.length >= dailyGoal(program)) {
            context.completions = context.completions.filter(
              c => !today.includes(c),
            )
          } else {
            const completion = CompletionSchema.parse({
              programId: event.programId,
              programName: program.name,
              completedAt: new Date().toISOString(),
            })
            context.completions.push(completion)
          }
        },
      ),
    },

    services: {
      // Data
      loadData: () =>
        localforage.getItem("allPrograms").then(async data => {
          if (!data) throw "No data found"
          // Programs that don't validate are kept, to be fixed in the editor
          const programs = readPrograms(data)
          if (lostSome(data, programs)) await backUp("allPrograms", data)
          if (!programs) throw "Saved programs couldn't be read"
          return programs
        }),
      saveDefaultData: () => {
        console.log("Loading default data")
        return localforage.setItem("allPrograms", defaultData)
      },
      saveAllPrograms: ({ allPrograms }) =>
        localforage.setItem("allPrograms", allPrograms),

      // Settings
      loadSettings: () =>
        localforage.getItem("settings").then(data => {
          if (data) return readSettings(data)
          else throw "No data found"
        }),
      saveDefaultSettings: () =>
        localforage.setItem(
          "settings",
          SettingsSchema.parse({
            voiceURI: speechSynthesis.getVoices().find(v => v.default)
              ?.voiceURI,
          }),
        ),
      saveSettings: ({ settings }) => localforage.setItem("settings", settings),

      // Timer
      startTimer: () => send => {
        const interval = setInterval(() => send("TICK"), 1000)
        return () => clearInterval(interval)
      },
      announceBlock: context => () => {
        const current = currentProgramFrom(context)
        const { currentBlock: block, secondsRemaining } = current
        const speak = speakerFrom(context)
        if (!block || block.type === "message") return Promise.resolve()
        if (isTimedPause(block)) {
          // What's left of it, as it's announced again when resuming
          const pause = `${spokenBlock(block)} for ${spokenDuration(secondsRemaining)}`
          const next = exerciseAfterPause(current)
          return speak(next ? `${pause}. Next: ${spokenBlock(next)}` : pause)
        }
        return speak(
          spokenBlock(
            block,
            isEachSide(block) ? context.currentSide || "left" : null,
          ),
        )
      },
      announceStartingIn: context => () => {
        const { currentBlock, leadSecondsRemaining } =
          currentProgramFrom(context)
        const speak = speakerFrom(context)
        // Otherwise the seconds are counted out straight after
        return speak(
          hasLongLead(currentBlock) &&
            leadSecondsRemaining > SPOKEN_LEAD_SECONDS
            ? `Starting in ${spokenDuration(leadSecondsRemaining)}`
            : "Starting in",
        )
      },
      announceMessage: context => () => {
        const { currentBlock } = currentProgramFrom(context)
        const speak = speakerFrom(context)
        if (currentBlock?.type === "message") return speak(currentBlock.message)
        else return Promise.resolve()
      },

      // Voice recognition
      listen:
        ({ settings }) =>
        send => {
          if (!settings.voiceRecognitionEnabled) return

          const SpeechRecognition =
            window?.SpeechRecognition || window?.webkitSpeechRecognition
          if (!SpeechRecognition) {
            console.error("Speech recognition not supported")
            return
          }

          const recognition = new SpeechRecognition()
          recognition.continuous = true

          // Speech recognition will stop automatically:
          //  - After 5 seconds if no speech is detected
          //  - After 60 seconds of listening either way
          //
          // While this flag is false, anytime the speech recognition stops, it
          // will automatically be started again by the code below.
          let reallyStop = false

          recognition.addEventListener("result", (e: any) => {
            const results: any[] = Array.from(e.results)
            const result = results[results.length - 1]
            const sentence = result[0].transcript
            console.log(`🗣️ ${sentence}`)

            if (sentence.includes("continue")) send("CONTINUE")
            if (sentence.includes("next")) send("CONTINUE")
          })

          recognition.addEventListener("end", () => {
            if (reallyStop) send("STOP_LISTENING")
            else recognition.start()
          })

          recognition.start()
          return () => {
            reallyStop = true
            recognition.stop()
          }
        },

      // Completions
      loadCompletions: () =>
        localforage.getItem("completions").then(async data => {
          if (!data) return []
          const migrated = Array.isArray(data) ? migrateCompletions(data) : data
          // Only completions that can't be read are left out, never the lot
          const completions = readCompletions(migrated)
          if (lostSome(migrated, completions)) {
            console.warn("Some saved completions couldn't be read")
            await backUp("completions", data)
          }
          return completions
        }),

      saveCompletions: ({ completions }) =>
        localforage.setItem("completions", completions),
    },
  },
)

export default timerMachine
