import React, { useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Droplets,
  Edit3,
  Eye,
  EyeOff,
  FileSearch,
  Plus,
  Upload,
  Zap,
} from 'lucide-react';
import type { Property, Unit } from '../../types';
import { apiRequest } from '../../api/client';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';
import { fileToDataUrl, fmtMoney } from '../../utils/export';

interface PanelProps {
  token: string;
  units: Unit[];
  properties: Property[];
  onRefresh: () => void;
  setBanner: (msg: string) => void;
}

export function AdminUnitsPanel({ token, units, properties, onRefresh, setBanner }: PanelProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [editingUnit, setEditingUnit] = useState<Unit | null>(null);
  const [editForm, setEditForm] = useState({
    unit_number: '',
    category: 'apartment',
    sub_type: '2BR',
    tier: 'Normal',
    floor: 1,
    bedrooms: 2,
    bathrooms: 2,
    max_occupants: 4,
    hourly_rate: 0,
    daily_rate: 0,
    weekly_rate: 0,
    monthly_rate: 0,
    security_deposit: 0,
    status: 'Available',
    available_from: '',
    next_available_date: '',
    description_en: '',
    amenities: ['High-Speed WiFi', 'AC'] as string[],
    photos: [] as string[],
  });

  const AMENITY_OPTIONS = [
    'High-Speed WiFi',
    'AC',
    'Smart TV',
    'Full Kitchen',
    'Washing Machine',
    'Backup Power',
    'Parking',
    'Balcony',
    '24/7 Security',
    'Housekeeping',
  ];

  const [form, setForm] = useState({
    property_id: properties[0]?.id || 1,
    unit_number: '',
    category: 'apartment',
    sub_type: '2BR',
    tier: 'Normal',
    floor: 1,
    bedrooms: 2,
    bathrooms: 2,
    max_occupants: 4,
    hourly_rate: 15,
    daily_rate: 45,
    weekly_rate: 220,
    monthly_rate: 550,
    security_deposit: 550,
    available_from: new Date().toISOString().slice(0, 10),
    next_available_date: new Date().toISOString().slice(0, 10),
    amenities: ['High-Speed WiFi', 'AC', 'Smart TV'] as string[],
    photos: [] as string[],
  });

  async function handleMultiImageUpload(
    files: FileList | null,
    currentPhotos: string[],
    setter: (next: string[]) => void
  ) {
    if (!files || files.length === 0) return;
    const urls: string[] = [];
    for (const file of Array.from(files)) {
      urls.push(await fileToDataUrl(file));
    }
    setter([...currentPhotos, ...urls]);
  }

  async function addUnit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/units', { method: 'POST', token, body: form });
      setBanner(`Unit ${form.unit_number} added!`);
      setShowAdd(false);
      setForm({ ...form, unit_number: '', photos: [] });
      onRefresh();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  async function saveUnitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUnit) return;
    try {
      await apiRequest(`/api/admin/units/${editingUnit.id}`, {
        method: 'PATCH',
        token,
        body: editForm,
      });
      setBanner(`Updated ${editForm.unit_number} successfully.`);
      setEditingUnit(null);
      onRefresh();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  async function changeStatus(unitId: number, status: string) {
    try {
      await apiRequest(`/api/admin/units/${unitId}`, {
        method: 'PATCH',
        token,
        body: { status },
      });
      setBanner(`Unit status updated to ${status}.`);
      onRefresh();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <h2 className="font-bold text-lg text-slate-900">Jowhara Apartment 2 — Apartments & Serviced Offices</h2>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowAdd(!showAdd)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-900 text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" /> Add Apartment / Office
          </button>
        </div>
      </div>

      {showAdd && (
        <form onSubmit={addUnit} className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="font-semibold block mb-1">Unit No *</label>
              <input
                required
                placeholder="e.g. A-302 / O-306"
                value={form.unit_number}
                onChange={(e) => setForm({ ...form, unit_number: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Category *</label>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm({
                    ...form,
                    category: e.target.value,
                    sub_type: e.target.value === 'office' ? 'Private Office' : '2BR',
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              >
                <option value="apartment">Furnished Apartment</option>
                <option value="office">Serviced Office</option>
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">Type (e.g. 2BR / Office)</label>
              <input
                required
                placeholder="2BR / Private Office"
                value={form.sub_type}
                onChange={(e) => setForm({ ...form, sub_type: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Tier (VIP / Normal)</label>
              <select
                value={form.tier}
                onChange={(e) => setForm({ ...form, tier: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              >
                <option value="Normal">Normal</option>
                <option value="VIP">VIP</option>
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">Monthly Rate ($)</label>
              <input
                type="number"
                value={form.monthly_rate}
                onChange={(e) => setForm({ ...form, monthly_rate: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Weekly Rate ($)</label>
              <input
                type="number"
                value={form.weekly_rate}
                onChange={(e) => setForm({ ...form, weekly_rate: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Daily Rate ($)</label>
              <input
                type="number"
                value={form.daily_rate}
                onChange={(e) => setForm({ ...form, daily_rate: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Security Deposit ($)</label>
              <input
                type="number"
                value={form.security_deposit}
                onChange={(e) => setForm({ ...form, security_deposit: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Bedrooms</label>
              <input
                type="number"
                min={0}
                value={form.bedrooms}
                onChange={(e) => setForm({ ...form, bedrooms: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Bathrooms</label>
              <input
                type="number"
                min={1}
                value={form.bathrooms}
                onChange={(e) => setForm({ ...form, bathrooms: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Max Guests</label>
              <input
                type="number"
                min={1}
                value={form.max_occupants}
                onChange={(e) => setForm({ ...form, max_occupants: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Floor</label>
              <input
                type="number"
                min={0}
                value={form.floor}
                onChange={(e) => setForm({ ...form, floor: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
          </div>

          <div>
            <div className="font-semibold mb-1.5">Amenities (WiFi, AC, Smart TV, Kitchen, etc.)</div>
            <div className="flex flex-wrap gap-1.5">
              {AMENITY_OPTIONS.map((am) => {
                const checked = form.amenities.includes(am);
                return (
                  <label key={am} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer ${
                    checked ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold' : 'bg-stone-50 border-stone-200 text-slate-600'
                  }`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...form.amenities, am]
                          : form.amenities.filter((x) => x !== am);
                        setForm({ ...form, amenities: next });
                      }}
                    />
                    {am}
                  </label>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-stone-300 cursor-pointer hover:bg-stone-50">
              <Upload className="w-4 h-4 text-emerald-700" />
              <span>
                Upload Apartment / Office Images (Optional — 1 or multiple photos)
                {form.photos.length > 0 ? ` — ${form.photos.length} selected ✓` : ''}
              </span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => handleMultiImageUpload(e.target.files, form.photos, (photos) => setForm({ ...form, photos }))}
              />
            </label>
            {form.photos.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {form.photos.map((src, idx) => (
                  <div key={idx} className="relative w-16 h-16 rounded-lg overflow-hidden border border-stone-200">
                    <img src={src} alt="" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, photos: form.photos.filter((_, i) => i !== idx) })}
                      className="absolute top-0.5 right-0.5 bg-rose-600 text-white rounded-full w-4 h-4 text-[10px] leading-none"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-900 text-white font-semibold">
            Save Unit
          </button>
        </form>
      )}

      <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-stone-50 text-slate-500 border-b border-stone-200">
            <tr>
              <th className="p-3 text-left">Unit</th>
              <th className="p-3 text-left">Category / Tier</th>
              <th className="p-3 text-right">Monthly / Weekly / Daily</th>
              <th className="p-3 text-right">Deposit</th>
              <th className="p-3 text-left">Use Between</th>
              <th className="p-3 text-left">Status</th>
              <th className="p-3 text-left">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {units.map((u) => (
              <tr key={u.id} className="hover:bg-stone-50/70">
                <td className="p-3 font-mono font-bold text-slate-900">
                  {u.unit_number}
                  <div className="text-[10px] font-sans font-normal text-slate-400">
                    {(u.photos || []).length} photo(s)
                  </div>
                </td>
                <td className="p-3">
                  <span className="capitalize font-semibold">{u.category}</span> · {u.sub_type}{' '}
                  <span className={`ml-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                    (u.tier || 'Normal') === 'VIP' ? 'bg-amber-100 text-amber-900' : 'bg-stone-100 text-slate-700'
                  }`}>
                    {u.tier || 'Normal'}
                  </span>
                </td>
                <td className="p-3 text-right font-mono">
                  {fmtMoney(u.monthly_rate)} / {fmtMoney(u.weekly_rate)} / {fmtMoney(u.daily_rate)}
                </td>
                <td className="p-3 text-right font-mono">{fmtMoney(u.security_deposit)}</td>
                <td className="p-3 font-mono text-[11px] text-slate-600">
                  {u.available_from || '-'} → {u.next_available_date || '-'}
                </td>
                <td className="p-3"><StatusBadge status={u.status} /></td>
                <td className="p-3 flex items-center gap-2">
                  <select
                    value={u.status}
                    onChange={(e) => changeStatus(u.id, e.target.value)}
                    className="px-2 py-1 rounded-lg border border-stone-200 text-xs bg-white"
                  >
                    <option value="Available">Available</option>
                    <option value="Occupied">Occupied</option>
                    <option value="Reserved">Reserved</option>
                    <option value="Cleaning">Cleaning</option>
                    <option value="Maintenance">Maintenance</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingUnit(u);
                      setEditForm({
                        unit_number: u.unit_number,
                        category: u.category,
                        sub_type: u.sub_type,
                        tier: u.tier || 'Normal',
                        floor: u.floor,
                        bedrooms: u.bedrooms,
                        bathrooms: u.bathrooms,
                        max_occupants: u.max_occupants,
                        hourly_rate: u.hourly_rate,
                        daily_rate: u.daily_rate,
                        weekly_rate: u.weekly_rate,
                        monthly_rate: u.monthly_rate,
                        security_deposit: u.security_deposit,
                        status: u.status,
                        available_from: u.available_from || '',
                        next_available_date: u.next_available_date || '',
                        description_en: u.description_en || '',
                        amenities: u.amenities || [],
                        photos: u.photos || [],
                      });
                    }}
                    className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-100"
                    title="Edit All Unit Fields"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-slate-600" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm(`Delete unit ${u.unit_number}?`)) return;
                      try {
                        await apiRequest(`/api/admin/units/${u.id}`, { method: 'DELETE', token });
                        setBanner(`Deleted unit ${u.unit_number}.`);
                        onRefresh();
                      } catch (err) {
                        setBanner((err as Error).message);
                      }
                    }}
                    className="px-2 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-[11px] font-semibold"
                    title="Delete Unit"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(editingUnit)}
        onClose={() => setEditingUnit(null)}
        title={`Edit Unit — ${editingUnit?.unit_number}`}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={saveUnitEdit} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-semibold block mb-1">Unit Number</label>
              <input
                required
                value={editForm.unit_number}
                onChange={(e) => setEditForm({ ...editForm, unit_number: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Category</label>
              <select
                value={editForm.category}
                onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              >
                <option value="apartment">Apartment</option>
                <option value="office">Office</option>
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">Type / Sub-Type</label>
              <input
                required
                value={editForm.sub_type}
                onChange={(e) => setEditForm({ ...editForm, sub_type: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Tier (VIP / Normal)</label>
              <select
                value={editForm.tier}
                onChange={(e) => setEditForm({ ...editForm, tier: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              >
                <option value="Normal">Normal</option>
                <option value="VIP">VIP</option>
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">Monthly Rate ($)</label>
              <input
                type="number"
                value={editForm.monthly_rate}
                onChange={(e) => setEditForm({ ...editForm, monthly_rate: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Weekly Rate ($)</label>
              <input
                type="number"
                value={editForm.weekly_rate}
                onChange={(e) => setEditForm({ ...editForm, weekly_rate: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Daily Rate ($)</label>
              <input
                type="number"
                value={editForm.daily_rate}
                onChange={(e) => setEditForm({ ...editForm, daily_rate: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Hourly Rate ($)</label>
              <input
                type="number"
                value={editForm.hourly_rate}
                onChange={(e) => setEditForm({ ...editForm, hourly_rate: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Security Deposit ($)</label>
              <input
                type="number"
                value={editForm.security_deposit}
                onChange={(e) => setEditForm({ ...editForm, security_deposit: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Status</label>
              <select
                value={editForm.status}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              >
                <option value="Available">Available</option>
                <option value="Occupied">Occupied</option>
                <option value="Reserved">Reserved</option>
                <option value="Cleaning">Cleaning</option>
                <option value="Maintenance">Maintenance</option>
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">Use Between (From)</label>
              <input
                type="date"
                value={editForm.available_from}
                onChange={(e) => setEditForm({ ...editForm, available_from: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Use Between (To / Next Available)</label>
              <input
                type="date"
                value={editForm.next_available_date}
                onChange={(e) => setEditForm({ ...editForm, next_available_date: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Bedrooms</label>
              <input
                type="number"
                min={0}
                value={editForm.bedrooms}
                onChange={(e) => setEditForm({ ...editForm, bedrooms: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Bathrooms</label>
              <input
                type="number"
                min={1}
                value={editForm.bathrooms}
                onChange={(e) => setEditForm({ ...editForm, bathrooms: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Max Guests</label>
              <input
                type="number"
                min={1}
                value={editForm.max_occupants}
                onChange={(e) => setEditForm({ ...editForm, max_occupants: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
          </div>

          <div>
            <div className="font-semibold mb-1.5">Amenities (WiFi, AC, Smart TV, etc.)</div>
            <div className="flex flex-wrap gap-1.5">
              {AMENITY_OPTIONS.map((am) => {
                const checked = editForm.amenities.includes(am);
                return (
                  <label key={am} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border cursor-pointer ${
                    checked ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold' : 'bg-stone-50 border-stone-200 text-slate-600'
                  }`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...editForm.amenities, am]
                          : editForm.amenities.filter((x) => x !== am);
                        setEditForm({ ...editForm, amenities: next });
                      }}
                    />
                    {am}
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label className="font-semibold block mb-1">Description</label>
            <textarea
              rows={2}
              value={editForm.description_en}
              onChange={(e) => setEditForm({ ...editForm, description_en: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-stone-200"
            />
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-stone-300 cursor-pointer hover:bg-stone-50">
              <Upload className="w-4 h-4 text-emerald-700" />
              <span>Upload / Add Photos (Optional)</span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => handleMultiImageUpload(e.target.files, editForm.photos, (photos) => setEditForm({ ...editForm, photos }))}
              />
            </label>
            {editForm.photos.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {editForm.photos.map((src, idx) => (
                  <div key={idx} className="relative w-14 h-14 rounded-lg overflow-hidden border border-stone-200">
                    <img src={src} alt="" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setEditForm({ ...editForm, photos: editForm.photos.filter((_, i) => i !== idx) })}
                      className="absolute top-0.5 right-0.5 bg-rose-600 text-white rounded-full w-4 h-4 text-[10px] leading-none"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button type="submit" className="px-5 py-2.5 rounded-xl bg-emerald-900 text-white font-semibold">
            Save All Changes
          </button>
        </form>
      </Modal>
    </div>
  );
}

export function AdminApplicationsPanel({
  token,
  appsData,
  onRevealToggle,
  revealed,
  onRefresh,
  setBanner,
}: {
  token: string;
  appsData: { canRevealPii: boolean; applications: any[] } | null;
  onRevealToggle: () => void;
  revealed: boolean;
  onRefresh: () => void;
  setBanner: (msg: string) => void;
}) {
  const [inspectApp, setInspectApp] = useState<any>(null);

  async function advance(appId: number, action: string) {
    try {
      const res = await apiRequest(`/api/admin/applications/${appId}/advance`, {
        method: 'POST',
        token,
        body: { action, payment_method: 'EVC Plus', electricity_reading: 100, water_reading: 20, keys_count: 2 },
      });
      setBanner(
        res.portal_username
          ? `Check-in complete! Resident Portal activated (username: ${res.portal_username}, password: Resident123!)`
          : `Application updated to: ${res.status}`
      );
      onRefresh();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <div>
          <h2 className="font-bold text-lg text-slate-900">Rental Applications & 10-Step Workflow</h2>
          <p className="text-xs text-slate-500">
            Encrypted ID & Guarantor vault — masked by default and logged when revealed.
          </p>
        </div>
        {appsData?.canRevealPii && (
          <button
            type="button"
            onClick={onRevealToggle}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200 bg-white text-xs font-semibold"
          >
            {revealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            {revealed ? 'Mask Sensitive IDs' : 'Reveal Encrypted IDs (Audited)'}
          </button>
        )}
      </div>

      <div className="space-y-3">
        {(appsData?.applications || []).map((a) => (
          <div key={a.id} className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3 text-xs">
            <div className="flex flex-wrap justify-between items-start gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-emerald-900">{a.ref_code}</span>
                  <StatusBadge status={a.status} />
                  <span className="px-2 py-0.5 rounded bg-stone-100 font-semibold">
                    Step {a.workflow_step} / 10
                  </span>
                </div>
                <h3 className="font-bold text-base text-slate-900 mt-1">
                  {a.full_name} → Unit {a.unit_number}
                </h3>
                <div className="text-slate-600 mt-0.5">
                  Phone: {a.phone} · Workplace: {a.workplace} · Move-in: {a.move_in_date} ({a.lease_duration_months} mo)
                </div>
              </div>
              <div className="text-right font-mono text-[11px] text-slate-600 space-y-1">
                <div>Tenant ID ({a.id_type}): <strong>{a.id_number_display}</strong></div>
                <div>Guarantor: <strong>{a.guarantor_name}</strong> ({a.guarantor_id_display})</div>
                <button
                  type="button"
                  onClick={() => setInspectApp(a)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-stone-100 hover:bg-stone-200 text-slate-800 font-sans font-semibold"
                >
                  <FileSearch className="w-3 h-3" /> Full Dossier
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-stone-100">
              {a.status === 'Pending Review' && (
                <>
                  <button
                    type="button"
                    onClick={() => advance(a.id, 'approve')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-900 text-white font-semibold"
                  >
                    Step 5: Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => advance(a.id, 'reject')}
                    className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold"
                  >
                    Reject
                  </button>
                </>
              )}
              {a.status === 'Approved' && (
                <button
                  type="button"
                  onClick={() => advance(a.id, 'generate_invoice')}
                  className="px-3 py-1.5 rounded-lg bg-indigo-700 text-white font-semibold"
                >
                  Step 6: Issue Rent & Deposit Invoice
                </button>
              )}
              {a.status === 'Invoiced' && (
                <button
                  type="button"
                  onClick={() => advance(a.id, 'verify_payment')}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold"
                >
                  Step 7: Verify Payment & Hold Deposit
                </button>
              )}
              {a.status === 'Paid' && (
                <button
                  type="button"
                  onClick={() => advance(a.id, 'sign_contract')}
                  className="px-3 py-1.5 rounded-lg bg-teal-700 text-white font-semibold"
                >
                  Step 8: Sign Lease Agreement
                </button>
              )}
              {a.status === 'Contract Signed' && (
                <button
                  type="button"
                  onClick={() => advance(a.id, 'complete_checkin')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-800 text-white font-semibold"
                >
                  Step 9–10: Handover Keys & Activate Portal
                </button>
              )}
              {a.status === 'Active' && (
                <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                  <CheckCircle2 className="w-4 h-4" /> Resident Portal Active & Checked In
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      <Modal
        open={Boolean(inspectApp)}
        onClose={() => setInspectApp(null)}
        title={`Applicant Dossier — ${inspectApp?.ref_code}`}
        subtitle={inspectApp?.full_name}
      >
        {inspectApp && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 bg-stone-50 p-4 rounded-xl">
              <div><span className="text-slate-500 block">Nationality</span><strong>{inspectApp.nationality}</strong></div>
              <div><span className="text-slate-500 block">Current Address</span><strong>{inspectApp.current_address}</strong></div>
              <div><span className="text-slate-500 block">Emergency Contact</span><strong>{inspectApp.emergency_contact}</strong></div>
              <div><span className="text-slate-500 block">ID File</span><strong className="font-mono">{inspectApp.id_document_url}</strong></div>
              <div><span className="text-slate-500 block">Guarantor Address</span><strong>{inspectApp.guarantor_address}</strong></div>
              <div><span className="text-slate-500 block">Guarantor Relationship</span><strong>{inspectApp.guarantor_relationship}</strong></div>
            </div>
            {inspectApp.co_occupants?.length > 0 && (
              <div>
                <h4 className="font-bold mb-1">Co-Occupants ({inspectApp.occupants_count} total)</h4>
                {inspectApp.co_occupants.map((co: any, i: number) => (
                  <div key={i} className="p-2 rounded bg-stone-50 border border-stone-200 mb-1">
                    {co.name} — {co.relation} ({co.id})
                  </div>
                ))}
              </div>
            )}
            {Boolean(inspectApp.airport_pickup_requested) && (
              <div className="p-3 rounded-xl bg-sky-50 border border-sky-200">
                <strong>Pre-booked Airport Transfer:</strong> {inspectApp.airport_pickup?.airline} {inspectApp.airport_pickup?.flightNumber} · {inspectApp.airport_pickup?.arrivalDatetime} ({inspectApp.airport_pickup?.vehicleType})
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export function AdminCheckInOutPanel({
  token,
  inspectionsData,
  onRefresh,
  setBanner,
}: {
  token: string;
  inspectionsData: { inspections: any[]; contracts: any[] } | null;
  onRefresh: () => void;
  setBanner: (msg: string) => void;
}) {
  const [selectedContractId, setSelectedContractId] = useState<number>(
    inspectionsData?.contracts?.[0]?.id || 1
  );
  const [comparison, setComparison] = useState<any>(null);
  const [itemStatuses, setItemStatuses] = useState<Record<string, string>>({});
  const [checkoutForm, setCheckoutForm] = useState({
    electricity_reading: 1420,
    water_reading: 102,
    keys_count: 2,
    damage_deduction: 0,
    missing_key_fee: 0,
    meter_photo_url: '',
    room_photo_url: '',
    notes: 'Final move-out inspection completed.',
    resident_signature: 'Tenant Verified',
  });

  const [checkinForm, setCheckinForm] = useState({
    electricity_reading: 0,
    water_reading: 0,
    keys_count: 2,
    notes: 'Move-in meter reading & handover recorded.',
  });

  async function loadComparison(cid: number) {
    setSelectedContractId(cid);
    const res = await apiRequest(`/api/admin/inspections/compare/${cid}`, { token });
    setComparison(res);
    if (res.checkIn) {
      setCheckoutForm((prev) => ({
        ...prev,
        electricity_reading: Math.max(prev.electricity_reading, Number(res.checkIn.electricity_reading || 0)),
        water_reading: Math.max(prev.water_reading, Number(res.checkIn.water_reading || 0)),
      }));
    }
    const init: Record<string, string> = {};
    (res.inventory || []).forEach((it: any) => {
      init[it.item_name] = it.condition || 'Good';
    });
    setItemStatuses(init);
  }

  async function submitInspection(type: 'Check-in' | 'Check-out', e: React.FormEvent) {
    e.preventDefault();
    try {
      const checklist = Object.entries(itemStatuses).map(([item_name, condition]) => ({
        item_name,
        condition,
      }));
      const payload =
        type === 'Check-in'
          ? {
              contract_id: selectedContractId,
              type: 'Check-in',
              ...checkinForm,
              inventory_checklist: checklist,
            }
          : {
              contract_id: selectedContractId,
              type: 'Check-out',
              ...checkoutForm,
              room_photos: checkoutForm.room_photo_url ? [checkoutForm.room_photo_url] : [],
              inventory_checklist: checklist,
            };
      const res = await apiRequest('/api/admin/inspections', {
        method: 'POST',
        token,
        body: payload,
      });
      setBanner(
        type === 'Check-out'
          ? `Check-out completed! Balance: ${
              res.settlement?.netBalance >= 0
                ? `+${fmtMoney(res.settlement?.refundDue || 0)} Refund`
                : `-${fmtMoney(res.settlement?.additionalBalanceOwed || 0)} Owed`
            }`
          : 'Check-in initial meter reading & handover recorded!'
      );
      loadComparison(selectedContractId);
      onRefresh();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-lg text-slate-900">Check-in vs Check-out Comparison & Final Settlement</h2>
          <p className="text-xs text-slate-500">
            Compare move-in condition, inventory items, meter readings & keys side-by-side before refunding deposit.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={selectedContractId}
            onChange={(e) => loadComparison(Number(e.target.value))}
            className="px-3 py-2 rounded-xl border border-stone-200 text-xs font-semibold"
          >
            {(inspectionsData?.contracts || []).map((c: any) => (
              <option key={c.id} value={c.id}>
                {c.contract_number} — {c.resident_name} ({c.unit_number}) [{c.status}]
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => loadComparison(selectedContractId)}
            className="px-4 py-2 rounded-xl bg-emerald-900 text-white text-xs font-semibold"
          >
            Compare Condition
          </button>
        </div>
      </div>

      {comparison && (
        <div className="space-y-5 text-xs">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
              <h3 className="font-bold text-sm text-emerald-900 border-b border-stone-200 pb-2">
                Check-in Handover Baseline
              </h3>
              {comparison.checkIn ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2 bg-stone-50 p-3 rounded-xl">
                    <div>Date: <strong>{comparison.checkIn.inspection_date}</strong></div>
                    <div>Keys Issued: <strong>{comparison.checkIn.keys_count}</strong></div>
                    <div>Electricity: <strong className="font-mono">{comparison.checkIn.electricity_reading} kWh</strong></div>
                    <div>Water: <strong className="font-mono">{comparison.checkIn.water_reading} m³</strong></div>
                  </div>
                  <div>Deposit Held (Trust): <strong className="font-mono text-indigo-700">{fmtMoney(comparison.deposit?.heldBalance)}</strong></div>
                  <div>Unpaid Invoices Balance: <strong className="font-mono text-rose-700">{fmtMoney(comparison.unpaidInvoiceBalance)}</strong></div>
                </div>
              ) : (
                <form onSubmit={(e) => submitInspection('Check-in', e)} className="space-y-3">
                  <p className="text-slate-500">
                    Record initial electricity & water meter reading when customer moves in (Aqris hore):
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="font-semibold block mb-1">Initial Electricity (kWh)</label>
                      <input
                        type="number"
                        required
                        value={checkinForm.electricity_reading}
                        onChange={(e) => setCheckinForm({ ...checkinForm, electricity_reading: Number(e.target.value) })}
                        className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">Initial Water (m³)</label>
                      <input
                        type="number"
                        required
                        value={checkinForm.water_reading}
                        onChange={(e) => setCheckinForm({ ...checkinForm, water_reading: Number(e.target.value) })}
                        className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">Keys Issued</label>
                      <input
                        type="number"
                        value={checkinForm.keys_count}
                        onChange={(e) => setCheckinForm({ ...checkinForm, keys_count: Number(e.target.value) })}
                        className="w-full px-3 py-2 rounded-lg border border-stone-200"
                      />
                    </div>
                  </div>
                  <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-900 text-white font-semibold">
                    Save Move-in Meter Reading
                  </button>
                </form>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
              <h3 className="font-bold text-sm text-amber-800 border-b border-stone-200 pb-2">
                {comparison.checkOut ? 'Completed Check-out & Final Settlement' : 'Record Check-out Inspection & Settlement'}
              </h3>
              {comparison.checkOut ? (
                (() => {
                  let st: any = {};
                  try {
                    st = JSON.parse(comparison.checkOut.final_settlement_json || '{}');
                  } catch {
                    st = {};
                  }
                  const netBal = Number(st.netBalance ?? (st.refundDue || 0) - (st.additionalBalanceOwed || 0));
                  return (
                    <div className="space-y-2 bg-stone-50 p-4 rounded-xl">
                      <div>Check-out Date: <strong>{comparison.checkOut.inspection_date}</strong></div>
                      <div>Electricity: <strong className="font-mono">{st.prevElec ?? '-'} → {comparison.checkOut.electricity_reading} kWh</strong> ({fmtMoney(st.elecAmount || 0)})</div>
                      <div>Water: <strong className="font-mono">{st.prevWater ?? '-'} → {comparison.checkOut.water_reading} m³</strong> ({fmtMoney(st.waterAmount || 0)})</div>
                      <div>Total Utilities + Deductions: <strong className="font-mono">{fmtMoney(st.totalDeductions || 0)}</strong></div>
                      <div>Deposit Held Before: <strong className="font-mono">{fmtMoney(st.depositHeldBefore || 0)}</strong></div>
                      <div className={`p-2.5 rounded-lg font-bold text-sm flex justify-between items-center ${
                        netBal >= 0 ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'
                      }`}>
                        <span>{netBal >= 0 ? 'Final Balance (+ Refund to Customer)' : 'Final Balance (- Customer Owes Extra)'}</span>
                        <span className="font-mono">{netBal >= 0 ? `+${fmtMoney(netBal)}` : `-${fmtMoney(Math.abs(netBal))}`}</span>
                      </div>
                    </div>
                  );
                })()
              ) : (
                <form onSubmit={(e) => submitInspection('Check-out', e)} className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="font-semibold block mb-1">Final Electricity (kWh)</label>
                      <input
                        type="number"
                        value={checkoutForm.electricity_reading}
                        onChange={(e) => setCheckoutForm({ ...checkoutForm, electricity_reading: Number(e.target.value) })}
                        className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">Final Water (m³)</label>
                      <input
                        type="number"
                        value={checkoutForm.water_reading}
                        onChange={(e) => setCheckoutForm({ ...checkoutForm, water_reading: Number(e.target.value) })}
                        className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">Keys Returned</label>
                      <input
                        type="number"
                        value={checkoutForm.keys_count}
                        onChange={(e) => setCheckoutForm({ ...checkoutForm, keys_count: Number(e.target.value) })}
                        className="w-full px-3 py-2 rounded-lg border border-stone-200"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">Damage / Repair Deduction ($)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={checkoutForm.damage_deduction}
                        onChange={(e) => setCheckoutForm({ ...checkoutForm, damage_deduction: Number(e.target.value) })}
                        className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-stone-300 cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-emerald-700" />
                      <span>{checkoutForm.meter_photo_url ? 'Meter Photo ✓' : 'Upload Meter Photo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (f) setCheckoutForm({ ...checkoutForm, meter_photo_url: await fileToDataUrl(f) });
                        }}
                      />
                    </label>
                    <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-stone-300 cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-emerald-700" />
                      <span>{checkoutForm.room_photo_url ? 'Room Photo ✓' : 'Upload Room Photo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (f) setCheckoutForm({ ...checkoutForm, room_photo_url: await fileToDataUrl(f) });
                        }}
                      />
                    </label>
                  </div>
                  <button type="submit" className="px-4 py-2.5 rounded-xl bg-amber-600 text-white font-semibold">
                    Finalize Check-out & Compute Deposit Refund
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Side-by-Side Inventory Checklist */}
          <div className="bg-white rounded-2xl border border-stone-200 p-5">
            <h4 className="font-bold text-sm text-slate-900 mb-3">Side-by-Side Furniture & Inventory Verification</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {(comparison.inventory || []).map((it: any) => (
                <div key={it.id} className="p-2.5 rounded-xl bg-stone-50 border border-stone-200 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">{it.item_name} (x{it.quantity})</div>
                    <div className="text-[10px] text-slate-500">Check-in: {it.condition}</div>
                  </div>
                  <select
                    value={itemStatuses[it.item_name] || 'Good'}
                    onChange={(e) => setItemStatuses({ ...itemStatuses, [it.item_name]: e.target.value })}
                    className="px-2 py-1 rounded border border-stone-200 bg-white text-[11px]"
                  >
                    <option value="Good">Good</option>
                    <option value="Fair">Fair</option>
                    <option value="Damaged">Damaged</option>
                    <option value="Missing">Missing</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminUtilitiesPanel({
  token,
  utilitiesData,
  units,
  properties,
  onRefresh,
  setBanner,
}: {
  token: string;
  utilitiesData: { rates: any[]; readings: any[]; activeContracts?: any[] } | null;
  units: Unit[];
  properties: Property[];
  onRefresh: () => void;
  setBanner: (msg: string) => void;
}) {
  const activeRate = utilitiesData?.rates?.[0] || { electricity_rate: 0.5, water_rate: 2.0 };
  const [rateForm, setRateForm] = useState({
    property_id: properties[0]?.id || 1,
    electricity_rate: activeRate.electricity_rate,
    water_rate: activeRate.water_rate,
  });

  const defaultUnitId = units.find((u) => u.category === 'apartment')?.id || units[0]?.id || 1;
  const [readingForm, setReadingForm] = useState({
    unit_id: defaultUnitId,
    period_label: new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' }),
    electricity_prev: 0,
    electricity_curr: 0,
    water_prev: 0,
    water_curr: 0,
    reader_name: 'Eng. Liban Jama',
    meter_photo_url: '',
  });

  function selectUnitForReading(unitId: number) {
    const contractInfo = (utilitiesData?.activeContracts || []).find((c: any) => c.unit_id === unitId);
    const lastReading = (utilitiesData?.readings || []).find((r: any) => r.unit_id === unitId);
    const prevElec = Number(lastReading?.electricity_curr ?? contractInfo?.latest_electricity ?? contractInfo?.checkin_electricity ?? 0);
    const prevWater = Number(lastReading?.water_curr ?? contractInfo?.latest_water ?? contractInfo?.checkin_water ?? 0);
    setReadingForm((prev) => ({
      ...prev,
      unit_id: unitId,
      electricity_prev: prevElec,
      electricity_curr: prevElec,
      water_prev: prevWater,
      water_curr: prevWater,
    }));
  }

  const elecCons = Math.max(0, readingForm.electricity_curr - readingForm.electricity_prev);
  const waterCons = Math.max(0, readingForm.water_curr - readingForm.water_prev);
  const elecPreview = elecCons * rateForm.electricity_rate;
  const waterPreview = waterCons * rateForm.water_rate;

  async function updateRate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/utilities/rates', { method: 'POST', token, body: rateForm });
      setBanner('New utility rates saved! Past historical utility bills remain untouched.');
      onRefresh();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  async function recordReading(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/admin/utilities/readings', {
        method: 'POST',
        token,
        body: readingForm,
      });
      setBanner(
        `Meter reading billed! Electricity ${fmtMoney(res.electricity_amount)} + Water ${fmtMoney(res.water_amount)}.`
      );
      onRefresh();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  return (
    <div className="space-y-6 text-xs">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={recordReading} className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4">
          <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
            <Zap className="w-4 h-4 text-amber-600" />
            Record Meter Reading & Auto-Bill Invoice
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold block mb-1">Apartment Unit</label>
              <select
                value={readingForm.unit_id}
                onChange={(e) => selectUnitForReading(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              >
                {units.filter((u) => u.category === 'apartment').map((u) => (
                  <option key={u.id} value={u.id}>{u.unit_number} ({u.status})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">Billing Period</label>
              <input
                required
                value={readingForm.period_label}
                onChange={(e) => setReadingForm({ ...readingForm, period_label: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Previous kWh</label>
              <input
                type="number"
                value={readingForm.electricity_prev}
                onChange={(e) => setReadingForm({ ...readingForm, electricity_prev: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Current kWh</label>
              <input
                type="number"
                value={readingForm.electricity_curr}
                onChange={(e) => setReadingForm({ ...readingForm, electricity_curr: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Previous Water m³</label>
              <input
                type="number"
                value={readingForm.water_prev}
                onChange={(e) => setReadingForm({ ...readingForm, water_prev: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Current Water m³</label>
              <input
                type="number"
                value={readingForm.water_curr}
                onChange={(e) => setReadingForm({ ...readingForm, water_curr: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-stone-300 cursor-pointer">
            <Upload className="w-3.5 h-3.5 text-emerald-700" />
            <span>{readingForm.meter_photo_url ? 'Meter Clock Photo Uploaded ✓' : 'Upload Meter Photo Proof (Optional)'}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) setReadingForm({ ...readingForm, meter_photo_url: await fileToDataUrl(f) });
              }}
            />
          </label>

          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 grid grid-cols-3 gap-2 text-center">
            <div>
              <span className="text-slate-600 block">Electricity ({elecCons} kWh)</span>
              <strong className="font-mono text-sm text-emerald-900">{fmtMoney(elecPreview)}</strong>
            </div>
            <div>
              <span className="text-slate-600 block">Water ({waterCons} m³)</span>
              <strong className="font-mono text-sm text-sky-900">{fmtMoney(waterPreview)}</strong>
            </div>
            <div>
              <span className="text-slate-600 block">Combined Bill</span>
              <strong className="font-mono text-sm text-slate-900">{fmtMoney(elecPreview + waterPreview)}</strong>
            </div>
          </div>

          <button type="submit" className="px-5 py-2.5 rounded-xl bg-emerald-900 text-white font-semibold">
            Save Reading & Post to Monthly Invoice
          </button>
        </form>

        <form onSubmit={updateRate} className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4">
          <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
            <Droplets className="w-4 h-4 text-sky-600" />
            Utility Tariff Rates (Historical Rates Preserved)
          </h3>
          <p className="text-slate-500">
            Authorized management may adjust future kWh / m³ unit tariffs. Past invoices freeze their original rates.
          </p>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="font-semibold block mb-1">Property</label>
              <select
                value={rateForm.property_id}
                onChange={(e) => setRateForm({ ...rateForm, property_id: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>{p.code}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">Electricity ($/kWh)</label>
              <input
                type="number"
                step="0.01"
                value={rateForm.electricity_rate}
                onChange={(e) => setRateForm({ ...rateForm, electricity_rate: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Water ($/m³)</label>
              <input
                type="number"
                step="0.01"
                value={rateForm.water_rate}
                onChange={(e) => setRateForm({ ...rateForm, water_rate: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
          </div>
          <button type="submit" className="px-4 py-2 rounded-xl bg-amber-600 text-white font-semibold">
            Publish New Tariff Rate
          </button>

          <div className="pt-2 border-t border-stone-200 space-y-1">
            <div className="font-bold text-slate-700">Rate History</div>
            {(utilitiesData?.rates || []).slice(0, 4).map((r: any) => (
              <div key={r.id} className="flex justify-between text-[11px] text-slate-600">
                <span>{r.property_name} ({r.effective_from})</span>
                <span className="font-mono">${r.electricity_rate}/kWh · ${r.water_rate}/m³</span>
              </div>
            ))}
          </div>
        </form>
      </div>

      <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
        <div className="p-3 border-b border-stone-200 font-bold text-slate-900">
          Active Residents — Move-in Meter Baseline & Deposit Balance
        </div>
        <table className="w-full text-xs">
          <thead className="bg-stone-50 text-slate-500 border-b border-stone-200">
            <tr>
              <th className="p-3 text-left">Unit</th>
              <th className="p-3 text-left">Resident</th>
              <th className="p-3 text-left">Move-in Elec / Water</th>
              <th className="p-3 text-left">Latest Elec / Water</th>
              <th className="p-3 text-right">Deposit Held</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {(utilitiesData?.activeContracts || []).map((c: any) => (
              <tr key={c.contract_id}>
                <td className="p-3 font-mono font-bold">{c.unit_number}</td>
                <td className="p-3">{c.resident_name} ({c.resident_phone})</td>
                <td className="p-3 font-mono">{c.checkin_electricity ?? 0} kWh / {c.checkin_water ?? 0} m³</td>
                <td className="p-3 font-mono">{c.latest_electricity ?? c.checkin_electricity ?? 0} kWh / {c.latest_water ?? c.checkin_water ?? 0} m³</td>
                <td className="p-3 text-right font-mono font-bold text-indigo-700">{fmtMoney(c.deposit_held)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-stone-50 text-slate-500 border-b border-stone-200">
            <tr>
              <th className="p-3 text-left">Period</th>
              <th className="p-3 text-left">Unit</th>
              <th className="p-3 text-left">Electricity</th>
              <th className="p-3 text-right">Elec Amount</th>
              <th className="p-3 text-left">Water</th>
              <th className="p-3 text-right">Water Amount</th>
              <th className="p-3 text-left">Reader</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {(utilitiesData?.readings || []).map((m: any) => (
              <tr key={m.id}>
                <td className="p-3 font-semibold">{m.period_label}</td>
                <td className="p-3 font-mono font-bold">{m.unit_number}</td>
                <td className="p-3 font-mono">{m.electricity_prev} → {m.electricity_curr} kWh (@ ${m.electricity_rate_applied})</td>
                <td className="p-3 text-right font-mono font-bold">{fmtMoney(m.electricity_amount)}</td>
                <td className="p-3 font-mono">{m.water_prev} → {m.water_curr} m³ (@ ${m.water_rate_applied})</td>
                <td className="p-3 text-right font-mono font-bold">{fmtMoney(m.water_amount)}</td>
                <td className="p-3">{m.reader_name}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminInventoryDamagePanel({
  token,
  invData,
  units,
  onRefresh,
  setBanner,
}: {
  token: string;
  invData: { items: any[]; damages: any[] } | null;
  units: Unit[];
  onRefresh: () => void;
  setBanner: (msg: string) => void;
}) {
  const [itemForm, setItemForm] = useState({
    unit_id: units.find((u) => u.unit_number === 'A-101')?.id || units[0]?.id || 1,
    item_name: '',
    category: 'Furniture',
    quantity: 1,
    purchase_price: 150,
    location_detail: 'Living Room',
  });

  const [dmgForm, setDmgForm] = useState({
    unit_id: units.find((u) => u.unit_number === 'A-101')?.id || units[0]?.id || 1,
    description: '',
    repair_cost: 45,
    responsibility_evidence: 'Confirmed during inspection',
    recovery_method: 'Invoice',
    photo_url: '',
  });

  async function addInventoryItem(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/inventory', { method: 'POST', token, body: itemForm });
      setBanner(`Added ${itemForm.item_name} to unit inventory.`);
      setItemForm({ ...itemForm, item_name: '' });
      onRefresh();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  async function reportDamage(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/admin/damages', { method: 'POST', token, body: dmgForm });
      setBanner(`Damage report ${res.report_number} recorded (${res.status}).`);
      setDmgForm({ ...dmgForm, description: '', photo_url: '' });
      onRefresh();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  return (
    <div className="space-y-6 text-xs">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={reportDamage} className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
          <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600" />
            Report Property Damage or Missing Inventory
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold block mb-1">Apartment Unit</label>
              <select
                value={dmgForm.unit_id}
                onChange={(e) => setDmgForm({ ...dmgForm, unit_id: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              >
                {units.map((u) => (
                  <option key={u.id} value={u.id}>{u.unit_number}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">Cost Recovery Method</label>
              <select
                value={dmgForm.recovery_method}
                onChange={(e) => setDmgForm({ ...dmgForm, recovery_method: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              >
                <option value="Invoice">Add Charge to Tenant Invoice</option>
                <option value="Security Deposit">Deduct from Security Deposit</option>
                <option value="Pending">Pending Assessment</option>
              </select>
            </div>
          </div>
          <input
            required
            placeholder="Damage description (e.g. Broken living room lamp / wall nails)"
            value={dmgForm.description}
            onChange={(e) => setDmgForm({ ...dmgForm, description: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-stone-200"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="number"
              step="0.01"
              required
              placeholder="Repair Cost ($)"
              value={dmgForm.repair_cost}
              onChange={(e) => setDmgForm({ ...dmgForm, repair_cost: Number(e.target.value) })}
              className="px-3 py-2 rounded-lg border border-stone-200 font-mono"
            />
            <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-stone-300 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-rose-600" />
              <span>{dmgForm.photo_url ? 'Damage Photo ✓' : 'Attach Damage Photo'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setDmgForm({ ...dmgForm, photo_url: await fileToDataUrl(f) });
                }}
              />
            </label>
          </div>
          <button type="submit" className="px-4 py-2.5 rounded-xl bg-rose-700 text-white font-semibold">
            Log Damage & Apply Recovery
          </button>
        </form>

        <form onSubmit={addInventoryItem} className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
          <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
            <Plus className="w-4 h-4 text-emerald-700" />
            Add Furniture / Appliance to Unit Inventory
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <select
              value={itemForm.unit_id}
              onChange={(e) => setItemForm({ ...itemForm, unit_id: Number(e.target.value) })}
              className="px-3 py-2 rounded-lg border border-stone-200"
            >
              {units.map((u) => (
                <option key={u.id} value={u.id}>{u.unit_number}</option>
              ))}
            </select>
            <input
              required
              placeholder="Item Name (e.g. Microwave)"
              value={itemForm.item_name}
              onChange={(e) => setItemForm({ ...itemForm, item_name: e.target.value })}
              className="px-3 py-2 rounded-lg border border-stone-200"
            />
            <input
              type="number"
              min={1}
              placeholder="Quantity"
              value={itemForm.quantity}
              onChange={(e) => setItemForm({ ...itemForm, quantity: Number(e.target.value) })}
              className="px-3 py-2 rounded-lg border border-stone-200"
            />
            <input
              type="number"
              placeholder="Purchase Price ($)"
              value={itemForm.purchase_price}
              onChange={(e) => setItemForm({ ...itemForm, purchase_price: Number(e.target.value) })}
              className="px-3 py-2 rounded-lg border border-stone-200 font-mono"
            />
          </div>
          <button type="submit" className="px-4 py-2.5 rounded-xl bg-emerald-900 text-white font-semibold">
            Register Inventory Asset
          </button>

          <div className="pt-2 border-t border-stone-200 space-y-2">
            <div className="font-bold text-slate-700">Recent Damage & Loss Register</div>
            {(invData?.damages || []).slice(0, 3).map((d: any) => (
              <div key={d.id} className="p-2.5 rounded-lg bg-stone-50 flex justify-between">
                <span><strong>{d.report_number}</strong> · {d.unit_number}: {d.description}</span>
                <strong className="font-mono text-rose-700">{fmtMoney(d.repair_cost)}</strong>
              </div>
            ))}
          </div>
        </form>
      </div>

      <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-stone-50 text-slate-500 border-b border-stone-200">
            <tr>
              <th className="p-3 text-left">Unit</th>
              <th className="p-3 text-left">Item</th>
              <th className="p-3 text-left">Location</th>
              <th className="p-3 text-center">Qty</th>
              <th className="p-3 text-right">Purchase Price</th>
              <th className="p-3 text-left">Condition</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {(invData?.items || []).map((it: any) => (
              <tr key={it.id}>
                <td className="p-3 font-mono font-bold">{it.unit_number}</td>
                <td className="p-3 font-semibold">{it.item_name}</td>
                <td className="p-3 text-slate-500">{it.location_detail}</td>
                <td className="p-3 text-center font-mono">{it.quantity}</td>
                <td className="p-3 text-right font-mono">{fmtMoney(it.purchase_price)}</td>
                <td className="p-3">
                  <select
                    value={it.condition}
                    onChange={async (e) => {
                      await apiRequest(`/api/admin/inventory/${it.id}`, {
                        method: 'PATCH',
                        token,
                        body: { condition: e.target.value },
                      });
                      onRefresh();
                    }}
                    className="px-2 py-1 rounded-lg border border-stone-200 bg-white text-xs"
                  >
                    <option value="Good">Good</option>
                    <option value="Fair">Fair</option>
                    <option value="Damaged">Damaged</option>
                    <option value="Missing">Missing</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminResidentsContractsPanel({
  token,
  residents,
  canRevealPii,
  revealed,
  onRevealToggle,
  onRefresh,
  setBanner,
}: {
  token: string;
  residents: any[];
  canRevealPii: boolean;
  revealed: boolean;
  onRevealToggle: () => void;
  onRefresh: () => void;
  setBanner: (msg: string) => void;
}) {
  const [renewTarget, setRenewTarget] = useState<any>(null);
  const [newEndDate, setNewEndDate] = useState('2027-12-31');
  const [newRent, setNewRent] = useState(500);

  async function submitRenew(e: React.FormEvent) {
    e.preventDefault();
    if (!renewTarget?.contract_id) return;
    try {
      await apiRequest(`/api/admin/contracts/${renewTarget.contract_id}/renew`, {
        method: 'POST',
        token,
        body: { new_end_date: newEndDate, new_rent_amount: Number(newRent) },
      });
      setBanner(`Contract ${renewTarget.contract_number} renewed until ${newEndDate}.`);
      setRenewTarget(null);
      onRefresh();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <div>
          <h2 className="font-bold text-lg text-slate-900">Residents, Guarantors (Damiin) & Lease Contracts</h2>
          <p className="text-slate-500">
            Verify tenant & guarantor records, renew or terminate leases, and control Charge-to-Apartment privileges.
          </p>
        </div>
        {canRevealPii && (
          <button
            type="button"
            onClick={onRevealToggle}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200 bg-white font-semibold"
          >
            {revealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            {revealed ? 'Mask IDs' : 'Reveal IDs (Audited)'}
          </button>
        )}
      </div>

      <div className="space-y-3">
        {residents.map((r) => (
          <div key={r.id} className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
            <div className="flex flex-wrap justify-between items-start gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-base text-slate-900">{r.full_name}</h3>
                  {r.unit_number && (
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-900 font-mono font-bold">
                      {r.unit_number}
                    </span>
                  )}
                  {r.contract_status && <StatusBadge status={r.contract_status} />}
                </div>
                <div className="text-slate-600 mt-1">
                  Phone: {r.phone} · Workplace: {r.workplace} · ID ({r.id_type}):{' '}
                  <strong className="font-mono">{r.id_number_display}</strong>
                </div>
                {r.guarantor_name && (
                  <div className="text-slate-500 mt-0.5">
                    Guarantor (Damiin): <strong>{r.guarantor_name}</strong> ({r.guarantor_relationship}) ·{' '}
                    {r.guarantor_phone} · ID: <strong className="font-mono">{r.guarantor_id_display}</strong>
                  </div>
                )}
              </div>

              <div className="text-right space-y-1">
                <div className="font-mono font-bold text-slate-900">
                  {r.contract_number || 'No Active Lease'}
                </div>
                {r.start_date && (
                  <div className="text-slate-500">
                    {r.start_date} → {r.end_date} ({fmtMoney(r.rent_amount)}/mo)
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-stone-100">
              <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(r.charge_to_apartment_allowed)}
                  onChange={async (e) => {
                    await apiRequest(`/api/admin/residents/${r.id}/toggle-charge`, {
                      method: 'POST',
                      token,
                      body: { allowed: e.target.checked },
                    });
                    setBanner(`Updated Charge-to-Apartment permission for ${r.full_name}.`);
                    onRefresh();
                  }}
                />
                Allow Restaurant / Service Charge to Apartment
              </label>

              {r.contract_id && r.contract_status === 'Active' && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRenewTarget(r);
                      setNewEndDate(r.end_date || '2027-12-31');
                      setNewRent(Number(r.rent_amount || 500));
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-900 text-white font-semibold"
                  >
                    Renew / Extend Contract
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest(`/api/admin/contracts/${r.contract_id}/terminate`, {
                        method: 'POST',
                        token,
                      });
                      setBanner(`Contract ${r.contract_number} terminated & unit scheduled for cleaning.`);
                      onRefresh();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold"
                  >
                    Terminate Lease
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <Modal
        open={Boolean(renewTarget)}
        onClose={() => setRenewTarget(null)}
        title={`Renew Contract — ${renewTarget?.contract_number}`}
        subtitle={`${renewTarget?.full_name} (${renewTarget?.unit_number})`}
      >
        <form onSubmit={submitRenew} className="space-y-3 text-xs">
          <div>
            <label className="font-semibold block mb-1">New Lease End Date *</label>
            <input
              type="date"
              required
              value={newEndDate}
              onChange={(e) => setNewEndDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-stone-200"
            />
          </div>
          <div>
            <label className="font-semibold block mb-1">Monthly Rent ($)</label>
            <input
              type="number"
              required
              value={newRent}
              onChange={(e) => setNewRent(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
            />
          </div>
          <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-900 text-white font-semibold">
            Confirm Lease Renewal
          </button>
        </form>
      </Modal>
    </div>
  );
}
