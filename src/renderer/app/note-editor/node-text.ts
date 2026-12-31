import { Directive, effect, ElementRef, inject, input } from '@angular/core';

import { type FormattedText, splitIntoSegments } from '../../../core';
import { findTextPosition } from './text-position';

export interface TextOffsets {
  anchorOffset: number;
  focusOffset: number;
}

/**
 * Text of a node on the page. The browser changes the active node by itself while the user
 * types, so an Angular text binding cannot be used here. The text is written only when it
 * differs from the page: writing it would interrupt an input method.
 *
 * Text gets to the page only as text nodes, never as HTML, so nothing in it can run as code.
 */
@Directive({ selector: '[appNodeText]' })
export class NodeText {
  readonly text = input.required<FormattedText>({ alias: 'appNodeText' });

  constructor() {
    const { nativeElement } = inject<ElementRef<HTMLElement>>(ElementRef);

    effect(() => writeText(nativeElement, this.text()));
  }
}

export function readText(element: HTMLElement): string {
  return element.textContent;
}

/**
 * Leaves one text node for each part of the text, inside `<b>` when it is bold. An empty element gets
 * a line break, which gives it its height.
 */
export function writeText(element: HTMLElement, formattedText: FormattedText): void {
  const nodes = createNodes(formattedText);
  const { childNodes } = element;
  const isSame =
    childNodes.length === nodes.length &&
    nodes.every((node, i) => node.isEqualNode(childNodes[i]!));

  if (!isSame) {
    element.replaceChildren(...nodes);
  }
}

function createNodes(formattedText: FormattedText): Node[] {
  if (formattedText.text === '') {
    return [document.createElement('br')];
  }

  return splitIntoSegments(formattedText).map(({ text, isBold }) => {
    const textNode = document.createTextNode(text);

    if (!isBold) {
      return textNode;
    }

    const boldElement = document.createElement('b');
    boldElement.append(textNode);

    return boldElement;
  });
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

  const selection = document.getSelection();
  const anchor = findTextPosition(element, anchorOffset);
  const focus = findTextPosition(element, focusOffset);

  if (anchor && focus) {
    selection?.setBaseAndExtent(anchor.textNode, anchor.offset, focus.textNode, focus.offset);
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
