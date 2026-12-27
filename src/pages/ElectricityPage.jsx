import { useEffect, useState } from 'react';
import { outageAPI, userAPI } from '../api/services';
import KhulnaMap from '../components/KhulnaMap';

export default function ElectricityPage() {
  const [areas, setAreas] = useState([]);
  const [notices, setNotices] = useState([]);
  const [observations, setObservations] = useState([]);
  const [areaFilter, setAreaFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [obsForm, setObsForm] = useState({ area_id: '', description: '', lat: 22.8456, lng: 89.5403 });
  const [showObsModal, setShowObsModal] = useState(false);
  const [error, setError] = useState('');

  const loadData = async () => {
    const [nRes, oRes] = await Promise.allSettled([
      outageAPI.list({ area_id: areaFilter || undefined, date: dateFilter || undefined }),
      outageAPI.getObservations({ area_id: areaFilter || undefined }),
    ]);
    if (nRes.status === 'fulfilled') setNotices(nRes.value.data || nRes.value.items || []);
    if (oRes.status === 'fulfilled') setObservations(oRes.value.data || oRes.value.items || []);
    setError(
      nRes.status === 'rejected' && oRes.status === 'rejected'
        ? 'Unable to load outage information right now.'
        : ''
    );
  };

  useEffect(() => {
    userAPI.getAreas().then((res) => setAreas(res.data || res || [])).catch(() => {});
    loadData();
  }, []);

  const handleReportOutage = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await outageAPI.reportObservation(obsForm);
      setShowObsModal(false);
      await loadData();
    } catch (err) {
      setError(err.userMessage || 'Unable to submit the outage observation.');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 pb-24 sm:px-6">
      <h1 className="text-2xl font-bold text-gray-900">Electricity outage schedule</h1>
      {error && <p className="mt-3 rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{error}</p>}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <select
          value={areaFilter}
          onChange={(e) => setAreaFilter(e.target.value)}
          className="rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm"
        >
          <option value="">All Areas</option>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name_en}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm"
        />
        <button
          onClick={loadData}
          className="rounded-full bg-emerald-800 px-6 py-2.5 text-sm font-semibold text-white"
        >
          Search
        </button>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-gray-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-gray-900">Official notices</h2>
            <span className="rounded-full bg-emerald-100 px-3 py-0.5 text-xs font-bold text-emerald-800">
              OFFICIAL
            </span>
          </div>
          <div className="mt-4 space-y-3">
            {notices.length === 0 ? (
              <p className="py-8 text-center text-sm text-gray-400">No scheduled outage notices found.</p>
            ) : (
              notices.map((n) => (
                <div key={n.id} className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-4">
                  <div className="flex justify-between font-bold text-gray-900">
                    <span>{n.area?.name_en || 'Khulna'}</span>
                    <span className="text-xs text-emerald-800">
                      {new Date(n.start_time).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-gray-700">
                    {new Date(n.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} •
                    Duration: {n.duration_minutes} mins
                  </p>
                  <div className="mt-2 flex items-center justify-between text-xs text-gray-500">
                    <span>Reason: {n.reason}</span>
                    <span>{n.restored_at ? 'Restored' : 'Restored: not yet'}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-amber-300 bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-gray-900">Citizen observations</h2>
            <span className="rounded-full bg-amber-100 px-3 py-0.5 text-xs font-bold text-amber-800">
              UNCONFIRMED
            </span>
          </div>
          <div className="mt-4">
            <KhulnaMap
              markers={observations
                .filter((o) => o.lat && o.lng)
                .map((o) => ({
                  id: o.id,
                  lat: Number(o.lat),
                  lng: Number(o.lng),
                  title: o.description || 'Unconfirmed Outage',
                  status: o.is_probable_cluster ? 'Probable Outage Cluster' : 'Unconfirmed',
                }))}
              height="240px"
            />
          </div>
          <button
            onClick={() => setShowObsModal(true)}
            className="mt-4 w-full rounded-full bg-emerald-800 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Report unexpected outage
          </button>
          <p className="mt-3 text-xs text-gray-500">
            Official notices and citizen observations are always shown separately.
          </p>
        </div>
      </div>

      {showObsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6">
            <h2 className="text-lg font-bold">Report unexpected outage</h2>
            <form onSubmit={handleReportOutage} className="mt-4 space-y-3">
              <select
                required
                value={obsForm.area_id}
                onChange={(e) => setObsForm({ ...obsForm, area_id: e.target.value })}
                className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
              >
                <option value="">Select Area</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name_en}
                  </option>
                ))}
              </select>
              <textarea
                required
                rows={3}
                value={obsForm.description}
                onChange={(e) => setObsForm({ ...obsForm, description: e.target.value })}
                placeholder="When did power go out?"
                className="w-full rounded-xl border border-gray-300 p-3 text-sm"
              />
              <KhulnaMap
                selectedPos={{ lat: obsForm.lat, lng: obsForm.lng }}
                onSelectPos={(pos) => setObsForm({ ...obsForm, lat: pos.lat, lng: pos.lng })}
                height="160px"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowObsModal(false)}
                  className="rounded-full border px-4 py-2 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-full bg-emerald-800 px-5 py-2 text-sm font-semibold text-white"
                >
                  Submit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
