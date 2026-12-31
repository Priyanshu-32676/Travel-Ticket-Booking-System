import { useCallback, useEffect, useState } from 'react';
import { Lines } from './RideFare';
import { Card, Failed, Field, Skeleton, useLoad } from './ui';
import { getRideAccounts, rupees } from '../../services/ridePaymentService';
import { istDate } from '../../utils/rideFormat';
import { BRAND } from '../../config/brand';

// Where the money went. The drivers' money is shown apart, because it is not revenue of YatraSetu.
export default function RideAccounts({ version }) {
  const today = istDate();
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const [test, setTest] = useState(false);
  const { loading, data: a, error, reload } = useLoad(useCallback(() => getRideAccounts(from, to, test), [from, to, test]));
  useEffect(() => { if (version) reload(); }, [version, reload]);
  return (
    <Card title="Accounts" text="By the day the passenger paid.">
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="From"><input type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} className="rm-input" /></Field>
        <Field label="To"><input type="date" value={to} min={from} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} className="rm-input" /></Field>
        <Field label="Money"><select value={test ? 'test' : 'live'} onChange={(e) => setTest(e.target.value === 'test')} className="rm-input"><option value="live">Real payments</option><option value="test">Sandbox tests</option></select></Field>
      </div>
      {loading ? <Skeleton n={1} /> : error || !a ? <Failed message={error} onRetry={reload} /> : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div>
            <h3 className="mb-2 text-sm font-semibold text-ink">Money from passengers</h3>
            <Lines rows={[[`Collected, ${a.payments} payment${a.payments === 1 ? '' : 's'}`, rupees(a.collected)], ['Refunded', rupees(a.refunded)], ['Drivers: already sent', rupees(a.drivers_paid)], ['Drivers: still to send', rupees(a.drivers_due)], ['Not decided yet', rupees(a.undecided)]]} />
            <p className="mt-2 text-sm text-slate-600">What drivers get back is their fuel cost. It is not your revenue.</p>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold text-ink">{BRAND}</h3>
            <Lines rows={[['Percentage fee', rupees(a.percent_fee)], ['Fixed fee', rupees(a.fixed_fee)], ['Tax on the fees, to pay on', rupees(a.tax)], ['Razorpay charges', `− ${rupees(a.gateway)}`], ['Fraud assistance paid', `− ${rupees(a.fraud_assistance)}`]]} total={[`Left for ${BRAND}`, rupees(a.net)]} />
            <p className="mt-2 text-sm text-slate-600">{a.gateway_unknown ? `Razorpay has not reported its charge for ${a.gateway_unknown} payment${a.gateway_unknown === 1 ? '' : 's'}, so the real amount is lower. ` : ''}Refunds and the tax are already taken out of what is left.</p>
          </div>
        </div>
      )}
    </Card>
  );
}
