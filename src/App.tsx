import React, { useEffect, useState } from 'react';
import type { AuthUser, Language, Property } from './types';
import { apiRequest } from './api/client';
import { Navbar, type ActiveInterface } from './components/Navbar';
import { CustomerWebsite } from './pages/public/CustomerWebsite';
import { ResidentPortal } from './pages/portal/ResidentPortal';
import { AdminDashboard } from './pages/admin/AdminDashboard';

function getInitialInterface(): ActiveInterface {
  const p = window.location.pathname.toLowerCase();
  if (p.startsWith('/admin')) return 'admin';
  if (p.startsWith('/portal')) return 'portal';
  return 'website';
}

export function App() {
  const [activeInterface, setActiveInterfaceState] = useState<ActiveInterface>(getInitialInterface);
  function setActiveInterface(next: ActiveInterface) {
    setActiveInterfaceState(next);
    const targetPath = next === 'admin' ? '/admin' : next === 'portal' ? '/portal' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }
  const [lang, setLang] = useState<Language>('en');
  const [properties, setProperties] = useState<Property[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>('all');

  const [residentAuth, setResidentAuth] = useState<{ token: string | null; user: AuthUser | null }>(() => {
    const saved = localStorage.getItem('alnour_resident_auth');
    return saved ? JSON.parse(saved) : { token: null, user: null };
  });

  const [staffAuth, setStaffAuth] = useState<{ token: string | null; user: AuthUser | null }>(() => {
    const saved = localStorage.getItem('alnour_staff_auth');
    return saved ? JSON.parse(saved) : { token: null, user: null };
  });

  useEffect(() => {
    const onPop = () => setActiveInterfaceState(getInitialInterface());
    window.addEventListener('popstate', onPop);
    apiRequest<Property[]>('/api/public/properties')
      .then(setProperties)
      .catch(() => {});
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  function handleResidentLogin(token: string, user: AuthUser) {
    const next = { token, user };
    setResidentAuth(next);
    localStorage.setItem('alnour_resident_auth', JSON.stringify(next));
  }

  function handleResidentLogout() {
    if (residentAuth.token) {
      apiRequest('/api/public/auth/logout', { method: 'POST', token: residentAuth.token }).catch(() => {});
    }
    setResidentAuth({ token: null, user: null });
    localStorage.removeItem('alnour_resident_auth');
  }

  function handleStaffLogin(token: string, user: AuthUser) {
    const next = { token, user };
    setStaffAuth(next);
    localStorage.setItem('alnour_staff_auth', JSON.stringify(next));
  }

  function handleStaffLogout() {
    if (staffAuth.token) {
      apiRequest('/api/public/auth/logout', { method: 'POST', token: staffAuth.token }).catch(() => {});
    }
    setStaffAuth({ token: null, user: null });
    localStorage.removeItem('alnour_staff_auth');
  }

  const bgClass =
    activeInterface === 'admin'
      ? 'bg-slate-100 text-slate-900'
      : activeInterface === 'portal'
      ? 'bg-sky-50/60 text-slate-900'
      : 'bg-[#FAF9F6] text-slate-900';

  return (
    <div className={`min-h-screen flex flex-col ${bgClass}`}>
      <Navbar
        activeInterface={activeInterface}
        setActiveInterface={setActiveInterface}
        lang={lang}
        setLang={setLang}
        properties={properties}
        selectedPropertyId={selectedPropertyId}
        setSelectedPropertyId={setSelectedPropertyId}
        staffRole={staffAuth.user?.role}
        residentName={residentAuth.user?.full_name}
      />

      <div className="flex-1">
        {activeInterface === 'website' && (
          <CustomerWebsite
            lang={lang}
            selectedPropertyId={selectedPropertyId}
            properties={properties}
          />
        )}
        {activeInterface === 'portal' && (
          <ResidentPortal
            lang={lang}
            token={residentAuth.token}
            user={residentAuth.user}
            onLogin={handleResidentLogin}
            onLogout={handleResidentLogout}
          />
        )}
        {activeInterface === 'admin' && (
          <AdminDashboard
            lang={lang}
            token={staffAuth.token}
            user={staffAuth.user}
            selectedPropertyId={selectedPropertyId}
            properties={properties}
            onLogin={handleStaffLogin}
            onLogout={handleStaffLogout}
          />
        )}
      </div>

      <footer className="border-t border-stone-200 bg-white py-5 px-4 flex flex-col sm:flex-row items-center justify-center gap-3 text-xs text-slate-500 no-print">
        <img src="/images/jowhara-logo.jpg" alt="Jowhara Apartments" className="h-9 w-9 rounded-lg bg-white p-0.5 object-contain border border-stone-200" />
        <span>Jowhara Apartments — Integrated Furnished Apartment & Serviced Office Management System · Multi-Property · Bilingual (EN / SO)</span>
      </footer>
    </div>
  );
}

export default App;
