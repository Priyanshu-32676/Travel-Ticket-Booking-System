import { useEffect, useId, useRef, useState } from 'react';
import { Loader2, MapPin, Star, X } from 'lucide-react';
import { autocompleteLocation } from '../../services/locationService';
import { toLocation } from '../../services/ridePlaceService';

export default function RideLocationAutocomplete({
  value,
  onSelect,
  onClear,
  placeholder = 'Search city, station, campus, or landmark',
  ariaLabel = 'Location search',
  kind = 'pickup',
  places = [], // saved places, offered while the field is empty
  inline = false, // the list stands below the field, for a sheet that has the whole screen
  onText,
}) {
  const listId = useId();
  const [searched, setSearched] = useState(false);
  const [text, setText] = useState(value?.displayName || value?.formattedAddress || '');
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeIdx, setActiveIdx] = useState(-1);
  const abortRef = useRef(null);
  const typingRef = useRef(false);
  const field = useRef(null);
  useEffect(() => { // after the sheet has opened
    if (!inline) return undefined;
    const t = setTimeout(() => field.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [inline]);

  useEffect(() => {
    // Editing a chosen place clears the choice, but must keep what was typed.
    if (!value && typingRef.current) return;
    typingRef.current = false;
    setText(value?.displayName || value?.formattedAddress || '');
  }, [value]);

  useEffect(() => {
    const clean = text.trim();
    setSearched(false);
    if (clean.length < 3 || (value && clean === (value.displayName || value.formattedAddress))) {
      setSuggestions([]);
      setLoading(false);
      return;
    }

    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      setError('');
      try {
        const { results, error: err } = await autocompleteLocation(clean, { signal: ctrl.signal });
        if (!ctrl.signal.aborted) {
          setSuggestions(results);
          setSearched(true);
          setError(err || '');
          setOpen(true);
          setActiveIdx(-1);
        }
      } catch (e) {
        if (e?.name !== 'AbortError') {
          setError('Network error while searching locations.');
          setOpen(true);
        }
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 400);

    // Typing again, choosing a place or leaving the page cancels the search.
    return () => { clearTimeout(timer); abortRef.current?.abort(); };
  }, [text, value]);

  function handlePick(item) {
    const place = item.label ? toLocation(item) : item;
    setText(place.displayName || place.formattedAddress);
    setOpen(false);
    setSuggestions([]);
    onSelect?.(place);
  }

  function handleKeyDown(e) {
    if (e.key === 'Escape' && showing && !inline) { e.stopPropagation(); setOpen(false); return; }
    if (!showing || options.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % options.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => (i <= 0 ? options.length - 1 : i - 1));
    } else if (e.key === 'Enter' && activeIdx >= 0) {
      e.preventDefault();
      handlePick(options[activeIdx]);
    }
  }

  const saved = !text.trim() ? places : [];
  const options = saved.length ? saved : suggestions;
  const showing = (open || inline) && (saved.length > 0 || Boolean(error) || (text.trim().length >= 3 && !value));
  return (
    <div className="relative w-full" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <MapPin className={`pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 ${kind === 'destination' ? 'text-emerald-700' : 'text-action-700'}`} aria-hidden="true" />
      <input
        ref={field}
        type="text"
        role="combobox"
        enterKeyHint="search"
        value={text}
        onChange={(e) => {
          typingRef.current = true;
          setText(e.target.value);
          onText?.(e.target.value);
          if (value) onClear?.();
        }}
        onKeyDown={handleKeyDown}
        onFocus={() => { setActiveIdx(-1); setOpen(true); }}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={showing}
        aria-controls={listId}
        aria-activedescendant={activeIdx >= 0 ? `${listId}-${activeIdx}` : undefined}
        autoComplete="off"
        className="rm-input pl-11 pr-12"
      />
      {loading ? (
        <Loader2 className="absolute right-3.5 top-3.5 h-5 w-5 animate-spin text-slate-500" aria-hidden="true" />
      ) : text ? (
        <button
          type="button"
          onClick={() => { typingRef.current = false; setText(''); onText?.(''); setSuggestions([]); setError(''); onClear?.(); }}
          aria-label="Clear location"
          className="absolute right-1 top-0.5 grid h-11 w-11 place-items-center rounded-lg text-slate-500 hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      ) : null}

      {showing ? (
        <div className={inline ? '-mx-2 mt-2' : 'absolute inset-x-0 top-full z-50 mt-1.5 max-h-80 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-lift'}>
          {error && !saved.length ? <p role="alert" className="px-3 py-2.5 text-sm text-rose-700">{error}</p>
            : loading && !options.length ? <p className="px-3 py-2.5 text-sm text-slate-600">Searching…</p>
              : !options.length ? <p className="px-3 py-2.5 text-sm text-slate-600">{searched ? 'No matching locations found in India.' : 'Searching…'}</p> : null}
          <ul role="listbox" id={listId} aria-label={saved.length ? 'Saved places' : 'Suggestions'}>
            {options.map((item, idx) => (
              <li key={item.id || item.placeId || item.formattedAddress} id={`${listId}-${idx}`} role="option" aria-selected={idx === activeIdx}
                onMouseDown={(e) => e.preventDefault()} onClick={() => handlePick(item)}
                className={`flex cursor-pointer items-start gap-3 rounded-xl px-3 ${inline ? 'py-3 text-base' : 'py-2.5 text-sm'} ${idx === activeIdx ? 'bg-slate-100' : 'hover:bg-slate-50'}`}>
                {saved.length ? <Star className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" /> : <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />}
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-ink">{item.label || item.displayName}</span>
                  <span className="block truncate text-slate-600">{item.label ? item.name : item.formattedAddress}</span>
                </span>
              </li>
            ))}
          </ul>
          {saved.length ? null : <p className="px-3 pb-1 pt-1.5 text-right text-xs text-slate-600">Powered by <a href="https://maps.olakrutrim.com/" target="_blank" rel="noreferrer">Ola Maps</a></p>}
        </div>
      ) : null}
    </div>
  );
}
