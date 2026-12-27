import { Directive, effect, ElementRef, inject, input } from '@angular/core';

export interface TextOffsets {
  anchorOffset: number;
  focusOffset: number;
}

/**
 * Text of a node on the page. The browser changes the active node by itself while the user
 * types, so an Angular text binding cannot be used here. The text is written only when it
 * differs from the page: writing it would interrupt an input method.
 */
@Directive({ selector: '[appNodeText]' })
export class NodeText {
  readonly text = input.required<string>({ alias: 'appNodeText' });

  constructor() {
    const { nativeElement } = inject<ElementRef<HTMLElement>>(ElementRef);

    effect(() => writeText(nativeElement, this.text()));
  }
}

export function readText(element: HTMLElement): string {
  return element.textContent;
}

/** Leaves one text node, or a line break that gives an empty element its height. */
export function writeText(element: HTMLElement, text: string): void {
  const { firstChild, childNodes } = element;
  const isExpectedNode = text === '' ? firstChild instanceof HTMLBRElement : isTextNode(firstChild);

  if (childNodes.length === 1 && isExpectedNode && readText(element) === text) {
    return;
  }

  element.replaceChildren(text === '' ? document.createElement('br') : text);
}

/** The browser selection as offsets in the text, or `null` when it is somewhere else. */
export function readSelection(element: HTMLElement): TextOffsets | null {
  const selection = document.getSelection();

  if (
    !selection?.anchorNode ||
    !selection.focusNode ||
    !element.contains(selection.anchorNode) ||
    !element.contains(selection.focusNode)
  ) {
    return null;
  }

  return {
    anchorOffset: findTextOffset(element, selection.anchorNode, selection.anchorOffset),
    focusOffset: findTextOffset(element, selection.focusNode, selection.focusOffset),
  };
}

export function writeSelection(
  element: HTMLElement,
  { anchorOffset, focusOffset }: TextOffsets,
): void {
  const currentOffsets = readSelection(element);

  if (currentOffsets?.anchorOffset === anchorOffset && currentOffsets.focusOffset === focusOffset) {
    return;
  }

  const { firstChild } = element;
  const selection = document.getSelection();

  if (isTextNode(firstChild)) {
    selection?.setBaseAndExtent(firstChild, anchorOffset, firstChild, focusOffset);
  } else {
    selection?.collapse(element, 0);
  }
}

function findTextOffset(element: HTMLElement, node: Node, offset: number): number {
  if (isTextNode(node) && node === element.firstChild) {
    return offset;
  }

  const range = document.createRange();
  range.setStart(element, 0);
  range.setEnd(node, offset);

  return range.toString().length;
}

function isTextNode(node: Node | null): node is Text {
  return node?.nodeType === Node.TEXT_NODE;
}
