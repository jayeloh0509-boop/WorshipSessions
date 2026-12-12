import { LANGUAGES } from '../lib/languages';

interface CatalogSearchProps {
  placeholder: string;
  query: string;
  language: string;
  filterId: string;
  filtersOpen: boolean;
  onQueryChange: (query: string) => void;
  onSearch: () => void;
  onClear: () => void;
  onToggleFilters: () => void;
}

export function CatalogSearch({
  placeholder,
  query,
  language,
  filterId,
  filtersOpen,
  onQueryChange,
  onSearch,
  onClear,
  onToggleFilters,
}: CatalogSearchProps) {
  return (
    <form
      className="sig-catalog-search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch();
      }}
    >
      <div className="sig-field sig-catalog-search-field">
        <button type="submit" className="sig-button sig-icon-button" aria-label="Search songs" title="Search songs">
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          >
            <circle cx="10.8" cy="10.8" r="6.3" />
            <path d="m15.5 15.5 4.2 4.2" />
          </svg>
        </button>
        <input
          type="search"
          aria-label="Search songs by title or artist"
          placeholder={placeholder}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
        />
        {query && (
          <button type="button" className="sig-button sig-icon-button" aria-label="Clear search" onClick={onClear}>
            ×
          </button>
        )}
      </div>
      <button
        type="button"
        className={`sig-button sig-icon-button${language ? ' is-active' : ''}`}
        aria-label="Filter songs"
        aria-expanded={filtersOpen}
        aria-controls={filterId}
        title="Filter songs by language"
        onClick={onToggleFilters}
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.65"
          strokeLinejoin="round"
        >
          <path d="M3 5h18l-7 8v5l-4 2v-7L3 5z" />
        </svg>
      </button>
    </form>
  );
}

interface CatalogLanguageProps {
  id: string;
  open: boolean;
  language: string;
  onChange: (language: string) => void;
}

export function CatalogLanguage({ id, open, language, onChange }: CatalogLanguageProps) {
  return (
    <div id={id} className="sig-catalog-filter sig-popover" role="region" aria-label="Song filters" hidden={!open}>
      <label htmlFor={`${id}-language`}>Language</label>
      <select
        id={`${id}-language`}
        className="sig-field"
        value={language}
        disabled={!open}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">All languages</option>
        {LANGUAGES.map(({ code, name }) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}

interface CatalogFeedbackProps {
  state: 'loading' | 'empty' | 'error';
  message: string;
  action?: { label: string; onClick: () => void };
}

export function CatalogFeedback({ state, message, action }: CatalogFeedbackProps) {
  return (
    <div className={`sig-feedback sig-feedback--${state}`}>
      {state === 'loading' && <span className="sig-spinner" aria-hidden="true" />}
      <p role={state === 'error' ? 'alert' : 'status'}>{message}</p>
      {action && (
        <button type="button" className="sig-button" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  );
}
