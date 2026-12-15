import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { expect, it, vi } from 'vitest';

import { TeamMemoryChat } from '../../../src/features/organizations/renderer/ui/TeamMemoryChat';

it('sends a command for the selected team and displays the host reply', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const memoryChat = vi.fn(async () => 'Saved fixture evidence');
  const original = Object.getOwnPropertyDescriptor(window, 'electronAPI');
  Object.defineProperty(window, 'electronAPI', {
    configurable: true,
    value: { organizations: { memoryChat } },
  });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<TeamMemoryChat team="design" />));
    const input = container.querySelector('input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        input,
        '/save team evidence inspected'
      );
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      container.querySelector('button')!.click();
    });
    expect(container.querySelector('pre')?.textContent).toBe('Saved fixture evidence');
    expect(memoryChat).toHaveBeenCalledWith('design', '/save team evidence inspected');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    if (original) Object.defineProperty(window, 'electronAPI', original);
    else Reflect.deleteProperty(window, 'electronAPI');
  }
});
