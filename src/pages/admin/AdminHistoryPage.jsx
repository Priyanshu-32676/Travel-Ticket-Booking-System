import HistoryBrowser from '../../components/history/HistoryBrowser';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export default function AdminHistoryPage() {
  useDocumentTitle('Admin history');
  return <HistoryBrowser admin />;
}
