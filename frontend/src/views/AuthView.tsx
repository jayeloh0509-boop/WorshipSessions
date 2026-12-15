import { Resonance } from '../components/Resonance';
import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { api } from '../lib/api';
import type { AuthConfig, AuthResponse } from '../types';

interface AuthViewProps {
  navigate: (view: string) => void;
  successView?: 'browse' | 'my-songs' | 'song-requests';
}

export function AuthView({ navigate, successView = 'browse' }: AuthViewProps) {
  const { login } = useAuth();
  const { t } = useI18n();
  const [tab, setTab] = useState<'login' | 'register' | 'invite'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState('');
  const [config, setConfig] = useState<AuthConfig>({
    allowRegistration: true,
    invitesEnabled: false,
    turnstileSiteKey: null,
    demoMode: false,
  });
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [challengeError, setChallengeError] = useState(false);
  const [challengeAttempt, setChallengeAttempt] = useState(0);
  const userRef = useRef<HTMLInputElement>(null);
  const inviteRef = useRef<HTMLInputElement>(null);
  const turnstileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api<AuthConfig>('GET', '/api/auth/config')
      .then((cfg) => {
        setConfig(cfg);
        if (cfg.demoMode) {
          setUsername('demo');
          setPassword('demopass123');
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (tab === 'invite') inviteRef.current?.focus();
    else if (window.matchMedia?.('(pointer: coarse)').matches !== true || document.activeElement !== document.body)
      userRef.current?.focus({ preventScroll: true });
  }, [tab]);

  useEffect(() => {
    const sitekey = config.turnstileSiteKey;
    const host = turnstileRef.current;
    if (!sitekey || tab === 'login' || !host) return;
    let disposed = false;
    let widget: string | undefined;
    const client = () =>
      (
        window as Window & {
          turnstile?: {
            render: (el: HTMLElement, options: Record<string, unknown>) => string;
            remove: (id: string) => void;
          };
        }
      ).turnstile;
    const fail = () => {
      if (disposed) return;
      setTurnstileToken(null);
      setChallengeError(true);
    };
    const mount = () => {
      const api = client();
      if (disposed || widget !== undefined || !api) return;
      window.clearTimeout(timer);
      try {
        widget = api.render(host, {
          sitekey,
          size: host.clientWidth < 300 ? 'compact' : 'normal',
          callback: (token: string) => {
            if (!disposed) {
              setChallengeError(false);
              setTurnstileToken(token);
            }
          },
          'expired-callback': fail,
          'error-callback': fail,
          'timeout-callback': fail,
        });
      } catch {
        fail();
      }
    };
    const timer = window.setTimeout(fail, 12000);
    const existing = document.getElementById('cf-turnstile-script');
    const script = existing ?? document.createElement('script');
    script.addEventListener('load', mount);
    script.addEventListener('error', fail);
    if (client()) mount();
    else if (!existing && script instanceof HTMLScriptElement) {
      script.id = 'cf-turnstile-script';
      script.async = true;
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      document.head.appendChild(script);
    }
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      script.removeEventListener('load', mount);
      script.removeEventListener('error', fail);
      if (widget !== undefined) client()?.remove?.(widget);
      host.replaceChildren();
    };
  }, [config.turnstileSiteKey, tab, challengeAttempt]);

  function enter(data: AuthResponse) {
    login(data);
    navigate(successView);
    if (window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) {
      requestAnimationFrame(() =>
        document.getElementById('app')?.animate?.(
          [
            { opacity: 0.35, transform: 'translateY(6px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 240, easing: 'ease-out' },
        ),
      );
    }
  }

  const submit = async () => {
    setError('');
    if (tab === 'invite') {
      if (!inviteCode || !username || !password) {
        setError(t('auth.fillAllFields'));
        return;
      }
      try {
        const data = await api<AuthResponse>('POST', '/api/auth/redeem-invite', {
          code: inviteCode,
          username,
          password,
          turnstile_token: turnstileToken,
        });
        enter(data);
      } catch (e) {
        setError((e as Error).message);
        // A consumed or expired challenge must not be replayed.
        resetChallenge();
      }
      return;
    }
    if (!username || !password) {
      setError(t('auth.fillAllFields'));
      return;
    }
    try {
      const effectiveTab = !config.allowRegistration ? 'login' : tab;
      const endpoint = effectiveTab === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body =
        effectiveTab === 'login' ? { username, password } : { username, password, turnstile_token: turnstileToken };
      const data = await api<AuthResponse>('POST', endpoint, body);
      enter(data);
    } catch (e) {
      setError((e as Error).message);
      resetChallenge();
    }
  };

  // Software keyboard inset: keep the focused field reachable on mobile.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      document.documentElement.style.setProperty('--kb', `${Math.round(inset)}px`);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    viewport.addEventListener('resize', schedule);
    viewport.addEventListener('scroll', schedule);
    update();
    return () => {
      viewport.removeEventListener('resize', schedule);
      viewport.removeEventListener('scroll', schedule);
      if (frame) cancelAnimationFrame(frame);
      document.documentElement.style.removeProperty('--kb');
    };
  }, []);

  // A consumed or expired challenge must be re-issued before the next attempt.
  const resetChallenge = () => {
    setTurnstileToken(null);
    setChallengeError(false);
    setChallengeAttempt((n) => n + 1);
  };
  const retryChallenge = () => {
    if (!('turnstile' in window)) document.getElementById('cf-turnstile-script')?.remove();
    resetChallenge();
  };
  const switchTab = (next: typeof tab) => {
    setError('');
    setTurnstileToken(null);
    setChallengeError(false);
    setTab(next);
  };

  const focusTimer = useRef<number | undefined>(undefined);

  // Bring the focused text field above the software keyboard once it settles.
  const onFocusIn = (e: React.FocusEvent) => {
    const field = e.target as HTMLElement;
    if (!field.matches('input, textarea, select')) return;
    if (window.matchMedia?.('(pointer: coarse)').matches !== true) return;
    if (focusTimer.current) window.clearTimeout(focusTimer.current);
    focusTimer.current = window.setTimeout(() => {
      // Only act if this field still holds focus; a stale callback must not move the viewport.
      if (document.activeElement !== field) return;
      const bounds = field.getBoundingClientRect();
      const top = window.visualViewport?.offsetTop ?? 0;
      if (bounds.top >= top && bounds.bottom <= top + (window.visualViewport?.height ?? window.innerHeight)) return;
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
      field.scrollIntoView({ block: 'center', behavior: reduced ? 'instant' : 'smooth' });
    }, 280);
  };

  useEffect(
    () => () => {
      if (focusTimer.current) window.clearTimeout(focusTimer.current);
    },
    [],
  );

  const heading =
    tab === 'login'
      ? t('auth.welcomeBack', 'Welcome back')
      : tab === 'invite'
        ? t('auth.joinWorkspaceHeading', 'Join your workspace')
        : t('auth.createAccountHeading', 'Create your account');
  const description =
    tab === 'login'
      ? t('auth.welcomeBackDescription', 'Sign in to continue rehearsing.')
      : tab === 'invite'
        ? t('auth.joinWorkspaceDescription', 'Enter your invite code to set up your account.')
        : t('auth.createAccountDescription', 'Set up your worship workspace in a moment.');
  const showTabs = config.allowRegistration;
  const showInviteLink = !config.allowRegistration && config.invitesEnabled && tab !== 'invite';

  return (
    <div className="auth-entry">
      <div className="auth-entry-shell">
        <aside className="auth-brand-panel" aria-label={t('auth.brandLabel', 'WorshipSessions')}>
          <Resonance />
          <div className="res-title">
            Worship<em>Sessions</em>
          </div>
          <ul className="res-index" aria-label={t('auth.featuresLabel', 'WorshipSessions features')}>
            <li>{t('auth.featureCharts', 'Chord charts')}</li>
            <li>{t('auth.featureSetlists', 'Setlists')}</li>
            <li>{t('auth.featureLiveMode', 'Live Mode')}</li>
          </ul>
        </aside>
        <section className="auth-form-panel" id="auth-form-panel">
          <form
            className="auth-form-content"
            method="post"
            action="/"
            aria-labelledby="auth-heading"
            aria-describedby="auth-description"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            onFocus={onFocusIn}
          >
            <div className="auth-form-heading">
              <h1 id="auth-heading">{heading}</h1>
              <p id="auth-description">{description}</p>
            </div>
            {showTabs && (
              <div className="auth-tabs" role="group" aria-label={t('auth.accountAccess', 'Account access')}>
                <button
                  className={`auth-tab${tab === 'login' ? ' active' : ''}`}
                  type="button"
                  aria-pressed={tab === 'login'}
                  aria-controls="auth-form-panel"
                  onClick={() => switchTab('login')}
                >
                  {t('auth.signIn')}
                </button>
                <button
                  className={`auth-tab${tab !== 'login' ? ' active' : ''}`}
                  type="button"
                  aria-pressed={tab !== 'login'}
                  aria-controls="auth-form-panel"
                  onClick={() => switchTab('register')}
                >
                  {t('auth.register')}
                </button>
              </div>
            )}
            {tab === 'invite' && (
              <div className="field">
                <label htmlFor="auth-invite-code">{t('auth.inviteCode')}</label>
                <input
                  id="auth-invite-code"
                  name="inviteCode"
                  type="text"
                  ref={inviteRef}
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder={t('auth.inviteCodePlaceholder')}
                  autoComplete="one-time-code"
                />
              </div>
            )}
            <div className="field">
              <label htmlFor="auth-user">{t('auth.username')}</label>
              <input
                type="text"
                name="username"
                ref={userRef}
                id="auth-user"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t('auth.usernamePlaceholder')}
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
            </div>
            <div className="field">
              <label htmlFor="auth-password">{t('auth.password')}</label>
              <input
                id="auth-password"
                name="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
              />
            </div>
            {config.turnstileSiteKey && tab !== 'login' && (
              <div className="auth-challenge">
                <div ref={turnstileRef} style={{ marginTop: 8 }} />
                {challengeError && (
                  <div role="alert" className="auth-error">
                    {t('auth.challengeError', 'Verification expired or could not load.')}{' '}
                    <button type="button" className="auth-retry" onClick={retryChallenge}>
                      {t('auth.retryChallenge', 'Try again')}
                    </button>
                  </div>
                )}
              </div>
            )}
            <button className="btn btn-full auth-submit" id="auth-submit" type="submit">
              {tab === 'invite'
                ? t('auth.createAccount')
                : tab === 'login' || !showTabs
                  ? t('auth.signIn')
                  : t('auth.createAccount')}
            </button>
            {showInviteLink && (
              <button
                className="btn btn-ghost btn-full auth-invite-link"
                type="button"
                onClick={() => switchTab('invite')}
              >
                {t('auth.haveInvite')}
              </button>
            )}
            {tab === 'invite' && (
              <div style={{ textAlign: 'center', marginTop: 12 }}>
                <a
                  href="#"
                  onClick={(e) => {
                    e.preventDefault();
                    switchTab('login');
                  }}
                  style={{ fontSize: 13, color: 'var(--muted)' }}
                >
                  {t('auth.backToLogin')}
                </a>
              </div>
            )}
            {error && (
              <div className="auth-error" role="alert">
                {error}
              </div>
            )}
          </form>
          <a className="btn btn-ghost btn-sm" href="#source">
            {t('auth.sourceLicense', 'Source & license')}
          </a>
        </section>
      </div>
    </div>
  );
}
