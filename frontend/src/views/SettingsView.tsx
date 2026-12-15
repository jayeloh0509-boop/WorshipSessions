import '../styles/signature-system.css';
import '../styles/signature-utilities.css';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useApi } from '../hooks/useApi';
import { LANGUAGES, languageName } from '../lib/languages';
import { useDemo } from '../context/DemoContext';
import { useAuth } from '../context/AuthContext';
import { exportSongsBlob } from '../lib/api';
import { ImportModal } from '../components/ImportModal';
import { BuildStatus } from '../components/BuildStatus';
import { MAX_PREFERRED_LANGUAGES } from '../lib/constants';

export function SettingsView() {
  const apiCall = useApi();
  const { demoMode } = useDemo();
  const { user, isAdmin } = useAuth();
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwMsg, setPwMsg] = useState<{ text: string; color: string } | null>(null);
  const [preferredLangs, setPreferredLangs] = useState<string[]>([]);
  const [langSearch, setLangSearch] = useState('');
  const [langMsg, setLangMsg] = useState<{ text: string; color: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState<{ text: string; color: string } | null>(null);
  const [showImport, setShowImport] = useState(false);

  const [languageState, setLanguageState] = useState<'loading' | 'ready' | 'saving' | 'error'>('loading');
  const search = useRef<HTMLInputElement>(null);
  const [changing, setChanging] = useState(false);
  const loadPreferredLangs = useCallback(async () => {
    setLanguageState('loading');
    try {
      const data = await apiCall<{ languages: string[] }>('GET', '/api/settings/languages');
      setPreferredLangs(data.languages);
      setLanguageState('ready');
    } catch {
      setLanguageState('error');
    }
  }, [apiCall]);

  useEffect(() => {
    loadPreferredLangs();
  }, [loadPreferredLangs]);

  const changePassword = async () => {
    if (changing) return;
    setPwMsg(null);
    if (!currentPw || !newPw || !confirmPw) {
      setPwMsg({ text: 'All fields are required', color: 'var(--sig-danger)' });
      return;
    }
    if (newPw.length < 6) {
      setPwMsg({ text: 'New password must be at least 6 characters', color: 'var(--sig-danger)' });
      return;
    }
    if (newPw !== confirmPw) {
      setPwMsg({ text: 'New passwords do not match', color: 'var(--sig-danger)' });
      return;
    }
    setChanging(true);
    try {
      await apiCall('PUT', '/api/auth/password', { current_password: currentPw, new_password: newPw });
      setPwMsg({ text: 'Password changed successfully', color: 'var(--sig-success)' });
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
    } catch (e) {
      setPwMsg({ text: (e as Error).message, color: 'var(--sig-danger)' });
    } finally {
      setChanging(false);
    }
  };

  const saveLanguages = async (updated: string[]) => {
    if (languageState !== 'ready') return;
    setLanguageState('saving');
    setLangMsg(null);
    try {
      await apiCall('PUT', '/api/settings/languages', { languages: updated });
      setPreferredLangs(updated);
      setLangSearch('');
      setLangMsg({ text: 'Saved', color: 'var(--sig-success)' });
    } catch (e) {
      setLangMsg({ text: (e as Error).message, color: 'var(--sig-danger)' });
    } finally {
      setLanguageState('ready');
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) {
          (search.current ?? document.querySelector<HTMLButtonElement>('.sig-prefs-list button'))?.focus();
        }
      });
    }
  };
  const query = langSearch.trim().toLowerCase();
  const matches = LANGUAGES.filter(
    (l) => !preferredLangs.includes(l.code) && (l.name.toLowerCase().includes(query) || l.code.includes(query)),
  ).slice(0, 8);

  const handleExport = async () => {
    if (!user?.token) return;
    setExporting(true);
    setExportMsg(null);
    try {
      const { blob, filename } = await exportSongsBlob(user.token);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setExportMsg({ text: (e as Error).message, color: 'var(--sig-danger)' });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="studio-page studio-settings sig-utilities">
      <header className="studio-page-heading">
        <p className="studio-eyebrow">Your workspace</p>
        <h1>Settings</h1>
        <p>Manage song languages, your account and your library.</p>
      </header>
      <div className="settings-grid">
        <section className="settings-section sig-surface" aria-labelledby="language-heading">
          <h2 id="language-heading">My Languages</h2>
          <p>Show these languages first when creating songs. Changes save automatically.</p>
          {languageState === 'error' ? (
            <div role="alert">
              Could not load languages.{' '}
              <button className="sig-button" onClick={loadPreferredLangs}>
                Retry
              </button>
            </div>
          ) : languageState === 'loading' ? (
            <p role="status">Loading languages…</p>
          ) : (
            <>
              <div className="sig-prefs-list">
                {preferredLangs.map((code) => (
                  <button
                    type="button"
                    className="sig-button"
                    key={code}
                    aria-label={`Remove ${languageName(code)}`}
                    disabled={languageState === 'saving'}
                    onClick={() => saveLanguages(preferredLangs.filter((c) => c !== code))}
                  >
                    {languageName(code)} <span aria-hidden="true">×</span>
                  </button>
                ))}
                {!preferredLangs.length && <span>No languages set</span>}
              </div>
              {preferredLangs.length < MAX_PREFERRED_LANGUAGES ? (
                <div className="field">
                  <label htmlFor="language-search">Find a language</label>
                  <input
                    id="language-search"
                    ref={search}
                    type="search"
                    placeholder="Search by name or code"
                    disabled={languageState === 'saving'}
                    value={langSearch}
                    onChange={(e) => {
                      setLangSearch(e.target.value);
                      setLangMsg(null);
                    }}
                  />
                  {query && (
                    <div className="sig-language-results">
                      {!matches.length && <p role="status">No new languages found.</p>}
                      {matches.map((l) => (
                        <button
                          key={l.code}
                          type="button"
                          disabled={languageState === 'saving'}
                          onClick={() => saveLanguages([...preferredLangs, l.code])}
                        >
                          {l.name} <span>{l.code}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <p>Remove a language to add another.</p>
              )}
              <div role="status" style={{ color: langMsg?.color }}>
                {languageState === 'saving' ? 'Saving…' : langMsg?.text}
              </div>
            </>
          )}
        </section>
        <section className="settings-section sig-surface">
          <h2>Change Password</h2>
          {demoMode ? (
            <div className="muted-text">Disabled in demo mode</div>
          ) : (
            <div className="sig-settings-body">
              <div className="field">
                <label htmlFor="settings-current">Current Password</label>
                <input
                  id="settings-current"
                  disabled={changing}
                  type="password"
                  value={currentPw}
                  onChange={(e) => setCurrentPw(e.target.value)}
                  autoComplete="current-password"
                />
              </div>
              <div className="field">
                <label htmlFor="settings-new">New Password</label>
                <input
                  id="settings-new"
                  disabled={changing}
                  type="password"
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  autoComplete="new-password"
                />
              </div>
              <div className="field">
                <label htmlFor="settings-confirm">Confirm New Password</label>
                <input
                  id="settings-confirm"
                  disabled={changing}
                  type="password"
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  autoComplete="new-password"
                />
              </div>
              <button
                className="sig-button sig-button--primary"
                aria-disabled={changing}
                aria-busy={changing}
                onClick={changePassword}
              >
                {changing ? 'Changing password…' : 'Change Password'}
              </button>
              {pwMsg && (
                <div role="status" className="field-message" style={{ color: pwMsg.color }}>
                  {pwMsg.text}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="settings-section sig-surface">
          <h2>{isAdmin ? 'Import & Export' : 'Export Songs'}</h2>
          <p className="muted-hint">
            Download all songs you can access as ChordPro (.cho) files in a zip.
            {isAdmin ? ' As an admin, you can also bulk import ChordPro files into the library.' : ''}
          </p>
          <div className="sig-settings-body">
            <div className="flex-row" style={{ flexWrap: 'wrap', gap: 16 }}>
              {isAdmin && (
                <button className="sig-button" onClick={() => setShowImport(true)}>
                  Import Songs
                </button>
              )}
              <button className="sig-button" onClick={handleExport} disabled={exporting}>
                {exporting ? 'Exporting…' : 'Export Songs'}
              </button>
            </div>
            {exportMsg && (
              <div role="status" className="field-message" style={{ color: exportMsg.color }}>
                {exportMsg.text}
              </div>
            )}
          </div>
          {showImport && <ImportModal onClose={() => setShowImport(false)} onDone={() => {}} />}
        </section>
        <BuildStatus />
      </div>
    </div>
  );
}
