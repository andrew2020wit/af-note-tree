import { findLinkIndex, readSelection, readText, writeSelection, writeText } from './node-text';

describe('text of a node on the page', () => {
  let element: HTMLElement;

  beforeEach(() => {
    element = document.createElement('div');
    document.body.append(element);
  });

  afterEach(() => element.remove());

  it('keeps the page as it is when the text is the same', () => {
    writeText(element, { text: 'Text' });
    const textNode = element.firstChild;
    writeText(element, { text: 'Text' });

    expect(element.firstChild).toBe(textNode);
    expect(readText(element)).toBe('Text');
  });

  it('gives an empty node a line break', () => {
    writeText(element, { text: 'Text' });
    writeText(element, { text: '' });

    expect(element.childNodes).toHaveLength(1);
    expect(element.firstChild).toBeInstanceOf(HTMLBRElement);
    expect(readText(element)).toBe('');
  });

  it('joins text that the browser has split', () => {
    element.append('Te', 'xt');
    writeText(element, { text: 'Text' });

    expect(element.childNodes).toHaveLength(1);
  });

  it('reads and writes the selection in both directions', () => {
    writeText(element, { text: 'Text' });
    writeSelection(element, { anchorOffset: 3, focusOffset: 1 });

    expect(readSelection(element)).toEqual({ anchorOffset: 3, focusOffset: 1 });
  });

  it('reads the selection in split text and in an empty node', () => {
    element.append('Te', 'xt');
    document.getSelection()?.collapse(element.lastChild, 1);
    expect(readSelection(element)).toEqual({ anchorOffset: 3, focusOffset: 3 });

    writeText(element, { text: '' });
    writeSelection(element, { anchorOffset: 0, focusOffset: 0 });
    expect(readSelection(element)).toEqual({ anchorOffset: 0, focusOffset: 0 });
  });

  it('puts bold parts into their own elements', () => {
    writeText(element, { text: 'One two', boldRanges: [{ start: 4, end: 7 }] });
    const boldElement = element.querySelector('b');

    expect([...element.childNodes].map((node) => node.nodeName)).toEqual(['#text', 'B']);
    expect(boldElement?.textContent).toBe('two');

    writeText(element, { text: 'One two', boldRanges: [{ start: 4, end: 7 }] });
    expect(element.querySelector('b')).toBe(boldElement);

    writeText(element, { text: 'One two' });
    expect(element.querySelector('b')).toBeNull();
    expect(readText(element)).toBe('One two');
  });

  it('puts every link into one element without attributes', () => {
    const links = [
      { start: 0, end: 3, noteId: 'k3f9x2ab' },
      { start: 3, end: 5, noteId: 'p7m1q8zd' },
    ];
    writeText(element, { text: 'One two', boldRanges: [{ start: 1, end: 4 }], links });
    const linkElements = [...element.querySelectorAll('a')];

    expect(linkElements.map((linkElement) => linkElement.textContent)).toEqual(['One', ' t']);
    expect(linkElements.flatMap((linkElement) => linkElement.getAttributeNames())).toEqual([]);
    expect(findLinkIndex(element, linkElements[1]!.querySelector('b')!)).toBe(1);
    expect(findLinkIndex(element, element)).toBe(-1);

    for (let offset = 0; offset <= 7; offset++) {
      writeSelection(element, { anchorOffset: offset, focusOffset: 7 - offset });
      expect(readSelection(element)).toEqual({ anchorOffset: offset, focusOffset: 7 - offset });
    }
  });

  it('removes elements that the browser has added', () => {
    const spanElement = document.createElement('span');
    spanElement.append('Text');
    element.append(spanElement);
    writeText(element, { text: 'Text' });

    expect(element.childElementCount).toBe(0);
  });

  it('never makes elements from the text', () => {
    const text = '<img src=x onerror="alert(1)"><b>a</b>';
    writeText(element, { text, boldRanges: [{ start: 0, end: 10 }] });

    expect(readText(element)).toBe(text);
    expect([...element.querySelectorAll('*')].map(({ tagName }) => tagName)).toEqual(['B']);
  });

  it('reads and writes the selection in text with bold parts', () => {
    writeText(element, { text: 'One two three', boldRanges: [{ start: 4, end: 7 }] });

    for (let offset = 0; offset <= 13; offset++) {
      writeSelection(element, { anchorOffset: offset, focusOffset: 13 - offset });
      expect(readSelection(element)).toEqual({ anchorOffset: offset, focusOffset: 13 - offset });
    }
  });

  it('ignores a selection somewhere else', () => {
    document.getSelection()?.collapse(document.body, 0);

    expect(readSelection(element)).toBeNull();
  });
});
