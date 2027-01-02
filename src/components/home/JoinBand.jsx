import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import couple from '../../assets/ride/couple.webp';
import coupleWide from '../../assets/ride/couple.avif';
import coupleSmall from '../../assets/ride/couple-small.avif';

// The last word of the page: join, or go on where one already is.
export default function JoinBand({ rides }) {
  const { isAuthenticated, role } = useAuth();
  return (
    <section className="hm-join" aria-labelledby="join">
      <div className="hm-join-words">
        <h2 id="join" className="display-title">Your next trip starts with a hello.</h2>
        <p>{rides ? 'An account is free. Share a ride, ask for a ticket and find both in one place.' : 'An account is free. Ask for a ticket and follow it in one place.'}</p>
        <div className="hm-join-do">{isAuthenticated
          ? <Link to={role === 'admin' ? '/admin' : '/customer'} className="hm-dark-button">Go to my account</Link>
          : <><Link to="/register" className="hm-dark-button">Create a free account</Link><Link to="/login" className="hm-plain-button">I have an account</Link></>}</div>
      </div>
      <picture><source type="image/avif" srcSet={`${coupleSmall} 560w, ${coupleWide} 1000w`} sizes="(min-width: 1024px) 560px, 88vw" /><img src={couple} alt="" width="1000" height="929" loading="lazy" decoding="async" /></picture>
    </section>
  );
}
