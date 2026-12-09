import React from 'react';

const STYLES: Record<string, string> = {
  Available: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Occupied: 'bg-slate-100 text-slate-700 border-slate-200',
  Reserved: 'bg-amber-50 text-amber-800 border-amber-200',
  Cleaning: 'bg-sky-50 text-sky-700 border-sky-200',
  Maintenance: 'bg-rose-50 text-rose-700 border-rose-200',
  Paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Partially Paid': 'bg-amber-50 text-amber-800 border-amber-200',
  Unpaid: 'bg-rose-50 text-rose-700 border-rose-200',
  Overdue: 'bg-red-100 text-red-800 border-red-300',
  'Pending Review': 'bg-amber-50 text-amber-800 border-amber-200',
  Approved: 'bg-sky-50 text-sky-700 border-sky-200',
  Invoiced: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  'Contract Signed': 'bg-teal-50 text-teal-700 border-teal-200',
  Active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Confirmed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  Cancelled: 'bg-slate-100 text-slate-500 border-slate-200',
  Good: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Fair: 'bg-amber-50 text-amber-800 border-amber-200',
  Damaged: 'bg-rose-50 text-rose-700 border-rose-200',
  Missing: 'bg-red-100 text-red-800 border-red-300',
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  Open: 'bg-amber-50 text-amber-800 border-amber-200',
  'In Progress': 'bg-sky-50 text-sky-700 border-sky-200',
  Assigned: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Placed: 'bg-amber-50 text-amber-800 border-amber-200',
  Received: 'bg-sky-50 text-sky-700 border-sky-200',
  Preparing: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Emergency: 'bg-red-600 text-white border-red-700',
  Urgent: 'bg-orange-100 text-orange-800 border-orange-300',
  Held: 'bg-indigo-50 text-indigo-700 border-indigo-200',
};

export function StatusBadge({ status }: { status: string }) {
  const cls = STYLES[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cls}`}>
      {status}
    </span>
  );
}
