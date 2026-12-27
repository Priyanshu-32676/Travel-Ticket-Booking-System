import { useEffect } from 'react';

const SITE_NAME = 'Tatkal & Normal Ticket Booking';

export function useDocumentTitle(pageTitle) {
  useEffect(() => {
    document.title = pageTitle ? `${pageTitle} | ${SITE_NAME}` : SITE_NAME;
  }, [pageTitle]);
}
