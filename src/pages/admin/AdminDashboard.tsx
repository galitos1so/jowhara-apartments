import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  Building,
  ClipboardCheck,
  DollarSign,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
  Package,
  Plane,
  Shield,
  Users,
  Utensils,
  Wrench,
  Zap,
} from 'lucide-react';
import type { AuthUser, Language, Property, Unit } from '../../types';
import { t } from '../../i18n/translations';
import { apiRequest } from '../../api/client';
import { fmtMoney } from '../../utils/export';
import { PrintableForms } from '../../components/PrintableForms';
import {
  AdminApplicationsPanel,
  AdminCheckInOutPanel,
  AdminInventoryDamagePanel,
  AdminResidentsContractsPanel,
  AdminUnitsPanel,
  AdminUtilitiesPanel,
} from './AdminOperationsPanels';
import {
  AdminFinancePanel,
  AdminHospitalityPanel,
  AdminReportsPanel,
  AdminSecurityAndAlertsPanel,
} from './AdminFinanceAndReports';

interface Props {
  lang: Language;
  token: string | null;
  user: AuthUser | null;
  selectedPropertyId: string;
  properties: Property[];
  onLogin: (token: string, user: AuthUser) => void;
  onLogout: () => void;
}

type AdminTab =
  | 'overview'
  | 'units'
  | 'applications'
  | 'residents'
  | 'checkinout'
  | 'utilities'
  | 'inventory'
  | 'finance'
  | 'restaurant'
  | 'transfers'
  | 'tickets'
  | 'forms'
  | 'reports'
  | 'notifications'
  | 'security';

const DEMO_ROLES = [
  { username: 'superadmin', label: 'Super Admin' },
  { username: 'manager', label: 'Property Manager' },
  { username: 'reception', label: 'Receptionist' },
  { username: 'accountant', label: 'Accountant' },
  { username: 'restmanager', label: 'Restaurant Mgr' },
  { username: 'kitchen', label: 'Kitchen Staff' },
  { username: 'housekeeping', label: 'Housekeeping' },
  { username: 'maintenance', label: 'Maintenance' },
  { username: 'driver', label: 'Driver / Guide' },
  { username: 'security', label: 'Security' },
];

export function AdminDashboard({
  lang,
  token,
  user,
  selectedPropertyId,
  properties,
  onLogin,
  onLogout,
}: Props) {
  const [username, setUsername] = useState('superadmin');
  const [password, setPassword] = useState('Admin123!');
  const [totpCode, setTotpCode] = useState('');
  const [needs2fa, setNeeds2fa] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [tab, setTab] = useState<AdminTab>('overview');
  const [banner, setBanner] = useState('');
  const [revealedPii, setRevealedPii] = useState(false);

  const [overview, setOverview] = useState<any>(null);
  const [units, setUnits] = useState<Unit[]>([]);
  const [appsData, setAppsData] = useState<any>(null);
  const [inspectionsData, setInspectionsData] = useState<any>(null);
  const [utilitiesData, setUtilitiesData] = useState<any>(null);
  const [invData, setInvData] = useState<any>(null);
  const [financeData, setFinanceData] = useState<any>(null);
  const [opsData, setOpsData] = useState<any>(null);
  const [formsContext, setFormsContext] = useState<any>(null);
  const [reportsData, setReportsData] = useState<any>(null);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [residents, setResidents] = useState<any[]>([]);
  const [residentsCanReveal, setResidentsCanReveal] = useState(false);
  const [smartDevices, setSmartDevices] = useState<any[]>([]);
  const [visitors, setVisitors] = useState<any[]>([]);

  async function loadAll(revealOverride?: boolean) {
    if (!token || user?.user_type !== 'staff') return;
    const rev = revealOverride !== undefined ? revealOverride : revealedPii;
    const pQs = selectedPropertyId !== 'all' ? `?propertyId=${selectedPropertyId}` : '';

    try {
      const [ov, un, ap, ins, ut, inv, fin, op, fc, rep, notifs, st, rls, aud, resRes, sdRes, visRes] = await Promise.all([
        apiRequest(`/api/admin/overview${pQs}`, { token }),
        apiRequest<Unit[]>(`/api/public/units${pQs}`),
        apiRequest(`/api/admin/applications${rev ? '?reveal=1' : ''}`, { token }),
        apiRequest('/api/admin/inspections', { token }),
        apiRequest('/api/admin/utilities', { token }),
        apiRequest('/api/admin/inventory', { token }),
        apiRequest(`/api/admin/finance${pQs}`, { token }),
        apiRequest('/api/admin/operations', { token }),
        apiRequest('/api/admin/forms/context', { token }),
        apiRequest(`/api/admin/reports${pQs}`, { token }),
        apiRequest('/api/admin/notifications', { token }),
        apiRequest('/api/admin/staff', { token }),
        apiRequest('/api/admin/roles', { token }),
        apiRequest('/api/admin/audit-logs', { token }),
        apiRequest(`/api/admin/residents${rev ? '?reveal=1' : ''}`, { token }),
        apiRequest('/api/admin/smart-devices', { token }),
        apiRequest('/api/admin/visitors', { token }),
      ]);
      setOverview(ov);
      setUnits(un);
      setAppsData(ap);
      setInspectionsData(ins);
      setUtilitiesData(ut);
      setInvData(inv);
      setFinanceData(fin);
      setOpsData(op);
      setFormsContext(fc);
      setReportsData(rep);
      setNotifications(notifs);
      setStaff(st);
      setRoles(rls || []);
      setAuditLogs(aud);
      setResidents(resRes?.residents || []);
      setResidentsCanReveal(Boolean(resRes?.canRevealPii));
      setSmartDevices(sdRes || []);
      setVisitors(visRes || []);
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  useEffect(() => {
    if (token && user?.user_type === 'staff') {
      loadAll();
      const timer = setInterval(() => {
        apiRequest<any[]>('/api/admin/notifications', { token })
          .then(setNotifications)
          .catch(() => {});
      }, 15000);
      return () => clearInterval(timer);
    }
  }, [token, user?.id, selectedPropertyId]);

  async function handleLogin(e?: React.FormEvent, quickUser?: string) {
    if (e) e.preventDefault();
    setLoginError('');
    try {
      const res = await apiRequest<any>('/api/public/auth/staff-login', {
        method: 'POST',
        body: {
          username: quickUser || username,
          password: quickUser ? 'Admin123!' : password,
          totpCode: needs2fa ? totpCode : undefined,
        },
      });
      if (res.requires_2fa) {
        setNeeds2fa(true);
        return;
      }
      setNeeds2fa(false);
      setRevealedPii(false);
      onLogin(res.token, res.user);
    } catch (err) {
      setLoginError((err as Error).message);
    }
  }

  if (!token || user?.user_type !== 'staff') {
    return (
      <div className="max-w-xl mx-auto my-10 px-4">
        <div className="bg-white rounded-2xl border border-stone-200 shadow-lg p-6 sm:p-8 space-y-5">
          <div className="text-center">
            <img
              src="/images/jowhara-logo.jpg"
              alt="Jowhara Apartments"
              className="h-16 w-16 rounded-2xl bg-white p-1 object-contain mx-auto mb-3 border border-stone-200 shadow-xs"
            />
            <h2 className="font-serif text-3xl text-slate-900">{t(lang, 'adminDashboard')}</h2>
            <p className="text-xs text-slate-500 mt-1">
              Role-Based Access Control (10 Staff Roles) · Encrypted ID Vault · 2FA & Audit Log
            </p>
          </div>

          {loginError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
              {loginError}
            </div>
          )}

          <form onSubmit={(e) => handleLogin(e)} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold block mb-1">Staff Username</label>
                <input
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-stone-200"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-stone-200"
                />
              </div>
            </div>
            {needs2fa && (
              <div>
                <label className="font-semibold text-amber-800 block mb-1">
                  Two-Factor Code (Demo: 123456)
                </label>
                <input
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-amber-300 font-mono"
                />
              </div>
            )}
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white font-semibold text-sm transition"
            >
              {t(lang, 'signIn')}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const ROLE_TABS: Record<string, AdminTab[]> = {
    'Super Admin': ['overview', 'units', 'applications', 'residents', 'checkinout', 'utilities', 'inventory', 'finance', 'restaurant', 'transfers', 'tickets', 'forms', 'reports', 'notifications', 'security'],
    'Property Manager': ['overview', 'units', 'applications', 'residents', 'checkinout', 'utilities', 'inventory', 'finance', 'restaurant', 'transfers', 'tickets', 'forms', 'reports', 'notifications', 'security'],
    Receptionist: ['overview', 'units', 'applications', 'residents', 'checkinout', 'utilities', 'transfers', 'tickets', 'forms', 'notifications'],
    Accountant: ['overview', 'residents', 'utilities', 'finance', 'forms', 'reports', 'notifications'],
    'Restaurant Manager': ['overview', 'restaurant', 'finance', 'reports'],
    'Kitchen Staff': ['overview', 'restaurant'],
    Housekeeping: ['overview', 'units', 'inventory', 'tickets'],
    'Maintenance Staff': ['overview', 'units', 'utilities', 'inventory', 'tickets'],
    'Driver / Tour Guide': ['overview', 'transfers'],
    Security: ['overview', 'applications', 'residents', 'transfers', 'tickets', 'security'],
  };

  const allowedTabs: AdminTab[] =
    user.role === 'Super Admin'
      ? ROLE_TABS['Super Admin']
      : user.allowed_tabs && user.allowed_tabs.length > 0
      ? (user.allowed_tabs as AdminTab[])
      : ROLE_TABS[user.role] || ['overview'];

  const unreadStaffNotifs = notifications.filter(
    (n) => n.recipient_type === 'Staff' && !n.is_read
  );

  const allSidebarItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: t(lang, 'dashboard'), icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'units', label: t(lang, 'unitsAndOffices'), icon: <Building className="w-4 h-4" /> },
    { id: 'applications', label: t(lang, 'applications'), icon: <Users className="w-4 h-4" /> },
    { id: 'residents', label: 'Residents & Contracts', icon: <Users className="w-4 h-4" /> },
    { id: 'checkinout', label: t(lang, 'checkInOut'), icon: <ClipboardCheck className="w-4 h-4" /> },
    { id: 'utilities', label: t(lang, 'utilities'), icon: <Zap className="w-4 h-4" /> },
    { id: 'inventory', label: t(lang, 'inventoryDamages'), icon: <Package className="w-4 h-4" /> },
    { id: 'finance', label: t(lang, 'finance'), icon: <DollarSign className="w-4 h-4" /> },
    { id: 'restaurant', label: t(lang, 'restaurant'), icon: <Utensils className="w-4 h-4" /> },
    { id: 'transfers', label: t(lang, 'transfersTours'), icon: <Plane className="w-4 h-4" /> },
    { id: 'tickets', label: t(lang, 'tickets'), icon: <Wrench className="w-4 h-4" /> },
    { id: 'forms', label: t(lang, 'officialForms'), icon: <FileText className="w-4 h-4" /> },
    { id: 'reports', label: t(lang, 'reports'), icon: <FileSpreadsheet className="w-4 h-4" /> },
    { id: 'notifications', label: t(lang, 'notifications'), icon: <Bell className="w-4 h-4" /> },
    { id: 'security', label: t(lang, 'staffSecurity'), icon: <Shield className="w-4 h-4" /> },
  ];

  const sidebarItems = allSidebarItems.filter((i) => allowedTabs.includes(i.id));

  const kpis = overview?.kpis;
  const maxRevenue = Math.max(
    1,
    ...(overview?.revenueByService || []).map((r: any) => Number(r.amount || 0))
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Sidebar Navigation */}
        <aside className="lg:col-span-3 space-y-3 no-print">
          <div className="bg-emerald-950 text-white rounded-2xl p-4 space-y-3">
            <img
              src="/images/jowhara-logo.jpg"
              alt="Jowhara Apartments"
              className="h-12 w-12 rounded-xl bg-white p-0.5 object-contain"
            />
            <div className="flex items-center justify-between">
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wider text-amber-300 font-semibold">
                  {user.role}
                </div>
                <div className="font-bold text-sm truncate">{user.full_name}</div>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                title="Sign Out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          <nav className="bg-white rounded-2xl border border-stone-200 p-2 space-y-1">
            {sidebarItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition ${
                  tab === item.id
                    ? 'bg-emerald-900 text-white'
                    : 'text-slate-700 hover:bg-stone-100'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'notifications' && unreadStaffNotifs.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                    {unreadStaffNotifs.length}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </aside>

        {/* Main Workspace */}
        <main className="lg:col-span-9 space-y-5">
          {unreadStaffNotifs.length > 0 && (
            <div className="no-print p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex flex-wrap justify-between items-center gap-2 shadow-xs">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-700 shrink-0" />
                <div>
                  <strong>{unreadStaffNotifs[0].trigger_type}:</strong> {unreadStaffNotifs[0].message}
                  {unreadStaffNotifs.length > 1 && (
                    <span className="ml-1 text-amber-800 font-semibold">
                      (+{unreadStaffNotifs.length - 1} more)
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTab('notifications')}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-semibold"
                >
                  View Alerts
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest('/api/admin/notifications/mark-read', { method: 'POST', token });
                    loadAll();
                  }}
                  className="px-2.5 py-1 rounded-lg border border-amber-300 bg-white text-amber-900 font-semibold"
                >
                  Mark Read
                </button>
              </div>
            </div>
          )}

          {banner && (
            <div className="no-print p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex justify-between items-center">
              <span>{banner}</span>
              <button type="button" onClick={() => setBanner('')} className="underline">
                Dismiss
              </button>
            </div>
          )}

          {tab === 'overview' && kpis && (
            <div className="space-y-6">
              {/* KPI Grid (Section 14) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'Total Apartments', value: kpis.totalApartments, sub: `${kpis.occupiedApartments} Occupied · ${kpis.availableApartments} Available` },
                  { label: 'Occupancy Rate', value: `${kpis.occupancyRate}%`, sub: `${kpis.reservedApartments} Reserved · ${kpis.cleaningApartments} Cleaning` },
                  { label: 'Serviced Offices', value: `${kpis.officesOccupied} / ${kpis.totalOffices}`, sub: 'Occupied Offices & Rooms' },
                  { label: 'Operating Revenue', value: fmtMoney(kpis.monthlyRevenue), sub: 'Excludes Deposit Liability' },
                  { label: 'Outstanding Rent', value: fmtMoney(kpis.outstandingRent), sub: 'Accounts Receivable Due' },
                  { label: 'Security Deposits Held', value: fmtMoney(kpis.depositLiability), sub: 'Trust Liability Ledger' },
                  { label: 'Pending Applications', value: kpis.pendingApplications, sub: 'In 10-Step Pipeline' },
                  { label: 'Open Service Tickets', value: kpis.openServiceRequests, sub: 'Maintenance, Gas, Cleaning' },
                ].map((card) => (
                  <div key={card.label} className="bg-white rounded-2xl border border-stone-200 p-4">
                    <div className="text-[11px] font-semibold text-slate-500 uppercase">{card.label}</div>
                    <div className="text-xl sm:text-2xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
                      {card.value}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">{card.sub}</div>
                  </div>
                ))}
              </div>

              {/* Revenue by Service Breakdown Chart */}
              <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-emerald-800" />
                  <h3 className="font-bold text-sm text-slate-900">Revenue by Service (Deposits Excluded)</h3>
                </div>
                <div className="space-y-3 text-xs">
                  {(overview.revenueByService || []).map((row: any) => {
                    const pct = Math.max(4, Math.round((Number(row.amount) / maxRevenue) * 100));
                    return (
                      <div key={row.name} className="space-y-1">
                        <div className="flex justify-between font-semibold">
                          <span>{row.name}</span>
                          <span className="font-mono">{fmtMoney(row.amount)}</span>
                        </div>
                        <div className="h-2.5 bg-stone-100 rounded-full overflow-hidden">
                          <div className="h-full bg-emerald-800 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Collections by Payment Method (EVC Plus, eDahab, ZAAD, Cash, Bank) */}
              <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
                <h3 className="font-bold text-sm text-slate-900">Collections by Payment Method (EVC Plus / eDahab / ZAAD / Cash / Bank)</h3>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                  {(overview.collectionsByMethod || []).map((m: any) => (
                    <div key={m.method} className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                      <div className="text-[11px] font-semibold text-slate-500">{m.method}</div>
                      <div className="text-base font-bold font-mono text-emerald-900 mt-0.5">{fmtMoney(m.total)}</div>
                      <div className="text-[10px] text-slate-400">{m.count} payment(s)</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'units' && (
            <AdminUnitsPanel
              token={token}
              units={units}
              properties={properties}
              onRefresh={() => loadAll()}
              setBanner={setBanner}
            />
          )}

          {tab === 'applications' && (
            <AdminApplicationsPanel
              token={token}
              appsData={appsData}
              revealed={revealedPii}
              onRevealToggle={() => {
                const next = !revealedPii;
                setRevealedPii(next);
                loadAll(next);
              }}
              onRefresh={() => loadAll()}
              setBanner={setBanner}
            />
          )}

          {tab === 'residents' && (
            <AdminResidentsContractsPanel
              token={token}
              residents={residents}
              canRevealPii={residentsCanReveal}
              revealed={revealedPii}
              onRevealToggle={() => {
                const next = !revealedPii;
                setRevealedPii(next);
                loadAll(next);
              }}
              onRefresh={() => loadAll()}
              setBanner={setBanner}
            />
          )}

          {tab === 'checkinout' && (
            <AdminCheckInOutPanel
              token={token}
              inspectionsData={inspectionsData}
              onRefresh={() => loadAll()}
              setBanner={setBanner}
            />
          )}

          {tab === 'utilities' && (
            <AdminUtilitiesPanel
              token={token}
              utilitiesData={utilitiesData}
              units={units}
              properties={properties}
              onRefresh={() => loadAll()}
              setBanner={setBanner}
            />
          )}

          {tab === 'inventory' && (
            <AdminInventoryDamagePanel
              token={token}
              invData={invData}
              units={units}
              onRefresh={() => loadAll()}
              setBanner={setBanner}
            />
          )}

          {tab === 'finance' && (
            <AdminFinancePanel
              token={token}
              financeData={financeData}
              residents={residents}
              properties={properties}
              onRefresh={() => loadAll()}
              setBanner={setBanner}
            />
          )}

          {(tab === 'restaurant' || tab === 'transfers' || tab === 'tickets') && (
            <AdminHospitalityPanel
              mode={tab}
              token={token}
              opsData={opsData}
              onRefresh={() => loadAll()}
              setBanner={setBanner}
            />
          )}

          {tab === 'forms' && <PrintableForms context={formsContext} token={token} />}

          {tab === 'reports' && (
            <AdminReportsPanel token={token} reportsData={reportsData} financeData={financeData} />
          )}

          {(tab === 'notifications' || tab === 'security') && (
            <AdminSecurityAndAlertsPanel
              mode={tab}
              token={token}
              notifications={notifications}
              staff={staff}
              roles={roles}
              auditLogs={auditLogs}
              smartDevices={smartDevices}
              visitors={visitors}
              units={units}
              onRefresh={() => loadAll()}
              setBanner={setBanner}
            />
          )}
        </main>
      </div>
    </div>
  );
}
