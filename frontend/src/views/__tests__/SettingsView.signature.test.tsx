import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SettingsView } from '../SettingsView';

const mocks = vi.hoisted(() => ({
  apiCall: vi.fn(),
  exportSongsBlob: vi.fn(),
  demoMode: false,
  isAdmin: false,
  user: { token: 'member-token' } as { token: string } | null,
  savedLangs: [] as string[],
}));

vi.mock('../../hooks/useApi', () => ({ useApi: () => mocks.apiCall }));
vi.mock('../../context/DemoContext', () => ({ useDemo: () => ({ demoMode: mocks.demoMode }) }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: mocks.user, isAdmin: mocks.isAdmin }) }));
vi.mock('../../lib/api', () => ({ exportSongsBlob: mocks.exportSongsBlob }));
vi.mock('../../components/ImportModal', () => ({ ImportModal: () => null }));
vi.mock('../../components/BuildStatus', () => ({ BuildStatus: () => null }));

const LANGS_URL = '/api/settings/languages';
const puts = () => mocks.apiCall.mock.calls.filter(([method]) => method === 'PUT');

beforeEach(() => {
  mocks.demoMode = false;
  mocks.isAdmin = false;
  mocks.user = { token: 'member-token' };
  mocks.savedLangs = [];
  mocks.exportSongsBlob.mockReset();
  mocks.apiCall.mockReset();
  mocks.apiCall.mockImplementation(async (method: string, url: string) =>
    method === 'GET' && url === LANGS_URL ? { languages: mocks.savedLangs } : {},
  );
});

afterEach(cleanup);

describe('SettingsView signature', () => {
  it('rejects an empty password form without calling the API', async () => {
    const user = userEvent.setup();
    render(<SettingsView />);

    await user.click(await screen.findByRole('button', { name: 'Change Password' }));

    expect(await screen.findByText('All fields are required')).toBeTruthy();
    expect(puts()).toHaveLength(0);
  });

  it('disables the password form in demo mode', async () => {
    mocks.demoMode = true;
    render(<SettingsView />);

    expect(await screen.findByText('Disabled in demo mode')).toBeTruthy();
    expect(document.querySelectorAll('input[type="password"]')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Change Password' })).toBeNull();
  });

  it('offers a non-admin member export only', async () => {
    mocks.isAdmin = false;
    render(<SettingsView />);

    expect(await screen.findByRole('button', { name: 'Export Songs' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Export Songs' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Import Songs' })).toBeNull();
  });

  it('adds English and removes it through the chip button', async () => {
    const user = userEvent.setup();
    render(<SettingsView />);

    await user.type(await screen.findByLabelText('Find a language'), 'English');
    await user.click(await screen.findByRole('button', { name: /^English/ }));

    await waitFor(() => expect(mocks.apiCall).toHaveBeenCalledWith('PUT', LANGS_URL, { languages: ['en'] }));
    expect(await screen.findByText('Saved')).toBeTruthy();

    await user.click(await screen.findByRole('button', { name: 'Remove English' }));

    await waitFor(() => expect(mocks.apiCall).toHaveBeenCalledWith('PUT', LANGS_URL, { languages: [] }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Remove English' })).toBeNull());
    expect(screen.getByText('No languages set')).toBeTruthy();
  });

  it('keeps the current selection when a save fails', async () => {
    mocks.savedLangs = ['en'];
    mocks.apiCall.mockImplementation(async (method: string, url: string) => {
      if (method === 'GET' && url === LANGS_URL) return { languages: mocks.savedLangs };
      throw new Error('Save failed');
    });
    const user = userEvent.setup();
    render(<SettingsView />);

    await user.click(await screen.findByRole('button', { name: 'Remove English' }));

    expect(await screen.findByText('Save failed')).toBeTruthy();
    expect(mocks.apiCall).toHaveBeenCalledWith('PUT', LANGS_URL, { languages: [] });
    expect(screen.getByRole('button', { name: 'Remove English' })).toBeTruthy();
  });

  it('disables language controls while a save is pending', async () => {
    mocks.savedLangs = ['en'];
    let release: (value: unknown) => void = () => {};
    mocks.apiCall.mockImplementation((method: string, url: string) =>
      method === 'GET' && url === LANGS_URL
        ? Promise.resolve({ languages: mocks.savedLangs })
        : new Promise((resolve) => {
            release = resolve;
          }),
    );
    const user = userEvent.setup();
    render(<SettingsView />);

    await user.click(await screen.findByRole('button', { name: 'Remove English' }));

    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Remove English' }) as HTMLButtonElement).disabled).toBe(true),
    );
    expect((screen.getByLabelText('Find a language') as HTMLInputElement).disabled).toBe(true);

    release({});
    expect(await screen.findByText('Saved')).toBeTruthy();
  });
});
