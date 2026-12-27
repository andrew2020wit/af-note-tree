import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type ClosableWindow, WindowClosing } from './window-closing';

describe('WindowClosing', () => {
  let windowClosing: WindowClosing;
  let answerQuestion: (answer: 'wait' | 'close') => void;
  let closableWindow: { [Name in keyof ClosableWindow]: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.useFakeTimers();
    closableWindow = {
      requestClose: vi.fn(),
      close: vi.fn(),
      destroy: vi.fn(),
      askAboutHungPage: vi.fn(
        (abortSignal: AbortSignal) =>
          new Promise<'wait' | 'close'>((resolve) => {
            answerQuestion = resolve;
            abortSignal.addEventListener('abort', () => resolve('wait'));
          }),
      ),
    };
    windowClosing = new WindowClosing();
    windowClosing.attachWindow(closableWindow as unknown as ClosableWindow);
    windowClosing.setHasUnwrittenText(false);
  });

  afterEach(() => vi.useRealTimers());

  it('stays open until the page confirms closing', async () => {
    expect(windowClosing.handleClose()).toBe(false);
    expect(closableWindow.requestClose).toHaveBeenCalledOnce();

    windowClosing.acknowledge();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(closableWindow.askAboutHungPage).not.toHaveBeenCalled();
    expect(windowClosing.handleClose()).toBe(false);

    windowClosing.confirm();
    expect(closableWindow.close).toHaveBeenCalledOnce();
    expect(windowClosing.handleClose()).toBe(true);
  });

  it('closes at once when there is no page to ask', () => {
    expect(new WindowClosing().handleClose()).toBe(true);

    windowClosing.setHasUnwrittenText(true);
    windowClosing.detachPage();
    expect(windowClosing.hasUnwrittenText).toBe(false);
    expect(windowClosing.handleClose()).toBe(true);
  });

  it('lets the user close a window that does not respond', async () => {
    windowClosing.handleClose();
    await vi.advanceTimersByTimeAsync(5000);
    windowClosing.handleClose();
    await vi.advanceTimersByTimeAsync(5000);
    expect(closableWindow.askAboutHungPage).toHaveBeenCalledOnce();

    answerQuestion('wait');
    await vi.advanceTimersByTimeAsync(5000);
    expect(closableWindow.askAboutHungPage).toHaveBeenCalledTimes(2);
    expect(closableWindow.destroy).not.toHaveBeenCalled();

    answerQuestion('close');
    await vi.advanceTimersByTimeAsync(0);
    expect(closableWindow.destroy).toHaveBeenCalledOnce();
  });

  it('withdraws the question when the page responds after all', async () => {
    windowClosing.handleClose();
    await vi.advanceTimersByTimeAsync(5000);
    windowClosing.acknowledge();
    await vi.advanceTimersByTimeAsync(600_000);

    expect(closableWindow.askAboutHungPage).toHaveBeenCalledOnce();
    expect(closableWindow.destroy).not.toHaveBeenCalled();
  });
});
