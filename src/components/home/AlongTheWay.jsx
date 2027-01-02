import { Link } from 'react-router-dom';
import { ArrowRight, Check, QrCode } from 'lucide-react';

// Things that work today and that a visitor would not look for.
export default function AlongTheWay() {
  return (
    <section className="home-part">
      <h2 className="display-title">Help along the way</h2>
      <ul className="hm-extras">
        <li className="is-train">
          <div className="hm-track" aria-hidden="true"><i className="is-past" /><i className="is-past" /><i className="is-now" /><i /><i /></div>
          <h3>Where is my train?</h3><p>Look up a train by its number, without an account.</p>
          <a href="/live-train-status" target="_blank" rel="noopener noreferrer" className="hm-link">Live train status<ArrowRight className="h-4 w-4" aria-hidden="true" /></a>
        </li>
        <li className="is-paper">
          <div className="hm-paper" aria-hidden="true"><QrCode className="h-11 w-11" strokeWidth={1.6} /><span><Check className="h-4 w-4" />Signed receipt</span></div>
          <h3>Receipts that can be checked</h3><p>Each payment has a signed receipt. Scan its code and see if it is genuine.</p>
        </li>
        <li className="is-offers">
          <div className="hm-tag" aria-hidden="true"><span>%</span></div>
          <h3>Offers in one place</h3><p>Running offers and how to use them. When none runs, the page says so.</p>
          <Link to="/offers" className="hm-link">See offers<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
        </li>
      </ul>
    </section>
  );
}
