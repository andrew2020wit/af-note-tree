/** Accepts unfinished text of an input method and a name that is still being typed. */
export function finishTextInput({ activeElement }: Document): void {
  if (activeElement instanceof HTMLElement) {
    activeElement.blur();
  }
}
