import React from 'react';
import { Globe, Home, LayoutDashboard, ShieldCheck, UserCheck } from 'lucide-react';
import type { Language, Property } from '../types';
import { t } from '../i18n/translations';

export type ActiveInterface = 'website' | 'portal' | 'admin';

interface NavbarProps {
  activeInterface: ActiveInterface;
  setActiveInterface: (v: ActiveInterface) => void;
  lang: Language;
  setLang: (l: Language) => void;
  properties: Property[];
  selectedPropertyId: string;
  setSelectedPropertyId: (id: string) => void;
  staffRole?: string;
  residentName?: string;
}

export function Navbar({
  activeInterface,
  setActiveInterface,
  lang,
  setLang,
  properties,
  selectedPropertyId,
  setSelectedPropertyId,
  staffRole,
  residentName,
}: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-stone-200 shadow-2xs no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        {/* Brand */}
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/images/jowhara-logo.jpg"
            alt="Jowhara Apartments Logo"
            className="h-11 w-11 rounded-xl bg-white p-0.5 object-contain shrink-0 border border-stone-200 shadow-xs"
          />
          <div className="min-w-0">
            <div className="font-serif text-xl leading-none font-normal text-slate-900 truncate">
              {t(lang, 'brandTitle')}
            </div>
            <p className="text-[11px] text-slate-500 truncate hidden sm:block mt-0.5">
              {t(lang, 'brandSub')}
            </p>
          </div>
        </div>

        {/* 3 Major Interface Switcher */}
        <nav className="flex items-center bg-stone-100 p-1 rounded-xl border border-stone-200/80">
          <button
            type="button"
            onClick={() => setActiveInterface('website')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition ${
              activeInterface === 'website'
                ? 'bg-emerald-900 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Home className="w-4 h-4" />
            <span className="hidden md:inline">{t(lang, 'customerWebsite')}</span>
            <span className="md:hidden">Website</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveInterface('portal')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition ${
              activeInterface === 'portal'
                ? 'bg-emerald-900 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserCheck className="w-4 h-4" />
            <span className="hidden md:inline">{t(lang, 'residentPortal')}</span>
            <span className="md:hidden">Portal</span>
            {residentName && (
              <span className="hidden xl:inline-block ml-1 px-1.5 py-0.5 text-[10px] rounded bg-emerald-700/80 text-emerald-100">
                {residentName.split(' ')[0]}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveInterface('admin')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition ${
              activeInterface === 'admin'
                ? 'bg-emerald-900 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutDashboard className="w-4 h-4" />
            <span className="hidden md:inline">{t(lang, 'adminDashboard')}</span>
            <span className="md:hidden">Admin</span>
            {staffRole && (
              <span className="hidden xl:inline-flex items-center gap-1 ml-1 px-1.5 py-0.5 text-[10px] rounded bg-amber-500/20 text-amber-200">
                <ShieldCheck className="w-3 h-3" />
                {staffRole}
              </span>
            )}
          </button>
        </nav>

        {/* Property & Language Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label="Property Filter"
            value={selectedPropertyId}
            onChange={(e) => setSelectedPropertyId(e.target.value)}
            className="hidden lg:block text-xs font-medium bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 text-slate-700 max-w-[190px] truncate"
          >
            <option value="all">{t(lang, 'allProperties')}</option>
            {properties.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {lang === 'so' ? p.name_so : p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'so' : 'en')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-xs font-semibold text-slate-700 transition"
            title="Switch Language (English / Somali)"
          >
            <Globe className="w-3.5 h-3.5 text-emerald-800" />
            <span>{lang === 'en' ? 'SO / EN' : 'EN / SO'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
