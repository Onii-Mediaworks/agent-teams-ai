// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { it, expect, vi } from 'vitest';
import { TeamSetupAction } from '@features/team-setup/renderer';

const { draft, create } = vi.hoisted(() => ({ draft: vi.fn(), create: vi.fn() }));
vi.mock('@features/localization/renderer', () => ({
  useAppTranslation: () => ({
    t: (key: string, opts?: { defaultValue: string }) => opts?.defaultValue ?? key,
  }),
}));
vi.mock('@renderer/store', () => ({
  useStore: Object.assign(
    (select: (state: unknown) => unknown) => select({ openTeamsCreationPage: create }),
    { getState: () => ({ getAllPaneTabs: () => [] }) }
  ),
}));
vi.mock('@renderer/api', () => ({
  api: {
    draftTeamWithModel: draft,
    organizations: {
      getOrganizationStructure: async () => ({
        organizations: [{ id: 'org', name: 'Example' }],
        units: [{ id: 'root', label: 'Operations', kind: 'container', organizationId: 'org' }],
        relations: [],
        availableTeams: [],
      }),
    },
  },
}));
vi.mock('@renderer/components/common/ConfirmDialog', () => ({ confirm: vi.fn() }));
it.each(['tile', 'button'] as const)(
  'opens the %s planner, follows up and routes only reviewed proposals to creation',
  async (variant) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.clearAllMocks();
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const click = async (text: string) => {
      const button = [...document.querySelectorAll('button')].find((b) =>
        b.textContent?.includes(text)
      );
      expect(button, text).toBeDefined();
      await act(async () => button!.click());
    };
    const select = async (label: string, value: string) => {
      const field = document.querySelector<HTMLSelectElement>(
        'select[aria-label="' + label + '"]'
      )!;
      await act(async () => {
        field.value = value;
        field.dispatchEvent(new Event('change', { bubbles: true }));
      });
    };
    try {
      await act(async () => root.render(<TeamSetupAction variant={variant} />));
      await click('Team planner');
      await select('Planner provider', 'opencode');
      draft.mockResolvedValueOnce({ ok: true, answer: 'Keep a single owner.' });
      await click('How should I organize');
      await click('Send');
      expect(draft.mock.calls[0][0].context).toBeUndefined();
      expect(document.body.textContent).toContain('Keep a single owner.');
      expect(create).not.toHaveBeenCalled();
      const members = [{ name: 'tester', role: 'QA', workflow: 'Check requirements.' }];
      draft.mockResolvedValueOnce({
        ok: true,
        answer: 'Review this.',
        layout: { description: 'Quality checks', teamPrompt: 'Coordinate', members },
      });
      const field = document.querySelector('textarea')!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
          field,
          'Draft this team'
        );
        field.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await click('Send');
      expect(draft.mock.calls[1][0].history[0].answer).toBe('Keep a single owner.');
      expect(create).not.toHaveBeenCalled();
      await select('Place team under', 'root');
      await click('Review team draft');
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          placement: { organizationId: 'org', parentUnitId: 'root' },
          copyData: expect.objectContaining({ members, skipPermissions: false }),
        }),
        false
      );
    } finally {
      await act(async () => root.unmount());
      host.remove();
      vi.unstubAllGlobals();
    }
  }
);
