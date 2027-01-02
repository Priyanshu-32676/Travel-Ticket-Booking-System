import MyHistory from '../../components/history/MyHistory';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export default function CustomerHistoryPage() {
  useDocumentTitle('Travel history');
  return <MyHistory />;
}
