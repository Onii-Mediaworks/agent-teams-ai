import { useId, useState } from 'react';

import { Button } from '@renderer/components/ui/button';
import { Input } from '@renderer/components/ui/input';

export const TeamMemoryChat = ({ team }: { team: string }) => {
  const inputId = useId();
  const [input, setInput] = useState('');
  const [reply, setReply] = useState('');
  const [pending, setPending] = useState(false);
  const send = window.electronAPI?.organizations?.memoryChat;
  if (!send) return null;
  return (
    <form
      className="mt-4 space-y-2"
      onSubmit={async (event) => {
        event.preventDefault();
        if (pending || !input.trim()) return;
        setPending(true);
        try {
          setReply(await send(team, input));
          setInput('');
        } catch (error) {
          setReply(error instanceof Error ? error.message : 'Could not complete the command.');
        } finally {
          setPending(false);
        }
      }}
    >
      <label className="text-sm" htmlFor={inputId}>
        Task and memory chat
        <Input
          id={inputId}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="/tasks"
        />
      </label>
      <p className="text-xs">
        Use /tasks, /task subject, /save team note text, or /find team words. For shared records use
        organization. Types include note, decision, evidence, and handoff. Use /publish global kind
        text to approve a new record for every organization.
      </p>
      <Button type="submit" size="sm" disabled={pending || !input.trim()}>
        {pending ? 'Sending…' : 'Send'}
      </Button>
      <pre aria-live="polite" className="whitespace-pre-wrap break-words text-xs">
        {reply}
      </pre>
    </form>
  );
};
