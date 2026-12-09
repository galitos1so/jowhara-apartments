import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Car,
  CheckCircle2,
  Compass,
  CreditCard,
  Droplets,
  FileText,
  Flame,
  Home,
  KeyRound,
  LogOut,
  Plane,
  Printer,
  Shield,
  ShoppingBag,
  Sparkles,
  Upload,
  User,
  Utensils,
  Wrench,
  Zap,
} from 'lucide-react';
import type { AuthUser, Invoice, Language, MenuItem, TourPackage } from '../../types';
import { t } from '../../i18n/translations';
import { apiRequest } from '../../api/client';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';
import { fileToDataUrl, fmtMoney } from '../../utils/export';

interface Props {
  lang: Language;
  token: string | null;
  user: AuthUser | null;
  onLogin: (token: string, user: AuthUser) => void;
  onLogout: () => void;
}

type PortalTab =
  | 'home'
  | 'food'
  | 'transfers'
  | 'services'
  | 'tours'
  | 'invoices'
  | 'contract'
  | 'profile';

export function ResidentPortal({ lang, token, user, onLogin, onLogout }: Props) {
  const [username, setUsername] = useState('mohamed');
  const [password, setPassword] = useState('Resident123!');
  const [totpCode, setTotpCode] = useState('');
  const [needs2fa, setNeeds2fa] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [tab, setTab] = useState<PortalTab>('home');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState('');

  // Food Cart
  const [cart, setCart] = useState<Record<number, number>>({});
  const [foodPayMethod, setFoodPayMethod] = useState('Charge to Apartment');
  const [foodNotes, setFoodNotes] = useState('');

  // Airport Transfer Form
  const [trfForm, setTrfForm] = useState({
    service_type: 'Pickup',
    flight_number: '',
    airline: '',
    arrival_datetime: '2026-12-16T14:30',
    passengers: 1,
    luggage: 2,
    vehicle_type: 'Executive Sedan',
    charge_to_apartment: true,
  });

  // Service Ticket Form
  const [ticketForm, setTicketForm] = useState({
    category: 'Gas Refill',
    title: '',
    description: '',
    quantity: 1,
    priority: 'Normal',
    photo_url: '',
  });
  const [profileEdit, setProfileEdit] = useState({
    phone: '',
    whatsapp: '',
    email: '',
    emergency_contact: '',
  });

  // Tour Booking Form
  const [tourForm, setTourForm] = useState({
    package_id: 1,
    tour_date: '2026-12-18',
    tour_time: '09:00',
    destinations: 'Lido Beach, Hamar Weyne, Peace Garden',
    passengers: 2,
    vehicle_type: 'SUV 4x4',
    custom_budget: 100,
  });

  // Invoice Payment Modal
  const [payInvoice, setPayInvoice] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('EVC Plus');
  const [payRef, setPayRef] = useState('');

  async function loadDashboard() {
    if (!token) return;
    setLoading(true);
    try {
      const res = await apiRequest('/api/portal/dashboard', { token });
      setData(res);
      if (res?.resident) {
        setProfileEdit({
          phone: res.resident.phone || '',
          whatsapp: res.resident.whatsapp || '',
          email: res.resident.email || '',
          emergency_contact: res.resident.emergency_contact || '',
        });
      }
    } catch {
      onLogout();
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (token && user?.user_type === 'resident') {
      loadDashboard();
    }
  }, [token, user?.id]);

  async function handleLoginSubmit(e?: React.FormEvent, quickUser?: string) {
    if (e) e.preventDefault();
    setLoginError('');
    try {
      const res = await apiRequest<any>('/api/public/auth/resident-login', {
        method: 'POST',
        body: {
          username: quickUser || username,
          password: quickUser ? 'Resident123!' : password,
          totpCode: needs2fa ? totpCode : undefined,
        },
      });
      if (res.requires_2fa) {
        setNeeds2fa(true);
        return;
      }
      setNeeds2fa(false);
      onLogin(res.token, res.user);
    } catch (err) {
      setLoginError((err as Error).message);
    }
  }

  async function submitFoodOrder(e: React.FormEvent) {
    e.preventDefault();
    const items = Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => ({ menu_item_id: Number(id), qty }));
    if (items.length === 0) return;
    try {
      const res = await apiRequest('/api/portal/food-orders', {
        method: 'POST',
        token,
        body: { items, payment_method: foodPayMethod, notes: foodNotes },
      });
      setCart({});
      setFoodNotes('');
      setBanner(`Order ${res.order_number} placed (${fmtMoney(res.total_amount)})!`);
      loadDashboard();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  async function submitTransfer(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/portal/airport-transfers', {
        method: 'POST',
        token,
        body: trfForm,
      });
      setTrfForm({ ...trfForm, flight_number: '', airline: '' });
      setBanner(`Airport ${trfForm.service_type} ${res.transfer_code} requested!`);
      loadDashboard();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  async function submitServiceTicket(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/portal/service-tickets', {
        method: 'POST',
        token,
        body: ticketForm,
      });
      setTicketForm({ ...ticketForm, title: '', description: '', quantity: 1 });
      setBanner(`Ticket ${res.ticket_number} created!`);
      loadDashboard();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  async function triggerEmergency() {
    try {
      const res = await apiRequest('/api/portal/service-tickets', {
        method: 'POST',
        token,
        body: {
          category: 'Emergency Assistance',
          title: 'Immediate Resident Emergency Assistance Requested',
          description: 'Resident pressed Emergency Assistance alert from Resident Portal.',
          priority: 'Emergency',
        },
      });
      setBanner(`EMERGENCY ALERT ${res.ticket_number} dispatched to Security & Management!`);
      loadDashboard();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  async function submitTour(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/portal/tour-bookings', {
        method: 'POST',
        token,
        body: tourForm,
      });
      setBanner(`Tour booking ${res.booking_code} submitted for security & guide confirmation!`);
      loadDashboard();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  async function submitInvoicePayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payInvoice) return;
    try {
      const res = await apiRequest(`/api/portal/invoices/${payInvoice.id}/pay`, {
        method: 'POST',
        token,
        body: { amount: Number(payAmount), method: payMethod, reference_code: payRef },
      });
      setPayInvoice(null);
      setBanner(`Payment receipt ${res.receipt_number} recorded! Balance updated.`);
      loadDashboard();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  if (!token || user?.user_type !== 'resident') {
    return (
      <div className="max-w-md mx-auto my-12 px-4">
        <div className="bg-white rounded-2xl border border-stone-200 shadow-lg p-6 sm:p-8 space-y-5">
          <div className="text-center">
            <img
              src="/images/jowhara-logo.jpg"
              alt="Jowhara Apartments"
              className="h-16 w-16 rounded-2xl bg-white p-1 object-contain mx-auto mb-3 border border-stone-200 shadow-xs"
            />
            <h2 className="font-serif text-3xl text-slate-900">{t(lang, 'residentPortal')}</h2>
            <p className="text-xs text-slate-500 mt-1">
              {lang === 'so'
                ? 'Soo gal account-kaaga deganaha si aad u maamusho kirada, cuntada, iyo adeegyada.'
                : 'Sign in to view rent & utilities, order dining, request services & pay invoices.'}
            </p>
          </div>

          {loginError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
              {loginError}
            </div>
          )}

          <form onSubmit={(e) => handleLoginSubmit(e)} className="space-y-3 text-xs">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Portal Username</label>
              <input
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-stone-200"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-stone-200"
              />
            </div>
            {needs2fa && (
              <div>
                <label className="font-semibold text-amber-800 block mb-1">
                  2FA Verification Code (Demo: 123456)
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

  if (loading || !data) {
    return (
      <div className="max-w-6xl mx-auto p-8 text-center text-sm text-slate-500">
        Loading Resident Portal...
      </div>
    );
  }

  const {
    resident,
    guarantor,
    contract,
    outstandingBalance,
    depositSummary,
    checkInInspection,
    inventory,
    invoices,
    meterReadings,
    restaurantSettings,
    menuItems,
    foodOrders,
    airportTransfers,
    serviceTickets,
    tourPackages,
    tourBookings,
    notifications,
  } = data;

  const cartTotal = Object.entries(cart).reduce((sum, [id, qty]) => {
    const item = (menuItems as MenuItem[]).find((m) => m.id === Number(id));
    return sum + (item ? item.price * qty : 0);
  }, 0);

  const openInvoice = (invoices as Invoice[]).find((i) => i.balance_due > 0);

  const navButtons: Array<{ id: PortalTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Home', icon: <Home className="w-4 h-4" /> },
    { id: 'food', label: t(lang, 'foodAndDrinks'), icon: <Utensils className="w-4 h-4" /> },
    { id: 'transfers', label: t(lang, 'airportPickup'), icon: <Plane className="w-4 h-4" /> },
    { id: 'services', label: 'Services & Support', icon: <Wrench className="w-4 h-4" /> },
    { id: 'tours', label: t(lang, 'cityTours'), icon: <Compass className="w-4 h-4" /> },
    { id: 'invoices', label: t(lang, 'myInvoices'), icon: <CreditCard className="w-4 h-4" /> },
    { id: 'contract', label: t(lang, 'myContract'), icon: <FileText className="w-4 h-4" /> },
    { id: 'profile', label: 'Profile & 2FA', icon: <User className="w-4 h-4" /> },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Top Resident Welcome Header */}
      <div className="bg-emerald-950 text-white rounded-2xl p-6 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <img
            src="/images/jowhara-logo.jpg"
            alt="Jowhara Apartments"
            className="hidden sm:block h-16 w-16 rounded-2xl bg-white p-1 object-contain border border-white/15 shrink-0 shadow-sm"
          />
          <div>
            <div className="text-xs uppercase tracking-widest text-amber-300 font-semibold">
              {contract?.property_name || 'Jowhara Apartments'}
            </div>
          <h1 className="font-serif text-3xl sm:text-4xl mt-1">
            {t(lang, 'welcomeResident')}, {resident.full_name}
          </h1>
          <div className="flex flex-wrap items-center gap-3 text-xs text-emerald-100/90 mt-2">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-800/80 font-mono font-bold">
              Apartment {contract?.unit_number || 'Pending'}
            </span>
            <span>Contract: {contract?.contract_number}</span>
            <span>ID: {resident.id_number_masked}</span>
          </div>
          </div>
        </div>

        <div className="bg-white/10 backdrop-blur-xs border border-white/15 rounded-2xl p-4 flex items-center justify-between gap-6">
          <div>
            <div className="text-xs text-emerald-200">{t(lang, 'outstandingBalance')}</div>
            <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-amber-300">
              {fmtMoney(outstandingBalance)}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            {openInvoice && (
              <button
                type="button"
                onClick={() => {
                  setPayInvoice(openInvoice);
                  setPayAmount(String(openInvoice.balance_due));
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition"
              >
                {t(lang, 'payNow')}
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center justify-center gap-1 text-[11px] text-emerald-200 hover:text-white"
            >
              <LogOut className="w-3 h-3" /> {t(lang, 'signOut')}
            </button>
          </div>
        </div>
      </div>

      {banner && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center justify-between">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner('')} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Portal Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {navButtons.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => setTab(b.id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
              tab === b.id
                ? 'bg-emerald-900 text-white shadow-xs'
                : 'bg-white border border-stone-200 text-slate-700 hover:bg-stone-50'
            }`}
          >
            {b.icon}
            <span>{b.label}</span>
          </button>
        ))}

        <button
          type="button"
          onClick={triggerEmergency}
          className="ml-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-xs transition"
        >
          <AlertTriangle className="w-4 h-4" />
          <span>{t(lang, 'emergencyHelp')}</span>
        </button>
      </div>

      {/* TAB: HOME (Quick Action Tiles + Utilities + Notifications) */}
      {tab === 'home' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { id: 'food', title: t(lang, 'foodAndDrinks'), sub: 'Room Delivery', icon: <Utensils className="w-5 h-5 text-amber-700" /> },
              { id: 'transfers', title: t(lang, 'airportPickup'), sub: 'Flight Pickup / Drop', icon: <Plane className="w-5 h-5 text-sky-700" /> },
              {
                id: 'services',
                title: t(lang, 'gasAndWater'),
                sub: 'Gas $25 · Water $3',
                icon: <Flame className="w-5 h-5 text-orange-600" />,
                preset: 'Gas Refill',
              },
              {
                id: 'services',
                title: t(lang, 'housekeepingLaundry'),
                sub: 'Cleaning & Ironing',
                icon: <Sparkles className="w-5 h-5 text-emerald-700" />,
                preset: 'Housekeeping',
              },
              {
                id: 'services',
                title: t(lang, 'maintenanceSupport'),
                sub: 'AC, WiFi, Electrical',
                icon: <Wrench className="w-5 h-5 text-slate-700" />,
                preset: 'Maintenance',
              },
              { id: 'tours', title: t(lang, 'cityTours'), sub: '6 Packages', icon: <Compass className="w-5 h-5 text-teal-700" /> },
              { id: 'invoices', title: t(lang, 'myInvoices'), sub: fmtMoney(outstandingBalance), icon: <CreditCard className="w-5 h-5 text-indigo-700" /> },
              { id: 'contract', title: t(lang, 'myContract'), sub: `Deposit ${fmtMoney(depositSummary?.heldBalance)}`, icon: <KeyRound className="w-5 h-5 text-amber-700" /> },
            ].map((tile, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  if (tile.preset) setTicketForm((f) => ({ ...f, category: tile.preset! }));
                  setTab(tile.id as PortalTab);
                }}
                className="bg-white hover:border-emerald-400 border border-stone-200 rounded-2xl p-4 text-left transition shadow-2xs group"
              >
                <div className="w-10 h-10 rounded-xl bg-stone-100 group-hover:bg-emerald-50 flex items-center justify-center mb-3">
                  {tile.icon}
                </div>
                <div className="font-bold text-sm text-slate-900">{tile.title}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{tile.sub}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Utility Meter Consumption Card */}
            <div className="bg-white rounded-2xl border border-stone-200 p-5">
              <h3 className="font-bold text-sm text-slate-900 mb-3 flex items-center gap-2">
                <Zap className="w-4 h-4 text-amber-600" />
                {t(lang, 'monthlyUtilities')} — Meter Transparency
              </h3>
              {meterReadings.length > 0 ? (
                <div className="space-y-3">
                  {meterReadings.slice(0, 3).map((m: any) => (
                    <div key={m.id} className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs space-y-2">
                      <div className="flex justify-between font-bold text-slate-900">
                        <span>{m.period_label}</span>
                        <span className="font-mono text-emerald-800">
                          {fmtMoney(m.electricity_amount + m.water_amount)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600">
                        <div className="flex items-center gap-1">
                          <Zap className="w-3.5 h-3.5 text-amber-500" />
                          <span>
                            {m.electricity_prev} → {m.electricity_curr} kWh (@ ${m.electricity_rate_applied}) ={' '}
                            <strong>{fmtMoney(m.electricity_amount)}</strong>
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Droplets className="w-3.5 h-3.5 text-sky-500" />
                          <span>
                            {m.water_prev} → {m.water_curr} m³ (@ ${m.water_rate_applied}) ={' '}
                            <strong>{fmtMoney(m.water_amount)}</strong>
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No meter readings billed yet.</p>
              )}
            </div>

            {/* Notifications Feed */}
            <div className="bg-white rounded-2xl border border-stone-200 p-5">
              <h3 className="font-bold text-sm text-slate-900 mb-3 flex items-center gap-2">
                <Bell className="w-4 h-4 text-emerald-700" />
                Recent Alerts & Updates
              </h3>
              <div className="space-y-2">
                {notifications.map((n: any) => (
                  <div key={n.id} className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs">
                    <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                      <span className="font-semibold text-emerald-800">{n.trigger_type}</span>
                      <span>{n.channel} · {n.created_at.slice(0, 10)}</span>
                    </div>
                    <p className="text-slate-800">{n.message}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: RESTAURANT & CAFETERIA */}
      {tab === 'food' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-white rounded-2xl border border-stone-200 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="font-bold text-lg text-slate-900">Digital Menu & Room Delivery</h2>
                  <p className="text-xs text-slate-500">
                    Operating Hours: {restaurantSettings?.open_time} – {restaurantSettings?.close_time} ·{' '}
                    <span className={restaurantSettings?.is_open ? 'text-emerald-700 font-semibold' : 'text-rose-600 font-semibold'}>
                      {restaurantSettings?.is_open ? 'Open Now' : 'Currently Closed'}
                    </span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {(menuItems as MenuItem[]).map((item) => {
                  const qty = cart[item.id] || 0;
                  return (
                    <div key={item.id} className="border border-stone-200 rounded-xl overflow-hidden flex flex-col">
                      <img src={item.image_url} alt={item.name} className="h-32 w-full object-cover bg-stone-100" />
                      <div className="p-3.5 flex-1 flex flex-col">
                        <div className="flex justify-between items-start gap-2">
                          <div>
                            <span className="text-[10px] font-bold uppercase text-amber-700">{item.category}</span>
                            <h4 className="font-bold text-sm text-slate-900">
                              {lang === 'so' ? item.name_so : item.name}
                            </h4>
                          </div>
                          <span className="font-mono font-bold text-sm text-emerald-800">{fmtMoney(item.price)}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 mb-3">{item.description}</p>
                        <div className="mt-auto flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setCart({ ...cart, [item.id]: Math.max(0, qty - 1) })}
                              className="w-7 h-7 rounded-lg bg-stone-100 font-bold text-sm"
                            >
                              -
                            </button>
                            <span className="font-mono text-xs font-bold w-5 text-center">{qty}</span>
                            <button
                              type="button"
                              onClick={() => setCart({ ...cart, [item.id]: qty + 1 })}
                              className="w-7 h-7 rounded-lg bg-emerald-900 text-white font-bold text-sm"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <form onSubmit={submitFoodOrder} className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-emerald-700" />
                Your Room Order ({contract?.unit_number})
              </h3>
              {cartTotal === 0 ? (
                <p className="text-xs text-slate-500">Select items from the menu to start your order.</p>
              ) : (
                <>
                  <div className="space-y-2 text-xs">
                    {Object.entries(cart)
                      .filter(([, q]) => q > 0)
                      .map(([id, q]) => {
                        const m = (menuItems as MenuItem[]).find((x) => x.id === Number(id));
                        if (!m) return null;
                        return (
                          <div key={id} className="flex justify-between">
                            <span>
                              {q}x {m.name}
                            </span>
                            <span className="font-mono font-semibold">{fmtMoney(m.price * q)}</span>
                          </div>
                        );
                      })}
                    <div className="pt-2 border-t border-stone-200 flex justify-between font-bold text-sm">
                      <span>Total</span>
                      <span className="font-mono text-emerald-800">{fmtMoney(cartTotal)}</span>
                    </div>
                  </div>
                  <div className="text-xs space-y-2">
                    <label className="font-semibold block">Payment Option</label>
                    <select
                      value={foodPayMethod}
                      onChange={(e) => setFoodPayMethod(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-stone-200"
                    >
                      {resident.charge_to_apartment_allowed ? (
                        <option value="Charge to Apartment">Charge to Apartment Invoice</option>
                      ) : null}
                      <option value="EVC Plus">Direct Pay — EVC Plus</option>
                      <option value="eDahab">Direct Pay — eDahab</option>
                      <option value="ZAAD">Direct Pay — ZAAD</option>
                      <option value="Cash">Cash on Delivery</option>
                    </select>
                    <input
                      placeholder="Kitchen / delivery notes..."
                      value={foodNotes}
                      onChange={(e) => setFoodNotes(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-stone-200"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold"
                  >
                    Place Order to Kitchen
                  </button>
                </>
              )}
            </form>

            {/* Live Order Tracker */}
            <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
              <h3 className="font-bold text-sm text-slate-900">Order Tracking</h3>
              {foodOrders.map((o: any) => (
                <div key={o.id} className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="font-mono font-bold">{o.order_number}</span>
                    <StatusBadge status={o.status} />
                  </div>
                  <div className="text-slate-600 flex justify-between">
                    <span>{o.payment_method}</span>
                    <span className="font-mono font-bold">{fmtMoney(o.total_amount)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: AIRPORT TRANSFERS */}
      {tab === 'transfers' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={submitTransfer} className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4 text-xs">
            <h2 className="font-bold text-base text-slate-900 flex items-center gap-2">
              <Plane className="w-4 h-4 text-emerald-700" />
              Request Airport Pickup or Drop-off
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold block mb-1">Service Type *</label>
                <select
                  value={trfForm.service_type}
                  onChange={(e) => setTrfForm({ ...trfForm, service_type: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200"
                >
                  <option value="Pickup">Airport Pickup</option>
                  <option value="Drop-off">Airport Drop-off</option>
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Vehicle Type *</label>
                <select
                  value={trfForm.vehicle_type}
                  onChange={(e) => setTrfForm({ ...trfForm, vehicle_type: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200"
                >
                  <option value="Executive Sedan">Executive Sedan ($20)</option>
                  <option value="SUV 4x4">SUV 4x4 ($30)</option>
                  <option value="Minivan">Family Minivan ($35)</option>
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Airline *</label>
                <input
                  required
                  value={trfForm.airline}
                  onChange={(e) => setTrfForm({ ...trfForm, airline: e.target.value })}
                  placeholder="Turkish Airlines, Ethiopian..."
                  className="w-full px-3 py-2 rounded-lg border border-stone-200"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Flight Number *</label>
                <input
                  required
                  value={trfForm.flight_number}
                  onChange={(e) => setTrfForm({ ...trfForm, flight_number: e.target.value })}
                  placeholder="TK686"
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Arrival / Departure Date & Time *</label>
                <input
                  type="datetime-local"
                  required
                  value={trfForm.arrival_datetime}
                  onChange={(e) => setTrfForm({ ...trfForm, arrival_datetime: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold block mb-1">Passengers</label>
                  <input
                    type="number"
                    min={1}
                    value={trfForm.passengers}
                    onChange={(e) => setTrfForm({ ...trfForm, passengers: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Luggage</label>
                  <input
                    type="number"
                    min={0}
                    value={trfForm.luggage}
                    onChange={(e) => setTrfForm({ ...trfForm, luggage: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                  />
                </div>
              </div>
            </div>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={trfForm.charge_to_apartment}
                onChange={(e) => setTrfForm({ ...trfForm, charge_to_apartment: e.target.checked })}
              />
              Charge transfer fee directly to my monthly invoice
            </label>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-emerald-900 text-white font-semibold"
            >
              Book Airport Transfer
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
            <h3 className="font-bold text-base text-slate-900">My Airport Transfers</h3>
            {airportTransfers.map((tr: any) => (
              <div key={tr.id} className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 text-xs space-y-1">
                <div className="flex justify-between items-center">
                  <span className="font-mono font-bold">{tr.transfer_code} · {tr.service_type}</span>
                  <StatusBadge status={tr.status} />
                </div>
                <div className="text-slate-700">
                  {tr.airline} ({tr.flight_number}) · {tr.arrival_datetime.replace('T', ' ')}
                </div>
                <div className="text-slate-500 flex justify-between">
                  <span>Vehicle: {tr.vehicle_type} · Driver: {tr.driver_name || 'Pending Dispatch'}</span>
                  <span className="font-mono font-bold text-slate-900">{fmtMoney(tr.service_charge)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: HOUSEHOLD SERVICES & CUSTOMER SUPPORT */}
      {tab === 'services' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={submitServiceTicket} className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4 text-xs">
            <h2 className="font-bold text-base text-slate-900">
              Order Household Services or Submit Support Ticket
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold block mb-1">Service Category *</label>
                <select
                  value={ticketForm.category}
                  onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200"
                >
                  <option value="Gas Refill">Gas Refill ($25)</option>
                  <option value="Drinking Water">Drinking Water ($3 / 20L)</option>
                  <option value="Housekeeping">Housekeeping & Linen ($15)</option>
                  <option value="Laundry">Laundry & Ironing ($12)</option>
                  <option value="Maintenance">Maintenance (Electrical / Plumbing / AC)</option>
                  <option value="Internet Support">Internet & Wi-Fi Support</option>
                  <option value="Customer Support">Customer Support / Complaint</option>
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Quantity / Priority</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={1}
                    value={ticketForm.quantity}
                    onChange={(e) => setTicketForm({ ...ticketForm, quantity: Number(e.target.value) })}
                    className="px-3 py-2 rounded-lg border border-stone-200"
                  />
                  <select
                    value={ticketForm.priority}
                    onChange={(e) => setTicketForm({ ...ticketForm, priority: e.target.value })}
                    className="px-2 py-2 rounded-lg border border-stone-200"
                  >
                    <option value="Normal">Normal</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>
              </div>
            </div>
            <div>
              <label className="font-semibold block mb-1">Summary Title *</label>
              <input
                required
                value={ticketForm.title}
                onChange={(e) => setTicketForm({ ...ticketForm, title: e.target.value })}
                placeholder="e.g. 12kg Gas Cylinder Refill / Living Room AC Check"
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Details</label>
              <textarea
                rows={3}
                value={ticketForm.description}
                onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Attach Issue / Fault Photo (Optional)</label>
              <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-stone-300 cursor-pointer hover:bg-stone-50">
                <Upload className="w-3.5 h-3.5 text-emerald-700" />
                <span className="truncate text-slate-600">{ticketForm.photo_url ? 'Photo attached ✓' : 'Upload photo of leak / AC / issue'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setTicketForm({ ...ticketForm, photo_url: await fileToDataUrl(f) });
                  }}
                />
              </label>
            </div>
            <button type="submit" className="px-5 py-2.5 rounded-xl bg-emerald-900 text-white font-semibold">
              Submit Request & Generate Ticket
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
            <h3 className="font-bold text-base text-slate-900">My Service Tickets</h3>
            {serviceTickets.map((st: any) => (
              <div key={st.id} className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 text-xs space-y-1">
                <div className="flex justify-between items-center">
                  <span className="font-mono font-bold">{st.ticket_number} · {st.category}</span>
                  <div className="flex items-center gap-1.5">
                    {st.priority !== 'Normal' && <StatusBadge status={st.priority} />}
                    <StatusBadge status={st.status} />
                  </div>
                </div>
                <div className="font-semibold text-slate-900">{st.title}</div>
                <div className="text-slate-500 flex justify-between">
                  <span>Assigned: {st.assigned_staff || 'Pending Dispatch'}</span>
                  {st.fee_amount > 0 && <span className="font-mono font-bold">{fmtMoney(st.fee_amount)}</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: TOURS & TRANSPORT */}
      {tab === 'tours' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={submitTour} className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4 text-xs">
            <h2 className="font-bold text-base text-slate-900 flex items-center gap-2">
              <Car className="w-4 h-4 text-emerald-700" />
              Book City Tour or Private Transport
            </h2>
            <div className="grid grid-cols-2 gap-2">
              {(tourPackages as TourPackage[]).map((pkg) => (
                <button
                  key={pkg.id}
                  type="button"
                  onClick={() => setTourForm({ ...tourForm, package_id: pkg.id })}
                  className={`p-3 rounded-xl border text-left transition ${
                    tourForm.package_id === pkg.id
                      ? 'bg-emerald-50 border-emerald-500'
                      : 'bg-stone-50 border-stone-200'
                  }`}
                >
                  <div className="font-bold text-slate-900">
                    {lang === 'so' ? pkg.name_so : pkg.name}
                  </div>
                  <div className="text-[11px] text-slate-500">{pkg.duration_label}</div>
                  <div className="font-mono font-bold text-amber-700 mt-1">
                    {pkg.is_custom ? 'Custom' : fmtMoney(pkg.price)}
                  </div>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold block mb-1">Tour Date *</label>
                <input
                  type="date"
                  required
                  value={tourForm.tour_date}
                  onChange={(e) => setTourForm({ ...tourForm, tour_date: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Start Time *</label>
                <input
                  type="time"
                  required
                  value={tourForm.tour_time}
                  onChange={(e) => setTourForm({ ...tourForm, tour_time: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Passengers</label>
                <input
                  type="number"
                  min={1}
                  value={tourForm.passengers}
                  onChange={(e) => setTourForm({ ...tourForm, passengers: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Vehicle</label>
                <select
                  value={tourForm.vehicle_type}
                  onChange={(e) => setTourForm({ ...tourForm, vehicle_type: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200"
                >
                  <option value="SUV 4x4">SUV 4x4</option>
                  <option value="Executive Sedan">Executive Sedan</option>
                  <option value="Tour Van">Tour Van</option>
                </select>
              </div>
            </div>
            <div>
              <label className="font-semibold block mb-1">Requested Destinations *</label>
              <input
                required
                value={tourForm.destinations}
                onChange={(e) => setTourForm({ ...tourForm, destinations: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              />
            </div>
            <button type="submit" className="px-5 py-2.5 rounded-xl bg-emerald-900 text-white font-semibold">
              Request Tour & Guide
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
            <h3 className="font-bold text-base text-slate-900">My Tour Bookings</h3>
            {tourBookings.map((tb: any) => (
              <div key={tb.id} className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 text-xs space-y-1">
                <div className="flex justify-between items-center">
                  <span className="font-mono font-bold">{tb.booking_code} · {tb.package_name}</span>
                  <StatusBadge status={tb.status} />
                </div>
                <div className="text-slate-700">
                  {tb.tour_date} @ {tb.tour_time} · {tb.destinations}
                </div>
                <div className="text-slate-500 flex justify-between">
                  <span>
                    Guide/Driver: {tb.guide_driver || 'Pending Assignment'} · Security:{' '}
                    {tb.security_cleared ? 'Cleared' : 'Pending Review'}
                  </span>
                  <span className="font-mono font-bold">{fmtMoney(tb.total_price)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: MY INVOICES & PAYMENTS */}
      {tab === 'invoices' && (
        <div className="space-y-4">
          {(invoices as Invoice[]).map((inv) => (
            <div key={inv.id} className="bg-white rounded-2xl border border-stone-200 p-6 space-y-4 print-sheet">
              <div className="flex flex-wrap justify-between items-start gap-3 border-b border-stone-200 pb-4">
                <div>
                  <div className="text-xs font-mono text-slate-500">{inv.invoice_number}</div>
                  <h3 className="font-bold text-lg text-slate-900">
                    {inv.period_label} — {inv.invoice_type}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Issue: {inv.issue_date} · Due: {inv.due_date}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={inv.status} />
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="no-print inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-semibold"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print
                  </button>
                  {inv.balance_due > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayInvoice(inv);
                        setPayAmount(String(inv.balance_due));
                      }}
                      className="no-print px-3.5 py-1.5 rounded-lg bg-emerald-900 text-white text-xs font-semibold"
                    >
                      Pay {fmtMoney(inv.balance_due)}
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500 border-b border-stone-200">
                      <th className="py-2">Category</th>
                      <th className="py-2">Description</th>
                      <th className="py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {(inv.items || []).map((it) => (
                      <tr key={it.id}>
                        <td className="py-2 font-semibold text-slate-800">{it.category}</td>
                        <td className="py-2 text-slate-600">{it.description}</td>
                        <td className="py-2 text-right font-mono font-semibold">{fmtMoney(it.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-stone-50 p-4 rounded-xl text-xs">
                <div>
                  <span className="text-slate-500 block">Total Invoice</span>
                  <span className="font-mono font-bold text-base">{fmtMoney(inv.total_amount)}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Amount Paid</span>
                  <span className="font-mono font-bold text-base text-emerald-700">{fmtMoney(inv.amount_paid)}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Outstanding Balance</span>
                  <span className="font-mono font-bold text-base text-rose-700">{fmtMoney(inv.balance_due)}</span>
                </div>
              </div>

              {inv.payments && inv.payments.length > 0 && (
                <div className="text-xs space-y-1">
                  <div className="font-bold text-slate-700">Payment Receipts</div>
                  {inv.payments.map((p) => (
                    <div key={p.id} className="flex justify-between text-slate-600 font-mono">
                      <span>{p.receipt_number} · {p.method} ({p.payment_date})</span>
                      <span className="text-emerald-700 font-semibold">{fmtMoney(p.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* TAB: MY CONTRACT, DEPOSIT & HANDOVER */}
      {tab === 'contract' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4 text-xs">
            <h2 className="font-bold text-base text-slate-900">Lease Agreement & Security Deposit</h2>
            {contract ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3 bg-stone-50 p-3.5 rounded-xl">
                  <div><span className="text-slate-500 block">Contract No</span><strong className="font-mono">{contract.contract_number}</strong></div>
                  <div><span className="text-slate-500 block">Apartment</span><strong>{contract.unit_number} ({contract.sub_type})</strong></div>
                  <div><span className="text-slate-500 block">Lease Term</span><strong>{contract.start_date} → {contract.end_date}</strong></div>
                  <div><span className="text-slate-500 block">Monthly Rent</span><strong className="font-mono">{fmtMoney(contract.rent_amount)}</strong></div>
                  <div><span className="text-slate-500 block">Deposit Held (Trust Liability)</span><strong className="font-mono text-indigo-700">{fmtMoney(depositSummary?.heldBalance)}</strong></div>
                  <div><span className="text-slate-500 block">Guarantor (Damiin)</span><strong>{guarantor?.full_name || 'Verified'}</strong></div>
                </div>
                {checkInInspection && (
                  <div className="p-3.5 rounded-xl border border-stone-200 space-y-1">
                    <div className="font-bold text-slate-900">Check-in Handover Snapshot ({checkInInspection.inspection_date})</div>
                    <div>Initial Meters: {checkInInspection.electricity_reading} kWh · {checkInInspection.water_reading} m³</div>
                    <div>Keys Issued: {checkInInspection.keys_count} · Signed by: {checkInInspection.resident_signature}</div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-slate-500">No active contract found.</p>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
            <h2 className="font-bold text-base text-slate-900">Apartment Furniture & Equipment Checklist</h2>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {inventory.map((it: any) => (
                <div key={it.id} className="flex items-center justify-between p-2.5 rounded-lg bg-stone-50 border border-stone-200">
                  <div>
                    <div className="font-semibold text-slate-900">{it.item_name}</div>
                    <div className="text-[10px] text-slate-500">{it.location_detail}</div>
                  </div>
                  <div className="text-right">
                    <span className="font-mono font-bold block">x{it.quantity}</span>
                    <StatusBadge status={it.condition} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: PROFILE & 2FA */}
      {tab === 'profile' && (
        <div className="bg-white rounded-2xl border border-stone-200 p-6 max-w-xl space-y-4 text-xs">
          <h2 className="font-bold text-base text-slate-900 flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-700" />
            Profile & Security Settings
          </h2>
          <div className="grid grid-cols-2 gap-3 bg-stone-50 p-4 rounded-xl">
            <div><span className="text-slate-500 block">Name</span><strong>{resident.full_name}</strong></div>
            <div><span className="text-slate-500 block">Workplace</span><strong>{resident.workplace}</strong></div>
            <div><span className="text-slate-500 block">ID (Masked)</span><strong className="font-mono">{resident.id_number_masked}</strong></div>
            <div><span className="text-slate-500 block">Nationality</span><strong>{resident.nationality}</strong></div>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiRequest('/api/portal/profile', {
                method: 'POST',
                token,
                body: profileEdit,
              });
              setBanner('Contact profile updated!');
              loadDashboard();
            }}
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            <div>
              <label className="font-semibold block mb-1">Phone</label>
              <input
                value={profileEdit.phone}
                onChange={(e) => setProfileEdit({ ...profileEdit, phone: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">WhatsApp</label>
              <input
                value={profileEdit.whatsapp}
                onChange={(e) => setProfileEdit({ ...profileEdit, whatsapp: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Email</label>
              <input
                type="email"
                value={profileEdit.email}
                onChange={(e) => setProfileEdit({ ...profileEdit, email: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Emergency Contact</label>
              <input
                value={profileEdit.emergency_contact}
                onChange={(e) => setProfileEdit({ ...profileEdit, emergency_contact: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              />
            </div>
            <div className="sm:col-span-2">
              <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-900 text-white font-semibold">
                Save Contact Info
              </button>
            </div>
          </form>
          <label className="flex items-center justify-between p-3.5 rounded-xl border border-stone-200 cursor-pointer">
            <div>
              <div className="font-bold text-slate-900">Two-Factor Authentication (2FA)</div>
              <div className="text-[11px] text-slate-500">Require verification code (demo: 123456) when signing in</div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(resident.two_factor_enabled)}
              onChange={async (e) => {
                await apiRequest('/api/portal/profile', {
                  method: 'POST',
                  token,
                  body: { two_factor_enabled: e.target.checked },
                });
                setBanner(`Two-Factor Authentication ${e.target.checked ? 'Enabled' : 'Disabled'}.`);
                loadDashboard();
              }}
            />
          </label>
        </div>
      )}

      {/* Pay Invoice Modal (EVC Plus, eDahab, ZAAD, Bank, Cash, Card) */}
      <Modal
        open={Boolean(payInvoice)}
        onClose={() => setPayInvoice(null)}
        title={payInvoice ? `Pay Invoice ${payInvoice.invoice_number}` : ''}
        subtitle={`Remaining Balance: ${fmtMoney(payInvoice?.balance_due)}`}
      >
        <form onSubmit={submitInvoicePayment} className="space-y-4 text-xs">
          <div>
            <label className="font-semibold block mb-1">Payment Method *</label>
            <select
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-stone-200"
            >
              <option value="EVC Plus">EVC Plus (Hormuud)</option>
              <option value="eDahab">eDahab (Somtel)</option>
              <option value="ZAAD">ZAAD Service</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Card">Visa / Mastercard</option>
              <option value="Cash">Cash at Reception</option>
            </select>
          </div>
          <div>
            <label className="font-semibold block mb-1">Amount ($) *</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              max={payInvoice?.balance_due}
              required
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
            />
          </div>
          <div>
            <label className="font-semibold block mb-1">Transaction Reference (Optional)</label>
            <input
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="e.g. EVC-889201"
              className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPayInvoice(null)} className="px-4 py-2 rounded-xl border border-stone-200">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-900 text-white font-semibold inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /> Confirm Payment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
