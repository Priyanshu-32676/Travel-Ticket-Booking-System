import HeroPicture from '../common/HeroPicture';
import SetuBridge from './SetuBridge';

export default function PageHero({ title, highlight, intro, image, imageAlt, action, breadcrumb, compact = false }) {
  return (
    <section className="on-dark relative overflow-hidden bg-ink text-white">
      <SetuBridge />
      <div className={`relative mx-auto grid max-w-7xl items-center gap-8 px-4 sm:px-6 lg:grid-cols-12 ${compact ? 'pb-24 pt-8 sm:pb-32 sm:pt-10' : 'pb-24 pt-10 sm:pb-32 sm:pt-14'}`}>
        <div className="lg:col-span-6">
          {breadcrumb}
          <h1 className={`font-bold leading-[1.05] ${compact ? 'mt-4 text-3xl sm:text-4xl' : 'text-4xl sm:text-5xl lg:text-6xl'}`}>
            {title}
            <span className={`text-glow ${compact ? '' : 'block'}`}>{highlight}</span>
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">{intro}</p>
          {action ? <div className="mt-7">{action}</div> : null}
        </div>
        <div className="flex justify-center lg:col-span-6 lg:justify-end">
          <HeroPicture hero={image} alt={imageAlt} className={`h-auto w-full ${compact ? 'max-w-[15rem] sm:max-w-[21rem]' : 'max-w-[24rem] sm:max-w-[30rem] lg:max-w-[570px]'}`} />
        </div>
      </div>
    </section>
  );
}
