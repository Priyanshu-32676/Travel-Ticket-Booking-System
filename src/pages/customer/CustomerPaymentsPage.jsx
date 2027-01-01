import MyPayments from '../../components/payment/MyPayments';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export default function CustomerPaymentsPage() {
  useDocumentTitle('Payment history');
  return <MyPayments />;
}
