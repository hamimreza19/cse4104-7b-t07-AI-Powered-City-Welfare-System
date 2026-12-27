import { useEffect, useState } from 'react';
import {
  mapAndAdminAPI,
  cityReportAPI,
  outageAPI,
  userAPI,
} from '../api/services';
import { useAuth } from '../context/AuthContext';
import AiSuggestionBox from '../components/AiSuggestionBox';

export default function AdminPanelPage() {
  const { user, isAdmin } = useAuth();
  const [section, setSection] = useState('dashboard');
  const [dashStats, setDashStats] = useState(null);
  const [reports, setReports] = useState([]);
  const [selectedReport, setSelectedReport] = useState(null);
  const [areas, setAreas] = useState([]);
  const [users, setUsers] = useState([]);
  const [roleDrafts, setRoleDrafts] = useState({});
  const [savingUserId, setSavingUserId] = useState(null);
  const [logs, setLogs] = useState([]);
  const [actionMsg, setActionMsg] = useState('');
  const [actionError, setActionError] = useState(false);

  const [outageForm, setOutageForm] = useState({
    authority_id: 1,
    area_id: '',
    start_time: '',
    duration_minutes: 180,
    reason: '',
    source: 'Electricity Authority',
  });

  useEffect(() => {
    mapAndAdminAPI.getDashboard().then((res) => setDashStats(res.data || res)).catch(() => {});
    cityReportAPI.list().then((res) => {
      const list = res.data || res.items || [];
      setReports(list);
      if (list[0]) setSelectedReport(list[0]);
    });
    userAPI.getAreas().then((res) => setAreas(res.data || res || []));
    if (isAdmin) {
      mapAndAdminAPI.getUsers().then((res) => setUsers(res.data || res.items || [])).catch(() => {});
      mapAndAdminAPI.getModerationLogs().then((res) => setLogs(res.data || res.items || [])).catch(() => {});
    }
  }, [isAdmin]);

  const handleStatusUpdate = async (status) => {
    if (!selectedReport) return;
    setActionMsg('');
    setActionError(false);
    try {
      const fd = new FormData();
      fd.append('status', status);
      await cityReportAPI.updateStatus(selectedReport.id, fd);
      setSelectedReport((current) => ({ ...current, status }));
      setReports((current) =>
        current.map((report) => (report.id === selectedReport.id ? { ...report, status } : report))
      );
      setActionMsg(`Report #${selectedReport.id} updated to ${status}.`);
    } catch (err) {
      setActionError(true);
      setActionMsg(err.userMessage || 'Unable to update the report.');
    }
  };

  const handleCreateOutage = async (publishNow = false) => {
    setActionMsg('');
    setActionError(false);
    if (!outageForm.area_id || !outageForm.start_time || !outageForm.reason.trim()) {
      setActionError(true);
      setActionMsg('Select an area, start time, and reason before saving.');
      return;
    }
    try {
      const res = await outageAPI.create(outageForm);
      const created = res.data || res;
      if (publishNow && created?.id) {
        await outageAPI.publish(created.id);
      }
      setActionMsg(publishNow ? 'Outage notice published and alerts sent.' : 'Draft saved.');
    } catch (err) {
      setActionError(true);
      setActionMsg(err.userMessage || 'Unable to save the outage notice.');
    }
  };

  const handleUpdateUserRole = async (targetUser) => {
    const role = roleDrafts[targetUser.id] ?? targetUser.role;
    if (role === targetUser.role || targetUser.id === user?.id) return;

    setActionMsg('');
    setActionError(false);
    setSavingUserId(targetUser.id);
    try {
      const res = await mapAndAdminAPI.updateUserRole(targetUser.id, role);
      const updated = res.data || res;
      setUsers((current) =>
        current.map((item) => (item.id === targetUser.id ? { ...item, role: updated.role } : item))
      );
      setRoleDrafts((current) => ({ ...current, [targetUser.id]: updated.role }));
      setActionMsg(`${targetUser.full_name}'s role changed to ${updated.role}.`);
    } catch (err) {
      setActionError(true);
      setActionMsg(err.userMessage || 'Unable to change the user role.');
    } finally {
      setSavingUserId(null);
    }
  };

  const handleUpdateUserStatus = async (targetUser) => {
    if (targetUser.id === user?.id || savingUserId === targetUser.id) return;
    const isActive = !targetUser.is_active;

    setActionMsg('');
    setActionError(false);
    setSavingUserId(targetUser.id);
    try {
      await mapAndAdminAPI.updateUserStatus(targetUser.id, isActive);
      setUsers((current) =>
        current.map((item) => (item.id === targetUser.id ? { ...item, is_active: isActive } : item))
      );
      setActionMsg(`${targetUser.full_name} was ${isActive ? 'reactivated' : 'deactivated'}.`);
    } catch (err) {
      setActionError(true);
      setActionMsg(err.userMessage || 'Unable to update the user status.');
    } finally {
      setSavingUserId(null);
    }
  };

  const handleDeleteUser = async (targetUser) => {
    if (targetUser.id === user?.id || savingUserId === targetUser.id) return;
    const confirmed = window.confirm(
      `Permanently delete ${targetUser.full_name} (${targetUser.email}) and all linked data and uploaded files? This cannot be undone.`
    );
    if (!confirmed) return;

    setActionMsg('');
    setActionError(false);
    setSavingUserId(targetUser.id);
    try {
      const res = await mapAndAdminAPI.deleteUser(targetUser.id);
      const result = res.data || res;
      setUsers((current) => current.filter((item) => item.id !== targetUser.id));
      setRoleDrafts((current) => {
        const next = { ...current };
        delete next[targetUser.id];
        return next;
      });
      if (result.uploaded_file_cleanup_failures) {
        setActionError(true);
        setActionMsg(
          `${targetUser.full_name} and linked data were deleted, but ${result.uploaded_file_cleanup_failures} uploaded file(s) could not be removed.`
        );
      } else {
        setActionMsg(`${targetUser.full_name} and linked data were permanently deleted.`);
      }
    } catch (err) {
      setActionError(true);
      setActionMsg(err.userMessage || 'Unable to permanently delete the user.');
    } finally {
      setSavingUserId(null);
    }
  };

  const cityStatus = dashStats?.city_reports?.by_status || {};
  const waterStatus = dashStats?.waterlogging?.by_status || {};
  const reportTotal = Object.values(cityStatus).reduce((sum, count) => sum + count, 0) +
    Object.values(waterStatus).reduce((sum, count) => sum + count, 0);

  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col md:flex-row">
      <aside className="w-full bg-emerald-900 p-5 text-white md:w-60">
        <h2 className="text-lg font-bold">Admin Panel</h2>
        <nav className="mt-6 space-y-1.5 text-sm">
          {[
            { id: 'dashboard', label: 'Dashboard' },
            { id: 'review', label: 'Review queue' },
            ...(isAdmin
              ? [
                  { id: 'outages', label: 'Outage notices' },
                  { id: 'users', label: 'Users & audit log' },
                ]
              : []),
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => setSection(item.id)}
              className={`w-full rounded-lg px-3.5 py-2.5 text-left font-medium transition ${
                section === item.id ? 'bg-emerald-700 text-white' : 'text-emerald-100 hover:bg-emerald-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </aside>

      <main className="flex-1 p-6 pb-24">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-2xl font-bold capitalize text-gray-900">{section}</h1>
          <span className="text-xs font-semibold text-gray-500">
            Staff: {user?.full_name} ({user?.role})
          </span>
        </div>
        {actionMsg && (
          <p className={`mb-4 rounded-lg p-2.5 text-xs font-medium ${
            actionError ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'
          }`}>
            {actionMsg}
          </p>
        )}

        {section === 'dashboard' && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { label: 'Users', val: dashStats?.users?.total ?? 0 },
              { label: 'Total reports', val: reportTotal || reports.length },
              { label: 'Pending', val: (waterStatus.pending || 0) + (cityStatus.submitted || 0) },
              { label: 'Forwarded', val: cityStatus.forwarded || 0 },
              { label: 'Resolved', val: cityStatus.resolved || 0 },
            ].map((s) => (
              <div key={s.label} className="rounded-2xl border border-gray-200 bg-white p-5">
                <div className="text-2xl font-bold text-gray-900">{s.val}</div>
                <div className="text-xs text-gray-500">{s.label}</div>
              </div>
            ))}
          </div>
        )}

        {section === 'review' && (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-2 rounded-2xl border border-gray-200 bg-white p-4">
              <h3 className="text-sm font-bold text-gray-800">City Reports Queue</h3>
              {reports.map((r) => (
                <button
                  key={r.id}
                  onClick={() => setSelectedReport(r)}
                  className={`w-full rounded-xl border p-3 text-left text-xs ${
                    selectedReport?.id === r.id ? 'border-emerald-700 bg-emerald-50' : 'border-gray-100'
                  }`}
                >
                  <p className="font-bold text-gray-900">#{r.id} — {r.description}</p>
                  <p className="mt-1 capitalize text-gray-500">Status: {r.status}</p>
                </button>
              ))}
            </div>

            {selectedReport && (
              <div className="space-y-4 rounded-2xl border border-gray-200 bg-white p-6 lg:col-span-2">
                <h2 className="text-lg font-bold">City report #{selectedReport.id}</h2>
                <p className="text-sm text-gray-700">{selectedReport.description}</p>

                <AiSuggestionBox title="AI suggestion only">
                  <p>
                    <strong>Category:</strong> {selectedReport.ai_category || selectedReport.category}
                  </p>
                  <p>
                    <strong>Severity:</strong> {selectedReport.ai_severity || 'Medium'}
                  </p>
                  <p>
                    <strong>Summary:</strong> {selectedReport.ai_summary || selectedReport.description}
                  </p>
                </AiSuggestionBox>

                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    onClick={() => handleStatusUpdate('under_review')}
                    className="rounded-full bg-emerald-800 px-5 py-2 text-xs font-semibold text-white"
                  >
                    Mark Under Review
                  </button>
                  <button
                    onClick={() => handleStatusUpdate('forwarded')}
                    className="rounded-full border border-emerald-800 px-5 py-2 text-xs font-semibold text-emerald-800"
                  >
                    Forward to City Corp.
                  </button>
                  <button
                    onClick={() => handleStatusUpdate('resolved')}
                    className="rounded-full border border-gray-300 px-5 py-2 text-xs font-semibold text-gray-700"
                  >
                    Mark Resolved
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {section === 'outages' && (
          <div className="max-w-2xl space-y-4 rounded-2xl border border-gray-200 bg-white p-6">
            <h2 className="text-lg font-bold">Create outage notice</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <select
                value={outageForm.area_id}
                onChange={(e) => setOutageForm({ ...outageForm, area_id: e.target.value })}
                className="rounded-xl border border-gray-300 px-3 py-2 text-sm"
              >
                <option value="">Select Area</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name_en}
                  </option>
                ))}
              </select>
              <input
                type="datetime-local"
                value={outageForm.start_time}
                onChange={(e) => setOutageForm({ ...outageForm, start_time: e.target.value })}
                className="rounded-xl border border-gray-300 px-3 py-2 text-sm"
              />
              <input
                type="number"
                value={outageForm.duration_minutes}
                onChange={(e) => setOutageForm({ ...outageForm, duration_minutes: Number(e.target.value) })}
                placeholder="Duration (minutes)"
                className="rounded-xl border border-gray-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={outageForm.reason}
                onChange={(e) => setOutageForm({ ...outageForm, reason: e.target.value })}
                placeholder="Reason (e.g. Line maintenance)"
                className="rounded-xl border border-gray-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => handleCreateOutage(false)}
                className="rounded-full border border-emerald-800 px-5 py-2.5 text-sm font-semibold text-emerald-800"
              >
                Save draft
              </button>
              <button
                onClick={() => handleCreateOutage(true)}
                className="rounded-full bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white"
              >
                Publish and alert
              </button>
            </div>
          </div>
        )}

        {section === 'users' && (
          <div className="space-y-6">
            <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="bg-emerald-800 text-xs text-white">
                  <tr>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Change role</th>
                    <th className="px-4 py-3">Active</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3 font-medium">{u.full_name}</td>
                      <td className="px-4 py-3 text-gray-500">{u.email}</td>
                      <td className="px-4 py-3 capitalize">{u.role}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <select
                            value={roleDrafts[u.id] ?? u.role}
                            disabled={u.id === user?.id || savingUserId === u.id}
                            onChange={(event) =>
                              setRoleDrafts((current) => ({ ...current, [u.id]: event.target.value }))
                            }
                            aria-label={`Role for ${u.full_name}`}
                            className="rounded-lg border border-gray-300 px-2 py-1.5 text-xs capitalize disabled:bg-gray-100"
                          >
                            <option value="citizen">Citizen</option>
                            <option value="moderator">Moderator</option>
                            <option value="administrator">Administrator</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => handleUpdateUserRole(u)}
                            disabled={
                              u.id === user?.id ||
                              savingUserId === u.id ||
                              (roleDrafts[u.id] ?? u.role) === u.role
                            }
                            className="rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {savingUserId === u.id ? 'Saving...' : 'Save'}
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3">{u.is_active ? 'Yes' : 'Suspended'}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleUpdateUserStatus(u)}
                            disabled={u.id === user?.id || savingUserId === u.id}
                            className="rounded-lg border border-emerald-800 px-3 py-1.5 text-xs font-semibold text-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {savingUserId === u.id ? 'Working...' : u.is_active ? 'Deactivate' : 'Reactivate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u)}
                            disabled={u.id === user?.id || savingUserId === u.id}
                            className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {savingUserId === u.id ? 'Working...' : 'Delete permanently'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-2xl border border-gray-200 bg-white p-5">
              <h3 className="font-bold text-gray-900">Moderation log</h3>
              <ul className="mt-3 divide-y divide-gray-100 text-sm">
                {logs.map((l) => (
                  <li key={l.id} className="py-2 text-gray-700">
                    {l.action} — <span className="text-xs text-gray-400">{new Date(l.created_at).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
