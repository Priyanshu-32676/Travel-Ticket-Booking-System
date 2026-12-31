import { useEffect, useRef, useState } from 'react';
import { MapPin, X, Loader2 } from 'lucide-react';
import { autocompleteLocation } from '../../services/geoapifyService';

export default function RideLocationAutocomplete({
  value,
  onSelect,
  onClear,
  placeholder = 'Search city, station, campus, or landmark',
  ariaLabel = 'Location search',
  iconColor = '#FF6B2C',
}) {
  const [text, setText] = useState(value?.displayName || value?.formattedAddress || '');
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeIdx, setActiveIdx] = useState(-1);
  const abortRef = useRef(null);
  const typingRef = useRef(false);

  useEffect(() => {
    // Editing a chosen place clears the choice, but must keep what was typed.
    if (!value && typingRef.current) return;
    typingRef.current = false;
    setText(value?.displayName || value?.formattedAddress || '');
  }, [value]);

  useEffect(() => {
    const clean = text.trim();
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
    setText(item.displayName || item.formattedAddress);
    setOpen(false);
    setSuggestions([]);
    onSelect?.(item);
  }

  function handleKeyDown(e) {
    if (!open || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if (e.key === 'Enter' && activeIdx >= 0) {
      e.preventDefault();
      handlePick(suggestions[activeIdx]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  }

  return (
    <div className="relative w-full">
      <MapPin className="pointer-events-none absolute left-3 top-3.5 h-4 w-4" style={{ color: iconColor }} aria-hidden="true" />
      <input
        type="text"
        value={text}
        onChange={(e) => {
          typingRef.current = true;
          setText(e.target.value);
          if (value) onClear?.();
        }}
        onKeyDown={handleKeyDown}
        onFocus={() => { if (suggestions.length > 0) setOpen(true); }}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={open}
        className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-9 pr-9 text-sm text-[#101828] focus:border-ink focus:outline-none"
      />
      {loading ? (
        <Loader2 className="absolute right-3 top-3.5 h-4 w-4 animate-spin text-[#667085]" aria-hidden="true" />
      ) : text ? (
        <button
          type="button"
          onClick={() => { typingRef.current = false; setText(''); setSuggestions([]); setOpen(false); onClear?.(); }}
          aria-label="Clear location"
          className="absolute right-2.5 top-3 rounded p-0.5 text-[#667085] hover:text-[#101828]"
        >
          <X className="h-4 w-4" />
        </button>
      ) : null}

      {open ? (
        <div role="listbox" className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-72 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
          {error ? (
            <div className="px-3 py-2 text-xs text-red-600">{error}</div>
          ) : suggestions.length === 0 && !loading ? (
            <div className="px-3 py-2 text-xs text-[#667085]">No matching locations found in India.</div>
          ) : (
            suggestions.map((item, idx) => (
              <button
                key={item.placeId || item.formattedAddress}
                type="button"
                role="option"
                aria-selected={idx === activeIdx}
                onClick={() => handlePick(item)}
                className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                  idx === activeIdx ? 'bg-slate-100' : 'hover:bg-slate-50'
                }`}
              >
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-action-700" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="truncate font-semibold text-[#101828]">{item.displayName}</div>
                  <div className="truncate text-xs text-[#667085]">{item.formattedAddress}</div>
                </div>
              </button>
            ))
          )}
          <div className="px-3 pb-1 pt-2 text-right text-xs text-slate-600">Powered by Geoapify</div>
        </div>
      ) : null}
    </div>
  );
}
