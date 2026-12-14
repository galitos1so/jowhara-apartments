import React, { useEffect, useState } from 'react';
import {
  BedDouble,
  Briefcase,
  Calendar,
  CheckCircle2,
  Compass,
  FileSearch,
  MapPin,
  Plane,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  Utensils,
} from 'lucide-react';
import type { Language, MenuItem, Property, TourPackage, Unit } from '../../types';
import { t } from '../../i18n/translations';
import { apiRequest } from '../../api/client';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';
import { fileToDataUrl, fmtMoney } from '../../utils/export';

interface Props {
  lang: Language;
  selectedPropertyId: string;
  properties: Property[];
}

const WORKFLOW_STEPS_EN = [
  '1. Unit Selected',
  '2. Tenant & Guarantor Filled',
  '3. Documents Uploaded',
  '4. Under Admin Review',
  '5. Application Approved',
  '6. Rent & Deposit Invoiced',
  '7. Payment Verified',
  '8. Lease Contract Signed',
  '9. Check-in & Keys Handed Over',
  '10. Resident Portal Activated',
];

export function CustomerWebsite({ lang, selectedPropertyId }: Props) {
  const [units, setUnits] = useState<Unit[]>([]);
  const [tours, setTours] = useState<TourPackage[]>([]);
  const [menuPreview, setMenuPreview] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [categoryFilter, setCategoryFilter] = useState<'all' | 'apartment' | 'office'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Available' | 'Occupied'>('all');
  const [tierFilter, setTierFilter] = useState<'all' | 'VIP' | 'Normal'>('all');
  const [minBedrooms, setMinBedrooms] = useState<number>(0);
  const [minGuests, setMinGuests] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [checkInDate, setCheckInDate] = useState('2026-12-15');
  const [checkOutDate, setCheckOutDate] = useState('2027-06-15');

  const [detailUnit, setDetailUnit] = useState<Unit | null>(null);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);

  // Application Wizard State
  const [applyUnit, setApplyUnit] = useState<Unit | null>(null);
  const [appSubmitting, setAppSubmitting] = useState(false);
  const [appError, setAppError] = useState('');
  const [appSuccess, setAppSuccess] = useState<{ ref_code: string; unit_number: string } | null>(null);
  const [appForm, setAppForm] = useState({
    full_name: '',
    photo_url: '/images/apartment-living.jpg',
    phone: '',
    email: '',
    nationality: 'Somali',
    id_type: 'Passport',
    id_number: '',
    id_document_url: '',
    current_address: '',
    workplace: '',
    emergency_contact: '',
    move_in_date: '2026-12-15',
    stay_unit: 'months' as 'months' | 'days',
    stay_count: 1,
    lease_duration_months: 1,
    occupants_count: 1,
    co_occupants: [{ name: '', relation: '', id: '' }],
    guarantor_name: '',
    guarantor_phone: '',
    guarantor_id_number: '',
    guarantor_id_doc_url: '',
    guarantor_address: '',
    guarantor_relationship: '',
    guarantor_consent: false,
    airport_pickup_requested: false,
    airport_pickup: {
      serviceType: 'Pickup',
      flightNumber: '',
      airline: '',
      arrivalDatetime: '2026-12-15T12:00',
      passengers: 1,
      luggage: 2,
      vehicleType: 'Executive Sedan',
    },
  });

  // Office Booking State
  const [officeUnit, setOfficeUnit] = useState<Unit | null>(null);
  const [officeForm, setOfficeForm] = useState({
    customer_name: '',
    customer_phone: '',
    customer_email: '',
    company_name: '',
    customer_id_number: '',
    customer_id_doc_url: '',
    rate_type: 'daily' as 'hourly' | 'daily' | 'weekly' | 'monthly',
    start_datetime: '2026-12-15T09:00',
    end_datetime: '2026-12-15T17:00',
    internet: true,
    printing: false,
    refreshments: true,
    pay_now: true,
    payment_method: 'EVC Plus',
  });
  const [officeError, setOfficeError] = useState('');
  const [officeResult, setOfficeResult] = useState<{ booking_code: string; total_amount: number } | null>(null);

  // Tracker Modal
  const [trackerOpen, setTrackerOpen] = useState(false);
  const [trackCode, setTrackCode] = useState('APP-2026-002');
  const [trackedApp, setTrackedApp] = useState<any>(null);
  const [trackError, setTrackError] = useState('');

  async function loadPublicData() {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (selectedPropertyId !== 'all') qs.set('propertyId', selectedPropertyId);
      if (categoryFilter !== 'all') qs.set('category', categoryFilter);
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (minBedrooms > 0) qs.set('bedrooms', String(minBedrooms));
      if (minGuests > 0) qs.set('minOccupants', String(minGuests));

      const [unitsRes, toursRes, menuRes] = await Promise.all([
        apiRequest<Unit[]>(`/api/public/units?${qs.toString()}`),
        apiRequest<TourPackage[]>('/api/public/tours'),
        apiRequest<{ items: MenuItem[] }>(`/api/public/menu?propertyId=${selectedPropertyId === 'all' ? 1 : selectedPropertyId}`),
      ]);
      setUnits(unitsRes);
      setTours(toursRes);
      setMenuPreview(menuRes.items || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPublicData();
  }, [selectedPropertyId, categoryFilter, statusFilter, minBedrooms, minGuests]);

  const filteredUnits = units.filter((u) => {
    if (tierFilter !== 'all' && (u.tier || 'Normal') !== tierFilter) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      u.unit_number.toLowerCase().includes(q) ||
      u.sub_type.toLowerCase().includes(q) ||
      (u.tier || 'Normal').toLowerCase().includes(q) ||
      (u.property_name || '').toLowerCase().includes(q) ||
      u.description_en.toLowerCase().includes(q)
    );
  });

  function estimateApartmentRent() {
    if (!applyUnit) return { rent: 0, deposit: 0, total: 0, label: '' };
    const count = Math.max(1, Number(appForm.stay_count || 1));
    const rent =
      appForm.stay_unit === 'days'
        ? count * Number(applyUnit.daily_rate || 0)
        : count * Number(applyUnit.monthly_rate || 0);
    const deposit = Number(applyUnit.security_deposit || 0);
    const label =
      appForm.stay_unit === 'days'
        ? `${count} ${count === 1 ? 'Day' : 'Days'} × ${fmtMoney(applyUnit.daily_rate)}/day`
        : `${count} ${count === 1 ? 'Month' : 'Months'} × ${fmtMoney(applyUnit.monthly_rate)}/mo`;
    return { rent, deposit, total: rent + deposit, label };
  }

  async function handleApplicationSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!applyUnit) return;
    setAppError('');
    if (!appForm.id_document_url) {
      setAppError(lang === 'so' ? 'Fadlan soo geli sawirka Passport-ka ama ID-ga.' : 'Please upload your Passport or National ID document.');
      return;
    }
    if (!appForm.guarantor_id_doc_url) {
      setAppError(lang === 'so' ? 'Fadlan soo geli aqoonsiga Damiinka (Guarantor ID).' : 'Please upload Guarantor ID document.');
      return;
    }
    setAppSubmitting(true);
    try {
      const monthsVal =
        appForm.stay_unit === 'days'
          ? Math.max(1, Math.ceil(appForm.stay_count / 30))
          : Math.max(1, Number(appForm.stay_count || 1));
      const payload = {
        ...appForm,
        lease_duration_months: monthsVal,
        unit_id: applyUnit.id,
        co_occupants:
          appForm.occupants_count > 1
            ? appForm.co_occupants.filter((c) => c.name.trim() !== '')
            : [],
      };
      const res = await apiRequest<{ ref_code: string; unit_number: string }>('/api/public/applications', {
        method: 'POST',
        body: payload,
      });
      setAppSuccess(res);
    } catch (err) {
      setAppError((err as Error).message);
    } finally {
      setAppSubmitting(false);
    }
  }

  function estimateOfficePrice(): number {
    if (!officeUnit) return 0;
    const start = new Date(officeForm.start_datetime).getTime();
    const end = new Date(officeForm.end_datetime).getTime();
    if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 0;
    const hours = Math.max(1, Math.ceil((end - start) / 3600000));
    const days = Math.max(1, Math.ceil((end - start) / 86400000));
    let base = 0;
    if (officeForm.rate_type === 'hourly') base = hours * officeUnit.hourly_rate;
    else if (officeForm.rate_type === 'daily') base = days * officeUnit.daily_rate;
    else if (officeForm.rate_type === 'weekly') base = Math.max(1, Math.ceil(days / 7)) * officeUnit.weekly_rate;
    else base = Math.max(1, Math.ceil(days / 30)) * officeUnit.monthly_rate;
    const extras =
      (officeForm.internet ? 5 : 0) +
      (officeForm.printing ? 5 : 0) +
      (officeForm.refreshments ? 10 : 0);
    return base + extras;
  }

  async function handleOfficeBook(e: React.FormEvent) {
    e.preventDefault();
    if (!officeUnit) return;
    setOfficeError('');
    if (!officeForm.customer_id_number.trim() || !officeForm.customer_id_doc_url) {
      setOfficeError(lang === 'so' ? 'Fadlan geli lambarka Passport/ID oo soo geli sawirka document-ga.' : 'Passport / ID number and document upload are required.');
      return;
    }
    try {
      const res = await apiRequest<{ booking_code: string; total_amount: number }>(
        '/api/public/office-bookings',
        {
          method: 'POST',
          body: {
            unit_id: officeUnit.id,
            customer_name: officeForm.customer_name,
            customer_phone: officeForm.customer_phone,
            customer_email: officeForm.customer_email,
            company_name: officeForm.company_name,
            customer_id_number: officeForm.customer_id_number,
            customer_id_doc_url: officeForm.customer_id_doc_url,
            rate_type: officeForm.rate_type,
            start_datetime: officeForm.start_datetime,
            end_datetime: officeForm.end_datetime,
            extra_services: {
              internet: officeForm.internet,
              printing: officeForm.printing,
              refreshments: officeForm.refreshments,
            },
            pay_now: officeForm.pay_now,
            payment_method: officeForm.payment_method,
          },
        }
      );
      setOfficeResult(res);
      loadPublicData();
    } catch (err) {
      setOfficeError((err as Error).message);
    }
  }

  async function handleTrackApplication(e: React.FormEvent) {
    e.preventDefault();
    setTrackError('');
    setTrackedApp(null);
    try {
      const data = await apiRequest(`/api/public/applications/track/${encodeURIComponent(trackCode)}`);
      setTrackedApp(data);
    } catch (err) {
      setTrackError((err as Error).message);
    }
  }

  return (
    <div className="pb-16">
      {/* Editorial Hero Section */}
      <section className="relative bg-emerald-950 text-white overflow-hidden">
        <div
          className="absolute inset-0 opacity-25 bg-cover bg-center"
          style={{ backgroundImage: 'url(/images/apartment-living.jpg)' }}
        />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-3 mb-4">
              <img
                src="/images/jowhara-logo.jpg"
                alt="Jowhara Apartments"
                className="h-14 w-14 rounded-2xl bg-white p-1 object-contain border border-white/20 shadow-md"
              />
              <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-400/15 border border-amber-300/30 text-amber-200 text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5" />
                {lang === 'so'
                  ? 'Jowhara Apartments — Guryaha Goglan & Xafiisyada Casriga ah'
                  : 'Jowhara Apartments — Premier Furnished Residences & Business Suites'}
              </span>
            </div>
            <h1 className="font-serif text-4xl sm:text-5xl lg:text-6xl leading-[1.08] tracking-tight mb-4">
              {t(lang, 'heroTitle')}
            </h1>
            <p className="text-emerald-100/90 text-sm sm:text-base max-w-2xl leading-relaxed mb-8">
              {t(lang, 'heroSub')}
            </p>
          </div>

          {/* Search & Date Availability Bar */}
          <div className="bg-white text-slate-900 rounded-2xl p-3 sm:p-4 shadow-xl border border-stone-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                {t(lang, 'checkIn')}
              </label>
              <input
                type="date"
                value={checkInDate}
                onChange={(e) => setCheckInDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm bg-stone-50"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                {t(lang, 'checkOut')}
              </label>
              <input
                type="date"
                value={checkOutDate}
                onChange={(e) => setCheckOutDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-sm bg-stone-50"
              />
            </div>
            <div className="md:col-span-4">
              <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                {lang === 'so' ? 'Raadi Guri ama Xafiis' : 'Search Unit / Wing / Type'}
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="A-203, 2BR, Meeting Room..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 text-sm bg-stone-50"
                />
              </div>
            </div>
            <div className="md:col-span-2 flex gap-2">
              <button
                type="button"
                onClick={() => setTrackerOpen(true)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-semibold transition"
              >
                <FileSearch className="w-4 h-4" />
                <span>{t(lang, 'trackApplication')}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Filter Bar & Unit Cards */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 mt-8">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition ${
                categoryFilter === 'all'
                  ? 'bg-emerald-900 text-white'
                  : 'bg-white border border-stone-200 text-slate-700 hover:bg-stone-50'
              }`}
            >
              {lang === 'so' ? 'Dhammaan' : 'All Listings'} ({units.length})
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('apartment')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition ${
                categoryFilter === 'apartment'
                  ? 'bg-emerald-900 text-white'
                  : 'bg-white border border-stone-200 text-slate-700 hover:bg-stone-50'
              }`}
            >
              <BedDouble className="w-4 h-4" />
              {t(lang, 'browseApartments')}
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('office')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition ${
                categoryFilter === 'office'
                  ? 'bg-emerald-900 text-white'
                  : 'bg-white border border-stone-200 text-slate-700 hover:bg-stone-50'
              }`}
            >
              <Briefcase className="w-4 h-4" />
              {t(lang, 'browseOffices')}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Bedrooms filter"
              value={minBedrooms}
              onChange={(e) => setMinBedrooms(Number(e.target.value))}
              className="px-3 py-2 rounded-xl text-xs font-semibold border border-stone-200 bg-white text-slate-700"
            >
              <option value={0}>Any Bedrooms</option>
              <option value={1}>1+ Bedroom</option>
              <option value={2}>2+ Bedrooms</option>
              <option value={3}>3+ Bedrooms</option>
            </select>
            <select
              aria-label="Guests filter"
              value={minGuests}
              onChange={(e) => setMinGuests(Number(e.target.value))}
              className="px-3 py-2 rounded-xl text-xs font-semibold border border-stone-200 bg-white text-slate-700"
            >
              <option value={0}>Any Guests</option>
              <option value={2}>2+ Guests</option>
              <option value={4}>4+ Guests</option>
              <option value={6}>6+ Guests</option>
            </select>
            <select
              aria-label="Tier filter"
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value as any)}
              className="px-3 py-2 rounded-xl text-xs font-semibold border border-stone-200 bg-white text-slate-700"
            >
              <option value="all">{lang === 'so' ? 'Dhammaan (VIP & Normal)' : 'All Tiers (VIP & Normal)'}</option>
              <option value="VIP">VIP Only</option>
              <option value="Normal">Normal Only</option>
            </select>
            <select
              aria-label="Status filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-2 rounded-xl text-xs font-semibold border border-stone-200 bg-white text-slate-700"
            >
              <option value="all">{lang === 'so' ? 'Dhammaan (Banaan & Lagu jiro)' : 'All (Available & Occupied)'}</option>
              <option value="Available">{lang === 'so' ? 'Banaan oo kaliya' : 'Available Only'}</option>
              <option value="Occupied">{lang === 'so' ? 'Lagu jiro oo kaliya' : 'Occupied Only'}</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-96 rounded-2xl bg-stone-200/70 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredUnits.map((unit) => (
              <article
                key={unit.id}
                className="bg-white rounded-2xl border border-stone-200 overflow-hidden shadow-xs hover:shadow-md transition flex flex-col"
              >
                <div className="relative h-52 bg-stone-100 overflow-hidden">
                  <img
                    src={unit.photos?.[0] || '/images/apartment-living.jpg'}
                    alt={unit.unit_number}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-3 left-3 flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-slate-900/80 text-white text-xs font-mono font-semibold backdrop-blur-xs">
                      {unit.unit_number}
                    </span>
                    <StatusBadge status={unit.status} />
                    <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                      (unit.tier || 'Normal') === 'VIP'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-white/90 text-slate-700'
                    }`}>
                      {unit.tier || 'Normal'}
                    </span>
                  </div>
                  <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-lg bg-white/95 text-slate-900 text-xs font-bold shadow-xs">
                    {unit.category === 'apartment'
                      ? `${fmtMoney(unit.monthly_rate)}/mo · ${fmtMoney(unit.daily_rate)}/day`
                      : `${fmtMoney(unit.hourly_rate)} ${t(lang, 'perHour')} · ${fmtMoney(unit.daily_rate)} ${t(lang, 'perDay')} · ${fmtMoney(unit.monthly_rate)}/mo`}
                  </div>
                </div>

                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                        {unit.category === 'apartment' ? 'Furnished Apartment' : 'Serviced Office'} · {unit.sub_type}
                      </div>
                      <h3 className="text-lg font-bold text-slate-900">
                        {unit.category === 'apartment' ? `Apartment ${unit.unit_number}` : `${unit.sub_type} ${unit.unit_number}`}
                      </h3>
                    </div>
                    <span className="text-xs text-slate-500 font-medium">Floor {unit.floor}</span>
                  </div>

                  <p className="text-xs text-slate-500 flex items-center gap-1 mb-3">
                    <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span className="truncate">{lang === 'so' ? unit.property_name_so : unit.property_name}</span>
                  </p>

                  <p className="text-xs text-slate-600 line-clamp-2 mb-4">
                    {lang === 'so' ? unit.description_so : unit.description_en}
                  </p>

                  <div className="grid grid-cols-3 gap-2 text-center bg-stone-50 rounded-xl p-2.5 mb-4 text-xs">
                    {unit.category === 'apartment' ? (
                      <>
                        <div>
                          <div className="font-bold text-slate-900">{unit.bedrooms}</div>
                          <div className="text-[10px] text-slate-500">{t(lang, 'bedrooms')}</div>
                        </div>
                        <div>
                          <div className="font-bold text-slate-900">{unit.bathrooms}</div>
                          <div className="text-[10px] text-slate-500">{t(lang, 'bathrooms')}</div>
                        </div>
                        <div>
                          <div className="font-bold text-slate-900">{unit.max_occupants}</div>
                          <div className="text-[10px] text-slate-500">{t(lang, 'maxOccupants')}</div>
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <div className="font-bold text-slate-900 tabular-nums">${unit.hourly_rate}</div>
                          <div className="text-[10px] text-slate-500">Hourly</div>
                        </div>
                        <div>
                          <div className="font-bold text-slate-900 tabular-nums">${unit.daily_rate}</div>
                          <div className="text-[10px] text-slate-500">Daily</div>
                        </div>
                        <div>
                          <div className="font-bold text-slate-900 tabular-nums">${unit.monthly_rate}</div>
                          <div className="text-[10px] text-slate-500">Monthly</div>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5 mb-5">
                    {(unit.amenities || []).slice(0, 4).map((am) => (
                      <span
                        key={am}
                        className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 text-[11px] font-medium"
                      >
                        {am}
                      </span>
                    ))}
                  </div>

                  <div className="mt-auto pt-3 border-t border-stone-100 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDetailUnit(unit);
                        setActivePhotoIdx(0);
                      }}
                      className="px-3 py-2 rounded-xl border border-stone-200 hover:bg-stone-50 text-xs font-semibold text-slate-700 transition"
                    >
                      {t(lang, 'viewDetails')}
                    </button>

                    {unit.category === 'apartment' ? (
                      <button
                        type="button"
                        disabled={unit.status !== 'Available'}
                        onClick={() => {
                          setApplyUnit(unit);
                          setAppSuccess(null);
                          setAppError('');
                        }}
                        className={`flex-1 px-3 py-2 rounded-xl text-xs font-semibold transition ${
                          unit.status === 'Available'
                            ? 'bg-emerald-900 hover:bg-emerald-800 text-white'
                            : 'bg-stone-100 text-stone-400 cursor-not-allowed'
                        }`}
                      >
                        {unit.status === 'Available'
                          ? t(lang, 'applyNow')
                          : `${unit.status} (${unit.next_available_date || 'N/A'})`}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setOfficeUnit(unit);
                          setOfficeResult(null);
                          setOfficeError('');
                        }}
                        className="flex-1 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition"
                      >
                        {t(lang, 'bookOffice')}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Hospitality Showcase: Restaurant & Tours Preview */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 mt-14 grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="bg-white rounded-2xl border border-stone-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
                <Utensils className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {lang === 'so' ? 'Makhaayadda & Kafateeriyada Jowhara' : 'Jowhara Restaurant & Cafeteria'}
                </h2>
                <p className="text-xs text-slate-500">
                  {lang === 'so'
                    ? 'Cunto toos loogu keeno guriga ama xafiiska (06:30 – 23:00)'
                    : 'Direct apartment & office delivery · Charge to Monthly Invoice or Pay Direct'}
                </p>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {menuPreview.slice(0, 4).map((m) => (
              <div key={m.id} className="p-3 rounded-xl bg-stone-50 border border-stone-200/70">
                <div className="flex justify-between items-start gap-2">
                  <div className="font-semibold text-sm text-slate-900">
                    {lang === 'so' ? m.name_so : m.name}
                  </div>
                  <span className="font-mono text-xs font-bold text-emerald-800">{fmtMoney(m.price)}</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1">{m.category}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-6">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {lang === 'so' ? 'Adeegga Dalxiiska, Airport-ka & Gaadiidka' : 'Airport Transfers & Curated Tours'}
              </h2>
              <p className="text-xs text-slate-500">
                {lang === 'so'
                  ? 'Soo qaadis Airport & dalxiisyo ammaan ah oo leh hage khibrad leh'
                  : 'Private airport transfers, vetted drivers & coastal tours'}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {tours.map((tour) => (
              <div key={tour.id} className="p-3 rounded-xl bg-stone-50 border border-stone-200/70">
                <div className="font-semibold text-xs text-slate-900">
                  {lang === 'so' ? tour.name_so : tour.name}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">{tour.duration_label}</div>
                <div className="font-mono text-xs font-bold text-amber-700 mt-1">
                  {tour.is_custom ? 'Custom' : fmtMoney(tour.price)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Unit Details, Gallery & Inventory Modal */}
      <Modal
        open={Boolean(detailUnit)}
        onClose={() => setDetailUnit(null)}
        title={detailUnit ? `${detailUnit.unit_number} — ${detailUnit.sub_type}` : ''}
        subtitle={detailUnit?.property_name}
      >
        {detailUnit && (
          <div className="space-y-5">
            <div>
              <div className="h-64 sm:h-72 rounded-xl overflow-hidden bg-stone-100 mb-2">
                <img
                  src={detailUnit.photos?.[activePhotoIdx] || '/images/apartment-living.jpg'}
                  alt={detailUnit.unit_number}
                  className="w-full h-full object-cover"
                />
              </div>
              {detailUnit.photos && detailUnit.photos.length > 1 && (
                <div className="flex gap-2">
                  {detailUnit.photos.map((src, idx) => (
                    <button
                      key={src + idx}
                      type="button"
                      onClick={() => setActivePhotoIdx(idx)}
                      className={`h-14 w-20 rounded-lg overflow-hidden border-2 ${
                        idx === activePhotoIdx ? 'border-emerald-700' : 'border-transparent'
                      }`}
                    >
                      <img src={src} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-stone-50 p-3 rounded-xl">
              <div>
                <span className="text-slate-500 block">Daily Rate</span>
                <span className="font-bold text-slate-900">{fmtMoney(detailUnit.daily_rate)}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Weekly Rate</span>
                <span className="font-bold text-slate-900">{fmtMoney(detailUnit.weekly_rate)}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Monthly Rate</span>
                <span className="font-bold text-emerald-800">{fmtMoney(detailUnit.monthly_rate)}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Security Deposit</span>
                <span className="font-bold text-slate-900">{fmtMoney(detailUnit.security_deposit)}</span>
              </div>
            </div>

            <div>
              <h4 className="text-sm font-bold text-slate-900 mb-2">
                {lang === 'so' ? 'Alaabta Guriga Ku Jirta (Inventory)' : 'Included Furniture & Equipment Inventory'}
              </h4>
              {detailUnit.inventory && detailUnit.inventory.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {detailUnit.inventory.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between px-3 py-2 rounded-lg border border-stone-200 text-xs"
                    >
                      <span className="font-medium text-slate-800">{item.item_name}</span>
                      <span className="font-mono text-slate-500">x{item.quantity}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Standard executive furnishing & utilities included.</p>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Online Rental Application Modal (Tenant A + Guarantor B + Optional Airport Transfer) */}
      <Modal
        open={Boolean(applyUnit)}
        onClose={() => setApplyUnit(null)}
        title={
          applyUnit
            ? `${lang === 'so' ? 'Codsiga Kirada Online' : 'Online Rental Application'} — ${applyUnit.unit_number}`
            : ''
        }
        subtitle={`${applyUnit?.sub_type} · ${fmtMoney(applyUnit?.monthly_rate)} / mo · Deposit ${fmtMoney(applyUnit?.security_deposit)}`}
        maxWidth="max-w-4xl"
      >
        {appSuccess ? (
          <div className="text-center py-6 space-y-4">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-bold text-slate-900">
              {lang === 'so' ? 'Codsigaaga waa la diray!' : 'Application Submitted Successfully!'}
            </h3>
            <p className="text-sm text-slate-600">
              Reference Code:{' '}
              <span className="font-mono font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded">
                {appSuccess.ref_code}
              </span>
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Management will review your tenant & guarantor details, issue your Rent + Security Deposit invoice, and activate your Resident Portal once checked in.
            </p>
            <button
              type="button"
              onClick={() => {
                setTrackCode(appSuccess.ref_code);
                setApplyUnit(null);
                setTrackerOpen(true);
              }}
              className="px-5 py-2.5 rounded-xl bg-emerald-900 text-white text-sm font-semibold"
            >
              Track Application Progress
            </button>
          </div>
        ) : (
          <form onSubmit={handleApplicationSubmit} className="space-y-6">
            {appError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
                {appError}
              </div>
            )}

            {/* Section A: Tenant Information */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 border-b border-stone-200 pb-2">
                <Users className="w-4 h-4 text-emerald-800" />
                <h4 className="font-bold text-sm text-slate-900">
                  A. {lang === 'so' ? 'Xogta Macmiilka (Tenant Information)' : 'Tenant Information (All Required unless noted)'}
                </h4>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Full Name *</label>
                  <input
                    required
                    value={appForm.full_name}
                    onChange={(e) => setAppForm({ ...appForm, full_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                    placeholder="e.g. Mohamed Ahmed"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Phone / WhatsApp *</label>
                  <input
                    required
                    value={appForm.phone}
                    onChange={(e) => setAppForm({ ...appForm, phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                    placeholder="+252 61 ..."
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Email (Optional)</label>
                  <input
                    type="email"
                    value={appForm.email}
                    onChange={(e) => setAppForm({ ...appForm, email: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                    placeholder="name@example.com"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Nationality *</label>
                  <input
                    required
                    value={appForm.nationality}
                    onChange={(e) => setAppForm({ ...appForm, nationality: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">ID Type *</label>
                  <select
                    value={appForm.id_type}
                    onChange={(e) => setAppForm({ ...appForm, id_type: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                  >
                    <option value="Passport">Passport</option>
                    <option value="National ID">National ID</option>
                    <option value="Government ID">Government ID</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Passport / ID Number *</label>
                  <input
                    required
                    value={appForm.id_number}
                    onChange={(e) => setAppForm({ ...appForm, id_number: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
                    placeholder="P12345678"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Current Address *</label>
                  <input
                    required
                    value={appForm.current_address}
                    onChange={(e) => setAppForm({ ...appForm, current_address: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Workplace / Occupation *</label>
                  <input
                    required
                    value={appForm.workplace}
                    onChange={(e) => setAppForm({ ...appForm, workplace: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Emergency Contact *</label>
                  <input
                    required
                    value={appForm.emergency_contact}
                    onChange={(e) => setAppForm({ ...appForm, emergency_contact: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                    placeholder="Name & Phone"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Move-in Date *</label>
                  <input
                    type="date"
                    required
                    value={appForm.move_in_date}
                    onChange={(e) => setAppForm({ ...appForm, move_in_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    {lang === 'so' ? 'Muddada (Bilo ama Maalmo) *' : 'Stay Duration (Months / Days) *'}
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={appForm.stay_unit}
                      onChange={(e) =>
                        setAppForm({ ...appForm, stay_unit: e.target.value as 'months' | 'days', stay_count: 1 })
                      }
                      className="px-2.5 py-2 rounded-lg border border-stone-200 bg-white font-semibold"
                    >
                      <option value="months">{lang === 'so' ? 'Bilo (Months)' : 'Months'}</option>
                      <option value="days">{lang === 'so' ? 'Maalmo (Days)' : 'Days'}</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={appForm.stay_unit === 'days' ? 365 : 36}
                      required
                      value={appForm.stay_count}
                      onChange={(e) =>
                        setAppForm({
                          ...appForm,
                          stay_count: Math.max(1, Number(e.target.value)),
                          lease_duration_months:
                            appForm.stay_unit === 'days'
                              ? Math.max(1, Math.ceil(Number(e.target.value) / 30))
                              : Math.max(1, Number(e.target.value)),
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {[
                      { label: '1 Mo', unit: 'months' as const, count: 1 },
                      { label: '2 Mo', unit: 'months' as const, count: 2 },
                      { label: '3 Mo', unit: 'months' as const, count: 3 },
                      { label: '7 Days', unit: 'days' as const, count: 7 },
                      { label: '15 Days', unit: 'days' as const, count: 15 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          setAppForm({
                            ...appForm,
                            stay_unit: preset.unit,
                            stay_count: preset.count,
                            lease_duration_months:
                              preset.unit === 'days' ? Math.max(1, Math.ceil(preset.count / 30)) : preset.count,
                          })
                        }
                        className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                          appForm.stay_unit === preset.unit && appForm.stay_count === preset.count
                            ? 'bg-emerald-900 text-white border-emerald-900'
                            : 'bg-stone-50 border-stone-200 text-slate-600'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Occupants Count (Max {applyUnit?.max_occupants}) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={applyUnit?.max_occupants || 6}
                    required
                    value={appForm.occupants_count}
                    onChange={(e) =>
                      setAppForm({ ...appForm, occupants_count: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Tenant Photo *</label>
                  <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-stone-300 cursor-pointer hover:bg-stone-50">
                    <Upload className="w-3.5 h-3.5 text-emerald-700" />
                    <span className="truncate text-slate-600">Upload Photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (f) setAppForm({ ...appForm, photo_url: await fileToDataUrl(f) });
                      }}
                    />
                  </label>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Passport / ID Document Upload *</label>
                  <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-stone-300 cursor-pointer hover:bg-stone-50">
                    <Upload className="w-3.5 h-3.5 text-emerald-700" />
                    <span className="truncate text-slate-600">
                      {appForm.id_document_url ? `✓ ${appForm.id_document_url.slice(0, 24)}` : 'Upload Passport / ID *'}
                    </span>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (f) setAppForm({ ...appForm, id_document_url: await fileToDataUrl(f) });
                      }}
                    />
                  </label>
                </div>
              </div>

              {/* Auto-Calculated Price Summary for Customer */}
              {applyUnit && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1 text-xs">
                  <div className="font-bold text-emerald-950">
                    {lang === 'so' ? 'Xisaabta Qiimaha (Auto-Calculated)' : 'Automatic Stay Price Breakdown'}
                  </div>
                  <div className="flex justify-between text-slate-700">
                    <span>Rent ({estimateApartmentRent().label})</span>
                    <strong className="font-mono">{fmtMoney(estimateApartmentRent().rent)}</strong>
                  </div>
                  <div className="flex justify-between text-slate-700">
                    <span>Security Deposit (Refundable Trust)</span>
                    <strong className="font-mono">{fmtMoney(estimateApartmentRent().deposit)}</strong>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t border-emerald-200 text-sm font-bold text-emerald-950">
                    <span>Total Initial Move-in Amount</span>
                    <span className="font-mono">{fmtMoney(estimateApartmentRent().total)}</span>
                  </div>
                </div>
              )}

              {appForm.occupants_count > 1 && (
                <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 space-y-2">
                  <div className="text-xs font-bold text-slate-800">
                    Co-Occupants Details (Required for {appForm.occupants_count} occupants)
                  </div>
                  {appForm.co_occupants.map((co, idx) => (
                    <div key={idx} className="grid grid-cols-3 gap-2 text-xs">
                      <input
                        required
                        placeholder="Full Name"
                        value={co.name}
                        onChange={(e) => {
                          const next = [...appForm.co_occupants];
                          next[idx].name = e.target.value;
                          setAppForm({ ...appForm, co_occupants: next });
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white"
                      />
                      <input
                        required
                        placeholder="Relationship"
                        value={co.relation}
                        onChange={(e) => {
                          const next = [...appForm.co_occupants];
                          next[idx].relation = e.target.value;
                          setAppForm({ ...appForm, co_occupants: next });
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white"
                      />
                      <input
                        required
                        placeholder="ID / Passport No"
                        value={co.id}
                        onChange={(e) => {
                          const next = [...appForm.co_occupants];
                          next[idx].id = e.target.value;
                          setAppForm({ ...appForm, co_occupants: next });
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white"
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setAppForm({
                        ...appForm,
                        co_occupants: [...appForm.co_occupants, { name: '', relation: '', id: '' }],
                      })
                    }
                    className="text-xs font-semibold text-emerald-800 hover:underline"
                  >
                    + Add Co-Occupant
                  </button>
                </div>
              )}
            </div>

            {/* Section B: Guarantor Information */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 border-b border-stone-200 pb-2">
                <ShieldCheck className="w-4 h-4 text-amber-700" />
                <h4 className="font-bold text-sm text-slate-900">
                  B. {lang === 'so' ? 'Xogta Damiinka (Guarantor Information)' : 'Guarantor Information (Required)'}
                </h4>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Guarantor Full Name *</label>
                  <input
                    required
                    value={appForm.guarantor_name}
                    onChange={(e) => setAppForm({ ...appForm, guarantor_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Guarantor Phone *</label>
                  <input
                    required
                    value={appForm.guarantor_phone}
                    onChange={(e) => setAppForm({ ...appForm, guarantor_phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Guarantor ID Number *</label>
                  <input
                    required
                    value={appForm.guarantor_id_number}
                    onChange={(e) => setAppForm({ ...appForm, guarantor_id_number: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Guarantor Address *</label>
                  <input
                    required
                    value={appForm.guarantor_address}
                    onChange={(e) => setAppForm({ ...appForm, guarantor_address: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Relationship *</label>
                  <input
                    required
                    value={appForm.guarantor_relationship}
                    onChange={(e) => setAppForm({ ...appForm, guarantor_relationship: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                    placeholder="Brother, Employer..."
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Guarantor ID Upload *</label>
                  <input
                    type="file"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setAppForm({ ...appForm, guarantor_id_doc_url: f.name });
                    }}
                    className="w-full text-xs text-slate-600"
                  />
                </div>
              </div>
              <label className="flex items-start gap-2 text-xs text-slate-700 bg-amber-50/70 p-3 rounded-xl border border-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={appForm.guarantor_consent}
                  onChange={(e) => setAppForm({ ...appForm, guarantor_consent: e.target.checked })}
                  className="mt-0.5"
                />
                <span>
                  {lang === 'so'
                    ? 'Waxaan xaqiijinayaa in damiinku oggolaaday masuuliyadda heshiiskan kirada iyo alaabta guriga.'
                    : 'I confirm that the Guarantor has consented to guarantee this lease agreement, rent payments, and apartment inventory responsibility.'}
                </span>
              </label>
            </div>

            {/* Optional Airport Transfer */}
            <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-3">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={appForm.airport_pickup_requested}
                  onChange={(e) =>
                    setAppForm({ ...appForm, airport_pickup_requested: e.target.checked })
                  }
                />
                <Plane className="w-4 h-4 text-emerald-700" />
                <span>
                  {lang === 'so'
                    ? 'Ku dar Adeegga Soo Qaadista Airport-ka ($20 optional)'
                    : 'Add Optional Airport Pickup Service ($20)'}
                </span>
              </label>

              {appForm.airport_pickup_requested && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <input
                    placeholder="Airline (e.g. Turkish)"
                    value={appForm.airport_pickup.airline}
                    onChange={(e) =>
                      setAppForm({
                        ...appForm,
                        airport_pickup: { ...appForm.airport_pickup, airline: e.target.value },
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white"
                  />
                  <input
                    placeholder="Flight No (e.g. TK686)"
                    value={appForm.airport_pickup.flightNumber}
                    onChange={(e) =>
                      setAppForm({
                        ...appForm,
                        airport_pickup: { ...appForm.airport_pickup, flightNumber: e.target.value },
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white"
                  />
                  <input
                    type="datetime-local"
                    value={appForm.airport_pickup.arrivalDatetime}
                    onChange={(e) =>
                      setAppForm({
                        ...appForm,
                        airport_pickup: { ...appForm.airport_pickup, arrivalDatetime: e.target.value },
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white"
                  />
                  <select
                    value={appForm.airport_pickup.vehicleType}
                    onChange={(e) =>
                      setAppForm({
                        ...appForm,
                        airport_pickup: { ...appForm.airport_pickup, vehicleType: e.target.value },
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white"
                  >
                    <option value="Executive Sedan">Executive Sedan</option>
                    <option value="SUV 4x4">SUV 4x4</option>
                    <option value="Minivan">Minivan</option>
                  </select>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setApplyUnit(null)}
                className="px-4 py-2 rounded-xl border border-stone-200 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={appSubmitting}
                className="px-6 py-2.5 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold"
              >
                {appSubmitting ? 'Submitting...' : 'Submit Rental Application'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Serviced Office Booking Calendar Modal */}
      <Modal
        open={Boolean(officeUnit)}
        onClose={() => setOfficeUnit(null)}
        title={officeUnit ? `Reserve ${officeUnit.sub_type} (${officeUnit.unit_number})` : ''}
        subtitle="Automatic double-booking protection & instant billing"
      >
        {officeResult ? (
          <div className="text-center py-6 space-y-3">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
            <h4 className="text-lg font-bold">Office Slot Reserved!</h4>
            <p className="text-sm text-slate-600">
              Booking Code: <span className="font-mono font-bold">{officeResult.booking_code}</span> · Total:{' '}
              <span className="font-bold text-emerald-800">{fmtMoney(officeResult.total_amount)}</span>
            </p>
            <button
              type="button"
              onClick={() => setOfficeUnit(null)}
              className="px-5 py-2 rounded-xl bg-emerald-900 text-white text-xs font-semibold"
            >
              Done
            </button>
          </div>
        ) : (
          officeUnit && (
            <form onSubmit={handleOfficeBook} className="space-y-4 text-xs">
              {officeError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-medium">
                  {officeError}
                </div>
              )}

              {/* Existing Calendar Bookings */}
              <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                <div className="font-bold text-slate-800 flex items-center gap-1.5 mb-2">
                  <Calendar className="w-3.5 h-3.5 text-amber-600" />
                  Existing Reserved Slots (Conflict Guard Active)
                </div>
                {officeUnit.office_bookings && officeUnit.office_bookings.length > 0 ? (
                  <div className="space-y-1">
                    {officeUnit.office_bookings.map((slot) => (
                      <div key={slot.id} className="flex justify-between text-[11px] text-slate-600 font-mono">
                        <span>{slot.booking_code}</span>
                        <span>
                          {slot.start_datetime.replace('T', ' ')} → {slot.end_datetime.replace('T', ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-emerald-700">No upcoming conflicts — full calendar open.</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Full Name *</label>
                  <input
                    required
                    value={officeForm.customer_name}
                    onChange={(e) => setOfficeForm({ ...officeForm, customer_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Phone / WhatsApp *</label>
                  <input
                    required
                    value={officeForm.customer_phone}
                    onChange={(e) => setOfficeForm({ ...officeForm, customer_phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Company / Organization</label>
                  <input
                    value={officeForm.company_name}
                    onChange={(e) => setOfficeForm({ ...officeForm, company_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Passport / National ID Number *</label>
                  <input
                    required
                    placeholder="e.g. P1234567"
                    value={officeForm.customer_id_number}
                    onChange={(e) => setOfficeForm({ ...officeForm, customer_id_number: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Passport / ID Document Upload *</label>
                  <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-stone-300 cursor-pointer hover:bg-stone-50">
                    <Upload className="w-3.5 h-3.5 text-emerald-700" />
                    <span className="truncate text-slate-600">
                      {officeForm.customer_id_doc_url ? 'Document Uploaded ✓' : 'Upload Passport / ID *'}
                    </span>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (f) setOfficeForm({ ...officeForm, customer_id_doc_url: await fileToDataUrl(f) });
                      }}
                    />
                  </label>
                </div>
                <div>
                  <label className="font-semibold block mb-1">Billing Rate Plan *</label>
                  <select
                    value={officeForm.rate_type}
                    onChange={(e) =>
                      setOfficeForm({ ...officeForm, rate_type: e.target.value as any })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                  >
                    <option value="hourly">Hourly ({fmtMoney(officeUnit.hourly_rate)}/hr)</option>
                    <option value="daily">Daily ({fmtMoney(officeUnit.daily_rate)}/day)</option>
                    <option value="weekly">Weekly ({fmtMoney(officeUnit.weekly_rate)}/wk)</option>
                    <option value="monthly">Monthly ({fmtMoney(officeUnit.monthly_rate)}/mo)</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold block mb-1">Start Date & Time *</label>
                  <input
                    type="datetime-local"
                    required
                    value={officeForm.start_datetime}
                    onChange={(e) => setOfficeForm({ ...officeForm, start_datetime: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">End Date & Time *</label>
                  <input
                    type="datetime-local"
                    required
                    value={officeForm.end_datetime}
                    onChange={(e) => setOfficeForm({ ...officeForm, end_datetime: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 space-y-2">
                <div className="font-bold text-slate-800">Extra Office Services</div>
                <div className="flex flex-wrap gap-4">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={officeForm.internet}
                      onChange={(e) => setOfficeForm({ ...officeForm, internet: e.target.checked })}
                    />
                    Dedicated Fiber WiFi (+$5)
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={officeForm.printing}
                      onChange={(e) => setOfficeForm({ ...officeForm, printing: e.target.checked })}
                    />
                    Printing & Scanning (+$5)
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={officeForm.refreshments}
                      onChange={(e) =>
                        setOfficeForm({ ...officeForm, refreshments: e.target.checked })
                      }
                    />
                    Tea, Coffee & Water (+$10)
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                <span className="font-semibold text-emerald-900">Estimated Total Invoice</span>
                <span className="text-lg font-bold font-mono text-emerald-900">
                  {fmtMoney(estimateOfficePrice())}
                </span>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                >
                  Confirm Office Reservation
                </button>
              </div>
            </form>
          )
        )}
      </Modal>

      {/* Application 10-Step Tracker Modal */}
      <Modal
        open={trackerOpen}
        onClose={() => setTrackerOpen(false)}
        title={t(lang, 'trackApplication')}
        subtitle="Check real-time onboarding progress across all 10 approval & check-in stages"
      >
        <form onSubmit={handleTrackApplication} className="flex gap-2 mb-5">
          <input
            value={trackCode}
            onChange={(e) => setTrackCode(e.target.value)}
            placeholder="e.g. APP-2026-002"
            className="flex-1 px-3 py-2 rounded-xl border border-stone-200 text-sm font-mono"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-emerald-900 text-white text-sm font-semibold"
          >
            Track
          </button>
        </form>
        {trackError && <p className="text-xs text-rose-600 mb-3">{trackError}</p>}
        {trackedApp && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 flex flex-wrap justify-between items-center gap-2">
              <div>
                <div className="font-mono text-xs text-slate-500">{trackedApp.ref_code}</div>
                <div className="font-bold text-slate-900">
                  {trackedApp.full_name} — Unit {trackedApp.unit_number}
                </div>
                <div className="text-xs text-slate-500">
                  Move-in: {trackedApp.move_in_date} · {trackedApp.lease_duration_months} months
                </div>
              </div>
              <StatusBadge status={trackedApp.status} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {WORKFLOW_STEPS_EN.map((label, idx) => {
                const stepNum = idx + 1;
                const done = stepNum <= Number(trackedApp.workflow_step);
                return (
                  <div
                    key={label}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs ${
                      done
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900 font-semibold'
                        : 'bg-white border-stone-200 text-slate-400'
                    }`}
                  >
                    <CheckCircle2 className={`w-4 h-4 ${done ? 'text-emerald-600' : 'text-stone-300'}`} />
                    <span>{label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
