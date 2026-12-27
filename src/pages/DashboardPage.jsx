import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  waterloggingAPI,
  userAPI,
  outageAPI,
  mapAndAdminAPI,
} from '../api/services';
import KhulnaMap from '../components/KhulnaMap';

export default function DashboardPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState({
    waterlogging: 0,
    myReports: 0,
    outages: 0,
    lostFound: 0,
  });
  const [notifications, setNotifications] = useState([]);
  const [markers, setMarkers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadDashboard() {
      try {
        const [wlRes, subRes, outRes, notifRes, mapRes] = await Promise.allSettled([
          waterloggingAPI.list({ page: 1 }),
          userAPI.getMySubmissions({ page: 1 }),
          outageAPI.list({ page: 1 }),
          userAPI.getNotifications({ page: 1 }),
          mapAndAdminAPI.getMapIncidents(),
        ]);

        const wlItems = wlRes.status === 'fulfilled' ? wlRes.value.data || wlRes.value.items || [] : [];
        const subs = subRes.status === 'fulfilled' ? subRes.value.data || subRes.value.items || [] : [];
        const outs = outRes.status === 'fulfilled' ? outRes.value.data || outRes.value.items || [] : [];
        const notifs = notifRes.status === 'fulfilled' ? notifRes.value.data || notifRes.value.items || [] : [];
        const mapData = mapRes.status === 'fulfilled' ? mapRes.value.features || mapRes.value.data || [] : [];

        setStats({
          waterlogging: wlRes.value?.total ?? wlItems.length,
          myReports: subs.filter((s) => s.type !== 'lost_found').length,
          outages: outRes.value?.total ?? outs.length,
          lostFound: subs.filter((s) => s.type === 'lost_found').length,
        });

        setNotifications(notifs.slice(0, 4));
        setMarkers(
          mapData
            .filter((f) => {
              const coordinates = f.geometry?.coordinates;
              return Array.isArray(coordinates) || (Number.isFinite(Number(f.lat)) && Number.isFinite(Number(f.lng)));
            })
            .map((f, i) => ({
              id: f.id || i,
              lat: Number.isFinite(Number(f.lat)) ? Number(f.lat) : Number(f.geometry?.coordinates?.[1]),
              lng: Number.isFinite(Number(f.lng)) ? Number(f.lng) : Number(f.geometry?.coordinates?.[0]),
              title: f.properties?.title || f.title || 'Civic Incident',
              status: f.properties?.status || f.status,
            }))
        );
      } finally {
        setLoading(false);
      }
    }
    loadDashboard();
  }, []);

  const cards = [
    { count: stats.waterlogging, label: 'Waterlogging reports' },
    { count: stats.myReports, label: 'My city reports' },
    { count: stats.outages, label: 'Outage notices (my areas)' },
    { count: stats.lostFound, label: 'My lost & found posts' },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 pb-24 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Welcome, {user?.full_name?.split(' ')[0] || 'Citizen'}
          </h1>
          <p className="text-sm text-gray-500">Here is what is happening in Khulna today.</p>
        </div>
        <span className="text-xs font-medium text-gray-500">
          {new Date().toLocaleDateString('en-GB', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })}
        </span>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="flex items-center gap-4 rounded-2xl border border-gray-200 bg-white p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 font-bold text-emerald-700">
              #
            </div>
            <div>
              <div className="text-2xl font-bold text-gray-900">{loading ? '...' : c.count}</div>
              <div className="text-xs text-gray-500">{c.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-gray-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-gray-900">Recent activity</h2>
            <Link to="/profile" className="text-xs font-semibold text-emerald-700 hover:underline">
              View all
            </Link>
          </div>
          <div className="mt-4 divide-y divide-gray-100">
            {notifications.length === 0 ? (
              <p className="py-6 text-center text-sm text-gray-400">No recent updates yet.</p>
            ) : (
              notifications.map((n) => (
                <div key={n.id} className="flex items-start gap-3 py-3">
                  <span className="mt-1 h-2.5 w-2.5 rounded-full bg-emerald-600" />
                  <div>
                    <p className="text-sm font-medium text-gray-800">{n.title || n.message}</p>
                    <p className="text-xs text-gray-400">
                      {new Date(n.created_at).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-6">
          <h2 className="mb-3 font-bold text-gray-900">City map</h2>
          <KhulnaMap markers={markers} height="260px" />
        </div>
      </div>

      <div className="mt-6">
        <h3 className="text-sm font-bold text-gray-800">Quick actions</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            to="/city-reports"
            className="rounded-full bg-emerald-800 py-3 text-center text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Report city problem
          </Link>
          <Link
            to="/waterlogging"
            className="rounded-full border border-emerald-800 bg-white py-3 text-center text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
          >
            Report waterlogging
          </Link>
          <Link
            to="/lost-found"
            className="rounded-full border border-emerald-800 bg-white py-3 text-center text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
          >
            Post lost / found
          </Link>
          <Link
            to="/profile"
            className="rounded-full border border-emerald-800 bg-white py-3 text-center text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
          >
            Subscribe to area alerts
          </Link>
        </div>
      </div>
    </div>
  );
}
