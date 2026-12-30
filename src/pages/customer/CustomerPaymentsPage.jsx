import PaymentHistory from '../../components/payment/PaymentHistory';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export default function CustomerPaymentsPage() {
  useDocumentTitle('Payment history');
  return <PaymentHistory />;
}
