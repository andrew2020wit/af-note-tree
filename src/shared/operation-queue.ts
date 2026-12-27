/** Runs operations one at a time, in the order they were added. */
export class OperationQueue {
  private lastOperation: Promise<unknown> = Promise.resolve();

  run<Result>(operation: () => Promise<Result>): Promise<Result> {
    const result = this.lastOperation.then(operation);
    // A failed operation must not block the next ones. Its caller receives the error.
    this.lastOperation = result.catch(() => undefined);

    return result;
  }
}
