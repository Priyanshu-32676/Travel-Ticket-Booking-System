import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { BRAND } from '../../config/brand';
import desk from '../../assets/contact-hero.webp';
import deskSmall from '../../assets/contact-hero-small.avif';

const REASONS = [
  ['Transparent Service Charges', 'You see the fare and our charge before you pay.'],
  ['Fast Refund Initiation', 'Targeted within 1 hour of approval. When the money arrives depends on your bank.'],
  ['Digital Ticket Delivery', 'In My Trips and by e-mail.'],
  ['Automatic Email Updates', 'At every step of the booking.'],
];

export default function WhyUs() {
  return (
    <section className="home-part hm-why">
      <h2 className="display-title">Why Choose {BRAND}</h2>
      <div className="hm-why-grid">
        <div className="hm-desk">
          <div><h3>A person looks after your ticket</h3><p>People handle your request, not a machine. They look for the seat and answer your questions.</p><Link to="/contact" className="hm-link">Ask us something<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link></div>
          <picture><source type="image/avif" srcSet={deskSmall} /><img src={desk} alt="" width="1080" height="720" loading="lazy" decoding="async" /></picture>
        </div>
        <dl className="hm-reasons">{REASONS.map(([title, text]) => <div key={title}><dt>{title}</dt><dd>{text}</dd></div>)}</dl>
      </div>
    </section>
  );
}
