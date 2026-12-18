import React, { useEffect, useState } from "react"
import {
  Button,
  Flex,
  FormControl,
  FormErrorMessage,
  IconButton,
  Input,
} from "@chakra-ui/react"
import { EditIcon, ExternalLinkIcon, LinkIcon } from "@chakra-ui/icons"

import { ProgramUrlSchema } from "lib/types"

interface ProgramLinkProps {
  url?: string
  /** Called with a valid link, or an empty string to remove it. */
  onChange: (url: string) => void
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return url
  }
}

/** A link to follow along with, such as a workout video. */
const ProgramLink = ({ url, onChange }: ProgramLinkProps) => {
  const [isEditing, setIsEditing] = useState(false)
  const [value, setValue] = useState(url ?? "")
  const [isInvalid, setIsInvalid] = useState(false)

  useEffect(() => setValue(url ?? ""), [url])

  const save = () => {
    const trimmed = value.trim()
    if (trimmed && !ProgramUrlSchema.safeParse(trimmed).success) {
      setIsInvalid(true)
      return
    }
    setIsInvalid(false)
    setIsEditing(false)
    if (trimmed !== (url ?? "")) onChange(trimmed)
  }

  const cancel = () => {
    setValue(url ?? "")
    setIsInvalid(false)
    setIsEditing(false)
  }

  if (isEditing)
    return (
      <FormControl isInvalid={isInvalid} px={4}>
        <Input
          type="url"
          inputMode="url"
          placeholder="https://www.youtube.com/watch?v=…"
          aria-label="Link"
          autoFocus
          value={value}
          onChange={e => {
            setValue(e.target.value)
            setIsInvalid(false)
          }}
          onBlur={save}
          onKeyDown={e => {
            if (e.key === "Enter") save()
            if (e.key === "Escape") cancel()
          }}
        />
        <FormErrorMessage>
          Enter a full web address, starting with https://
        </FormErrorMessage>
      </FormControl>
    )

  if (!url)
    return (
      <Flex justify="center">
        <Button
          variant="ghost"
          size="sm"
          color="gray.500"
          fontWeight="normal"
          leftIcon={<LinkIcon />}
          onClick={() => setIsEditing(true)}
        >
          Add link
        </Button>
      </Flex>
    )

  return (
    <Flex justify="center" align="center" gap={1} px={4}>
      <Button
        as="a"
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        variant="outline"
        size="sm"
        fontWeight="normal"
        rightIcon={<ExternalLinkIcon />}
        minW={0}
      >
        <span
          style={{
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {hostOf(url)}
        </span>
      </Button>
      <IconButton
        aria-label="Edit link"
        variant="ghost"
        size="sm"
        color="gray.500"
        icon={<EditIcon />}
        onClick={() => setIsEditing(true)}
      />
    </Flex>
  )
}

export default ProgramLink
