/*
 * Sticky hover styles on touch screens. `@media (hover: none)` turns them off
 * on most phones, but some (e.g. Samsung) wrongly report they can hover, so
 * the first touch also marks <html> with a `touch` class.
 * https://github.com/chakra-ui/chakra-ui/issues/6173
 */

export const TOUCH_CLASS = "touch"

/** Styles for devices used by touch, to undo hover styles on. */
export const onTouch = <T>(styles: T) => ({
  "@media(hover: none)": styles,
  [`html.${TOUCH_CLASS} &`]: styles,
})

/** Marks <html> once the screen is touched. Returns a cleanup function. */
export const detectTouch = () => {
  const mark = () => document.documentElement.classList.add(TOUCH_CLASS)
  window.addEventListener("touchstart", mark, { once: true, passive: true })
  return () => window.removeEventListener("touchstart", mark)
}
