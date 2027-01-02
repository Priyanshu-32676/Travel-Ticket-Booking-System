import { Hills } from '../look/Scene';
import Photo from '../look/Photo';

// A town of our own, drawn: towers, a cable bridge over the river and a temple. Far away, so only its outline is seen.
const Town = () => (
  <svg className="hm-town" viewBox="0 0 1440 200" preserveAspectRatio="xMidYMax slice">
    <path d="M0 200v-34h40v-26h34v26h22v-58h46v58h20v-88h12V60h34v18h12v88h26v-44h48v44h36V96h52v70h24v34Z" />
    <path className="is-line" d="M520 166h330M600 166V46M770 166V46M600 50 528 164M600 64 552 164M600 78 576 164M600 50 682 164M600 64 660 164M600 78 636 164M770 50 690 164M770 64 712 164M770 78 738 164M770 50 842 164M770 64 818 164M770 78 796 164" />
    <path d="M516 162h338v12H516ZM594 40h12v160h-12ZM764 40h12v160h-12ZM900 200v-52h32v-40h40v40h20V84h50v82h16v-28h40v62ZM1130 200c30-30 60-44 84-46v-22h12v-16c0-20 14-22 20-40 6 18 20 20 20 40v16h12v22c40 4 80 18 162 46Z" />
  </svg>
);

// The first thing a visitor sees: every way to travel in one picture. Morning in the light theme, night with lit lamps in the dark one.
// A picture of what the services are, not of a ride or a vehicle that somebody offers.
export default function HomeHero({ rides, children }) {
  return (
    <div className={`hm-hero ${rides ? '' : 'is-tickets'}`}>
      <div className="hm-view" aria-hidden="true">
        <span className="v-stars" /><span className="hm-orb" /><span className="hm-cloud is-one" /><span className="hm-cloud is-two" />
        <Hills /><Town />
        <span className="hm-plane"><Photo type="flight" eager /></span>
        <span className="hm-rail"><Photo type="train" eager /></span>
        <span className="hm-green" />
        <span className="hm-road"><span /></span>
        {rides ? <><Photo type="car" eager className="hm-car" /><span className="hm-duo" /></> : null}
      </div>
      <div className="hm-hero-in">{children}</div>
    </div>
  );
}
