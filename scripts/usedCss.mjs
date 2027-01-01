import postcss from 'postcss';

const MARKS = { amp: '&', gt: '>', lt: '<', quot: '"', '#x27': "'" };

// The part of the stylesheet a finished page needs, so that it can stand inside the page and nothing has to be fetched before the first picture.
// A rule stays when every class it names is in the page. The whole stylesheet still loads after it, so a rule left out here only comes a moment later.
export function usedCss(css, html) {
  const classes = new Set([...html.matchAll(/class="([^"]*)"/g)].flatMap(([, list]) => list.replace(/&(amp|gt|lt|quot|#x27);/g, (_, name) => MARKS[name]).split(/\s+/)));
  classes.add('dark'); // the visitor's theme is set before the page is drawn: public/theme.js
  const root = postcss.parse(css);
  const needed = (selector) => {
    const rest = selector.replace(/:not\((?:\\.|[^)\\])*\)/g, '');
    return [...rest.matchAll(/\.((?:\\.|[\w-])+)/g)].every(([, name]) => classes.has(name.replace(/\\([0-9a-f]{1,6}) ?/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16))).replace(/\\(.)/g, '$1')));
  };
  root.walkRules((rule) => {
    if (rule.parent.type === 'atrule' && /keyframes$/.test(rule.parent.name)) return;
    const keep = rule.selectors.filter(needed);
    if (keep.length) rule.selectors = keep; else rule.remove();
  });
  root.walkAtRules('font-face', (r) => { if (!/U\+0000|local\(/i.test(r.toString())) r.remove(); });
  const text = root.toString();
  root.walkAtRules(/keyframes$/, (r) => { if (!new RegExp(`animation[^;}]*\\b${r.params}\\b`).test(text)) r.remove(); });
  root.walkAtRules((r) => { if (r.nodes && !r.nodes.length) r.remove(); });
  return root.toString();
}
