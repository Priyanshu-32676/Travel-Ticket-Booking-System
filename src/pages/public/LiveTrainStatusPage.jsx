import { useSearchParams } from 'react-router-dom';
import LiveTrainStatus from '../../components/train/LiveTrainStatus';
import PageHero from '../../components/layout/PageHero';
import Photo from '../../components/look/Photo';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

const TITLE = 'Live Train Status', TEXT = 'Follow the latest reported station updates and journey progress.';
export default function LiveTrainStatusPage({ customerAccess = false }) {
  useDocumentTitle(TITLE);
  const [params] = useSearchParams();
  const number = params.get('number') || '';
  const date = params.get('date') || '';
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) ? date : '';
  const board = <LiveTrainStatus publicAccess={!customerAccess} showHeading={false} initialNumber={/^\d{5,6}$/.test(number) ? number : ''} initialDate={validDate} />;
  if (customerAccess) return (
    <>
      <div className="v-page-top"><div><h1 className="page-title">{TITLE}</h1><p className="v-page-text">{TEXT}</p></div><Photo type="train" eager className="v-page-photo" /></div>
      {board}
    </>
  );
  return <div><PageHero title={TITLE} highlight="" intro={TEXT}><Photo type="train" eager className="v-hero-bus" /></PageHero><div className="site-page is-lifted">{board}</div></div>;
}
