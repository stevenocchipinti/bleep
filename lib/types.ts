import { z } from "zod"

export const generateId = (length: number) => {
  const characters =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
  return Array.from({ length })
    .map(() => characters.charAt(Math.floor(Math.random() * characters.length)))
    .join("")
}

const commonBlockProperties = {
  id: z.string().default(() => generateId(6)),
  name: z.string().nonempty(),
  pronunciation: z.string().optional(),
  disabled: z.boolean().default(false).optional(),
  notes: z.string().optional(),
}

const tempoPhase = z.number().min(0).max(60)

/**
 * Rep tempo in seconds per phase: lower, pause, lift, pause (strength
 * training's tempo notation, e.g. 3-1-1-0).
 */
export const TempoSchema = z.tuple([
  tempoPhase,
  tempoPhase,
  tempoPhase,
  tempoPhase,
])

export const PacingSchema = z.object({
  enabled: z.boolean().default(false),
  tempo: TempoSchema.default([3, 1, 1, 0]),
  /** Get-ready time before a paced pause or reps block starts. */
  leadSeconds: z.number().int().nonnegative().default(3),
})

// Optional, and a bad value is dropped rather than rejecting the block
const optionalPacing = PacingSchema.optional().catch(undefined)

export const TimerBlockSchema = z.object({
  ...commonBlockProperties,
  type: z.literal("timer"),
  seconds: z.number().positive().min(1),
  leadSeconds: z.number().nonnegative().default(3),
  pacing: optionalPacing,
})

/**
 * Waits for Continue. With pacing, keeps the tempo going until then.
 *
 * With seconds, it's a rest instead: it counts down, showing the exercise that
 * comes next, then moves on by itself. Any pacing is ignored.
 */
export const PauseBlockSchema = z.object({
  ...commonBlockProperties,
  type: z.literal("pause"),
  seconds: z.number().positive().min(1).optional(),
  pacing: optionalPacing,
})

/**
 * A set of reps, optionally on each side. Waits for Continue, unless it's
 * paced, when it moves on once the reps are done.
 */
export const RepsBlockSchema = z.object({
  ...commonBlockProperties,
  type: z.literal("reps"),
  reps: z.number().int().positive(),
  sequence: z.enum(["once", "each side"]).default("once"),
  pacing: optionalPacing,
})

export const MessageBlockSchema = z.object({
  ...commonBlockProperties,
  type: z.literal("message"),
  message: z.string().nonempty(),
})

/**
 * Reps used to be an optional field on pause blocks. Those are read as reps
 * blocks now, so saved programs and old share links keep working.
 *
 * Rests were briefly a type of their own, shown as "Rest" whatever their name.
 */
const migrateBlock = (block: unknown) => {
  if (
    block &&
    typeof block === "object" &&
    "type" in block &&
    block.type === "rest"
  ) {
    const seconds =
      "seconds" in block && typeof block.seconds === "number"
        ? block.seconds
        : 0
    return {
      ...block,
      type: "pause",
      name: "Rest",
      seconds: seconds >= 1 ? seconds : 60,
    }
  }
  if (
    block &&
    typeof block === "object" &&
    "type" in block &&
    block.type === "pause" &&
    "reps" in block &&
    typeof block.reps === "number" &&
    block.reps > 0
  )
    return { ...block, type: "reps", reps: Math.ceil(block.reps) }
  return block
}

export const BlockSchema = z.preprocess(
  migrateBlock,
  z.discriminatedUnion("type", [
    TimerBlockSchema,
    PauseBlockSchema,
    RepsBlockSchema,
    MessageBlockSchema,
  ]),
)

export const ProgramUrlSchema = z
  .string()
  .url()
  .refine(url => /^https?:\/\//i.test(url), "Must be a web link")

/** How often a program should be done, e.g. 3 times a week. */
export const TargetSchema = z.object({
  count: z.number().int().min(1).max(99),
  period: z.enum(["day", "week"]),
})

/** Chakra colour schemes a program can be tagged with. */
export const PROGRAM_COLORS = [
  "blue",
  "cyan",
  "teal",
  "green",
  "yellow",
  "orange",
  "red",
  "pink",
  "purple",
] as const

export const ProgramSchema = z.object({
  id: z.string().default(() => generateId(6)),
  name: z.string().nonempty(),
  description: z.string().default(""),
  /** A link to follow along with, e.g. a workout video. */
  url: ProgramUrlSchema.optional().catch(undefined),
  category: z.string().optional(),
  // Tracking: optional, and a bad value is dropped rather than rejecting it
  target: TargetSchema.optional().catch(undefined),
  color: z.enum(PROGRAM_COLORS).optional().catch(undefined),
  /** Count any program in the same category towards this one's tracking. */
  trackCategory: z.boolean().optional().catch(undefined),
  blocks: z
    .array(BlockSchema)
    .default([])
    .refine(arr => (arr.length === 0 ? true : arr.some(e => !e.disabled))),
})

export const AllProgramsSchema = z.array(ProgramSchema)

export const SettingsSchema = z.object({
  voiceURI: z.string().nullable().default(null),
  soundEnabled: z.boolean().default(true),
  voiceRecognitionEnabled: z.boolean().nullable().default(null),
  breathingHapticsEnabled: z.boolean().default(true),
  pacingSound: z.enum(["glide", "whoosh", "voice"]).default("glide"),
})

export const CompletionSchema = z.object({
  id: z.string().default(() => generateId(6)),
  programId: z.string(),
  programName: z.string(),
  completedAt: z.string(),
  /** How long the session lasted, where known (e.g. breathing sessions). */
  durationSeconds: z.number().int().nonnegative().optional(),
})

export const AllCompletionsSchema = z.array(CompletionSchema)

export type TimerBlock = z.infer<typeof TimerBlockSchema>
export type PauseBlock = z.infer<typeof PauseBlockSchema>
export type RepsBlock = z.infer<typeof RepsBlockSchema>
export type MessageBlock = z.infer<typeof MessageBlockSchema>
export type Block = z.infer<typeof BlockSchema>
export type Program = z.infer<typeof ProgramSchema>
export type AllPrograms = z.infer<typeof AllProgramsSchema>
export type Settings = z.infer<typeof SettingsSchema>
export type Tempo = z.infer<typeof TempoSchema>
export type Pacing = z.infer<typeof PacingSchema>
export type PacingSound = Settings["pacingSound"]
export type Completion = z.infer<typeof CompletionSchema>
export type AllCompletions = z.infer<typeof AllCompletionsSchema>
export type Target = z.infer<typeof TargetSchema>
export type ProgramColor = (typeof PROGRAM_COLORS)[number]

/** Whether a pause moves on by itself after a set time, i.e. it's a rest. */
export const isTimedPause = (
  block?: Block | null,
): block is PauseBlock & { seconds: number } =>
  block?.type === "pause" && block.seconds !== undefined
