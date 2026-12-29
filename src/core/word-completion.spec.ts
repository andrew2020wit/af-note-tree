import { describe, expect, it } from 'vitest';

import { findLastWord, WordVocabulary } from './word-completion';

/** Completes the word as the editor does: the typed word is already a part of the text. */
function complete(typedWord: string, ...texts: string[]): string | null {
  const wordVocabulary = new WordVocabulary();

  for (const text of [...texts, typedWord]) {
    wordVocabulary.addText(text);
  }

  return wordVocabulary.findCompletion(typedWord);
}

describe('findLastWord', () => {
  it.each([
    ['Новая заметка', 'заметка'],
    ["нове об'єкт", "об'єкт"],
    ['(don’t', 'don’t'],
    ['кто-нибудь', 'нибудь'],
    ['за\u0301мок', 'за\u0301мок'],
    ['слово ', null],
    ['слово.', null],
    ['', null],
    ['abc123', null],
    ['123abc', null],
    ['snake_case', null],
  ])('finds the word at the end of "%s"', (text, word) => {
    expect(findLastWord(text)).toBe(word);
  });
});

describe('WordVocabulary', () => {
  it('suggests the common beginning of Russian forms', () => {
    const text = 'настройки настройка настройках настройки насовсем';

    expect(complete('нас', text)).toBe('тройк');
    expect(complete('настр', text)).toBe('ойк');
  });

  it('finds the common beginning when a vowel of the root comes and goes', () => {
    expect(complete('заме', 'заметка заметки заметку заметок заметками')).toBe('тк');
  });

  it('suggests the common beginning of Ukrainian forms', () => {
    expect(complete('біб', 'бібліотека бібліотеки бібліотеку')).toBe('ліотек');
    expect(complete("об'є", "об'єкт об'єкти об'єктами")).toBe('кт');
  });

  it('suggests the common beginning of English forms', () => {
    expect(complete('set', 'setting settings settings')).toBe('ting');
  });

  it('suggests the whole word when there is only one form', () => {
    expect(complete('нас', 'насовсем')).toBe('овсем');
  });

  it('suggests nothing after the common beginning: the user types the ending', () => {
    expect(complete('настройк', 'настройки настройка настройку')).toBeNull();
  });

  it('prefers what occurs most often', () => {
    expect(complete('пер', 'перенос перейти перейти перейти')).toBe('ейти');
  });

  it('suggests nothing when many different words begin like this', () => {
    expect(complete('про', 'проверка просьба прогулка проводник')).toBeNull();
    expect(complete('пров', 'проверка просьба прогулка проводник')).not.toBeNull();
  });

  it('suggests nothing after a finished word', () => {
    expect(complete('документ', 'документ документация')).toBeNull();
    expect(complete('Док', 'док документация')).toBeNull();
    expect(complete('The', 'the theory')).toBeNull();
  });

  it('needs three typed letters and adds at least two', () => {
    expect(complete('на', 'настройка')).toBeNull();
    expect(complete('настройк', 'настройка')).toBeNull();
    expect(complete('настрой', 'настройка')).toBe('ка');
  });

  it('finds words regardless of the case and keeps their usual spelling', () => {
    expect(complete('Нас', 'настройка')).toBe('тройка');
    expect(complete('jav', 'JavaScript JavaScript Javascript')).toBe('aScript');
    expect(complete('НАС', 'настройка')).toBe('ТРОЙКА');
  });

  it('leaves out words with digits', () => {
    expect(complete('пар', 'пароль1 1пароль пароль_2')).toBeNull();
  });

  it('never separates an accent from its letter', () => {
    // Without this rule all of them would give «слова».
    const text = 'слова\u0301рь слова\u0300рь слова\u0302рь слова\u0308рь';

    expect(complete('сло', text)).toBeNull();
  });

  it('does not break on a letter that has another length in lower case', () => {
    expect(complete('xyz', 'xyz\u0130abc')).toBeNull();
  });

  it('forgets removed texts', () => {
    const wordVocabulary = new WordVocabulary();
    wordVocabulary.addText('настройка насовсем насовсем');
    wordVocabulary.addText('нас');
    expect(wordVocabulary.findCompletion('нас')).toBe('овсем');

    wordVocabulary.addText('настройка настройка');
    wordVocabulary.removeText('настройка насовсем насовсем');
    expect(wordVocabulary.findCompletion('нас')).toBe('тройка');

    wordVocabulary.removeText('настройка настройка');
    expect(wordVocabulary.findCompletion('нас')).toBeNull();
  });
});
