import type { ApprovalQuestion } from '../../core/application/runPipelineAction';

const WAIT_MS = 5 * 60_000;
const SHOWN = 600;

interface MessageBox {
  showMessageBox(options: {
    type: 'warning';
    title: string;
    message: string;
    detail: string;
    buttons: string[];
    defaultId: number;
    cancelId: number;
    noLink: boolean;
    signal: AbortSignal;
  }): Promise<{ response: number }>;
}

/**
 * Asks the person at this computer. Closing the question, or leaving it
 * unanswered for five minutes, refuses the action.
 */
export function approvalDialog(dialog: MessageBox) {
  let queue: Promise<unknown> = Promise.resolve();

  const ask = async (question: ApprovalQuestion): Promise<boolean> => {
    const signal = AbortSignal.timeout(WAIT_MS);
    const details = Object.entries(question.params).map(([key, value]) => {
      const text = String(value);
      return `${key}: ${text.length > SHOWN ? `${text.slice(0, SHOWN)}…` : text}`;
    });
    const { response } = await dialog.showMessageBox({
      type: 'warning',
      title: 'Allow this action?',
      message: `Team “${question.teamName}” wants to: ${question.description}`,
      detail: [`${question.repository} on ${question.connectionName}`, ...details].join('\n'),
      buttons: ['Deny', 'Allow once'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
      signal,
    });
    return response === 1 && !signal.aborted;
  };

  // One question at a time.
  return (question: ApprovalQuestion): Promise<boolean> => {
    const answer = queue.then(() => ask(question)).catch(() => false);
    queue = answer;
    return answer;
  };
}
