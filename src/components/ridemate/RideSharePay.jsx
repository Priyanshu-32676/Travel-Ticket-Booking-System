import { useState } from 'react';
import toast from 'react-hot-toast';
import { buzz } from '../../utils/haptics';
import { answerRideShare, markRideShareSent, openShareUpi, rupees, shareUpiLink } from '../../services/ridePaymentService';
import { Button, Notice, ask } from './ui';
import { BRAND } from '../../config/brand';

// A UPI link as a picture to scan. Drawn here, so the UPI ID goes to no other service.
function drawQr(qrcode, text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  let path = '';
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  return { size, path };
}

// After the ride: the passenger pays the share straight to the driver, and the driver says whether it arrived.
// No bank tells the website about it, so the words here never say that a payment is confirmed.
export default function RideSharePay({ bookingId, driver, state, paise, disputed, onChange }) {
  const [account, setAccount] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const amount = rupees(paise);

  async function open() {
    setBusy('open'); setError('');
    const { data, error: failed } = await openShareUpi(bookingId);
    let qr = null;
    if (data?.upi) qr = await import('qrcode-generator').then((m) => drawQr(m.default, shareUpiLink(data))).catch(() => null); // the UPI ID is enough without the picture
    setBusy('');
    if (failed) setError(failed); else setAccount({ ...data, qr });
  }
  async function act(name, promise, message) {
    setBusy(name); setError('');
    const { error: failed } = await promise;
    setBusy('');
    buzz(failed ? 'warn' : 'done');
    if (failed) { setError(failed); return; }
    toast.success(message);
    setAccount(null);
    onChange();
  }
  async function sent() {
    if (await ask({ title: `Have you paid ${amount}?`, text: 'Only if your UPI app shows the payment as successful. Your driver is asked whether it arrived.', confirm: 'Yes, I have paid' }) !== null) act('sent', markRideShareSent(bookingId), 'Your driver has been told');
  }
  async function received() {
    if (await ask({ title: `Has ${amount} arrived?`, text: 'Look in your bank or UPI app first, not at a picture on the passenger’s phone. This cannot be changed later.', confirm: 'Yes, it has arrived' }) !== null) act('received', answerRideShare(bookingId, true), 'Thank you. The ride is settled');
  }
  async function missing() {
    if (await ask({ title: `${amount} has not arrived?`, text: 'Some UPI payments take a few minutes. We ask the passenger to check again.', confirm: 'It has not arrived' }) !== null) act('missing', answerRideShare(bookingId, false), 'The passenger has been told');
  }

  if (state === 'received') return <Notice tone="green" className="mt-4" title={driver ? `You have received ${amount}` : `Your driver has received ${amount}`}>{driver ? 'You confirmed this yourself.' : 'Your driver confirmed this. Nothing is open for this ride.'}</Notice>;

  const text = driver
    ? state === 'sent' ? `The passenger says that ${amount} was sent. Look in your bank or UPI app, then answer here.` : `The passenger now pays you ${amount} by UPI. Let them scan your QR code, or wait until they pay from their own phone.`
    : state === 'sent' ? `You told us that you paid ${amount}. We are waiting for your driver to confirm it. Please do not pay again.` : `Scan the QR code or open your UPI app. The money goes straight to your driver, and ${BRAND} cannot bring it back.`;
  const showing = driver || state === 'due';
  return (
    <section aria-label={driver ? 'Get your share' : 'Pay your driver'} className="mt-4 rounded-2xl border border-slate-200 p-4">
      <div className="flex items-start justify-between gap-3"><h3 className="text-sm font-semibold text-ink">{driver ? 'Your fuel share' : 'Pay your driver'}</h3><strong className="font-display text-xl text-ink">{amount}</strong></div>
      <p className="mt-1 text-sm text-slate-700">{text}</p>
      {disputed ? <Notice tone="amber" className="mt-3">This booking is being checked. Wait for the decision before you pay or answer.</Notice> : null}
      {account && showing ? (
        <div className="mt-4 rounded-2xl bg-slate-50 p-4 text-center text-sm">
          {account.test ? <p className="text-slate-700">Sandbox: no real UPI ID is shown, so that nobody sends real money. Go on with the button below.</p> : (
            <>
              {account.qr ? <svg role="img" aria-label={`UPI QR code for ${amount} to ${account.name}`} viewBox={`-4 -4 ${account.qr.size + 8} ${account.qr.size + 8}`} shapeRendering="crispEdges" className="mx-auto w-full max-w-[240px] rounded-xl bg-white"><path d={account.qr.path} fill="#000" /></svg> : null}
              <p className="mt-3 font-semibold text-ink">{account.name}</p>
              <p className="break-all text-slate-700">{account.upi}</p>
              {driver ? <p className="mt-2 text-slate-600">The amount is filled in. The passenger scans it with any UPI app.</p> : (
                <>
                  <p className="mt-2 text-slate-600">{amount} is filled in. Check the name in your UPI app before you pay.</p>
                  <div className="mt-3 flex flex-wrap justify-center gap-2">
                    <Button small variant="dark" href={shareUpiLink(account)}>Open UPI app</Button>
                    <Button small variant="secondary" onClick={() => navigator.clipboard.writeText(account.upi).then(() => toast.success('UPI ID copied'), () => toast.error('Could not copy'))}>Copy UPI ID</Button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      ) : null}
      {error ? <Notice tone="red" role="alert" className="mt-3">{error}</Notice> : null}
      {disputed || !showing ? null : (
        <div className="mt-4 flex flex-wrap gap-2">
          {!account ? <Button small variant={state === 'sent' ? 'secondary' : 'primary'} busy={busy === 'open'} disabled={Boolean(busy)} onClick={open}>{driver ? 'Show my QR code' : 'Show QR code'}</Button> : null}
          {!driver && state === 'due' && account ? <Button small busy={busy === 'sent'} disabled={Boolean(busy)} onClick={sent}>I have paid</Button> : null}
          {driver ? <Button small variant={state === 'sent' ? 'primary' : 'secondary'} busy={busy === 'received'} disabled={Boolean(busy)} onClick={received}>Money received</Button> : null}
          {driver && state === 'sent' ? <Button small variant="secondary" busy={busy === 'missing'} disabled={Boolean(busy)} onClick={missing}>Not received</Button> : null}
        </div>
      )}
    </section>
  );
}
