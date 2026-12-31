import { useEffect } from 'react';
import { PAGES, plainPath } from '../utils/seo';

const SITE_NAME = 'YatraSetu Travels';

export function useDocumentTitle(pageTitle) {
  useEffect(() => {
    document.title = PAGES[plainPath(window.location.pathname)]?.title ?? (pageTitle ? `${pageTitle} | ${SITE_NAME}` : SITE_NAME);
  }, [pageTitle]);
}
