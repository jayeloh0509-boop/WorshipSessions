import { useCallback, useEffect, useState } from 'react';
import { getSongKey } from '../lib/chords';
import type { SetlistEntry } from '../types';
import { motion, useReducedMotion } from 'motion/react';

interface SetlistEntryCardProps {
  entry: SetlistEntry;
  idx: number;
  totalEntries: number;
  isEditable: boolean;
  isLocal: boolean;
  onRemove: (entryId: number | string, idx: number) => void;
  onMove: (idx: number, direction: -1 | 1) => void;
  onTranspose: (entryId: number | string, idx: number, delta: number) => void;
  onClick: (idx: number) => void;
  onSavePreparation: (
    entryId: number | string,
    idx: number,
    values: { performance_key: string; song_notes: string; transition_notes: string; arrangement_confirmed: boolean; key_confirmed: boolean; transition_rehearsed: boolean; chart_verified: boolean },
  ) => Promise<void>;
  t: (key: string) => string;
  dragProps?: { 'data-index': number };
  handleProps?: React.ButtonHTMLAttributes<HTMLButtonElement>;
  isDragging?: boolean;
  orderSaving?: boolean;
  sections?: { id: number | string; name: string }[];
  onSectionChange?: (idx: number, sectionId: string) => void;
}

export function SetlistEntryCard({
  entry,
  idx,
  totalEntries,
  isEditable,
  isLocal,
  onRemove,
  onMove,
  onTranspose,
  onClick,
  onSavePreparation,
  t,
  dragProps,
  orderSaving = false,
  handleProps,
  isDragging,
  sections = [],
  onSectionChange,
}: SetlistEntryCardProps) {
  const keyDisplay = getSongKey(entry.content_override || entry.content, entry.transpose);
  const [preparing, setPreparing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const reducedMotion = useReducedMotion();
  const [performanceKey, setPerformanceKey] = useState(entry.performance_key || keyDisplay || '');
  const [songNotes, setSongNotes] = useState(entry.song_notes || '');
  const [transitionNotes, setTransitionNotes] = useState(entry.transition_notes || '');
  const [checklist, setChecklist] = useState({
    arrangement_confirmed: !!entry.arrangement_confirmed,
    key_confirmed: !!entry.key_confirmed,
    transition_rehearsed: !!entry.transition_rehearsed,
    chart_verified: !!entry.chart_verified,
  });
  // The card reports persisted preparation, never unconfirmed panel edits.
  const checklistCount = [entry.arrangement_confirmed, entry.key_confirmed, entry.transition_rehearsed, entry.chart_verified].filter(Boolean).length;

  const resetPreparation = useCallback(() => {
    setPerformanceKey(entry.performance_key || keyDisplay || '');
    setSongNotes(entry.song_notes || '');
    setTransitionNotes(entry.transition_notes || '');
    setChecklist({
      arrangement_confirmed: !!entry.arrangement_confirmed,
      key_confirmed: !!entry.key_confirmed,
      transition_rehearsed: !!entry.transition_rehearsed,
      chart_verified: !!entry.chart_verified,
    });
  }, [entry.performance_key, entry.song_notes, entry.transition_notes, entry.arrangement_confirmed, entry.key_confirmed, entry.transition_rehearsed, entry.chart_verified, keyDisplay]);

  useEffect(() => resetPreparation(), [resetPreparation]);

  const savePreparation = async () => {
    if (saving) return;
    setSaving(true);
    setSaveError('');
    try {
      await onSavePreparation(entry.entry_id, idx, {
        performance_key: performanceKey,
        song_notes: songNotes,
        transition_notes: transitionNotes,
        ...checklist,
      });
      setPreparing(false);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save preparation. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div className="setlist-preparation-entry" layout={reducedMotion ? false : 'position'} transition={{ layout: { type: 'spring', stiffness: 440, damping: 38 } }}>
      <div
        className={`song-card setlist-song-item studio-setlist-entry ${isDragging ? 'dragging' : ''}`}

        {...dragProps}
      >
        {isEditable && (
          <button
            type="button"
            className="setlist-drag-handle"
            onClick={(e) => e.stopPropagation()}
            {...handleProps}
            title="Drag to reorder, or use Up and Down arrow keys"
            aria-label={`Reorder ${entry.title}`}
          >
            <span className="sig-score-grip" aria-hidden="true" />
          </button>
        )}
        <div className="setlist-song-pos">{idx + 1}</div>
        <div className="song-card-info">
          <div className="song-card-title">
            <button type="button" className="sig-score-song-link" onClick={() => onClick(idx)} disabled={orderSaving}>{entry.title}</button>
            {entry.visibility === 'private' && (
              <span className="badge badge-private" title="Private">
                &#128274;
              </span>
            )}
            {!isLocal && isEditable && entry.content_override && (
              <span className="badge badge-edited">{t('setlist.edited')}</span>
            )}
          </div>
          <div className="song-card-meta">
            {preparing && sections.length > 0 && onSectionChange && (
              <select aria-label={`Section for ${entry.title}`} value={entry.section_id == null ? '' : String(entry.section_id)} onClick={(event) => event.stopPropagation()} onChange={(event) => onSectionChange(idx, event.target.value)}>
                <option value="">No section</option>
                {sections.map((section) => <option key={section.id} value={section.id}>{section.name}</option>)}
              </select>
            )}
            {entry.artist}
          </div>
          {preparing && (entry.song_notes || entry.transition_notes) && (
            <div className="setlist-preparation-summary">
              {entry.song_notes && <span>♪ {entry.song_notes}</span>}
              {entry.transition_notes && <span>→ {entry.transition_notes}</span>}
            </div>
          )}
        </div>
        {isEditable && preparing && (
          <div className="setlist-entry-controls" role="group" aria-label="Move or transpose song">
            <div className="setlist-entry-order-controls">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onMove(idx, -1)} disabled={idx === 0} aria-label={`Move ${entry.title} up`}>↑</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onMove(idx, 1)} disabled={idx === totalEntries - 1} aria-label={`Move ${entry.title} down`}>↓</button>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => onTranspose(entry.entry_id, idx, -1)} aria-label={`Transpose ${entry.title} down`}>
              &#9837;
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => onTranspose(entry.entry_id, idx, 1)} aria-label={`Transpose ${entry.title} up`}>
              &#9839;
            </button>
          </div>
        )}

        <div className="sig-score-row-badges">
          {(entry.performance_key || keyDisplay) && <span className="sig-score-key" aria-label={`Key ${entry.performance_key || keyDisplay}`}>{entry.performance_key || keyDisplay}</span>}
          {isEditable && <span className={`sig-score-ready${checklistCount === 4 ? ' is-ready' : ''}`} title={`${checklistCount}/4 prepared`}>{checklistCount === 4 ? '✓ Ready' : `${checklistCount}/4 ready`}</span>}
        </div>
        {isEditable && (
          <button
            className={`setlist-prepare-btn${preparing ? ' active' : ''}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (saving) return;
              setSaveError('');
              resetPreparation();
              setPreparing((value) => !value);
            }}
            title="Prepare song"
            aria-label={`Prepare ${entry.title}`}
            aria-expanded={preparing}
          >
            <span aria-hidden="true">⌄</span>
          </button>
        )}
        {isEditable && preparing && (
          <button
            className="setlist-remove-btn"
            disabled={orderSaving}
            aria-label={`Remove ${entry.title}`}
            onClick={(e) => {
              e.stopPropagation();
              onRemove(entry.entry_id, idx);
            }}
            title="Remove"
          >
            Remove
          </button>
        )}
      </div>
      {preparing && (
        <div className="setlist-preparation-panel">
          <div className="setlist-preparation-checklist" aria-label="Preparation checklist">
            {([['arrangement_confirmed', 'Arrangement confirmed'], ['key_confirmed', 'Key confirmed'], ['transition_rehearsed', 'Transition rehearsed'], ['chart_verified', 'Chart verified']] as const).map(([key, label]) => (
              <label key={key}><input type="checkbox" checked={checklist[key]} onChange={(event) => setChecklist((current) => ({ ...current, [key]: event.target.checked }))} /> {label}</label>
            ))}
          </div>
          <label>
            <span>Performance key</span>
            <input
              value={performanceKey}
              onChange={(e) => setPerformanceKey(e.target.value)}
              maxLength={20}
              placeholder={keyDisplay || 'e.g. Ab'}
            />
          </label>
          <label>
            <span>Song notes</span>
            <textarea
              value={songNotes}
              onChange={(e) => setSongNotes(e.target.value)}
              maxLength={2000}
              placeholder="Who starts, arrangement, dynamics, ending…"
            />
          </label>
          <label>
            <span>Transition after this song</span>
            <textarea
              value={transitionNotes}
              onChange={(e) => setTransitionNotes(e.target.value)}
              maxLength={2000}
              placeholder="Hold pad, leader speaks, count into next song…"
            />
          </label>
          {saveError && <p role="alert">{saveError}</p>}
          <div className="setlist-preparation-actions">
            <button className="btn btn-sm" type="button" disabled={saving} onClick={() => void savePreparation()}>
              {saving ? 'Saving…' : 'Save preparation'}
            </button>
            <button className="btn btn-ghost btn-sm" type="button" disabled={saving} onClick={() => { resetPreparation(); setSaveError(''); setPreparing(false); }}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </motion.div>
  );
}
