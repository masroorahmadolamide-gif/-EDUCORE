import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Check,
  Clock3,
  Copy,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Pause,
  Play,
  School,
  ShieldCheck,
  Users,
  X
} from 'lucide-react';
import API_BASE_URL, { fetchWithTimeout } from './api';
import useToast from './useToast';
import './superAdminDashboard.css';

const ADMIN_URL = `${API_BASE_URL}/admin`;
const OWNER_TOKEN_KEY = 'educoreOwnerToken';
const formatDate = value => value ? new Date(value).toLocaleDateString() : '—';

function SchoolTable({
  rows,
  emptyText,
  allowReview = false,
  onSchoolStatusChange,
  onSubscriptionEdit
}) {
  if (!rows.length) return <p className="super-empty">{emptyText}</p>;
  return (
    <div className="super-table-scroll">
      <table className="super-table">
        <thead>
          <tr><th>School</th><th>Administrator</th><th>Application</th><th>Subscription</th><th>Manage</th></tr>
        </thead>
        <tbody>
          {rows.map(school => (
            <tr key={school._id}>
              <td>
                <strong>{school.schoolName}</strong>
                <small>{school.schoolCode} · {school.email}</small>
              </td>
              <td>
                {(school.administrators || []).map(admin => (
                  <span className="admin-contact" key={admin.id}>
                    {admin.fullName}<small>{admin.email}</small>
                  </span>
                ))}
                {!school.administrators?.length && <span className="muted">No administrator linked</span>}
              </td>
              <td><span className={`status-pill status-${String(school.applicationStatus).toLowerCase().replace(' ', '-')}`}>{school.applicationStatus}</span></td>
              <td>
                <span className={`status-pill status-${school.subscriptionStatus || 'inactive'}`}>{school.subscriptionStatus || 'inactive'}</span>
                <small>Expires {formatDate(school.subscriptionExpiresAt)}</small>
              </td>
              <td className="super-actions">
                {allowReview && (
                  <>
                    <button type="button" className="icon-action approve" onClick={() => onSchoolStatusChange(school, 'approve')} aria-label={`Approve ${school.schoolName}`} title="Approve"><Check size={16} /></button>
                    <button type="button" className="icon-action reject" onClick={() => onSchoolStatusChange(school, 'reject')} aria-label={`Reject ${school.schoolName}`} title="Reject"><X size={16} /></button>
                  </>
                )}
                {school.applicationStatus === 'Approved' && (
                  <>
                    <button type="button" className="text-action" onClick={() => onSubscriptionEdit(school)}>Subscription</button>
                    <button type="button" className="icon-action pause" onClick={() => onSchoolStatusChange(school, 'suspension', true)} aria-label={`Suspend ${school.schoolName}`} title="Suspend"><Pause size={15} /></button>
                  </>
                )}
                {school.applicationStatus === 'Suspended' && (
                  <button type="button" className="text-action" onClick={() => onSchoolStatusChange(school, 'suspension', false)}><Play size={14} /> Reactivate</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SuperAdminDashboard({ user, onLogout, onSessionExpired }) {
  const toast = useToast();
  const [schools, setSchools] = useState([]);
  const [users, setUsers] = useState([]);
  const [codes, setCodes] = useState([]);
  const [logs, setLogs] = useState([]);
  const [overview, setOverview] = useState(null);
  const [durationDays, setDurationDays] = useState('30');
  const [customDuration, setCustomDuration] = useState('');
  const [redeemSchoolId, setRedeemSchoolId] = useState('');
  const [generatedCode, setGeneratedCode] = useState('');
  const [subscriptionSchool, setSubscriptionSchool] = useState(null);
  const [subscriptionExpiryInput, setSubscriptionExpiryInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const request = useCallback(async (path, options = {}) => {
    const response = await fetchWithTimeout(`${ADMIN_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${localStorage.getItem(OWNER_TOKEN_KEY)}`,
        ...(options.headers || {})
      }
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 || response.status === 403) {
      onSessionExpired?.();
      const sessionError = new Error(data.message || 'Owner session expired. Sign in again.');
      sessionError.sessionExpired = true;
      throw sessionError;
    }
    if (!response.ok) {
      throw new Error(data.message || 'The request could not be completed.');
    }
    return data;
  }, [onSessionExpired]);

  const fetchAll = useCallback(async () => {
      const [overviewData, schoolData, userData, codeData, auditData] = await Promise.all([
        request('/overview'),
        request('/schools'),
        request('/users'),
        request('/redeem-codes'),
        request('/audit-logs')
      ]);
      return {
        overview: overviewData.overview,
        schools: schoolData.schools || [],
        users: userData.users || [],
        codes: codeData.codes || [],
        logs: auditData.logs || []
      };
  }, [request]);

  const applyData = data => {
    setOverview(data.overview);
    setSchools(data.schools);
    setUsers(data.users);
    setCodes(data.codes);
    setLogs(data.logs);
  };

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      applyData(await fetchAll());
    } catch (loadError) {
      if (!loadError.sessionExpired) toast.error('Data could not be refreshed', loadError.message);
    } finally {
      setRefreshing(false);
    }
  }, [fetchAll, toast]);

  useEffect(() => {
    let active = true;
    fetchAll()
      .then(data => {
        if (active) applyData(data);
      })
      .catch(loadError => {
        if (active && !loadError.sessionExpired) toast.error('Platform data unavailable', loadError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [fetchAll, toast]);

  const mutate = async (path, method, body, successMessage) => {
    try {
      const result = await request(path, { method, body: JSON.stringify(body) });
      if (successMessage) toast.success(result.message || successMessage);
      await load(false);
      return result;
    } catch (actionError) {
      if (!actionError.sessionExpired) toast.error('Action failed', actionError.message);
      return null;
    }
  };

  const changeSchoolStatus = (school, action, suspended) => {
    const path = action === 'suspension'
      ? `/schools/${school._id}/suspension`
      : `/schools/${school._id}/${action}`;
    const body = action === 'suspension' ? { suspended } : { note: '' };
    void mutate(path, 'PATCH', body, 'School status updated.');
  };

  const changeUserStatus = userRecord => {
    void mutate(
      `/users/${userRecord._id}/status`,
      'PATCH',
      { isActive: !userRecord.isActive },
      'User status updated.'
    );
  };

  const editSubscription = school => {
    setSubscriptionSchool(school);
    setSubscriptionExpiryInput(school.subscriptionExpiresAt
      ? new Date(school.subscriptionExpiresAt).toISOString().slice(0, 10)
      : '');
  };

  const updateSubscription = async event => {
    event.preventDefault();
    if (!subscriptionSchool) return;
    const expiresAt = subscriptionExpiryInput
      ? new Date(`${subscriptionExpiryInput}T23:59:59.999`)
      : null;
    const status = expiresAt ? 'active' : 'inactive';
    const result = await mutate(
      `/schools/${subscriptionSchool._id}/subscription`,
      'PATCH',
      { status, expiresAt },
      'Subscription updated.'
    );
    if (result) setSubscriptionSchool(null);
  };

  const generateCode = async event => {
    event.preventDefault();
    setGeneratedCode('');
    const duration = durationDays === 'custom'
      ? Number(customDuration)
      : Number(durationDays);
    const result = await mutate(
      '/redeem-codes',
      'POST',
      { durationDays: duration, schoolId: redeemSchoolId },
      ''
    );
    if (result?.code) {
      setGeneratedCode(result.code);
      toast.success('Redeem code generated', 'Copy and save it now; the code is not stored in plaintext.');
    }
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(generatedCode);
      toast.success('Redeem code copied', 'Share it only with the assigned school.');
    } catch {
      toast.error('Copy failed', 'Select and copy the code manually.');
    }
  };

  const revokeCode = code => {
    void mutate(
      `/redeem-codes/${code._id}/revoke`,
      'PATCH',
      {},
      'Unused code revoked.'
    );
  };

  const pending = schools.filter(item => item.applicationStatus === 'Pending');
  const approved = schools.filter(item => item.applicationStatus === 'Approved');
  const suspended = schools.filter(item => item.applicationStatus === 'Suspended');
  const rejected = schools.filter(item => item.applicationStatus === 'Rejected');
  const activeSubscriptions = overview?.subscriptions?.active || 0;
  const expiredSubscriptions = overview?.subscriptions?.expired || 0;
  const unusedCodes = codes.filter(item => item.status === 'unused').length;
  const redeemedCodes = codes.filter(item => item.status === 'redeemed').length;
  const approvedSchools = schools.filter(item => item.applicationStatus === 'Approved');

  if (loading) {
    return <main className="super-loading-page"><span className="owner-spinner" /> Loading platform data…</main>;
  }

  return (
    <main className="super-admin">
      <aside className="super-sidebar">
        <a className="super-brand" href="#overview">
          <img src="/educore-logo-mark.png" alt="" />
          <span>EDU<span>CORE</span><small>OWNER CONTROL</small></span>
        </a>
        <p className="super-nav-label">PLATFORM</p>
        <nav aria-label="Owner dashboard">
          <a className="active" href="#overview"><LayoutDashboard size={17} /> Overview</a>
          <a href="#applications"><School size={17} /> Applications <span>{pending.length}</span></a>
          <a href="#schools"><ShieldCheck size={17} /> Schools</a>
          <a href="#users"><Users size={17} /> Users</a>
          <a href="#codes"><KeyRound size={17} /> Redeem codes</a>
          <a href="#activity"><Activity size={17} /> Audit activity</a>
        </nav>
        <div className="super-sidebar-footer">
          <div className="owner-identity"><span>{user.fullName?.charAt(0) || 'O'}</span><div><strong>{user.fullName}</strong><small>Platform owner</small></div></div>
          <button type="button" className="owner-logout" onClick={onLogout}><LogOut size={16} /> Sign out</button>
        </div>
      </aside>

      <section className="super-content">
        <header className="super-header">
          <div><p>PLATFORM OVERVIEW</p><h1>Good to see you, {user.fullName?.split(' ')[0] || 'Owner'}</h1><span>Manage schools, access and subscription activity.</span></div>
          <button type="button" className="refresh-button" disabled={refreshing} onClick={() => void load(false)}>{refreshing ? 'Refreshing…' : 'Refresh data'} <ArrowUpRight size={15} /></button>
        </header>

        <section id="overview" className="overview-grid" aria-label="Platform statistics">
          <div className="overview-stat"><span>Total schools</span><strong>{overview?.schools?.total ?? schools.length}</strong><small>All registered applications</small></div>
          <div className="overview-stat"><span>Pending applications</span><strong>{overview?.schools?.byApplicationStatus?.Pending ?? pending.length}</strong><small>Awaiting owner review</small></div>
          <div className="overview-stat"><span>Active subscriptions</span><strong>{activeSubscriptions}</strong><small>{expiredSubscriptions} expired</small></div>
          <div className="overview-stat"><span>Platform users</span><strong>{Object.values(overview?.users || {}).reduce((sum, count) => sum + count, 0)}</strong><small>{overview?.users?.school_admin || 0} school administrators</small></div>
        </section>

        <section id="applications" className="super-section">
          <div className="super-section-heading">
            <div><p>REVIEW QUEUE</p><h2>Pending applications</h2></div>
            <span className="section-count"><Clock3 size={14} /> {pending.length} awaiting review</span>
          </div>
          <SchoolTable
            rows={pending}
            emptyText="There are no school applications awaiting review."
            allowReview
            onSchoolStatusChange={changeSchoolStatus}
            onSubscriptionEdit={editSubscription}
          />
        </section>

        <section id="schools" className="super-section">
          <div className="super-section-heading"><div><p>APPROVED PARTNERS</p><h2>Approved schools</h2></div><span className="section-count">{approved.length} schools</span></div>
          <SchoolTable
            rows={approved}
            emptyText="No approved schools yet."
            onSchoolStatusChange={changeSchoolStatus}
            onSubscriptionEdit={editSubscription}
          />
          {rejected.length > 0 && (
            <details className="secondary-list">
              <summary>Rejected applications <span>{rejected.length}</span></summary>
              <SchoolTable
                rows={rejected}
                emptyText="No rejected applications."
                onSchoolStatusChange={changeSchoolStatus}
                onSubscriptionEdit={editSubscription}
              />
            </details>
          )}
        </section>

        <section className="super-section">
          <div className="super-section-heading"><div><p>ACCESS CONTROL</p><h2>Suspended schools</h2></div><span className="section-count">{suspended.length} suspended</span></div>
          {suspended.length ? (
            <div className="super-table-scroll"><table className="super-table">
              <thead><tr><th>School</th><th>School email</th><th>Subscription</th><th>Action</th></tr></thead>
              <tbody>{suspended.map(school => <tr key={school._id}><td><strong>{school.schoolName}</strong><small>{school.schoolCode}</small></td><td>{school.email}</td><td>{school.subscriptionStatus || 'inactive'} · expires {formatDate(school.subscriptionExpiresAt)}</td><td><button type="button" className="text-action" onClick={() => changeSchoolStatus(school, 'suspension', false)}><Play size={14} /> Reactivate</button></td></tr>)}</tbody>
            </table></div>
          ) : <p className="super-empty">No schools are currently suspended.</p>}
        </section>

        <section id="users" className="super-section">
          <div className="super-section-heading"><div><p>ACCOUNT DIRECTORY</p><h2>School administrators and users</h2></div><span className="section-count">{users.length} accounts</span></div>
          {users.length ? (
            <div className="super-table-scroll"><table className="super-table">
              <thead><tr><th>User</th><th>Role</th><th>School</th><th>Status</th><th>Manage</th></tr></thead>
              <tbody>{users.map(record => <tr key={record._id}>
                <td><strong>{record.fullName}</strong><small>{record.email || record.studentId || 'No email'}</small></td>
                <td><span className="role-label">{record.role.replace('_', ' ')}</span></td>
                <td>{record.school?.schoolName || '—'}<small>{record.school?.schoolCode || ''}</small></td>
                <td><span className={`status-pill ${record.isActive ? 'status-active' : 'status-inactive'}`}>{record.isActive ? 'Active' : 'Inactive'}</span></td>
                <td><button type="button" className="text-action" onClick={() => changeUserStatus(record)}>{record.isActive ? <><Pause size={14} /> Deactivate</> : <><Play size={14} /> Reactivate</>}</button></td>
              </tr>)}</tbody>
            </table></div>
          ) : <p className="super-empty">No school accounts are available.</p>}
        </section>

        <section id="codes" className="super-section">
          <div className="super-section-heading"><div><p>MANUAL SUBSCRIPTION ACTIVATION</p><h2>Redeem codes</h2></div></div>
          <form className="code-generator" onSubmit={generateCode}>
            <label htmlFor="redeem-school">Assign to approved school</label>
            <select
              id="redeem-school"
              value={redeemSchoolId}
              onChange={event => setRedeemSchoolId(event.target.value)}
              required
            >
              <option value="">Choose a school</option>
              {approvedSchools.map(school => (
                <option key={school._id} value={school._id}>
                  {school.schoolName} ({school.schoolCode})
                </option>
              ))}
              
            </select>
            <label htmlFor="duration">Subscription duration</label>
            <select id="duration" value={durationDays} onChange={event => setDurationDays(event.target.value)}>
              <option value="30">1 month</option><option value="60">2 months</option>
              <option value="90">3 months</option><option value="180">6 months</option>
              <option value="360">12 months</option><option value="custom">Custom duration</option>
            </select>
            {durationDays === 'custom' && <input aria-label="Custom duration in days" type="number" min="1" max="3650" value={customDuration} onChange={event => setCustomDuration(event.target.value)} placeholder="Days" required />}
            <button type="submit" disabled={!approvedSchools.length}>Generate secure code</button>
          </form>
          {generatedCode && <div className="generated-code"><div><span>New redeem code</span><strong>{generatedCode}</strong></div><button type="button" onClick={copyCode}><Copy size={15} /> Copy code</button></div>}
          <div className="code-summary"><span>{unusedCodes} unused</span><span>{redeemedCodes} redeemed</span><span>{codes.length} codes total</span></div>
          {codes.length ? (
            <div className="super-table-scroll"><table className="super-table">
              <thead><tr><th>School</th><th>Duration</th><th>Status</th><th>Issued</th><th>Redeemed by</th><th>Expires</th><th>Action</th></tr></thead>
              <tbody>{codes.map(code => <tr key={code._id}>
                <td><strong>{code.school?.schoolName || 'Unassigned legacy code'}</strong><small>{code.school?.schoolCode || 'Not redeemable'}</small></td>
                <td><strong>{code.durationDays} days</strong></td>
                <td><span className={`status-pill status-${code.status}`}>{code.status}</span></td>
                <td>{code.createdBy?.fullName || 'Owner'}<small>{formatDate(code.createdAt)}</small></td>
                <td>{code.redeemedBySchool?.schoolName || '—'}<small>{code.redeemedByUser?.fullName || ''}</small></td>
                <td>{formatDate(code.expiresAt)}</td>
                <td>{code.status === 'unused' && <button type="button" className="text-action danger-text" onClick={() => revokeCode(code)}><X size={14} /> Revoke</button>}</td>
              </tr>)}</tbody>
            </table></div>
          ) : <p className="super-empty">No redeem codes generated yet.</p>}
        </section>

        <section id="activity" className="super-section">
          <div className="super-section-heading"><div><p>PLATFORM HISTORY</p><h2>Administrative activity</h2></div><span className="section-count">{logs.length} recent events</span></div>
          {logs.length ? <div className="audit-list">{logs.map(log => <div className="audit-row" key={log._id}>
            <span className="audit-mark"><Activity size={15} /></span><div><strong>{log.action.replaceAll('.', ' ')}</strong><small>{log.actor?.fullName || 'Platform owner'}{log.school?.schoolName ? ` · ${log.school.schoolName}` : ''}</small></div><time>{new Date(log.createdAt).toLocaleString()}</time>
          </div>)}</div> : <p className="super-empty">No administrative activity recorded yet.</p>}
        </section>
        {subscriptionSchool && (
          <div className="subscription-modal-backdrop" role="presentation" onMouseDown={event => {
            if (event.target === event.currentTarget) setSubscriptionSchool(null);
          }}>
            <section className="subscription-modal" role="dialog" aria-modal="true" aria-labelledby="subscription-modal-title">
              <button type="button" className="subscription-modal-close" onClick={() => setSubscriptionSchool(null)} aria-label="Close subscription editor"><X size={18} /></button>
              <p>SUBSCRIPTION CONTROL</p>
              <h2 id="subscription-modal-title">{subscriptionSchool.schoolName}</h2>
              <span>Set an expiry date to activate or renew. Clear the date to deactivate access.</span>
              <form onSubmit={updateSubscription}>
                <label htmlFor="subscription-expiry">Subscription expiry date</label>
                <input id="subscription-expiry" type="date" value={subscriptionExpiryInput} onChange={event => setSubscriptionExpiryInput(event.target.value)} />
                <div className="subscription-modal-actions">
                  <button type="button" onClick={() => setSubscriptionSchool(null)}>Cancel</button>
                  <button type="submit">Save subscription</button>
                </div>
              </form>
            </section>
          </div>
        )}
        <footer className="super-footer"><span>EDUCORE PLATFORM OWNER</span><span>Data refreshed from the platform database {refreshing ? '· refreshing' : ''}</span></footer>
      </section>
    </main>
  );
}

export default SuperAdminDashboard;
