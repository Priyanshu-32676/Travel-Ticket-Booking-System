import PaymentHistory from '../../components/payment/PaymentHistory';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export default function AdminPaymentsPage() {
  useDocumentTitle('Admin payment history');
  return <PaymentHistory admin />;
}
