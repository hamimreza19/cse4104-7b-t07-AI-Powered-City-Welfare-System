import { useEffect, useState } from 'react';
import { lostFoundAPI, userAPI } from '../api/services';
import AiSuggestionBox from '../components/AiSuggestionBox';

export default function LostFoundPage() {
  const [items, setItems] = useState([]);
  const [areas, setAreas] = useState([]);
  const [filters, setFilters] = useState({ q: '', type: '', area_id: '' });
  const [selectedItem, setSelectedItem] = useState(null);
  const [matches, setMatches] = useState([]);
  const [showPostModal, setShowPostModal] = useState(false);

  const [postForm, setPostForm] = useState({
    item_type: 'lost',
    item_name: '',
    category: 'electronics',
    description: '',
    date: '',
    area_id: '',
    verification_question: '',
    gd_number: '',
  });
  const [photo, setPhoto] = useState(null);

  const [claimProof, setClaimProof] = useState('');
  const [claimMsg, setClaimMsg] = useState('');
  const [error, setError] = useState('');

  const loadItems = async () => {
    try {
      const res = await lostFoundAPI.list(filters);
      setItems(res.data || res.items || []);
      setError('');
    } catch (err) {
      setError(err.userMessage || 'Unable to load lost and found listings.');
    }
  };

  useEffect(() => {
    userAPI.getAreas().then((res) => setAreas(res.data || res || [])).catch(() => {});
    loadItems();
  }, []);

  const openItemDetail = async (id) => {
    try {
      const res = await lostFoundAPI.getById(id);
      const item = res.data || res;
      setSelectedItem(item);
      setMatches(item.matches || []);
      setClaimMsg('');
    } catch (err) {
      setError(err.userMessage || 'Unable to load this listing.');
    }
  };

  const handlePostItem = async (e) => {
    e.preventDefault();
    const fd = new FormData();
    Object.entries(postForm).forEach(([k, v]) => {
      if (v) fd.append(k, v);
    });
    fd.append('lat', 22.8456);
    fd.append('lng', 89.5403);
    if (photo) fd.append('photo', photo);

    setError('');
    try {
      await lostFoundAPI.create(fd);
      setShowPostModal(false);
      setPostForm({
        item_type: 'lost',
        item_name: '',
        category: 'electronics',
        description: '',
        date: '',
        area_id: '',
        verification_question: '',
        gd_number: '',
      });
      setPhoto(null);
      await loadItems();
    } catch (err) {
      setError(err.userMessage || 'Unable to post the item.');
    }
  };

  const handleClaimSubmit = async (e) => {
    e.preventDefault();
    setClaimMsg('');
    try {
      const fd = new FormData();
      fd.append('proof_description', claimProof);
      await lostFoundAPI.submitClaim(selectedItem.id, fd);
      setClaimMsg('Claim submitted! The poster or a moderator will review it.');
      setClaimProof('');
    } catch (err) {
      setClaimMsg(err.userMessage || 'Unable to submit the claim.');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 pb-24 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-gray-900">Lost &amp; Found</h1>
        <button
          onClick={() => setShowPostModal(true)}
          className="rounded-full bg-emerald-800 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Post an item
        </button>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-4">
        <input
          type="text"
          value={filters.q}
          onChange={(e) => setFilters({ ...filters, q: e.target.value })}
          placeholder="Search items (e.g. black wallet)"
          className="rounded-xl border border-gray-300 bg-white px-3.5 py-2.5 text-sm"
        />
        <select
          value={filters.type}
          onChange={(e) => setFilters({ ...filters, type: e.target.value })}
          className="rounded-xl border border-gray-300 bg-white px-3.5 py-2.5 text-sm"
        >
          <option value="">All Types</option>
          <option value="lost">Lost</option>
          <option value="found">Found</option>
        </select>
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
        <button
          onClick={loadItems}
          className="rounded-full bg-emerald-800 px-6 py-2.5 text-sm font-semibold text-white"
        >
          Go
        </button>
      </div>
      {error && <p className="mt-3 rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{error}</p>}

      <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => (
          <div key={item.id} className="rounded-2xl border border-gray-200 bg-white p-4">
            <div className="flex h-40 items-center justify-center overflow-hidden rounded-xl bg-gray-100 text-xs text-gray-400">
              {item.photo_url ? (
                <img src={item.photo_url} alt={item.item_name} className="h-full w-full object-cover" />
              ) : (
                'item photo'
              )}
            </div>
            <div className="mt-3 flex items-center justify-between">
              <h3 className="font-bold text-gray-900">{item.item_name}</h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                  item.item_type === 'found'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {item.item_type}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between text-xs text-gray-500">
              <span>{item.area?.name_en || 'Khulna'}</span>
              <button
                onClick={() => openItemDetail(item.id)}
                className="font-semibold text-emerald-800 hover:underline"
              >
                View
              </button>
            </div>
          </div>
        ))}
      </div>

      <p className="mt-6 text-xs text-gray-500">
        No phone number or email is shown on listings. Contact is released only after a claim is approved.
      </p>

      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold capitalize">
                {selectedItem.item_type}: {selectedItem.item_name}
              </h2>
              <button onClick={() => setSelectedItem(null)} className="text-sm text-gray-500">
                Close
              </button>
            </div>

            <div className="mt-4 grid gap-6 md:grid-cols-2">
              <div>
                <p className="text-sm text-gray-700">{selectedItem.description}</p>
                <div className="mt-4">
                  <AiSuggestionBox
                    title="AI-suggested matches"
                    footerNote="Suggestions only. A person decides."
                  >
                    {matches.length === 0 ? (
                      'No AI-suggested matches yet.'
                    ) : (
                      <ul className="space-y-1">
                        {matches.map((m) => (
                          <li key={m.id} className="flex justify-between">
                            <span>{m.matched_item?.item_name || 'Possible Match'}</span>
                            <span className="font-bold">{Math.round((m.score || 0) * 100)}%</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </AiSuggestionBox>
                </div>
              </div>

              <form onSubmit={handleClaimSubmit} className="rounded-xl border border-emerald-200 p-4">
                <h3 className="font-bold text-gray-900">Is this yours? Claim it</h3>
                {selectedItem.verification_question && (
                  <p className="mt-2 rounded bg-gray-50 p-2 text-xs text-gray-700">
                    <strong>Verification question:</strong> {selectedItem.verification_question}
                  </p>
                )}
                <textarea
                  required
                  rows={3}
                  value={claimProof}
                  onChange={(e) => setClaimProof(e.target.value)}
                  placeholder="Describe details only you know..."
                  className="mt-3 w-full rounded-xl border border-gray-300 p-3 text-sm"
                />
                {claimMsg && <p className="mt-2 text-xs font-medium text-emerald-700">{claimMsg}</p>}
                <button
                  type="submit"
                  className="mt-3 w-full rounded-full bg-emerald-800 py-2.5 text-sm font-semibold text-white"
                >
                  Submit claim
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {showPostModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6">
            <h2 className="text-lg font-bold">Post a lost or found item</h2>
            <form onSubmit={handlePostItem} className="mt-4 space-y-3">
              <div className="flex gap-3">
                {['lost', 'found'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setPostForm({ ...postForm, item_type: t })}
                    className={`rounded-full px-5 py-1.5 text-xs font-semibold capitalize ${
                      postForm.item_type === t
                        ? 'bg-emerald-800 text-white'
                        : 'border border-emerald-800 text-emerald-800'
                    }`}
                  >
                    I {t}
                  </button>
                ))}
              </div>
              <input
                type="text"
                required
                placeholder="Item name"
                value={postForm.item_name}
                onChange={(e) => setPostForm({ ...postForm, item_name: e.target.value })}
                className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
              />
              <textarea
                required
                rows={3}
                placeholder="Colour, brand, marks, where it happened..."
                value={postForm.description}
                onChange={(e) => setPostForm({ ...postForm, description: e.target.value })}
                className="w-full rounded-xl border border-gray-300 p-3 text-sm"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="date"
                  required
                  value={postForm.date}
                  onChange={(e) => setPostForm({ ...postForm, date: e.target.value })}
                  className="rounded-xl border border-gray-300 px-3 py-2 text-sm"
                />
                <select
                  required
                  value={postForm.area_id}
                  onChange={(e) => setPostForm({ ...postForm, area_id: e.target.value })}
                  className="rounded-xl border border-gray-300 px-3 py-2 text-sm"
                >
                  <option value="">Select Area</option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name_en}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                placeholder="Verification question (e.g. What is on the lock screen?)"
                value={postForm.verification_question}
                onChange={(e) => setPostForm({ ...postForm, verification_question: e.target.value })}
                className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="GD number (optional, private — only you and moderators see this)"
                value={postForm.gd_number}
                onChange={(e) => setPostForm({ ...postForm, gd_number: e.target.value })}
                className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
              />
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setPhoto(e.target.files[0])}
                className="text-xs"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPostModal(false)}
                  className="rounded-full border px-4 py-2 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-full bg-emerald-800 px-6 py-2 text-sm font-semibold text-white"
                >
                  Post item
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
