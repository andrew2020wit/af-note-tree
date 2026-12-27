import { readSelection, readText, writeSelection, writeText } from './node-text';

describe('text of a node on the page', () => {
  let element: HTMLElement;

  beforeEach(() => {
    element = document.createElement('div');
    document.body.append(element);
  });

  afterEach(() => element.remove());

  it('keeps the page as it is when the text is the same', () => {
    writeText(element, 'Text');
    const textNode = element.firstChild;
    writeText(element, 'Text');

    expect(element.firstChild).toBe(textNode);
    expect(readText(element)).toBe('Text');
  });

  it('gives an empty node a line break', () => {
    writeText(element, 'Text');
    writeText(element, '');

    expect(element.innerHTML).toBe('<br>');
    expect(readText(element)).toBe('');
  });

  it('joins text that the browser has split', () => {
    element.append('Te', 'xt');
    writeText(element, 'Text');

    expect(element.childNodes).toHaveLength(1);
  });

  it('reads and writes the selection in both directions', () => {
    writeText(element, 'Text');
    writeSelection(element, { anchorOffset: 3, focusOffset: 1 });

    expect(readSelection(element)).toEqual({ anchorOffset: 3, focusOffset: 1 });
  });

  it('reads the selection in split text and in an empty node', () => {
    element.append('Te', 'xt');
    document.getSelection()?.collapse(element.lastChild, 1);
    expect(readSelection(element)).toEqual({ anchorOffset: 3, focusOffset: 3 });

    writeText(element, '');
    writeSelection(element, { anchorOffset: 0, focusOffset: 0 });
    expect(readSelection(element)).toEqual({ anchorOffset: 0, focusOffset: 0 });
  });

  it('ignores a selection somewhere else', () => {
    document.getSelection()?.collapse(document.body, 0);

    expect(readSelection(element)).toBeNull();
  });
});
