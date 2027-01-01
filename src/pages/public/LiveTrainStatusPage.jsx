import { useSearchParams } from 'react-router-dom';
import { TrainFront } from 'lucide-react';
import LiveTrainStatus from '../../components/train/LiveTrainStatus';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export default function LiveTrainStatusPage({ customerAccess = false }) {
  useDocumentTitle('Live Train Status');
  const [params] = useSearchParams();
  const number = params.get('number') || '';
  const date = params.get('date') || '';
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) ? date : '';
  return <div className={customerAccess ? 'md:space-y-4' : 'container-page space-y-5 py-6 sm:py-10'}>
    <header className={`flex items-start gap-3 ${customerAccess ? 'max-md:sr-only' : ''}`}>
      <span className="rounded-lg bg-brand-50 p-2.5 text-brand-800"><TrainFront className="h-6 w-6" aria-hidden="true" /></span>
      <div><h1 className="page-heading">Live Train Status</h1><p className="mt-1 text-sm text-slate-600">Follow the latest reported station updates and journey progress.</p></div>
    </header>
    <LiveTrainStatus publicAccess={!customerAccess} showHeading={false} initialNumber={/^\d{5,6}$/.test(number) ? number : ''} initialDate={validDate} />
  </div>;
}
