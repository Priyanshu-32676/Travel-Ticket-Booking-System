import { useEffect } from 'react';
import { PAGES, plainPath } from '../utils/seo';
import { COMPANY } from '../config/brand';

export function useDocumentTitle(pageTitle) {
  useEffect(() => {
    document.title = PAGES[plainPath(window.location.pathname)]?.title ?? (pageTitle ? `${pageTitle} | ${COMPANY}` : COMPANY);
  }, [pageTitle]);
}
