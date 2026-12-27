/**
 * While something is dragged, Escape cancels it, and other keys do nothing: they would change
 * what is under the pointer. Returns a function that ends this.
 */
export function captureDragKeys(cancel: () => void): () => void {
  const handleKeyDown = (event: KeyboardEvent): void => {
    event.preventDefault();
    event.stopPropagation();

    if (event.key === 'Escape') {
      cancel();
    }
  };

  // Before anything else on the page.
  document.addEventListener('keydown', handleKeyDown, true);

  return () => document.removeEventListener('keydown', handleKeyDown, true);
}
