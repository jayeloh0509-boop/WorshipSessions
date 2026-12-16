import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthView } from '../AuthView';

const mocks = vi.hoisted(() => ({
  login: vi.fn(),
  api: vi.fn(),
}));

vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ login: mocks.login }) }));
vi.mock('../../context/I18nContext', () => ({
  useI18n: () => ({ t: (key: string, fallback?: string) => fallback ?? key }),
}));
vi.mock('../../lib/api', () => ({ api: mocks.api }));

describe('AuthView entry experience', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.api.mockResolvedValue({
      allowRegistration: true,
      invitesEnabled: true,
      turnstileSiteKey: null,
      demoMode: false,
    });
  });

  it('never preloads sample credentials from configuration', async () => {
    mocks.api.mockResolvedValueOnce({ demoMode: true, invitesEnabled: true });
    const { container } = render(<AuthView navigate={vi.fn()} />);
    await screen.findByText(/invite/i, { selector: 'button' });
    expect(container.querySelector('input[autocomplete="username"]')).toHaveValue('');
    expect(container.querySelector('input[type="password"]')).toHaveValue('');
  });

  it('presents the brand panel and an accessible sign-in form', async () => {
    render(<AuthView navigate={vi.fn()} />);

    expect(screen.getByRole('complementary', { name: 'WorshipSessions' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Welcome back' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'WorshipSessions features' })).toHaveTextContent('Chord charts');
    expect(screen.getByRole('group', { name: 'Account access' })).toBeInTheDocument();
    expect(screen.getByLabelText('auth.username')).toHaveAttribute('id', 'auth-user');
    expect(screen.getByLabelText('auth.password')).toHaveAttribute('id', 'auth-password');
    await waitFor(() => expect(mocks.api).toHaveBeenCalledWith('GET', '/api/auth/config'));
  });

  it('returns to the requested My Songs route after a successful sign-in', async () => {
    const navigate = vi.fn();
    const user = { id: 99, username: 'qa-fixture', token: 'synthetic-test-token', role: 'user' };
    mocks.api.mockImplementation((_method: string, path: string) =>
      Promise.resolve(
        path === '/api/auth/config'
          ? {
              allowRegistration: true,
              invitesEnabled: false,
              turnstileSiteKey: null,
              demoMode: false,
            }
          : user,
      ),
    );
    render(<AuthView navigate={navigate} successView="my-songs" />);

    await waitFor(() => expect(mocks.api).toHaveBeenCalledWith('GET', '/api/auth/config'));
    fireEvent.change(screen.getByLabelText('auth.username'), { target: { value: 'qa-fixture' } });
    fireEvent.change(screen.getByLabelText('auth.password'), { target: { value: 'synthetic-test-password' } });
    fireEvent.click(document.getElementById('auth-submit')!);

    await waitFor(() =>
      expect(mocks.api).toHaveBeenCalledWith('POST', '/api/auth/login', {
        username: 'qa-fixture',
        password: 'synthetic-test-password',
      }),
    );
    expect(mocks.login).toHaveBeenCalledWith(user);
    expect(navigate).toHaveBeenCalledWith('my-songs');
  });

  it('switches to registration without losing the focused account form', () => {
    render(<AuthView navigate={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'auth.register' }));

    expect(screen.getByRole('heading', { level: 1, name: 'Create your account' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'auth.register' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('auth.password')).toHaveAttribute('autocomplete', 'new-password');
  });

  it('keeps the invite-only flow available and announces missing required fields', async () => {
    mocks.api.mockResolvedValue({
      allowRegistration: false,
      invitesEnabled: true,
      turnstileSiteKey: null,
      demoMode: false,
    });
    render(<AuthView navigate={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: 'auth.haveInvite' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Join your workspace' })).toBeInTheDocument();
    expect(screen.getByLabelText('auth.inviteCode')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'auth.createAccount' }));
    expect(screen.getByRole('alert')).toHaveTextContent('auth.fillAllFields');
  });

  it('opens the invite-only form and navigates back to sign-in', async () => {
    mocks.api.mockResolvedValue({
      allowRegistration: false,
      invitesEnabled: true,
      turnstileSiteKey: null,
      demoMode: false,
    });

    render(<AuthView navigate={vi.fn()} />);

    // invite affordance only exists once config has resolved
    const inviteLink = await screen.findByRole('button', { name: 'auth.haveInvite' });
    expect(screen.queryByRole('group', { name: 'Account access' })).toBeNull();
    expect(screen.queryByLabelText('auth.inviteCode')).toBeNull();
    expect(screen.getByRole('button', { name: 'auth.signIn' })).toBeInTheDocument();

    fireEvent.click(inviteLink);

    expect(await screen.findByRole('heading', { level: 1, name: 'Join your workspace' })).toBeInTheDocument();
    expect(screen.getByLabelText('auth.inviteCode')).toHaveAttribute('id', 'auth-invite-code');
    expect(screen.getByRole('button', { name: 'auth.createAccount' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'auth.haveInvite' })).toBeNull();

    fireEvent.click(screen.getByRole('link', { name: 'auth.backToLogin' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome back' })).toBeInTheDocument();
    expect(screen.queryByLabelText('auth.inviteCode')).toBeNull();
    expect(screen.getByRole('button', { name: 'auth.haveInvite' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'auth.signIn' })).toBeInTheDocument();
    expect(mocks.login).not.toHaveBeenCalled();
  });

  it('rejects an empty sign-in when registration is closed and no invite path exists', async () => {
    mocks.api.mockResolvedValue({
      allowRegistration: false,
      invitesEnabled: false,
      turnstileSiteKey: null,
      demoMode: false,
    });

    render(<AuthView navigate={vi.fn()} />);

    await waitFor(() => expect(mocks.api).toHaveBeenCalled());

    const username = await screen.findByLabelText('auth.username');
    const password = screen.getByLabelText('auth.password');
    expect(username).toHaveAttribute('id', 'auth-user');
    expect(password).toHaveAttribute('id', 'auth-password');
    expect(password).toHaveAttribute('type', 'password');
    expect(username).toHaveValue('');
    expect(password).toHaveValue('');

    expect(screen.queryByRole('group', { name: 'Account access' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'auth.haveInvite' })).toBeNull();
    expect(screen.getByRole('button', { name: 'auth.signIn' })).toBeInTheDocument();

    const configCalls = mocks.api.mock.calls.length;

    // Native form submission must route through the same guard as the submit button
    fireEvent.submit(screen.getByRole('form'));

    expect(await screen.findByRole('alert')).toHaveTextContent(/\S/);
    expect(mocks.login).not.toHaveBeenCalled();
    expect(mocks.api.mock.calls.length).toBe(configCalls);

    fireEvent.click(screen.getByRole('button', { name: 'auth.signIn' }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/\S/));
    expect(mocks.login).not.toHaveBeenCalled();
    expect(mocks.api.mock.calls.length).toBe(configCalls);
  });

  it('keeps native form semantics for password managers across the registration switch', async () => {
    render(<AuthView navigate={vi.fn()} />);

    const form = await screen.findByRole('form');
    expect(form.tagName).toBe('FORM');
    expect(form).toHaveAttribute('method', 'post');
    expect(form).toHaveAttribute('action', '/');
    expect(form).toHaveAttribute('aria-labelledby', 'auth-heading');
    expect(document.getElementById('auth-heading')?.textContent).toBe(
      screen.getByRole('heading', { level: 1 }).textContent,
    );

    const username = screen.getByLabelText('auth.username');
    expect(form).toContainElement(username);
    expect(username).toHaveAttribute('name', 'username');
    expect(username).toHaveAttribute('autocomplete', 'username');
    expect(form.querySelectorAll('button[type="submit"]')).toHaveLength(1);

    const toggle = Array.from(
      screen.getByRole('group', { name: 'Account access' }).querySelectorAll('button, [role="tab"], [role="radio"], a'),
    ).find((el) => el.getAttribute('type') !== 'submit' && /register|sign up|create/i.test(el.textContent ?? ''));
    expect(toggle).toBeTruthy();
    fireEvent.click(toggle!);

    await waitFor(() =>
      expect(screen.queryByRole('heading', { level: 1, name: 'Welcome back' })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('form')).toContainElement(screen.getByLabelText('auth.username'));
    expect(screen.getByLabelText('auth.username')).toHaveAttribute('autocomplete', 'username');
    expect(mocks.login).not.toHaveBeenCalled();
  });

  it('exposes no review shortcut in the UI', async () => {
    render(<AuthView navigate={vi.fn()} />);

    await waitFor(() => expect(mocks.api).toHaveBeenCalled());

    expect(screen.queryByRole('button', { name: /review|open sample workspace/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /review|open sample workspace/i })).not.toBeInTheDocument();
    expect(
      Array.from(document.querySelectorAll('a')).some((anchor) => /review/i.test(anchor.getAttribute('href') ?? '')),
    ).toBe(false);
  });
});
