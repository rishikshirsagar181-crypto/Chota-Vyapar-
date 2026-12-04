import React from 'react';

/**
 * Moves focus to the next focusable input/select/button marked with [data-enter-nav]
 * inside the given container when pressing Enter (unless inside a textarea or submit button).
 */
export function focusNextOnEnter(
  e: React.KeyboardEvent<HTMLElement>,
  container: HTMLElement | null,
  onEndReached?: () => void
) {
  if (e.key !== 'Enter') return;
  const target = e.target as HTMLElement;
  if (target.tagName === 'TEXTAREA') return;

  e.preventDefault();
  if (!container) return;

  const nodes = Array.from(
    container.querySelectorAll<HTMLElement>(
      'input:not([disabled]):not([type="hidden"]), select:not([disabled]), [data-enter-focus]'
    )
  ).filter((el) => el.offsetParent !== null);

  const idx = nodes.indexOf(target);
  if (idx >= 0 && idx < nodes.length - 1) {
    const next = nodes[idx + 1];
    next.focus();
    if (next instanceof HTMLInputElement && next.type !== 'date') {
      next.select();
    }
  } else if (onEndReached) {
    onEndReached();
  }
}
