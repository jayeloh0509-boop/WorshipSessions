import { useId } from 'react';
import type { SetlistListItem } from '../types';
import { useI18n } from '../context/I18nContext';

interface SetlistCardProps {
  setlist: SetlistListItem;
  onClick: () => void;
  onPrepare?: () => void;
  onPlay?: () => void;
  onDuplicate?: () => void;
  showUsername?: boolean;
}

function daysUntil(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null;
  const target = new Date(dateStr + 'T00:00:00');
  target.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

function dateBadgeParts(dateStr: string | null | undefined) {
  if (!dateStr) return null;
  const d = new Date(dateStr + 'T00:00:00');
  const month = d.toLocaleString('en-US', { month: 'short' }).toUpperCase();
  const day = String(d.getDate()).padStart(2, '0');
  const days = daysUntil(dateStr);
  let countdown = '';
  let kind: 'today' | 'soon' | 'later' | 'past' = 'later';
  if (days === 0) {
    countdown = 'Today';
    kind = 'today';
  } else if (days !== null && days > 0) {
    countdown = days === 1 ? 'Tomorrow' : `in ${days} days`;
    kind = days <= 7 ? 'soon' : 'later';
  } else if (days !== null && days < 0) {
    const ago = Math.abs(days);
    countdown = ago === 1 ? 'Yesterday' : `${ago}d ago`;
    kind = 'past';
  }
  return { month, day, countdown, kind };
}

export function SetlistCard({ setlist, onClick, onPrepare, onPlay, onDuplicate, showUsername }: SetlistCardProps) {
  const { t } = useI18n();
  const dateId = useId();
  const badge = dateBadgeParts(setlist.event_date);
  const songLabel = `${setlist.song_count} ${setlist.song_count !== 1 ? t('admin.songPlural', 'songs') : t('admin.song', 'song')}`;
  const updated = !badge && setlist.updated_at ? new Date(setlist.updated_at).toLocaleDateString() : '';

  return (
    <article
      className={
        'sig-setlist-row ' +
        (badge ? `sig-setlist-row--dated sig-setlist-row--${badge.kind}` : 'sig-setlist-row--undated')
      }
    >
      <span id={dateId} hidden>
        {badge ? `${badge.month} ${badge.day}, ${badge.countdown}` : 'No service date'}
      </span>
      <button className="sig-setlist-open" type="button" aria-describedby={dateId} onClick={onClick}>
        {badge ? (
          <span className={`sig-setlist-date sig-setlist-date--${badge.kind}`} aria-hidden="true">
            <span className="sig-setlist-date-month">{badge.month}</span>
            <span className="sig-setlist-date-day">{badge.day}</span>
            <span className="sig-setlist-date-countdown">{badge.countdown}</span>
          </span>
        ) : (
          // Undated setlists say so in the date column instead of borrowing a note glyph.
          <span className="sig-setlist-date sig-setlist-date--undated" aria-hidden="true">
            Undated
          </span>
        )}
        <span className="sig-setlist-info">
          <span className="sig-setlist-title">{setlist.name}</span>
          <span className="sig-setlist-meta">
            {showUsername && setlist.username && <span className="sig-setlist-owner">@{setlist.username}</span>}
            <span className="sig-setlist-song-count">{songLabel}</span>
            {!badge && updated && <span className="sig-setlist-updated">{updated}</span>}
            {setlist.visibility === 'public' && (
              <span className="sig-setlist-visibility">
                Public
              </span>
            )}
          </span>
        </span>
      </button>
      <div className="sig-setlist-actions">
        {onPrepare && (
          <button
            className="sig-button sig-setlist-prepare"
            type="button"
            aria-label={`Prepare ${setlist.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onPrepare();
            }}
          >
            Prepare
          </button>
        )}
        {onDuplicate && (
          <button
            className="sig-button sig-setlist-duplicate"
            type="button"
            aria-label={`Duplicate ${setlist.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onDuplicate();
            }}
          >
            Duplicate
          </button>
        )}
        {onPlay && setlist.song_count > 0 && (
          <button
            className="sig-button sig-button--primary sig-setlist-play"
            type="button"
            aria-label={`Play ${setlist.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onPlay();
            }}
          >
            {t('setlist.playAction', 'Play')}
          </button>
        )}
      </div>
    </article>
  );
}
