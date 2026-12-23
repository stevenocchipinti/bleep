import React, { useEffect, useState } from "react"
import {
  ArrowBackIcon,
  HamburgerIcon,
  DeleteIcon,
  LinkIcon,
  CopyIcon,
  SettingsIcon,
  ArrowForwardIcon,
  CalendarIcon,
} from "@chakra-ui/icons"
import {
  IconButton,
  Menu,
  MenuButton,
  MenuList,
  MenuGroup,
  MenuItem,
  MenuDivider,
  Grid,
  Flex,
  Text,
  Button,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  FormControl,
  FormLabel,
  Input,
  Textarea,
  Switch,
  AlertDialog,
  AlertDialogBody,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogOverlay,
  Editable,
  EditableInput,
  EditablePreview,
  EditableTextarea,
  FormErrorMessage,
  FormHelperText,
  Box,
  InputGroup,
  InputRightElement,
} from "@chakra-ui/react"
import {
  BlockSchema,
  TimerBlock,
  PauseBlock,
  MessageBlock,
  TimerBlockSchema,
  PauseBlockSchema,
  RepsBlock,
  RepsBlockSchema,
  MessageBlockSchema,
  ProgramSchema,
  Pacing,
  isTimedPause,
} from "lib/types"
import { DragEndEvent } from "@dnd-kit/core"
import lzString from "lz-string"
import QRCode from "react-qr-code"
import { useDebouncedCallback } from "use-debounce"

import DndContext from "@/components/DndContext"
import CompletionHistoryModal from "@/components/CompletionHistoryModal"
import NotesModal from "@/components/NotesModal"

import CardButton from "@/components/CardButton"
import CategoryButton from "@/components/CategoryButton"
import TargetButton from "@/components/TargetButton"
import ColourButton from "@/components/ColourButton"
import ProgramLink from "@/components/ProgramLink"
import PacingFields from "@/components/PacingFields"
import { ChipTab } from "@/components/Chip"
import { DurationInput } from "@/components/DurationInput"
import { SwipeableChild, FooterButton } from "@/components/SwipeableView"
import SegmentedControl from "@/components/SegmentedControl"
import { useTimerActor } from "lib/useTimerMachine"
import { currentProgramFrom, isTimed, speakerFrom } from "lib/timerMachine"
import { completionMatcher, completionsToday, dailyGoal } from "lib/tracking"
import {
  ChatBubbleIcon,
  ShareIcon,
  SpeakerIcon,
  NotesIcon,
  CheckIcon,
} from "@/components/icons"

const OptionalIndicator = () => (
  <Text color="gray.400" fontSize="xs" ml={2} as="span">
    (optional)
  </Text>
)

const FlexTabPanel = ({ children }: { children: React.ReactNode }) => (
  <TabPanel px={0}>
    <Flex gap={4} direction="column">
      {children}
    </Flex>
  </TabPanel>
)

interface InputWithCustomPronunciationProps {
  defaultValue: string
  placeholder: string
  isDisabled?: boolean
  onChange?: (newText: string) => void
  onClick?: () => void
  isProvided: boolean
}
const InputWithCustomPronunciation = ({
  defaultValue,
  placeholder,
  isDisabled,
  onChange,
  onClick,
  isProvided,
}: InputWithCustomPronunciationProps) => (
  <InputGroup>
    <Input
      isDisabled={isDisabled}
      defaultValue={defaultValue}
      placeholder={placeholder}
      variant="filled"
      onChange={e => onChange?.(e.target.value)}
    />
    <InputRightElement>
      <IconButton
        variant="ghost"
        aria-label="Provide custom pronunciation"
        icon={<ChatBubbleIcon filled={isProvided} opacity={0.6} />}
        size="xs"
        onClick={onClick}
      />
    </InputRightElement>
  </InputGroup>
)

interface InputWithSpeechSynthProps {
  defaultValue: string
  placeholder: string
  isDisabled?: boolean
  onChange?: (newText: string) => void
}
const InputWithSpeechSynth = ({
  defaultValue,
  placeholder,
  isDisabled,
  onChange,
}: InputWithSpeechSynthProps) => {
  const { state } = useTimerActor()
  const speak = speakerFrom(state.context)
  const [text, setText] = useState(defaultValue)

  return (
    <InputGroup>
      <Input
        isDisabled={isDisabled}
        variant="filled"
        placeholder={placeholder}
        value={text}
        onChange={e => {
          setText(e.target.value)
          onChange?.(e.target.value)
        }}
      />
      <InputRightElement>
        <IconButton
          variant="ghost"
          aria-label="Speak"
          icon={<SpeakerIcon />}
          size="xs"
          onClick={() => speak(text)}
        />
      </InputRightElement>
    </InputGroup>
  )
}

interface ConfigScreenProps {
  openSettingsModal: () => void
  goBack: () => void
  goForward: () => void
}
const ConfigScreen = ({
  openSettingsModal,
  goBack,
  goForward,
}: ConfigScreenProps) => {
  const [currentBlock, setCurrentBlock] = useState<number | null>(null)

  // Pronunciation modal
  const [indexToSetPronunciation, setIndexToSetPronunciation] = useState<
    null | number
  >(null)
  const pronunciationCancelRef = React.useRef<any>()
  const [pronunciation, setPronunciation] = useState("")

  // Notes modal
  const [indexToSetNotes, setIndexToSetNotes] = useState<null | number>(null)
  const [notes, setNotes] = useState("")

  // Delete modal
  type ThingToDelete =
    { type: "block"; index: number } | { type: "program" } | null
  const [thingToDelete, setThingToDelete] = useState<ThingToDelete>(null)
  const deleteCancelRef = React.useRef<any>()

  // Program
  const { state, send } = useTimerActor()
  const { program, blocks } = currentProgramFrom(state.context)
  const { allPrograms, completions } = state.context
  const isValid = ProgramSchema.safeParse(program).success
  const goal = program ? dailyGoal(program) : 1
  const doneToday = program
    ? completionsToday(completions, program.id).length
    : 0
  const isCompletedToday = doneToday >= goal

  // Sharing
  interface ShareData {
    title: string
    text: string
    url: string
  }
  const [shareData, setShareData] = useState<ShareData | null>(null)
  const [shareModalIsOpen, setShareModalIsOpen] = useState(false)
  const [canUseShareAPI, setCanUseShareAPI] = useState(false)
  const shareCancelRef = React.useRef<any>()

  // History modal
  const [historyModalIsOpen, setHistoryModalIsOpen] = useState(false)
  useEffect(() => {
    setCanUseShareAPI(!!window.navigator?.share)

    if (isValid)
      setShareData({
        title: program?.name || "",
        text: program?.description || "",
        url: [
          window.location.origin,
          "/import?data=",
          lzString.compressToEncodedURIComponent(JSON.stringify(program)),
        ].join(""),
      })
  }, [isValid, program])

  const debouncedSend = useDebouncedCallback(message => {
    send(message)
  }, 100)

  if (program === null) return null

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (active?.id && over?.id && active.id !== over?.id) {
      send({
        type: "MOVE_BLOCK",
        fromIndex: program.blocks.findIndex(block => block.id === active.id),
        toIndex: program.blocks.findIndex(block => block.id === over.id),
      })
    }
  }

  const onDragStart = () => {
    setCurrentBlock(null)
  }

  return (
    <>
      <AlertDialog
        isOpen={indexToSetPronunciation !== null}
        leastDestructiveRef={pronunciationCancelRef}
        onClose={() => setIndexToSetPronunciation(null)}
        isCentered
      >
        <AlertDialogOverlay>
          <AlertDialogContent mx={4}>
            <AlertDialogHeader fontSize="lg" fontWeight="bold">
              Customise pronunciation
            </AlertDialogHeader>

            <AlertDialogBody>
              <Flex gap={4} direction="column">
                <Text mb={4}>
                  Specify alternative text for speech synthesis that is not
                  otherwise displayed.
                </Text>
                <FormControl>
                  <FormLabel>Name</FormLabel>
                  <InputWithSpeechSynth
                    isDisabled
                    defaultValue={
                      indexToSetPronunciation === null
                        ? ""
                        : program.blocks[indexToSetPronunciation].name
                    }
                    placeholder="Name"
                  />
                </FormControl>
                <FormControl>
                  <FormLabel>Pronunciation</FormLabel>
                  <InputWithSpeechSynth
                    defaultValue={
                      indexToSetPronunciation === null
                        ? ""
                        : program.blocks[indexToSetPronunciation]
                            ?.pronunciation ||
                          program.blocks[indexToSetPronunciation]?.name
                    }
                    placeholder="Pronunciation"
                    onChange={newText => setPronunciation(newText)}
                  />
                </FormControl>
              </Flex>
            </AlertDialogBody>

            <AlertDialogFooter mt={6}>
              <Button
                ref={pronunciationCancelRef}
                onClick={() => setIndexToSetPronunciation(null)}
              >
                Cancel
              </Button>
              <Button
                ref={pronunciationCancelRef}
                onClick={() => {
                  if (indexToSetPronunciation !== null) {
                    const block = program.blocks[indexToSetPronunciation]
                    send({
                      type: "UPDATE_BLOCK",
                      index: indexToSetPronunciation,
                      block: { ...block, pronunciation: undefined },
                    })
                    setIndexToSetPronunciation(null)
                  }
                }}
                ml={3}
              >
                Clear
              </Button>
              <Button
                colorScheme="teal"
                onClick={() => {
                  if (indexToSetPronunciation !== null) {
                    const block = program.blocks[indexToSetPronunciation]
                    send({
                      type: "UPDATE_BLOCK",
                      index: indexToSetPronunciation,
                      block: {
                        ...block,
                        pronunciation:
                          pronunciation === block.name
                            ? undefined
                            : pronunciation,
                      },
                    })
                    setIndexToSetPronunciation(null)
                  }
                }}
                ml={3}
              >
                Save
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialogOverlay>
      </AlertDialog>

      <AlertDialog
        isOpen={shareModalIsOpen}
        leastDestructiveRef={shareCancelRef}
        onClose={() => setShareModalIsOpen(false)}
        isCentered
      >
        <AlertDialogOverlay>
          <AlertDialogContent mx={4}>
            <AlertDialogHeader fontSize="lg" fontWeight="bold">
              Share {shareData?.title}
            </AlertDialogHeader>

            <AlertDialogBody>
              {shareData?.url && (
                <Flex direction="column" gap={4}>
                  <Text>{shareData?.text}</Text>
                  <QRCode
                    style={{ width: "100%", height: "100%" }}
                    bgColor="transparent"
                    fgColor="currentColor"
                    value={shareData.url}
                  />
                  <Input readOnly value={shareData.url} />
                </Flex>
              )}
            </AlertDialogBody>

            <AlertDialogFooter>
              <Button
                ref={shareCancelRef}
                onClick={() => setShareModalIsOpen(false)}
              >
                Close
              </Button>
              <Button
                colorScheme="teal"
                display={canUseShareAPI ? "flex" : "none"}
                onClick={() => {
                  if (shareData && canUseShareAPI) {
                    navigator.share(shareData).catch(console.error)
                  }
                }}
                ml={3}
                leftIcon={<ShareIcon width={5} height={5} />}
              >
                Share
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialogOverlay>
      </AlertDialog>

      <AlertDialog
        isOpen={!!thingToDelete}
        leastDestructiveRef={deleteCancelRef}
        onClose={() => setThingToDelete(null)}
        isCentered
      >
        <AlertDialogOverlay>
          <AlertDialogContent mx={4}>
            <AlertDialogHeader fontSize="lg" fontWeight="bold">
              Delete {thingToDelete?.type}
            </AlertDialogHeader>

            <AlertDialogBody>
              Are you sure you want to delete the {thingToDelete?.type}:{" "}
              <Text as="strong">
                {thingToDelete && thingToDelete.type === "block"
                  ? blocks[thingToDelete.index].name
                  : program.name}
              </Text>
              ?
            </AlertDialogBody>

            <AlertDialogFooter>
              <Button
                ref={deleteCancelRef}
                onClick={() => setThingToDelete(null)}
              >
                Cancel
              </Button>
              <Button
                colorScheme="red"
                onClick={() => {
                  if (thingToDelete === null) return
                  else if (thingToDelete.type === "block")
                    send({ type: "DELETE_BLOCK", index: thingToDelete.index })
                  else if (thingToDelete?.type === "program")
                    send({ type: "DELETE_PROGRAM" })

                  setThingToDelete(null)
                }}
                ml={3}
              >
                Delete
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialogOverlay>
      </AlertDialog>

      <SwipeableChild
        header={
          <>
            <IconButton
              aria-label="Back"
              variant="ghost"
              icon={<ArrowBackIcon />}
              onClick={goBack}
              fontSize="xl"
            />
            <Editable defaultValue={program.name} flex={1}>
              <EditablePreview
                fontSize="3xl"
                fontWeight="thin"
                textAlign="center"
                minH="full"
                minW="full"
                p={0}
                lineHeight={1.3}
                as="h1"
                bg={program.name ? undefined : "rgba(254, 178, 178, 0.16)"}
              />
              <EditableInput
                fontSize="3xl"
                fontWeight="thin"
                textAlign="center"
                required
                onChange={e =>
                  debouncedSend({
                    type: "RENAME_PROGRAM",
                    name: e.target.value,
                  })
                }
              />
            </Editable>
            <Menu>
              <MenuButton
                as={IconButton}
                aria-label="Options"
                icon={<HamburgerIcon />}
                variant="outline"
              />
              <MenuList>
                <MenuGroup>
                  <MenuItem
                    icon={<LinkIcon />}
                    isDisabled={!isValid}
                    onClick={() => setShareModalIsOpen(true)}
                  >
                    Share
                  </MenuItem>
                  <MenuItem
                    icon={<CalendarIcon />}
                    onClick={() => setHistoryModalIsOpen(true)}
                  >
                    History
                  </MenuItem>
                  <MenuItem
                    icon={<CopyIcon />}
                    onClick={() => send({ type: "DUPLICATE_PROGRAM" })}
                  >
                    Duplicate
                  </MenuItem>
                  <MenuItem
                    icon={<DeleteIcon />}
                    onClick={() => setThingToDelete({ type: "program" })}
                  >
                    Delete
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
        footer={
          blocks.length === 0 ? (
            <FooterButton
              variant="brand"
              span={4}
              onClick={() =>
                send({
                  type: "TOGGLE_PROGRAM_COMPLETION",
                  programId: program.id,
                })
              }
              leftIcon={
                isCompletedToday ? <CheckIcon filled boxSize={5} /> : undefined
              }
            >
              {isCompletedToday
                ? "Completed today"
                : goal > 1
                  ? `Mark complete (${doneToday}/${goal})`
                  : "Mark complete"}
            </FooterButton>
          ) : (
            <>
              <FooterButton
                variant="brand"
                span={3}
                onClick={goForward}
                rightIcon={<ArrowForwardIcon />}
              >
                Go
              </FooterButton>
              <FooterButton
                variant="outline"
                aria-label={
                  isCompletedToday ? "Completed today" : "Mark complete"
                }
                borderColor={isCompletedToday ? "green.400" : "whiteAlpha.300"}
                color={isCompletedToday ? "green.300" : "gray.300"}
                _hover={{
                  borderColor: isCompletedToday
                    ? "green.300"
                    : "whiteAlpha.500",
                }}
                onClick={() =>
                  send({
                    type: "TOGGLE_PROGRAM_COMPLETION",
                    programId: program.id,
                  })
                }
              >
                <CheckIcon
                  filled={isCompletedToday}
                  boxSize={6}
                  color={isCompletedToday ? "green.400" : undefined}
                />
              </FooterButton>
            </>
          )
        }
      >
        <Box my="auto">
          <Editable defaultValue={program.description} display="flex" flex={1}>
            <EditablePreview
              display="flex"
              alignItems="center"
              justifyContent="center"
              flexGrow={1}
              textAlign="center"
              fontSize="xl"
              p={4}
              pb={8}
            />
            <EditableTextarea
              display="flex"
              alignItems="center"
              justifyContent="center"
              flexGrow={1}
              textAlign="center"
              fontSize="xl"
              m={4}
              p={4}
              pb={8}
              required
              onChange={e =>
                debouncedSend({
                  type: "UPDATE_PROGRAM_DESCRIPTION",
                  description: e.target.value,
                })
              }
            />
          </Editable>
          <ProgramLink
            url={program.url}
            onChange={url => send({ type: "UPDATE_PROGRAM_URL", url })}
          />
        </Box>
        <Flex direction="column" gap={4} p={4} pb={0}>
          <CategoryButton
            value={program.category || ""}
            allCategories={[
              ...allPrograms
                .filter(p => p.category)
                .map(p => p.category!)
                .filter((cat, idx, arr) => arr.indexOf(cat) === idx),
            ]}
            onChange={(category: string) =>
              debouncedSend({
                type: "UPDATE_PROGRAM_CATEGORY",
                category,
              })
            }
            trackCategory={!!program.trackCategory}
            onTrackCategoryChange={on =>
              send({
                type: "UPDATE_PROGRAM_TRACKING",
                tracking: { trackCategory: on || undefined },
              })
            }
          />
          <Flex gap={2} align="center">
            <TargetButton
              program={program}
              onChange={tracking =>
                send({ type: "UPDATE_PROGRAM_TRACKING", tracking })
              }
            />
            <ColourButton
              value={program.color}
              onChange={color =>
                send({ type: "UPDATE_PROGRAM_TRACKING", tracking: { color } })
              }
            />
          </Flex>
          <DndContext
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            items={program.blocks.map(b => b.id)}
          >
            {program.blocks.map((block, index) => {
              const blockTypes = ["timer", "pause", "reps", "message"] as const
              const blockParseResults = BlockSchema.safeParse(block)
              const errors: Partial<Record<string, string[]>> =
                blockParseResults.success
                  ? {}
                  : blockParseResults.error.formErrors.fieldErrors

              const onTypeChange = (typeIndex: number) => {
                // Pacing carries over between the block types that have it
                const pacing = "pacing" in block ? block.pacing : undefined
                // So does how long it is, unless it still needs fixing
                const seconds =
                  isTimed(block) && block.seconds >= 1 ? block.seconds : null
                const newBlocks: {
                  timer: TimerBlock
                  pause: PauseBlock
                  reps: RepsBlock
                  message: MessageBlock
                } = {
                  timer: TimerBlockSchema.parse({
                    type: "timer",
                    name: block.name || "New timer block",
                    seconds: seconds ?? 30,
                    pacing,
                  }),
                  pause: PauseBlockSchema.parse({
                    type: "pause",
                    name: block.name || "New pause block",
                    // A paced timer is an exercise, so not a rest
                    seconds: pacing?.enabled
                      ? undefined
                      : (seconds ?? undefined),
                    pacing,
                  }),
                  reps: RepsBlockSchema.parse({
                    type: "reps",
                    name: block.name || "New reps block",
                    reps: 10,
                    pacing,
                  }),
                  message: MessageBlockSchema.parse({
                    type: "message",
                    name: block.name || "New message block",
                    message: "A message goes here",
                  }),
                }
                send({
                  type: "UPDATE_BLOCK",
                  index,
                  block: newBlocks[blockTypes[typeIndex]],
                })
              }

              const onNameChange = (name: string) => {
                if (block.name !== name)
                  debouncedSend({
                    type: "UPDATE_BLOCK",
                    index,
                    block: { ...block, name },
                  })
              }

              const onLeadSecondsChange = (newLeadSeconds: number) => {
                if (
                  block.type === "timer" &&
                  newLeadSeconds !== block.leadSeconds
                )
                  debouncedSend({
                    type: "UPDATE_BLOCK",
                    index,
                    block: {
                      ...block,
                      type: "timer",
                      leadSeconds: newLeadSeconds,
                    },
                  })
              }

              const onSecondsChange = (newSeconds: number) => {
                if (isTimed(block) && newSeconds !== block.seconds)
                  debouncedSend({
                    type: "UPDATE_BLOCK",
                    index,
                    block: { ...block, seconds: newSeconds },
                  })
              }

              const onContinueChange = (value: string) => {
                const timed = value === "timed"
                if (block.type !== "pause" || timed === isTimedPause(block))
                  return
                const unnamed = ["", "Untitled block", "New pause block"]
                send({
                  type: "UPDATE_BLOCK",
                  index,
                  block: {
                    ...block,
                    name:
                      timed && unnamed.includes(block.name)
                        ? "Rest"
                        : block.name,
                    seconds: timed ? 60 : undefined,
                  },
                })
              }

              const onRepsChange = (e: React.ChangeEvent<HTMLInputElement>) => {
                const reps = Number(e.target.value)
                // Only whole reps are saved: an invalid program in storage
                // would fail to load
                if (
                  block.type === "reps" &&
                  Number.isInteger(reps) &&
                  reps > 0 &&
                  reps !== block.reps
                )
                  debouncedSend({
                    type: "UPDATE_BLOCK",
                    index,
                    block: { ...block, reps },
                  })
              }

              const onSequenceChange = (sequence: string) => {
                if (block.type === "reps" && sequence !== block.sequence)
                  send({
                    type: "UPDATE_BLOCK",
                    index,
                    block: {
                      ...block,
                      sequence: sequence as "once" | "each side",
                    },
                  })
              }

              const onPacingChange = (pacing: Pacing) => {
                if (block.type !== "message")
                  debouncedSend({
                    type: "UPDATE_BLOCK",
                    index,
                    block: { ...block, pacing },
                  })
              }

              const onMessageChange = (
                e: React.ChangeEvent<HTMLTextAreaElement>,
              ) => {
                const message = e.target.value
                if (block.type === "message" && message !== block.message)
                  debouncedSend({
                    type: "UPDATE_BLOCK",
                    index,
                    block: {
                      ...block,
                      type: "message",
                      message,
                    },
                  })
              }

              const onDisabledChange = (
                e: React.ChangeEvent<HTMLInputElement>,
              ) => {
                const checked = e.target.checked
                send({
                  type: "UPDATE_BLOCK",
                  index,
                  block: {
                    ...block,
                    disabled: !checked,
                  },
                })
              }

              return (
                <CardButton
                  key={block.id}
                  id={block.id}
                  text={block.name}
                  seconds={isTimed(block) ? block.seconds : undefined}
                  timedPause={isTimedPause(block)}
                  reps={
                    block.type === "reps"
                      ? block.reps
                      : block.type === "pause" && !isTimedPause(block)
                        ? 0
                        : undefined
                  }
                  sequence={block.type === "reps" ? block.sequence : undefined}
                  message={block.type === "message"}
                  error={Object.keys(errors).length > 0}
                  disabled={block.disabled}
                  isExpanded={currentBlock === index}
                  onClick={() =>
                    setCurrentBlock(currentBlock === index ? null : index)
                  }
                >
                  <Tabs
                    index={blockTypes.indexOf(block.type)}
                    onChange={onTypeChange}
                    variant="unstyled"
                  >
                    <TabList
                      display="grid"
                      gridTemplateColumns="repeat(2, 1fr)"
                      gap={2}
                      py={2}
                    >
                      <ChipTab
                        m={0}
                        isDisabled={block.disabled}
                        colorScheme="blue"
                      >
                        Timer
                      </ChipTab>
                      <ChipTab
                        m={0}
                        isDisabled={block.disabled}
                        colorScheme="purple"
                      >
                        Pause
                      </ChipTab>
                      <ChipTab
                        m={0}
                        isDisabled={block.disabled}
                        colorScheme="orange"
                      >
                        Reps
                      </ChipTab>
                      <ChipTab
                        m={0}
                        isDisabled={block.disabled}
                        colorScheme="green"
                      >
                        Message
                      </ChipTab>
                    </TabList>
                    <TabPanels>
                      <FlexTabPanel>
                        <FormControl
                          isDisabled={block.disabled}
                          isInvalid={!!errors?.name}
                        >
                          <FormLabel>Name</FormLabel>
                          <InputWithCustomPronunciation
                            defaultValue={block.name}
                            placeholder="Name"
                            onChange={onNameChange}
                            isProvided={!!block.pronunciation}
                            onClick={() => setIndexToSetPronunciation(index)}
                          />

                          <FormErrorMessage>
                            {errors?.name?.join(" and ")}
                          </FormErrorMessage>
                        </FormControl>
                        <Grid templateColumns="1fr 1fr" gap={6}>
                          <FormControl
                            isDisabled={block.disabled}
                            isInvalid={!!errors?.seconds}
                          >
                            <FormLabel>Lead time</FormLabel>
                            <DurationInput
                              totalSeconds={
                                block.type === "timer" ? block.leadSeconds : 0
                              }
                              onChange={onLeadSecondsChange}
                            />
                            <FormErrorMessage>
                              {errors?.leadSeconds?.join(" and ")}
                            </FormErrorMessage>
                          </FormControl>
                          <FormControl
                            isDisabled={block.disabled}
                            isInvalid={!!errors?.seconds}
                          >
                            <FormLabel>Duration</FormLabel>
                            <DurationInput
                              totalSeconds={isTimed(block) ? block.seconds : 0}
                              onChange={onSecondsChange}
                            />
                            <FormErrorMessage>
                              {errors?.seconds?.join(" and ")}
                            </FormErrorMessage>
                          </FormControl>
                        </Grid>
                        <PacingFields
                          pacing={
                            block.type === "timer" ? block.pacing : undefined
                          }
                          isDisabled={block.disabled}
                          onChange={onPacingChange}
                        />
                      </FlexTabPanel>

                      <FlexTabPanel>
                        <FormControl
                          isDisabled={block.disabled}
                          isInvalid={!!errors?.name}
                        >
                          <FormLabel>Name</FormLabel>
                          <InputWithCustomPronunciation
                            // Shows the name that setting a time can give it
                            key={`${isTimedPause(block)}`}
                            defaultValue={block.name}
                            placeholder="Name"
                            onChange={onNameChange}
                            isProvided={!!block.pronunciation}
                            onClick={() => setIndexToSetPronunciation(index)}
                          />
                          <FormErrorMessage>
                            {errors?.name?.join(" and ")}
                          </FormErrorMessage>
                        </FormControl>
                        <FormControl isDisabled={block.disabled}>
                          <FormLabel>Continue</FormLabel>
                          <SegmentedControl
                            value={isTimedPause(block) ? "timed" : "tap"}
                            options={[
                              { value: "tap", label: "when I tap" },
                              { value: "timed", label: "after a set time" },
                            ]}
                            onChange={onContinueChange}
                          />
                        </FormControl>
                        {isTimedPause(block) ? (
                          <FormControl
                            isDisabled={block.disabled}
                            isInvalid={!!errors?.seconds}
                          >
                            <FormLabel>Duration</FormLabel>
                            <DurationInput
                              totalSeconds={block.seconds}
                              onChange={onSecondsChange}
                            />
                            <FormHelperText>
                              Shows the next exercise while you rest
                            </FormHelperText>
                            <FormErrorMessage>
                              {errors?.seconds?.join(" and ")}
                            </FormErrorMessage>
                          </FormControl>
                        ) : (
                          <PacingFields
                            pacing={
                              block.type === "pause" ? block.pacing : undefined
                            }
                            showLeadTime
                            isDisabled={block.disabled}
                            onChange={onPacingChange}
                          />
                        )}
                      </FlexTabPanel>

                      <FlexTabPanel>
                        <FormControl
                          isDisabled={block.disabled}
                          isInvalid={!!errors?.name}
                        >
                          <FormLabel>Name</FormLabel>
                          <InputWithCustomPronunciation
                            defaultValue={block.name}
                            placeholder="Name"
                            onChange={onNameChange}
                            isProvided={!!block.pronunciation}
                            onClick={() => setIndexToSetPronunciation(index)}
                          />
                          <FormErrorMessage>
                            {errors?.name?.join(" and ")}
                          </FormErrorMessage>
                        </FormControl>
                        <Grid templateColumns="1fr 1fr" gap={6}>
                          <FormControl
                            isDisabled={block.disabled}
                            isInvalid={!!errors?.reps}
                          >
                            <FormLabel>Reps</FormLabel>
                            <Input
                              defaultValue={
                                block.type === "reps" ? block.reps : ""
                              }
                              type="number"
                              inputMode="numeric"
                              min={1}
                              placeholder="Reps"
                              variant="filled"
                              onChange={onRepsChange}
                            />
                            <FormErrorMessage>
                              {errors?.reps?.join(" and ")}
                            </FormErrorMessage>
                          </FormControl>
                          <FormControl isDisabled={block.disabled}>
                            <FormLabel>Sequence</FormLabel>
                            <SegmentedControl
                              value={
                                block.type === "reps" ? block.sequence : "once"
                              }
                              options={[
                                { value: "once", label: "once" },
                                { value: "each side", label: "each side" },
                              ]}
                              onChange={onSequenceChange}
                            />
                          </FormControl>
                        </Grid>
                        <PacingFields
                          pacing={
                            block.type === "reps" ? block.pacing : undefined
                          }
                          showLeadTime
                          isDisabled={block.disabled}
                          onChange={onPacingChange}
                        />
                      </FlexTabPanel>

                      <FlexTabPanel>
                        <FormControl
                          isDisabled={block.disabled}
                          isInvalid={!!errors?.name}
                        >
                          <FormLabel>Name</FormLabel>
                          <InputWithCustomPronunciation
                            defaultValue={block.name}
                            placeholder="Name"
                            onChange={onNameChange}
                            isProvided={!!block.pronunciation}
                            onClick={() => setIndexToSetPronunciation(index)}
                          />
                          <FormErrorMessage>
                            {errors?.name?.join(" and ")}
                          </FormErrorMessage>
                        </FormControl>
                        <FormControl
                          isDisabled={block.disabled}
                          isInvalid={!!errors?.message}
                        >
                          <FormLabel>Message</FormLabel>
                          <Textarea
                            defaultValue={
                              block.type === "message" ? block.message : ""
                            }
                            variant="filled"
                            placeholder="Message"
                            onChange={onMessageChange}
                          />
                          <FormErrorMessage>
                            {errors?.message?.join(" and ")}
                          </FormErrorMessage>
                        </FormControl>
                      </FlexTabPanel>
                      <Flex gap={4} justifyContent="space-between" mt={2}>
                        <Flex gap={2}>
                          <IconButton
                            variant="outline"
                            aria-label="Delete block"
                            icon={<DeleteIcon />}
                            onClick={() =>
                              setThingToDelete({ type: "block", index })
                            }
                          />
                          <IconButton
                            variant="outline"
                            aria-label="Duplicate block"
                            icon={<CopyIcon />}
                            onClick={() => {
                              send({ type: "DUPLICATE_BLOCK", index })
                            }}
                          />
                          <IconButton
                            variant="outline"
                            aria-label="Edit block notes"
                            icon={<NotesIcon hasNotes={!!block.notes} />}
                            onClick={() => {
                              setIndexToSetNotes(index)
                              setNotes(block.notes || "")
                            }}
                          />
                        </Flex>
                        <FormControl
                          display="flex"
                          alignItems="center"
                          flexBasis="fit-content"
                        >
                          <FormLabel htmlFor="email-alerts" mb="0">
                            Enabled
                          </FormLabel>
                          <Switch
                            defaultChecked={!block.disabled}
                            onChange={onDisabledChange}
                            id="email-alerts"
                          />
                        </FormControl>
                      </Flex>
                    </TabPanels>
                  </Tabs>
                </CardButton>
              )
            })}
            {blocks.length === 0 && (
              <Flex
                direction="column"
                align="center"
                justify="center"
                gap={3}
                py={10}
                px={4}
              >
                <Text fontSize="lg" fontWeight="500" color="gray.600">
                  No blocks yet
                </Text>
                <Text fontSize="md" textAlign="center" color="gray.500">
                  This program works as a habit tracker. Add blocks to build out
                  your full routine.
                </Text>
              </Flex>
            )}
            <Button
              variant="outline"
              onClick={() => {
                setCurrentBlock(program.blocks.length)
                send({ type: "ADD_BLOCK" })
              }}
            >
              Add block
            </Button>
          </DndContext>
        </Flex>
      </SwipeableChild>

      <CompletionHistoryModal
        isOpen={historyModalIsOpen}
        onClose={() => setHistoryModalIsOpen(false)}
        programId={program.id}
        programName={program.name}
        matches={completionMatcher(program, allPrograms)}
      />

      <NotesModal
        isOpen={indexToSetNotes !== null}
        onClose={() => {
          setIndexToSetNotes(null)
          setNotes("")
        }}
        notes={notes}
        onSave={notes => {
          if (indexToSetNotes !== null) {
            send({
              type: "UPDATE_BLOCK_NOTES",
              index: indexToSetNotes,
              notes,
            })
          }
        }}
        blockName={
          indexToSetNotes !== null
            ? program.blocks[indexToSetNotes]?.name
            : undefined
        }
      />
    </>
  )
}

export default ConfigScreen
