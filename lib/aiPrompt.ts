import { ProgramSchema } from "./types"
import type { Program } from "./types"

/**
 * A prompt to paste into any AI chat. It asks the user to describe a program,
 * then replies with JSON that `parseAiPrograms` can read.
 */
export const AI_PROMPT = `You are helping me create a program for Bleep, an interval timer app. Bleep reads each step of a program aloud and counts down timers, so I can follow along without looking at my phone.

Start by asking me to describe the program I want (for example the exercises, sets, reps, durations and rest). Ask follow-up questions only if something essential is missing or unclear; otherwise make sensible assumptions and briefly mention them.

Once you have what you need, reply with a single \`\`\`json code block containing the program, followed by this instruction: "Copy the code block above and paste it into Bleep." If I ask for changes, reply with the whole updated code block and the same instruction.

## Format

A program is a JSON object:

- "name" (string, required): short, may start with an emoji, e.g. "🦵 Leg day"
- "description" (string, optional): one sentence
- "category" (string, optional): only if I mention one
- "url" (string, optional): an https link to follow along with, e.g. a video, only if I give one
- "blocks" (array, required): the steps, run in order

Every block has:

- "type": one of "timer", "reps", "pause", "message"
- "name" (string, required): spoken aloud, keep it short
- "pronunciation" (string, optional): how to say the name, if text-to-speech would get it wrong (e.g. "R D L" for "RDL")
- "notes" (string, optional): form cues or details shown on screen

Block types:

- "timer": counts down. Needs "seconds" (whole number, at least 1). Optional "leadSeconds" (default 3): a get-ready countdown before the timer starts; use 0 to start straight away.
- "reps": a set of reps that waits for me to tap Continue. Needs "reps" (whole number). Optional "sequence": "once" (default) or "each side" for one-sided exercises, which runs the reps for the left side then the right.
- "pause": waits for me to tap Continue, e.g. to set up equipment or for untimed holds. With optional "seconds" (whole number, at least 1) it's a timed rest instead: it counts down while showing and announcing the next exercise, so don't announce what's next yourself, then moves on.
- "message": reads out "message" (string, required) then moves on, e.g. an announcement like "Last round!".

Optional "pacing" on timer, reps and pause blocks (not timed rests) plays a rhythm to move to: { "enabled": true, "tempo": [lower, pause, lift, pause] } in seconds per phase, e.g. [3, 1, 1, 0] for a 3-1-1-0 tempo. A paced reps block moves on by itself once the reps are done. Only add pacing if I ask for a tempo.

There are no loops: write out each set and round as its own blocks, and add rest between them as "pause" blocks named "Rest" with "seconds". Don't include "id" fields.

## Example

\`\`\`json
{
  "name": "🏋️ Quick strength",
  "description": "Two rounds of squats and push-ups",
  "blocks": [
    { "type": "message", "name": "Intro", "message": "Two rounds. Let's go!" },
    { "type": "reps", "name": "Squats", "reps": 15, "pacing": { "enabled": true, "tempo": [3, 1, 1, 0] } },
    { "type": "pause", "name": "Rest", "seconds": 30 },
    { "type": "reps", "name": "Push-ups", "reps": 10, "notes": "Keep elbows tucked" },
    { "type": "pause", "name": "Rest", "seconds": 30 },
    { "type": "message", "name": "Last round", "message": "Last round!" },
    { "type": "reps", "name": "Squats", "reps": 15, "pacing": { "enabled": true, "tempo": [3, 1, 1, 0] } },
    { "type": "pause", "name": "Rest", "seconds": 30 },
    { "type": "reps", "name": "Push-ups", "reps": 10, "notes": "Keep elbows tucked" },
    { "type": "reps", "name": "Side plank dips", "reps": 8, "sequence": "each side" },
    { "type": "timer", "name": "Plank", "seconds": 45 }
  ]
}
\`\`\`
`

export type AiProgramsResult =
  { success: true; programs: Program[] } | { success: false; error: string }

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value)

/** The JSON in a reply, whether it's bare, fenced, or surrounded by text. */
const extractJson = (text: string): string => {
  // The opening fence ends its line, so "a ```json code block" in prose isn't one
  const fenced = text.match(/```(?:json)?[ \t]*\r?\n([\s\S]*?)```/i)
  if (fenced) return fenced[1].trim()

  const start = text.search(/[[{]/)
  if (start === -1) return text.trim()
  const end = Math.max(text.lastIndexOf("}"), text.lastIndexOf("]"))
  return text.slice(start, end + 1)
}

/** Drops ids so imported programs and blocks never clash with existing ones. */
const withoutIds = (program: unknown) => {
  if (!isObject(program)) return program
  const { id: _id, ...rest } = program
  return {
    ...rest,
    blocks: Array.isArray(rest.blocks)
      ? rest.blocks.map(block => {
          if (!isObject(block)) return block
          const { id: _blockId, ...blockRest } = block
          return blockRest
        })
      : rest.blocks,
  }
}

/**
 * Reads one program, or a list of them, from text pasted from an AI chat.
 * Every program must be valid, and each gets fresh ids.
 */
export const parseAiPrograms = (text: string): AiProgramsResult => {
  if (!text.trim()) return { success: false, error: "Paste the AI's reply" }

  let data: unknown
  try {
    data = JSON.parse(extractJson(text))
  } catch {
    return { success: false, error: "Couldn't find valid JSON in that text" }
  }

  const list = Array.isArray(data) ? data : [data]
  if (list.length === 0) {
    return { success: false, error: "There are no programs in that JSON" }
  }

  const programs: Program[] = []
  for (const [index, raw] of list.entries()) {
    const parsed = ProgramSchema.safeParse(withoutIds(raw))
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      const where = issue.path.length ? ` at ${issue.path.join(".")}` : ""
      const which = list.length > 1 ? `Program ${index + 1}: ` : ""
      return { success: false, error: `${which}${issue.message}${where}` }
    }
    if (parsed.data.blocks.length === 0) {
      const which = list.length > 1 ? `Program ${index + 1}` : "The program"
      return { success: false, error: `${which} has no blocks` }
    }
    programs.push(parsed.data)
  }

  return { success: true, programs }
}
