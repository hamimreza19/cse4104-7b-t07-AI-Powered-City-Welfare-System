import { useEffect, useState } from 'react';
import { userAPI } from '../api/services';
import { useAuth } from '../context/AuthContext';

const STATUS_FLOW = ['submitted', 'under_review', 'forwarded', 'in_progress', 'resolved'];

export default function ProfilePage() {
  const { user } = useAuth();
  const [tab, setTab] = useState('profile');
  const [profile, setProfile] = useState({ full_name: '', phone: '', preferred_lang: 'en' });
  const [areas, setAreas] = useState([]);
  const [selectedArea, setSelectedArea] = useState('');
  const [selectedTopic, setSelectedTopic] = useState('waterlogging');
  const [submissions, setSubmissions] = useState([]);
  const [activeSub, setActiveSub] = useState(null);
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      userAPI.getProfile(),
      userAPI.getAreas(),
      userAPI.getMySubmissions(),
    ]).then(([profileRes, areasRes, submissionsRes]) => {
      if (!active) return;
      if (profileRes.status === 'fulfilled') {
        const p = profileRes.value.data || profileRes.value;
        setProfile({
          full_name: p.full_name || user?.full_name || '',
          phone: p.phone || '',
          preferred_lang: p.preferred_lang || p.language || 'en',
        });
      }
      if (areasRes.status === 'fulfilled') {
        setAreas(areasRes.value.data || areasRes.value || []);
      }
      if (submissionsRes.status === 'fulfilled') {
        const list = submissionsRes.value.data || submissionsRes.value.items || [];
        setSubmissions(list);
        if (list.length > 0) setActiveSub(list[0]);
      }
    });
    return () => {
      active = false;
    };
  }, [user?.full_name]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavedMsg('');
    try {
      await userAPI.updateProfile({
        full_name: profile.full_name,
        phone: profile.phone,
        language: profile.preferred_lang,
        preferred_lang: profile.preferred_lang,
      });
      setSavedMsg('Profile updated successfully.');
    } catch (err) {
      setSavedMsg(err.userMessage || 'Unable to update profile.');
    }
  };

  const handleSubscribe = async () => {
    if (!selectedArea) return;
    setSavedMsg('');
    try {
      await userAPI.subscribeArea(selectedArea, selectedTopic);
      setSavedMsg('Subscribed to area alerts!');
    } catch (err) {
      setSavedMsg(err.userMessage || 'Unable to subscribe to area alerts.');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 pb-24 sm:px-6">
      <div className="grid gap-6 lg:grid-cols-4">
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-2xl font-bold text-emerald-800">
              {profile.full_name?.charAt(0) || 'U'}
            </div>
            <h2 className="mt-3 font-bold text-gray-900">{profile.full_name}</h2>
            <span className="text-xs capitalize text-gray-500">{user?.role || 'Citizen'}</span>
          </div>

          <div className="mt-6 space-y-1">
            {[
              { id: 'profile', label: 'Profile & Area alerts' },
              { id: 'submissions', label: 'My submissions' },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`w-full rounded-xl px-4 py-2.5 text-left text-sm font-medium ${
                  tab === item.id
                    ? 'bg-emerald-50 font-semibold text-emerald-800'
                    : 'text-gray-600 hover:bg-gray-50'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-3">
          {tab === 'profile' ? (
            <form
              onSubmit={handleSaveProfile}
              className="space-y-4 rounded-2xl border border-gray-200 bg-white p-6"
            >
              <h2 className="text-lg font-bold text-gray-900">My profile</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-gray-600">Full name</label>
                  <input
                    type="text"
                    value={profile.full_name}
                    onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-gray-300 px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600">
                    Email (cannot change)
                  </label>
                  <input
                    type="email"
                    disabled
                    value={user?.email || ''}
                    className="mt-1 w-full rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2 text-sm text-gray-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600">Phone (private)</label>
                  <input
                    type="tel"
                    value={profile.phone}
                    onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-gray-300 px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600">Language</label>
                  <select
                    value={profile.preferred_lang}
                    onChange={(e) => setProfile({ ...profile, preferred_lang: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-gray-300 px-3.5 py-2 text-sm"
                  >
                    <option value="en">English</option>
                    <option value="bn">Bangla</option>
                  </select>
                </div>
              </div>

              <div className="border-t border-gray-100 pt-4">
                <label className="block text-xs font-bold text-gray-700">Subscribe to Area Alerts</label>
                <div className="mt-2 flex flex-wrap gap-2">
                  <select
                    value={selectedArea}
                    onChange={(e) => setSelectedArea(e.target.value)}
                    className="rounded-xl border border-gray-300 px-3 py-2 text-sm"
                  >
                    <option value="">Select Area</option>
                    {areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name_en}
                      </option>
                    ))}
                  </select>
                  <select
                    value={selectedTopic}
                    onChange={(e) => setSelectedTopic(e.target.value)}
                    className="rounded-xl border border-gray-300 px-3 py-2 text-sm"
                  >
                    <option value="waterlogging">Waterlogging</option>
                    <option value="outage">Electricity Outage</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleSubscribe}
                    className="rounded-full bg-emerald-100 px-4 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-200"
                  >
                    + Add area alert
                  </button>
                </div>
              </div>

              {savedMsg && <p className="text-xs font-semibold text-emerald-700">{savedMsg}</p>}

              <button
                type="submit"
                className="rounded-full bg-emerald-800 px-6 py-2.5 text-sm font-semibold text-white"
              >
                Save changes
              </button>
            </form>
          ) : (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="bg-emerald-800 text-xs text-white">
                    <tr>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Description</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {submissions.map((s) => (
                      <tr
                        key={s.id}
                        onClick={() => setActiveSub(s)}
                        className="cursor-pointer hover:bg-emerald-50/40"
                      >
                        <td className="px-4 py-3 capitalize">{s.type || 'Report'}</td>
                        <td className="px-4 py-3 font-medium">{s.description || s.item_name}</td>
                        <td className="px-4 py-3 capitalize">
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                            {s.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {activeSub && (
                <div className="rounded-2xl border border-gray-200 bg-white p-6">
                  <h3 className="font-bold text-gray-900">
                    {activeSub.description || activeSub.item_name}
                  </h3>
                  <p className="mt-4 text-xs font-bold text-gray-700">Status timeline</p>
                  <div className="mt-3 flex items-center justify-between">
                    {STATUS_FLOW.map((step, idx) => {
                      const currentIdx = STATUS_FLOW.indexOf(activeSub.status);
                      const done = idx <= (currentIdx === -1 ? 0 : currentIdx);
                      return (
                        <div key={step} className="flex flex-col items-center text-center">
                          <div
                            className={`h-5 w-5 rounded-full border-2 ${
                              done
                                ? 'border-emerald-700 bg-emerald-700'
                                : 'border-gray-300 bg-white'
                            }`}
                          />
                          <span className="mt-1 text-[10px] capitalize text-gray-600">
                            {step.replace('_', ' ')}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
