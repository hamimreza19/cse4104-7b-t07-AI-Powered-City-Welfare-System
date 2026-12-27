import { useEffect, useState } from 'react';
import { waterloggingAPI, userAPI } from '../api/services';
import KhulnaMap from '../components/KhulnaMap';

export default function WaterloggingPage() {
  const [items, setItems] = useState([]);
  const [areas, setAreas] = useState([]);
  const [filters, setFilters] = useState({ area_id: '', status: '' });
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ area_id: '', description: '', lat: 22.8456, lng: 89.5403 });
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchItems = async () => {
    setLoading(true);
    try {
      const res = await waterloggingAPI.list(filters);
      setItems(res.data || res.items || []);
      setError('');
    } catch (err) {
      setError(err.userMessage || 'Unable to load waterlogging reports.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    userAPI.getAreas().then((res) => setAreas(res.data || res || [])).catch(() => {});
    fetchItems();
  }, []);

  const handleReportSubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData();
    fd.append('area_id', form.area_id);
    fd.append('description', form.description);
    fd.append('lat', form.lat);
    fd.append('lng', form.lng);
    fd.append('datetime', new Date().toISOString());
    if (photos[0]) fd.append('photo', photos[0]);

    setError('');
    try {
      await waterloggingAPI.create(fd);
      setShowModal(false);
      setPhotos([]);
      setForm({ area_id: '', description: '', lat: 22.8456, lng: 89.5403 });
      await fetchItems();
    } catch (err) {
      setError(err.userMessage || 'Unable to submit the waterlogging report.');
    }
  };

  const markers = items
    .filter((i) => i.latitude != null && i.longitude != null)
    .map((i) => ({
      id: i.id,
      lat: Number(i.latitude),
      lng: Number(i.longitude),
      title: i.description,
      status: i.status,
    }));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 pb-24 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-gray-900">Waterlogging in Khulna</h1>
        <button
          onClick={() => setShowModal(true)}
          className="rounded-full bg-emerald-800 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Report waterlogging
        </button>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <select
          value={filters.area_id}
          onChange={(e) => setFilters({ ...filters, area_id: e.target.value })}
          className="rounded-xl border border-gray-300 bg-white px-3.5 py-2.5 text-sm"
        >
          <option value="">All Areas</option>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name_en}
            </option>
          ))}
        </select>

        <select
          value={filters.status}
          onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          className="rounded-xl border border-gray-300 bg-white px-3.5 py-2.5 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="verified">Verified</option>
          <option value="pending">Pending</option>
        </select>

        <button
          onClick={fetchItems}
          className="rounded-full bg-emerald-800 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Search
        </button>
      </div>
      {error && <p className="mt-3 rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{error}</p>}

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <KhulnaMap markers={markers} height="420px" />
          <div className="mt-2 flex items-center justify-between text-xs text-gray-500">
            <span>Every item carries a label. Only a moderator can change it to Verified.</span>
            <div className="flex gap-2">
              <span className="rounded bg-emerald-100 px-2 py-0.5 text-emerald-800">Verified</span>
              <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-800">Pending</span>
            </div>
          </div>
        </div>

        <div className="space-y-3 lg:col-span-2">
          {loading ? (
            <p className="text-sm text-gray-500">Loading waterlogging updates...</p>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
              No waterlogging reports match your filter.
            </div>
          ) : (
            items.map((item) => (
              <div key={item.id} className="rounded-2xl border border-gray-200 bg-white p-4">
                <h3 className="font-bold text-gray-900">{item.description}</h3>
                <p className="mt-0.5 text-xs text-gray-500">
                  {item.area?.name_en || 'Khulna'} • {new Date(item.created_at).toLocaleDateString()}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                      item.status === 'verified'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {item.status}
                  </span>
                  <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs text-gray-600">
                    {item.source === 'news' ? 'News (AI-labelled)' : 'Citizen report'}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6">
            <h2 className="text-lg font-bold text-gray-900">Report Waterlogging</h2>
            <form onSubmit={handleReportSubmit} className="mt-4 space-y-3">
              <select
                required
                value={form.area_id}
                onChange={(e) => setForm({ ...form, area_id: e.target.value })}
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
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Describe water level and street condition..."
                className="w-full rounded-xl border border-gray-300 p-3 text-sm"
              />
              <KhulnaMap
                selectedPos={{ lat: form.lat, lng: form.lng }}
                onSelectPos={(pos) => setForm({ ...form, lat: pos.lat, lng: pos.lng })}
                height="180px"
              />
              <input
                type="file"
                multiple
                accept="image/*"
                onChange={(e) => setPhotos(e.target.files)}
                className="text-xs"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-full border border-gray-300 px-4 py-2 text-sm"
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
