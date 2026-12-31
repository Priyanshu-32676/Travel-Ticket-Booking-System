import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { PAGES, SITE_URL, isPublicPage, plainPath } from '../../utils/seo';

function put(tag, key, name, value, attribute) {
  let el = document.head.querySelector(`${tag}[${key}="${name}"]`);
  if (!value) { el?.remove(); return; }
  if (!el) { el = document.createElement(tag); el.setAttribute(key, name); document.head.append(el); }
  el.setAttribute(attribute, value);
}

// Keeps the head right when somebody moves from page to page: description, address of the page, and "do not index" for everything private.
export default function PageHead() {
  const path = plainPath(useLocation().pathname);
  const first = useRef(path);
  useEffect(() => {
    const open = isPublicPage(path);
    put('meta', 'name', 'description', PAGES[path]?.description ?? PAGES['/'].description, 'content');
    put('link', 'rel', 'canonical', open ? `${SITE_URL}${path}` : '', 'href');
    put('meta', 'name', 'robots', open ? '' : 'noindex, nofollow', 'content');
    if (first.current !== path) document.getElementById('root')?.classList.remove('still'); // see main.jsx
  }, [path]);
  return null;
}
