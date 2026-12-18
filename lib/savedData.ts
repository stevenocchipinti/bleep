import localforage from "localforage"

import {
  AllCompletionsSchema,
  AllProgramsSchema,
  BlockSchema,
  CompletionSchema,
  ProgramSchema,
  SettingsSchema,
  generateId,
} from "./types"
import type { Completion, Program, Settings } from "./types"

/*
 * Reading what's been saved on the device.
 *
 * Saved data is never thrown away just because part of it fails validation.
 * The editor saves as you type, so a program can legitimately be saved half
 * finished (an empty name, a 0:00 duration), and the app already shows those
 * as errors to fix. Rejecting the lot used to replace every program with the
 * defaults, or wipe the completion history.
 */

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value)

/**
 * Saved programs, keeping any that don't validate as they are (they show as
 * needing fixing). Only entries that aren't programs at all are dropped.
 * Returns null if it isn't a list of programs.
 */
export const readPrograms = (data: unknown): Program[] | null => {
  const all = AllProgramsSchema.safeParse(data)
  if (all.success) return all.data
  if (!Array.isArray(data)) return null

  return data.flatMap(raw => {
    const parsed = ProgramSchema.safeParse(raw)
    if (parsed.success) return [parsed.data]
    if (!isObject(raw) || !Array.isArray(raw.blocks)) return []

    // Keep it as saved, but still tidy up each block that does validate
    const blocks = raw.blocks.filter(isObject).map(block => {
      const parsedBlock = BlockSchema.safeParse(block)
      return parsedBlock.success
        ? parsedBlock.data
        : { ...block, id: block.id ?? generateId(6) }
    })
    return [
      {
        ...raw,
        id: typeof raw.id === "string" ? raw.id : generateId(6),
        name: typeof raw.name === "string" ? raw.name : "",
        description: typeof raw.description === "string" ? raw.description : "",
        blocks,
      } as Program,
    ]
  })
}

/** Saved completions, skipping only the ones that can't be read. */
export const readCompletions = (data: unknown): Completion[] => {
  const all = AllCompletionsSchema.safeParse(data)
  if (all.success) return all.data
  if (!Array.isArray(data)) return []
  return data.flatMap(raw => {
    const parsed = CompletionSchema.safeParse(raw)
    return parsed.success ? [parsed.data] : []
  })
}

/** Saved settings, with any that can't be read set back to their default. */
export const readSettings = (data: unknown): Settings => {
  const all = SettingsSchema.safeParse(data)
  if (all.success) return all.data
  const valid = Object.fromEntries(
    Object.entries(isObject(data) ? data : {}).filter(([key, value]) => {
      const field =
        SettingsSchema.shape[key as keyof typeof SettingsSchema.shape]
      return !!field && field.safeParse(value).success
    }),
  )
  return SettingsSchema.parse(valid)
}

/** Keeps a copy of saved data before anything in it is left out. */
export const backUp = (key: string, data: unknown) =>
  localforage.setItem(`${key}-backup-${new Date().toISOString()}`, data)

/** Whether anything saved was left out when reading it. */
export const lostSome = (saved: unknown, kept: unknown[] | null) =>
  kept === null || !Array.isArray(saved) || kept.length < saved.length
