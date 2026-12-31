// The width is told to the browser before the picture arrives, so nothing on the page moves.
export default function HeroPicture({ hero, alt, className, sizes = '(min-width: 1024px) 560px, 280px', first = true }) {
  return (
    <picture className="contents">
      <source type="image/avif" srcSet={hero.avif} sizes={sizes} />
      <img src={hero.src} alt={alt} width="1080" height="720" className={className} {...(first ? { fetchpriority: 'high' } : { loading: 'lazy' })} />
    </picture>
  );
}
