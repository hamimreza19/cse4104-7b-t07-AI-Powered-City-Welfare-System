import { useState, useEffect } from 'react';
import { cityReportAPI, userAPI } from '../api/services';
import KhulnaMap from '../components/KhulnaMap';
import AiSuggestionBox from '../components/AiSuggestionBox';

const CATEGORIES = [
  { value: 'garbage', label: 'Garbage' },
  { value: 'damaged_road', label: 'Damaged road' },
  { value: 'pothole', label: 'Pothole' },
  { value: 'broken_streetlight', label: 'Broken streetlight' },
  { value: 'drainage', label: 'Drainage' },
  { value: 'other', label: 'Other' },
];

export default function CityReportsPage() {
  const [areas, setAreas] = useState([]);
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [areaId, setAreaId] = useState('');
  const [photo, setPhoto] = useState(null);
  const [coords, setCoords] = useState({ lat: 22.8456, lng: 89.5403 });
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    userAPI.getAreas().then((res) => setAreas(res.data || res || [])).catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!description.trim() || !areaId) {
      setError('Please provide a description and select an area.');
      return;
    }

    const formData = new FormData();
    if (category) formData.append('category', category);
    formData.append('description', description);
    formData.append('area_id', areaId);
    formData.append('lat', coords.lat);
    formData.append('lng', coords.lng);
    if (photo) formData.append('photo', photo);

    setSubmitting(true);
    try {
      const res = await cityReportAPI.create(formData);
      setResult(res.data || res);
      setDescription('');
      setPhoto(null);
    } catch (err) {
      setError(err.userMessage || 'Failed to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 pb-24 sm:px-6">
      <h1 className="text-2xl font-bold text-gray-900">Report a city problem</h1>
      <p className="text-sm text-gray-500">
        Help us make Khulna better. A moderator will review your report.
      </p>

      <div className="mt-6 grid gap-8 lg:grid-cols-2">
        <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl border border-gray-200 bg-white p-6">
          <div>
            <label className="block text-sm font-medium text-gray-700">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm"
            >
              <option value="">Select category (or let AI suggest)</option>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-gray-400">
              Garbage | Damaged road | Pothole | Broken streetlight | Drainage | Other
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">Description</label>
            <textarea
              rows={4}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the problem in detail..."
              className="mt-1 w-full rounded-xl border border-gray-300 p-3.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">Photo</label>
            <input
              type="file"
              accept="image/jpeg,image/png"
              capture="environment"
              onChange={(e) => setPhoto(e.target.files[0])}
              className="mt-1 block w-full rounded-xl border border-dashed border-gray-300 bg-gray-50 p-4 text-sm text-gray-600"
            />
            <p className="mt-1 text-xs text-gray-400">JPG or PNG, up to 5 MB</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">Area</label>
            <select
              required
              value={areaId}
              onChange={(e) => setAreaId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm"
            >
              <option value="">Select Khulna Area</option>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name_en} ({a.name_bn})
                </option>
              ))}
            </select>
          </div>

          {error && <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">{error}</p>}
          {result && (
            <p className="rounded-lg bg-emerald-50 p-2.5 text-xs font-medium text-emerald-800">
              Report submitted successfully! Status: {result.status || 'Submitted'}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-full bg-emerald-800 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {submitting ? 'Submitting...' : 'Submit report'}
          </button>
        </form>

        <div className="space-y-4">
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-bold text-gray-800">Location on map</span>
              <span className="text-xs text-gray-500">Tap the map to drop a pin</span>
            </div>
            <KhulnaMap selectedPos={coords} onSelectPos={setCoords} height="300px" />
          </div>

          <AiSuggestionBox
            title="AI suggestion"
            footerNote="A moderator checks it. Your report stays saved even if AI is down."
          >
            {result?.ai_suggestion ? (
              <div className="space-y-1">
                <p>
                  <strong>Suggested Category:</strong> {result.ai_suggestion.category}
                </p>
                <p>
                  <strong>Estimated Severity:</strong> {result.ai_suggestion.severity}
                </p>
                <p>
                  <strong>Summary:</strong> {result.ai_suggestion.summary}
                </p>
              </div>
            ) : (
              'After you submit, Gemini AI suggests a category, short summary and severity.'
            )}
          </AiSuggestionBox>
        </div>
      </div>
    </div>
  );
}
