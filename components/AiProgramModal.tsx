import React, { useState } from "react"
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalCloseButton,
  ModalBody,
  ModalFooter,
  Button,
  Textarea,
  Text,
  VStack,
  HStack,
  Collapse,
  Heading,
  useClipboard,
} from "@chakra-ui/react"
import { CheckIcon, CopyIcon } from "@chakra-ui/icons"

import { AI_PROMPT, parseAiPrograms } from "lib/aiPrompt"
import type { Program } from "lib/types"

interface AiProgramModalProps {
  isOpen: boolean
  onClose: () => void
  onImport: (programs: Program[]) => void
}

const AiProgramModal = ({ isOpen, onClose, onImport }: AiProgramModalProps) => {
  const [reply, setReply] = useState("")
  const [showPrompt, setShowPrompt] = useState(false)
  const { onCopy, hasCopied } = useClipboard(AI_PROMPT)

  const result = parseAiPrograms(reply)
  const programs = result.success ? result.programs : []

  const handleClose = () => {
    setReply("")
    setShowPrompt(false)
    onClose()
  }

  const handleImport = () => {
    if (!result.success) return
    onImport(result.programs)
    handleClose()
  }

  return (
    <Modal isOpen={isOpen} onClose={handleClose} size="lg">
      <ModalOverlay />
      <ModalContent mx={4}>
        <ModalHeader>Create a program with AI</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <VStack spacing={6} alignItems="stretch">
            <VStack spacing={3} alignItems="stretch">
              <Heading size="sm">1. Copy the prompt</Heading>
              <Text color="gray.400" fontSize="sm">
                Paste it into any AI chat, then describe the program you want.
              </Text>
              <HStack>
                <Button
                  flex="1"
                  leftIcon={hasCopied ? <CheckIcon /> : <CopyIcon />}
                  onClick={onCopy}
                >
                  {hasCopied ? "Copied" : "Copy prompt"}
                </Button>
                <Button variant="ghost" onClick={() => setShowPrompt(s => !s)}>
                  {showPrompt ? "Hide" : "Show"}
                </Button>
              </HStack>
              <Collapse in={showPrompt} animateOpacity>
                <Textarea
                  value={AI_PROMPT}
                  isReadOnly
                  rows={8}
                  fontSize="xs"
                  fontFamily="mono"
                  onFocus={e => e.target.select()}
                />
              </Collapse>
            </VStack>

            <VStack spacing={3} alignItems="stretch">
              <Heading size="sm">2. Paste the reply</Heading>
              <Text color="gray.400" fontSize="sm">
                Paste the code block the AI gives you.
              </Text>
              <Textarea
                value={reply}
                onChange={e => setReply(e.target.value)}
                placeholder='{ "name": "...", "blocks": [...] }'
                rows={6}
                fontFamily="mono"
                fontSize="sm"
                isInvalid={!!reply.trim() && !result.success}
              />
              {reply.trim() && !result.success && (
                <Text color="red.300" fontSize="sm">
                  {result.error}
                </Text>
              )}
              {programs.length > 0 && (
                <Text color="green.300" fontSize="sm">
                  Ready to add{" "}
                  {programs
                    .map(p => `${p.name} (${p.blocks.length} blocks)`)
                    .join(", ")}
                </Text>
              )}
            </VStack>
          </VStack>
        </ModalBody>
        <ModalFooter>
          <Button variant="ghost" mr={3} onClick={handleClose}>
            Cancel
          </Button>
          <Button
            colorScheme="blue"
            isDisabled={!result.success}
            onClick={handleImport}
          >
            {programs.length > 1
              ? `Add ${programs.length} programs`
              : "Add program"}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  )
}

export default AiProgramModal
