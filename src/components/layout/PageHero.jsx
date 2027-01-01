import HeroPicture from '../common/HeroPicture';
import SetuBridge from './SetuBridge';

export default function PageHero({ title, highlight, intro, image, imageAlt, action, breadcrumb, compact = false }) {
  return (
    <section className="on-dark relative overflow-hidden bg-hero text-white">
      <SetuBridge />
      <div className={`relative mx-auto grid max-w-6xl items-center gap-4 px-4 sm:gap-8 sm:px-6 lg:grid-cols-12 ${compact ? 'pb-14 pt-6 sm:pb-28 sm:pt-10' : 'pb-14 pt-7 sm:pb-28 sm:pt-12'}`}>
        <div className="lg:col-span-6">
          {breadcrumb}
          <h1 className={`font-bold leading-[1.05] ${compact ? 'mt-4 text-3xl sm:text-4xl' : 'text-[30px] sm:text-5xl lg:text-[54px]'}`}>
            {title}
            <span className={`text-glow ${compact ? '' : 'sm:block'}`}>{highlight}</span>
          </h1>
          <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed text-slate-300 sm:text-lg">{intro}</p>
          {action ? <div className="mt-5">{action}</div> : null}
        </div>
        <div className="flex justify-center lg:col-span-6 lg:justify-end">
          <HeroPicture hero={image} alt={imageAlt} className={`h-auto w-full ${compact ? 'max-w-[12rem] sm:max-w-[21rem]' : 'max-w-[14rem] sm:max-w-[26rem] lg:max-w-[500px]'}`} />
        </div>
      </div>
    </section>
  );
}
