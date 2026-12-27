import { Info } from 'lucide-react';

export default function TatkalNotice({ maxPassengers = 4, cutOffLabel = '' }) {
  return (
    <div
      role="note"
      className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
    >
      <div className="flex items-start gap-2.5">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
        <div className="space-y-1.5">
          <p className="font-semibold">Tatkal booking rules</p>
          <ul className="list-disc space-y-1 pl-4 text-xs leading-5 text-amber-900">
            <li>
              Tatkal opens one day before the train leaves its originating station: 10:00 AM IST for AC classes and 11:00 AM IST for non-AC classes.
            </li>
            <li>
              Authorised agents book from 10:30 AM IST for AC classes and 11:30 AM IST for non-AC classes.
            </li>
            {cutOffLabel ? <li>Customer request cut-off: {cutOffLabel}.</li> : null}
            <li>
              Originating station departure date may differ from your boarding date; the agency will confirm eligibility.
            </li>
            <li>Maximum {maxPassengers} passengers per Tatkal request.</li>
            <li>Submitting a request does not guarantee a confirmed ticket.</li>
            <li>Never enter or share IRCTC passwords, Aadhaar numbers, or OTPs.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
