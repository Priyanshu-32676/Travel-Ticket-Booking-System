import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, FileText } from 'lucide-react';
import PageHero from '../../components/layout/PageHero';
import { Button, Card, Empty, Notice } from '../../components/ridemate/ui';
import { POLICIES, POLICY_GROUPS } from '../../content/ridemate/policies';
import { POLICY_DATE, POLICY_VERSION } from '../../content/ridemate/version';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

const ALL = '/ridemate/policies';
const Draft = () => (
  <Notice tone="amber" className="mb-5" title="Draft, waiting for review by a qualified Indian lawyer">
    These texts are not final and are not legal advice. Places in [brackets] are still to be filled in.
  </Notice>
);

export default function RideMatePoliciesPage() {
  const { slug } = useParams();
  const at = POLICIES.findIndex((p) => p.slug === slug);
  const policy = POLICIES[at];
  useDocumentTitle(policy ? `${policy.title}, RideMate` : 'RideMate policies');

  if (slug && !policy) return <div className="rm-page"><Empty icon={FileText} title="We do not have this policy" action={<Button to={ALL}>All policies</Button>} /></div>;
  if (!policy) {
    return (
      <div>
        <PageHero compact title="RideMate policies" highlight="" intro="What RideMate does, what it does not do, and the rules for everyone who shares a journey." />
        <div className="site-page is-lifted">
        <Draft />
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {POLICY_GROUPS.map((g) => (
            <Card key={g.title} title={g.title}>
              <ul className="-my-1 divide-y divide-slate-100">{g.policies.map((p) => (
                <li key={p.slug}><Link to={`${ALL}/${p.slug}`} className="group flex items-center gap-3 py-3 text-sm"><span className="min-w-0 flex-1"><span className="block font-semibold text-ink group-hover:underline">{p.title}</span><span className="text-slate-600">{p.summary}</span></span><ChevronRight className="h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" /></Link></li>
              ))}</ul>
            </Card>
          ))}
        </div>
        <p className="mt-6 text-sm text-slate-600">Version {POLICY_VERSION}. Tickets for trains, buses and flights have their own <Link to="/terms" className="rm-link">terms</Link>, <Link to="/privacy" className="rm-link">privacy policy</Link> and <Link to="/refund-policy" className="rm-link">refund policy</Link>.</p>
        </div>
      </div>
    );
  }
  const next = POLICIES[at + 1];
  return (
    <div>
      <PageHero compact title={policy.title} highlight="" intro={policy.summary} breadcrumb={<Link to={ALL} className="mb-3 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-ink"><ArrowLeft className="h-4 w-4" aria-hidden="true" />All policies</Link>} />
      <div className="site-page is-lifted">
      <Draft />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
        <nav aria-label="Sections" className="rm-card p-4 text-sm lg:sticky lg:top-20"><h2 className="font-semibold text-ink">On this page</h2><ol className="mt-1">{policy.sections.map((s, i) => <li key={s.heading}><a href={`#s${i + 1}`} className="flex min-h-[36px] items-center py-1 text-slate-700 hover:text-ink hover:underline">{i + 1}. {s.heading}</a></li>)}</ol></nav>
        <article className="rm-card p-5 sm:p-8">
          <p className="text-sm text-slate-600">Version {POLICY_VERSION}, {POLICY_DATE}</p>
          {policy.sections.map((s, i) => (
            <section key={s.heading} id={`s${i + 1}`} className="scroll-mt-20 pt-6">
              <h2 className="rm-h2">{i + 1}. {s.heading}</h2>
              <div className="mt-2 max-w-[70ch] space-y-3 leading-relaxed text-slate-700">{s.blocks.map((b, k) => (b.list
                ? <ul key={k} className="list-disc space-y-1.5 pl-5">{b.list.map((x) => <li key={x}>{x}</li>)}</ul> : <p key={k}>{b.text}</p>))}</div>
            </section>
          ))}
          <div className="mt-8 flex flex-wrap gap-3 border-t border-slate-200 pt-5"><Button variant="secondary" to={ALL}>All policies</Button>{next ? <Button variant="quiet" to={`${ALL}/${next.slug}`}>Next: {next.title}</Button> : null}</div>
        </article>
      </div>
      </div>
    </div>
  );
}
