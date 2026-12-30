import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export default function AboutPage() {
  useDocumentTitle('About Us');
  return <article className="container-page animate-page-fade max-w-3xl py-10 sm:py-16">
    <p className="text-sm font-semibold text-action-700">YatraSetu Travels</p>
    <h1 className="page-heading mt-2">About us</h1>
    <p className="mt-4 leading-relaxed text-slate-700">YatraSetu Travels provides personal booking assistance for train, Tatkal, flight and bus journeys. Our team reviews your request and shares a quotation before you decide to pay.</p>
    <h2 className="section-heading mt-8">How we help</h2>
    <p className="mt-3 leading-relaxed text-slate-700">Follow your booking in the customer dashboard, review the fare and service charges, and access your digital ticket when it is issued. Availability depends on successful booking and processing.</p>
    <div className="mt-6 flex flex-wrap gap-3"><Link className="btn-primary" to="/services">Explore services</Link><Link className="btn-secondary" to="/contact">Contact us</Link></div>
  </article>;
}
