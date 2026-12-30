import HistoryBrowser from '../../components/history/HistoryBrowser';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export default function CustomerHistoryPage() {
  useDocumentTitle('Travel history');
  return <HistoryBrowser />;
}
