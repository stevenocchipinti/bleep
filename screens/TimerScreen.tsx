import { useEffect, useState } from "react"
import CircularProgressBar from "components/CircularProgressBar"
import ContinueButton from "components/ContinueButton"
import { SwipeableChild, FooterButton } from "components/SwipeableView"
import {
  ArrowBackIcon,
  LockIcon,
  SettingsIcon,
  UnlockIcon,
} from "@chakra-ui/icons"
import {
  IconButton,
  Heading,
  Text,
  Flex,
  Box,
  Button,
  Menu,
  MenuButton,
  MenuDivider,
  MenuGroup,
  MenuItem,
  MenuList,
} from "@chakra-ui/react"

import { Block, ProgramSchema } from "lib/types"
import useWakeLock from "lib/useWakeLock"
import { useTimerActor } from "lib/useTimerMachine"
import {
  PauseIcon,
  PlayIcon,
  StopIcon,
  RewindIcon,
  FastForwardIcon,
  ExclamationIcon,
  NotesIcon,
  SpeakerIcon,
  AdjustmentsIcon,
} from "components/icons"
import { blockTimes, currentProgramFrom, isEachSide } from "lib/timerMachine"
import { motion } from "framer-motion"
import NotesModal from "components/NotesModal"
import PacingRing from "components/PacingRing"
import { currentPacingFraction, tempoOf } from "lib/pacing"
import { unlockAudio } from "lib/audio"

const Body = motion(Flex)

interface TimerScreenProps {
  goBack: () => void
  openSettingsModal: () => void
}
const TimerScreen = ({ goBack, openSettingsModal }: TimerScreenProps) => {
  const [notesModalOpen, setNotesModalOpen] = useState(false)

  const {
    wakeLockEnabled,
    wakeLockSupported,
    toggleWakeLock,
    enableWakeLock,
    disableWakeLock,
  } = useWakeLock()

  const { state, is, send } = useTimerActor()
  // console.log(JSON.stringify(state.value))
  // console.table(state.context)

  const isRunning = is("running")

  useEffect(() => {
    isRunning ? enableWakeLock() : disableWakeLock()
  }, [disableWakeLock, enableWakeLock, isRunning])

  const { program } = currentProgramFrom(state.context)
  if (!program) return null
  const isValid = ProgramSchema.safeParse(program).success

  const { currentBlockIndex } = state.context
  const blocks = program.blocks.filter(b => !b.disabled)

  const currentBlock: Block | null =
    blocks.length > 0 ? blocks[currentBlockIndex] : null
  const tempo = tempoOf(currentBlock)
  // Paced reps move on by themselves, so there's nothing to continue
  const pacedReps = currentBlock?.type === "reps" && !!tempo
  const soundEnabled = state.context.settings.soundEnabled

  // How far through the current side's reps, following the pacing clock
  const sideFraction = () => {
    if (is("Pacing reps")) return currentPacingFraction() ?? 0
    const total = currentBlock ? blockTimes(currentBlock).seconds : 0
    return is("paused") && total > 0
      ? 1 - state.context.secondsRemaining / total
      : 0
  }

  // Inside the pacing ring it's sized to fit; otherwise as it always was
  const visual = (size?: number) =>
    currentBlock?.type === "timer" ? (
      size ? (
        <Box w={`${size}px`}>
          <CircularProgressBar />
        </Box>
      ) : (
        <CircularProgressBar />
      )
    ) : currentBlock?.type === "pause" || currentBlock?.type === "reps" ? (
      <ContinueButton
        showSideIndicators={isEachSide(currentBlock)}
        currentSide={state.context.currentSide}
        size={size ?? 300}
        showButton={!pacedReps}
        sideFraction={pacedReps ? sideFraction : undefined}
      />
    ) : null

  return (
    <SwipeableChild
      header={
        <>
          <IconButton
            aria-label="Back"
            variant="ghost"
            icon={<ArrowBackIcon />}
            isDisabled={is("running")}
            onClick={goBack}
            fontSize="xl"
          />
          <Heading fontWeight="thin" textAlign="center" as="h1">
            {program.name}
          </Heading>
          {/* Laid out like the program menu on the previous screen */}
          <Menu>
            <MenuButton
              as={IconButton}
              aria-label="Options"
              icon={<AdjustmentsIcon shifted={wakeLockEnabled} boxSize={6} />}
              variant="outline"
            />
            <MenuList>
              <MenuGroup>
                <MenuItem
                  icon={<SpeakerIcon off={soundEnabled} boxSize={4} />}
                  onClick={() =>
                    send({ type: "SET_SOUND_ENABLED", enabled: !soundEnabled })
                  }
                >
                  {soundEnabled ? "Mute sound" : "Unmute sound"}
                </MenuItem>
                <MenuItem
                  icon={wakeLockEnabled ? <UnlockIcon /> : <LockIcon />}
                  isDisabled={!wakeLockSupported}
                  onClick={toggleWakeLock}
                >
                  {wakeLockEnabled ? "Let screen sleep" : "Keep screen on"}
                </MenuItem>
              </MenuGroup>
              <MenuDivider />
              <MenuGroup>
                <MenuItem onClick={openSettingsModal} icon={<SettingsIcon />}>
                  Settings
                </MenuItem>
              </MenuGroup>
            </MenuList>
          </Menu>
        </>
      }
      showProgress
      footer={
        <>
          <FooterButton
            variant="ghost"
            isDisabled={!state.can({ type: "PREVIOUS" })}
            onClick={() => send("PREVIOUS")}
          >
            <RewindIcon maxH={7} />
          </FooterButton>

          <FooterButton
            variant="ghost"
            isDisabled={!state.can({ type: "RESET" })}
            onClick={() => send("RESET")}
          >
            <StopIcon maxH={7} />
          </FooterButton>

          {state.can({ type: "PAUSE" }) ? (
            <FooterButton
              variant="ghost"
              isDisabled={blocks.length === 0 || is("Awaiting continue")}
              onClick={() => send("PAUSE")}
            >
              <PauseIcon maxH={7} />
            </FooterButton>
          ) : (
            <FooterButton
              variant="ghost"
              isDisabled={!state.can({ type: "START" })}
              onClick={() => {
                // Mobile browsers only allow sound that a tap started
                unlockAudio()
                send("START")
              }}
            >
              <PlayIcon maxH={7} />
            </FooterButton>
          )}

          <FooterButton
            variant="ghost"
            isDisabled={!state.can({ type: "NEXT" })}
            onClick={() => send("NEXT")}
          >
            <FastForwardIcon maxH={7} />
          </FooterButton>
        </>
      }
    >
      <Body
        key={currentBlock?.id}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3 }}
        direction="column"
        justifyContent="space-evenly"
        flex={1}
        gap={6}
        px={8}
        py={4}
        position="relative"
      >
        {currentBlock && isValid ? (
          <>
            {tempo ? (
              <PacingRing
                tempo={tempo}
                reps={currentBlock.type === "reps" ? currentBlock.reps : null}
                active={isRunning}
                pausedAt={
                  is("paused")
                    ? blockTimes(currentBlock).seconds -
                      state.context.secondsRemaining
                    : null
                }
                labelInside={pacedReps}
                countIn={
                  is("Annoucing starting in") || is("Announcing countdown")
                    ? state.context.leadSecondsRemaining
                    : null
                }
              >
                {visual}
              </PacingRing>
            ) : (
              visual()
            )}

            <Heading
              display="flex"
              justifyContent="center"
              alignItems="center"
              flexGrow={1}
              size="3xl"
              textAlign="center"
            >
              {currentBlock.type === "reps" && `${currentBlock.reps}⨯ `}
              {currentBlock.name}
            </Heading>

            {currentBlock.type === "message" && (
              <Text
                display="flex"
                justifyContent="center"
                alignItems="center"
                textAlign="center"
                fontStyle="italic"
                fontSize="xl"
                bg="blackAlpha.300"
                p={8}
                borderRadius="3xl"
                flexGrow={1}
                position="relative"
                _before={{
                  display: "block",
                  position: "absolute",
                  content: "'❞'",
                  fontSize: "6rem",
                  opacity: 0.05,
                  top: 0,
                  left: "1.25rem",
                }}
              >
                {currentBlock.message}
              </Text>
            )}

            <Box display="flex" justifyContent="end" minH="2rem">
              {currentBlock.notes && (
                <Button
                  aria-label="View block notes"
                  leftIcon={<NotesIcon />}
                  onClick={() => setNotesModalOpen(true)}
                  variant="outline"
                  size="sm"
                >
                  Notes
                </Button>
              )}
            </Box>
          </>
        ) : (
          <ExclamationIcon stroke="red.200" />
        )}
      </Body>
      <NotesModal
        isOpen={notesModalOpen}
        onClose={() => setNotesModalOpen(false)}
        notes={currentBlock?.notes}
        onSave={notes => {
          send({
            type: "UPDATE_BLOCK_NOTES",
            // Notes are saved against the block's place in the whole program
            index: program.blocks.findIndex(b => b.id === currentBlock?.id),
            notes,
          })
        }}
        blockName={currentBlock?.name}
      />
    </SwipeableChild>
  )
}

export default TimerScreen
