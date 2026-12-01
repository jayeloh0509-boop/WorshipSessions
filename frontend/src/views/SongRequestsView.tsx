import { useEffect, useState, type FormEvent } from 'react';
import { Pagination } from '../components/Pagination';
import { useAuth } from '../context/AuthContext';
import { useApi } from '../hooks/useApi';
import type { SongListItem } from '../types';
import '../styles/song-requests.css';

const labels = { pending: 'Pending', fulfilled: 'Fulfilled', declined: 'Declined' };
type RequestStatus = keyof typeof labels;
interface SongRequest {
  id: number;
  title: string;
  artist: string;
  notes: string;
  status: RequestStatus;
  requester?: string;
  song_id: number | null;
  song_title: string | null;
}
interface RequestPage {
  requests: SongRequest[];
  page: number;
  totalPages: number;
}
interface Props {
  navigate: (view: string) => void;
}

const emptyDraft = { title: '', artist: '', notes: '' };

function RequestResolution({ request, onResolved }: { request: SongRequest; onResolved: () => void }) {
  const api = useApi();
  const [choosing, setChoosing] = useState(false);
  const [query, setQuery] = useState(request.title);
  const [matches, setMatches] = useState<SongListItem[] | null>(null);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = `request-${request.id}`;

  async function search(event: FormEvent) {
    event.preventDefault();
    if (!query.trim() || busy) return;
    setBusy(true);
    setError('');
    setMatches(null);
    setSelected('');
    try {
      const result = await api<{ songs: SongListItem[] }>(
        'GET',
        `/api/songs/public?q=${encodeURIComponent(query.trim())}&page=1&limit=20`,
      );
      setMatches(result.songs);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function resolve(status: 'fulfilled' | 'declined') {
    if (busy || (status === 'fulfilled' && !selected)) return;
    if (status === 'declined' && !window.confirm(`Decline the request for “${request.title}”?`)) return;
    setBusy(true);
    setError('');
    try {
      await api('PATCH', `/api/admin/song-requests/${request.id}`, {
        status,
        ...(status === 'fulfilled' ? { song_id: Number(selected) } : {}),
      });
      onResolved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="song-request-resolution">
      <div className="song-request-actions">
        <button
          type="button"
          className="btn btn-sm"
          disabled={busy}
          aria-expanded={choosing}
          onClick={() => {
            setChoosing(!choosing);
            setError('');
          }}
        >
          {choosing ? 'Cancel chart selection' : request.status === 'fulfilled' ? 'Link a replacement chart' : 'Link a public chart'}
        </button>
        {request.status === 'pending' && (
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => resolve('declined')}>
            Decline
          </button>
        )}
      </div>
      {choosing && (
        <div className="song-request-resolution">
          <form className="song-request-actions" onSubmit={search}>
            <div className="field">
              <label htmlFor={`${key}-search`}>Find a public chart</label>
              <input
                id={`${key}-search`}
                type="search"
                value={query}
                maxLength={200}
                disabled={busy}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setMatches(null);
                  setSelected('');
                }}
              />
            </div>
            <button type="submit" className="btn btn-sm" disabled={!query.trim() || busy}>
              Search charts
            </button>
          </form>
          {matches?.length === 0 && (
            <p role="status">No public charts found. Add the chart to the library first, or try a different search.</p>
          )}
          {!!matches?.length && (
            <div className="song-request-actions">
              <div className="field">
                <label htmlFor={`${key}-chart`}>Public chart</label>
                <select
                  id={`${key}-chart`}
                  value={selected}
                  disabled={busy}
                  onChange={(e) => setSelected(e.target.value)}
                >
                  <option value="">Choose a chart</option>
                  {matches.map((song) => (
                    <option key={song.id} value={song.id}>
                      {song.title}
                      {song.artist ? ` — ${song.artist}` : ''} (#{song.id})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!selected || busy}
                onClick={() => resolve('fulfilled')}
              >
                {request.status === 'fulfilled' ? 'Save replacement link' : 'Mark fulfilled'}
              </button>
            </div>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export function SongRequestsView({ navigate }: Props) {
  const { isAdmin } = useAuth();
  const api = useApi();
  const endpoint = isAdmin ? '/api/admin/song-requests' : '/api/song-requests';
  const [draft, setDraft] = useState(emptyDraft);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<RequestPage | null>(null);
  const [loadError, setLoadError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let active = true;
    api<RequestPage>('GET', `${endpoint}?page=${page}`)
      .then((result) => {
        if (active) {
          setData(result);
          setLoadError('');
        }
      })
      .catch((e) => {
        if (active) setLoadError(e.message);
      });
    return () => {
      active = false;
    };
  }, [api, endpoint, page, revision]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.title.trim() || sending) return;
    setSending(true);
    setSubmitError('');
    setFeedback('');
    try {
      await api('POST', endpoint, draft);
      setDraft(emptyDraft);
      setPage(1);
      setRevision((value) => value + 1);
      setFeedback('Request sent. You can track it below.');
    } catch (e) {
      setSubmitError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="studio-page song-requests-page">
      <div className="view-header">
        <div>
          <p className="studio-eyebrow">Shared library</p>
          <h1 className="view-title">{isAdmin ? 'Song request queue' : 'Request a song'}</h1>
          <p className="studio-page-description">
            {isAdmin
              ? 'Add the chart to the public library first, then link it to the request.'
              : 'Can’t find a chart in the library? Ask the team to add it.'}
          </p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate(isAdmin ? 'admin' : 'browse')}>
          {isAdmin ? 'Back to Admin' : 'Back to Songs'}
        </button>
      </div>
      {isAdmin ? (
        <button type="button" className="btn btn-sm" onClick={() => navigate('song-edit')}>
          New Song
        </button>
      ) : (
        <form className="song-request-card" onSubmit={submit}>
          <div className="field">
            <label htmlFor="song-request-title">Song title</label>
            <input
              id="song-request-title"
              value={draft.title}
              maxLength={200}
              required
              disabled={sending}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="song-request-artist">Artist or version (optional)</label>
            <input
              id="song-request-artist"
              value={draft.artist}
              maxLength={200}
              disabled={sending}
              onChange={(e) => setDraft({ ...draft, artist: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="song-request-notes">Notes (optional)</label>
            <textarea
              id="song-request-notes"
              value={draft.notes}
              maxLength={1000}
              rows={3}
              disabled={sending}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
            />
          </div>
          <button type="submit" className="btn btn-sm" disabled={sending || !draft.title.trim()}>
            {sending ? 'Sending…' : 'Send request'}
          </button>
          {submitError && <p role="alert">{submitError}</p>}
          {feedback && <p role="status">{feedback}</p>}
        </form>
      )}
      <section className="song-request-list" aria-labelledby="song-request-list-heading">
        <h2 id="song-request-list-heading">{isAdmin ? 'All requests' : 'My song requests'}</h2>
        {loadError ? (
          <div role="alert">
            <p>{loadError}</p>
            <button type="button" className="btn btn-sm" onClick={() => setRevision((value) => value + 1)}>
              Retry
            </button>
          </div>
        ) : !data ? (
          <p role="status">Loading requests…</p>
        ) : (
          <>
            {!data.requests.length && (
              <p>{isAdmin ? 'No song requests yet.' : 'You haven’t requested any songs yet.'}</p>
            )}
            {data.requests.map((request) => (
              <article className="song-request-card" key={request.id} aria-labelledby={`song-request-${request.id}`}>
                <div className="song-request-heading">
                  <h3 id={`song-request-${request.id}`}>{request.title}</h3>
                  <span className="badge" role="status">
                    {labels[request.status]}
                  </span>
                </div>
                {request.artist && <p>{request.artist}</p>}
                {request.requester && <p className="muted-text">Requested by {request.requester}</p>}
                {request.notes && <p className="song-request-notes">{request.notes}</p>}
                {request.song_id && <a href={`#song/${request.song_id}`}>Open chart: {request.song_title}</a>}
                {request.status === 'fulfilled' && !request.song_id && (
                  <p className="muted-text">Chart no longer available.</p>
                )}
                {isAdmin && (request.status === 'pending' || (request.status === 'fulfilled' && !request.song_id)) && (
                  <RequestResolution request={request} onResolved={() => setRevision((value) => value + 1)} />
                )}
              </article>
            ))}
            <Pagination page={data.page} totalPages={data.totalPages} onPageChange={setPage} />
          </>
        )}
      </section>
    </div>
  );
}
