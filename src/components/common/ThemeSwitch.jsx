import { useRef } from 'react';
import { Moon, Smartphone, Sun } from 'lucide-react';
import { THEMES, setTheme, useTheme } from '../../utils/theme';

const ICON = { light: Sun, dark: Moon, system: Smartphone };
const STEP = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
// Light, dark or as the device. names: with the words next to the pictures.
export default function ThemeSwitch({ names = false, className = '' }) {
  const theme = useTheme();
  const box = useRef(null);
  const at = THEMES.findIndex(([v]) => v === theme);
  function onKeyDown(e) {
    if (!STEP[e.key]) return;
    e.preventDefault();
    const next = (at + STEP[e.key] + THEMES.length) % THEMES.length;
    setTheme(THEMES[next][0]);
    box.current.children[next].focus();
  }
  return (
    <div ref={box} role="radiogroup" aria-label="Theme" onKeyDown={onKeyDown} className={`rm-segments ${className}`} style={{ '--n': THEMES.length, '--at': at }}>
      {THEMES.map(([v, label]) => {
        const Icon = ICON[v], on = theme === v;
        return <button key={v} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} aria-label={label} title={label} onClick={() => setTheme(v)} className={on ? 'is-on' : ''}><span className="flex items-center gap-1.5"><Icon className="h-4 w-4" aria-hidden="true" />{names ? <span className="max-[359px]:hidden">{v === 'system' ? 'Auto' : label}</span> : null}</span></button>;
      })}
    </div>
  );
}
