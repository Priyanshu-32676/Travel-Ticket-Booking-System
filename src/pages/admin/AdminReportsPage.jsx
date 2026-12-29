import { useEffect, useMemo, useState } from 'react';
import { BarChart3, Download } from 'lucide-react';
import EmptyState from '../../components/common/EmptyState';
import ErrorState from '../../components/common/ErrorState';
import LoadingState from '../../components/common/LoadingState';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getAdminRevenueReport } from '../../services/adminService';
import { formatINR, formatIndiaDate } from '../../utils/formatters';

function toIndiaYmd(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export default function AdminReportsPage() {
  useDocumentTitle('Reports');

  const todayYmd = useMemo(() => toIndiaYmd(new Date()), []);
  const monthStartYmd = `${todayYmd.slice(0, 7)}-01`;

  const [adminFilter, setAdminFilter] = useState('');
  const [travelTypeFilter, setTravelTypeFilter] = useState('');
  const [fromDate, setFromDate] = useState(monthStartYmd);
  const [toDate, setToDate] = useState(todayYmd);

  const [revenueRows, setRevenueRows] = useState([]);
  const [todaySummary, setTodaySummary] = useState({ collected: 0, agencyEarning: 0 });
  const [monthSummary, setMonthSummary] = useState({ collected: 0, agencyEarning: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadReports() {
    setLoading(true);
    setError('');

    const [rangeRes, todayRes, monthRes] = await Promise.all([
      getAdminRevenueReport({
        startDate: fromDate || null,
        endDate: toDate || null,
        adminId: adminFilter || null,
        travelType: travelTypeFilter || null,
      }),
      getAdminRevenueReport({ startDate: todayYmd, endDate: todayYmd }),
      getAdminRevenueReport({ startDate: monthStartYmd, endDate: todayYmd }),
    ]);

    if (rangeRes.error) {
      setError(rangeRes.error);
      setRevenueRows([]);
    } else {
      setRevenueRows(rangeRes.data || []);
    }

    const sum = (rows) => ({
      collected: (rows || []).reduce((acc, r) => acc + Number(r.totalPaid || 0), 0),
      agencyEarning: (rows || []).reduce(
        (acc, r) => acc + Number(r.agencyEarning || 0),
        0
      ),
    });

    setTodaySummary(sum(todayRes.data));
    setMonthSummary(sum(monthRes.data));
    setLoading(false);
  }

  useEffect(() => {
    loadReports();
  }, [adminFilter, travelTypeFilter, fromDate, toDate]);

  const adminOptions = useMemo(() => {
    const map = new Map();
    for (const r of revenueRows) {
      if (r.collectorAdminId) {
        map.set(r.collectorAdminId, r.collectingAdminName || r.collectorAdminId);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [revenueRows]);

  const customSummary = useMemo(
    () => ({
      collected: revenueRows.reduce((acc, r) => acc + Number(r.totalPaid || 0), 0),
      agencyEarning: revenueRows.reduce(
        (acc, r) => acc + Number(r.agencyEarning || 0),
        0
      ),
    }),
    [revenueRows]
  );

  function handleExportCsv() {
    if (revenueRows.length === 0) return;

    const headers = [
      'Journey Date',
      'Booking Reference',
      'Status',
      'Ticket Number',
      'Passengers',
      'Travel Type',
      'Collecting Admin',
      'Gross Paid (INR)',
      'Refunded (INR)',
      'Net Paid (INR)',
      'Actual Ticket Cost (INR)',
      'Agency Earning (INR)',
    ];

    const lines = [
      headers.join(','),
      ...revenueRows.map((r) =>
        [
          formatIndiaDate(r.journeyDate),
          r.bookingReference,
          r.bookingStatus,
          r.ticketNumber,
          r.passengerCount,
          r.travelType,
          r.collectingAdminName,
          r.grossPaid,
          r.refundedAmount,
          r.totalPaid,
          r.actualTicketCost ?? '',
          r.agencyEarning ?? '',
        ]
          .map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`)
          .join(',')
      ),
    ];

    const blob = new Blob([lines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `revenue-report-${fromDate || 'all'}-to-${toDate || 'all'}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Revenue Reports</h1>
          <p className="mt-1 text-sm text-slate-600">
            Verified ticket collections and agency earnings (verified paid minus actual ticket cost, IST).
          </p>
        </div>

        <button
          type="button"
          disabled={revenueRows.length === 0}
          onClick={handleExportCsv}
          className="btn-secondary"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Export CSV</span>
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card-surface p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Today
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {formatINR(todaySummary.collected)}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Agency earning: {formatINR(todaySummary.agencyEarning)}
          </p>
        </div>

        <div className="card-surface p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            This month
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {formatINR(monthSummary.collected)}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Agency earning: {formatINR(monthSummary.agencyEarning)}
          </p>
        </div>

        <div className="card-surface p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Selected range
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {formatINR(customSummary.collected)}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Agency earning: {formatINR(customSummary.agencyEarning)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="card-surface grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="rev-from" className="field-label">
            From date
          </label>
          <input
            id="rev-from"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="field-input"
          />
        </div>
        <div>
          <label htmlFor="rev-to" className="field-label">
            To date
          </label>
          <input
            id="rev-to"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="field-input"
          />
        </div>
        <div>
          <label htmlFor="rev-admin" className="field-label">
            Collecting admin
          </label>
          <select
            id="rev-admin"
            value={adminFilter}
            onChange={(e) => setAdminFilter(e.target.value)}
            className="field-input"
          >
            <option value="">All admins</option>
            {adminOptions.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="rev-type" className="field-label">
            Travel type
          </label>
          <select
            id="rev-type"
            value={travelTypeFilter}
            onChange={(e) => setTravelTypeFilter(e.target.value)}
            className="field-input"
          >
            <option value="">All types</option>
            <option value="Flight">Flight</option>
            <option value="Train">Train</option>
            <option value="Bus">Bus</option>
          </select>
        </div>
      </div>

      {loading ? <LoadingState label="Loading revenue report..." /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={loadReports} />
      ) : null}
      {!loading && !error && revenueRows.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="No revenue records found"
          description="Verified ticket revenue records matching your filters will appear here."
        />
      ) : null}

      {!loading && !error && revenueRows.length > 0 ? (
        <>
          <div className="grid gap-3 lg:hidden">
            {revenueRows.map((row) => (
              <div
                key={row.id}
                className="card-surface space-y-2 p-4 text-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    {row.bookingReference}
                  </span>
                  <span className="font-bold text-slate-900">
                    {formatINR(row.totalPaid)}
                  </span>
                </div>
                <p className="text-slate-700">
                  {row.travelType} · {row.passengerCount} pax · Ticket #
                  {row.ticketNumber || '—'}
                </p>
                <p className="text-xs text-slate-500">
                  Journey: {formatIndiaDate(row.journeyDate)} · Collector:{' '}
                  {row.collectingAdminName || '—'}
                </p>
                <p className="text-xs text-slate-600">
                  Gross: {formatINR(row.grossPaid)} · Refunded:{' '}
                  {formatINR(row.refundedAmount)} · Ticket cost:{' '}
                  {row.actualTicketCost !== null
                    ? formatINR(row.actualTicketCost)
                    : '—'}{' '}
                  · Agency earning:{' '}
                  {row.agencyEarning !== null
                    ? formatINR(row.agencyEarning)
                    : '—'}
                </p>
              </div>
            ))}
          </div>

          <div className="card-surface hidden overflow-x-auto lg:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3">Journey date</th>
                  <th scope="col" className="px-4 py-3">Reference</th>
                  <th scope="col" className="px-4 py-3">Ticket #</th>
                  <th scope="col" className="px-4 py-3">Type</th>
                  <th scope="col" className="px-4 py-3">Passengers</th>
                  <th scope="col" className="px-4 py-3">Collector</th>
                  <th scope="col" className="px-4 py-3 text-right">Gross paid</th>
                  <th scope="col" className="px-4 py-3 text-right">Refunded</th>
                  <th scope="col" className="px-4 py-3 text-right">Net paid</th>
                  <th scope="col" className="px-4 py-3 text-right">Ticket cost</th>
                  <th scope="col" className="px-4 py-3 text-right">Agency earning</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {revenueRows.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3 text-slate-700">
                      {formatIndiaDate(row.journeyDate)}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {row.bookingReference}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {row.ticketNumber || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {row.travelType}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {row.passengerCount}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {row.collectingAdminName || '—'}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700">
                      {formatINR(row.grossPaid)}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700">
                      {formatINR(row.refundedAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-slate-900">
                      {formatINR(row.totalPaid)}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700">
                      {row.actualTicketCost !== null
                        ? formatINR(row.actualTicketCost)
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-emerald-700">
                      {row.agencyEarning !== null
                        ? formatINR(row.agencyEarning)
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}
