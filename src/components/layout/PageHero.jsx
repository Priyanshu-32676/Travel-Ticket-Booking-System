import HeroPicture from '../common/HeroPicture';
import { Hills } from '../look/Scene';

// The head of a public page: the sky of the theme from edge to edge, the words on the left and a picture that stands on the ground.
// children: a picture of one's own instead of image. compact: a low head, for pages one comes to read.
export default function PageHero({ title, highlight, intro, image, imageAlt, action, breadcrumb, compact = false, children }) {
  return (
    <section className={`v-scene v-hero ${compact ? 'is-low' : ''}`}>
      <div className="v-sky" aria-hidden="true"><span className="v-stars" /><span className="v-orb" /><Hills /></div>
      <div className="v-scene-in v-hero-in">
        <div className="v-hero-words">
          {breadcrumb}
          <h1 className="v-h1">{title}<span className="v-hot-word">{highlight}</span></h1>
          {intro ? <p className="v-hero-text">{intro}</p> : null}
          {action ? <div className="mt-5 flex flex-wrap gap-3">{action}</div> : null}
        </div>
        {image ? <div className="v-hero-art"><HeroPicture hero={image} alt={imageAlt} className="h-auto w-full" /></div> : children ? <div className="v-hero-art">{children}</div> : null}
      </div>
    </section>
  );
}
