import React, { useState } from 'react';
import {
  Bell,
  Briefcase,
  Cpu,
  Download,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Plus,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import type { Property } from '../../types';
import { apiRequest } from '../../api/client';
import { StatusBadge } from '../../components/StatusBadge';
import { downloadCsv, fmtMoney } from '../../utils/export';

export function AdminFinancePanel({
  token,
  financeData,
  residents,
  properties,
  onRefresh,
  setBanner,
}: {
  token: string;
  financeData: any;
  residents: any[];
  properties: Property[];
  onRefresh: () => void;
  setBanner: (msg: string) => void;
}) {
  const [subTab, setSubTab] = useState<'invoices' | 'statement' | 'notes' | 'arap' | 'cashbook' | 'deposits' | 'pnl'>('invoices');
  const [payForm, setPayForm] = useState({ invoice_id: '', amount: '', method: 'EVC Plus', reference_code: '' });
  const [noteForm, setNoteForm] = useState({ invoice_id: '', note_type: 'Credit Note', amount: '', reason: '' });
  const [batchPeriod, setBatchPeriod] = useState('January 2027');
  const [selectedResidentId, setSelectedResidentId] = useState<string>(String(residents?.[0]?.id || 1));
  const [statementData, setStatementData] = useState<any>(null);

  const [expForm, setExpForm] = useState({
    property_id: properties[0]?.id || 1,
    category: 'Maintenance Expenses',
    vendor_name: '',
    description: '',
    amount: '',
    payment_status: 'Paid',
    payment_method: 'Cash',
  });

  if (!financeData) return null;

  async function runMonthlyBatch() {
    try {
      const res = await apiRequest('/api/admin/finance/generate-monthly-rent', {
        method: 'POST',
        token,
        body: { period_label: batchPeriod },
      });
      setBanner(`Generated ${res.generated} monthly rent invoice(s) for ${res.period_label}.`);
      onRefresh();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  async function loadStatement(rid: string) {
    setSelectedResidentId(rid);
    try {
      const res = await apiRequest(`/api/admin/finance/customer-statement/${rid}`, { token });
      setStatementData(res);
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  async function recordPayment(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/admin/finance/payments', {
        method: 'POST',
        token,
        body: { ...payForm, invoice_id: Number(payForm.invoice_id), amount: Number(payForm.amount) },
      });
      setBanner(`Payment receipt ${res.receipt_number} recorded!`);
      setPayForm({ ...payForm, amount: '', reference_code: '' });
      onRefresh();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  async function issueNote(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/admin/finance/notes', {
        method: 'POST',
        token,
        body: { ...noteForm, invoice_id: Number(noteForm.invoice_id), amount: Number(noteForm.amount) },
      });
      setBanner(`${noteForm.note_type} ${res.note_number} issued!`);
      setNoteForm({ ...noteForm, amount: '', reason: '' });
      onRefresh();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  async function recordExpense(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/admin/finance/expenses', {
        method: 'POST',
        token,
        body: { ...expForm, amount: Number(expForm.amount) },
      });
      setBanner(`Expense voucher ${res.voucher_number} recorded!`);
      setExpForm({ ...expForm, vendor_name: '', description: '', amount: '' });
      onRefresh();
    } catch (err) {
      setBanner((err as Error).message);
    }
  }

  const pnl = financeData.profitAndLoss;

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <div className="flex flex-wrap gap-2">
          {[
            ['invoices', 'Invoices & Payments'],
            ['statement', 'Customer Statements'],
            ['notes', 'Credit / Debit Notes'],
            ['arap', 'AR & AP Ledgers'],
            ['cashbook', 'Cashbook'],
            ['deposits', 'Deposit Liability'],
            ['pnl', 'Profit & Loss Report'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setSubTab(id as any);
                if (id === 'statement' && residents.length > 0 && !statementData) {
                  loadStatement(String(residents[0].id));
                }
              }}
              className={`px-3.5 py-2 rounded-xl font-semibold ${
                subTab === id ? 'bg-emerald-900 text-white' : 'bg-white border border-stone-200 text-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <input
            value={batchPeriod}
            onChange={(e) => setBatchPeriod(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white w-32 font-semibold"
          />
          <button
            type="button"
            onClick={runMonthlyBatch}
            className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold"
          >
            Generate Monthly Rent
          </button>
        </div>
      </div>

      {subTab === 'invoices' && (
        <div className="space-y-5">
          <form onSubmit={recordPayment} className="bg-white rounded-2xl border border-stone-200 p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className="font-semibold block mb-1">Select Open Invoice</label>
              <select
                required
                value={payForm.invoice_id}
                onChange={(e) => setPayForm({ ...payForm, invoice_id: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              >
                <option value="">-- Choose Invoice --</option>
                {financeData.invoices
                  .filter((i: any) => i.balance_due > 0)
                  .map((i: any) => (
                    <option key={i.id} value={i.id}>
                      {i.invoice_number} — {i.resident_name || 'Client'} (Due: {fmtMoney(i.balance_due)})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">Amount ($)</label>
              <input
                type="number"
                step="0.01"
                required
                value={payForm.amount}
                onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Method</label>
              <select
                value={payForm.method}
                onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              >
                <option value="EVC Plus">EVC Plus</option>
                <option value="eDahab">eDahab</option>
                <option value="ZAAD">ZAAD</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cash">Cash</option>
                <option value="Card">Card</option>
              </select>
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-900 text-white font-semibold">
              Record Payment
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
            <table className="w-full">
              <thead className="bg-stone-50 text-slate-500 border-b border-stone-200">
                <tr>
                  <th className="p-3 text-left">Invoice No</th>
                  <th className="p-3 text-left">Customer / Unit</th>
                  <th className="p-3 text-left">Period</th>
                  <th className="p-3 text-right">Total</th>
                  <th className="p-3 text-right">Paid</th>
                  <th className="p-3 text-right">Balance</th>
                  <th className="p-3 text-left">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {financeData.invoices.map((inv: any) => (
                  <tr key={inv.id}>
                    <td className="p-3 font-mono font-bold">{inv.invoice_number}</td>
                    <td className="p-3">{inv.resident_name || 'Office Client'} ({inv.unit_number || 'N/A'})</td>
                    <td className="p-3">{inv.period_label}</td>
                    <td className="p-3 text-right font-mono">{fmtMoney(inv.total_amount)}</td>
                    <td className="p-3 text-right font-mono text-emerald-700">{fmtMoney(inv.amount_paid)}</td>
                    <td className="p-3 text-right font-mono font-bold text-rose-700">{fmtMoney(inv.balance_due)}</td>
                    <td className="p-3"><StatusBadge status={inv.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'statement' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <select
                value={selectedResidentId}
                onChange={(e) => loadStatement(e.target.value)}
                className="px-3 py-2 rounded-xl border border-stone-200 font-semibold"
              >
                {residents.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.full_name} ({r.unit_number || 'No Unit'})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => loadStatement(selectedResidentId)}
                className="px-3.5 py-2 rounded-xl bg-emerald-900 text-white font-semibold"
              >
                Load Statement
              </button>
            </div>

            {residents.find((r) => String(r.id) === selectedResidentId) && (
              <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(residents.find((r) => String(r.id) === selectedResidentId)?.charge_to_apartment_allowed)}
                  onChange={async (e) => {
                    await apiRequest(`/api/admin/residents/${selectedResidentId}/toggle-charge`, {
                      method: 'POST',
                      token,
                      body: { allowed: e.target.checked },
                    });
                    setBanner(`Charge-to-Apartment ${e.target.checked ? 'enabled' : 'disabled'} for resident.`);
                    onRefresh();
                  }}
                />
                Allow Restaurant/Service Charge to Apartment Invoice
              </label>
            )}
          </div>

          {statementData && (
            <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3 print-sheet">
              <div className="flex justify-between items-center">
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    Customer Statement — {statementData.resident.full_name}
                  </h3>
                  <p className="text-slate-500">{statementData.resident.phone} · ID: {statementData.resident.id_number_masked}</p>
                </div>
                <div className="text-right">
                  <span className="text-slate-500 block">Closing Balance</span>
                  <strong className="font-mono text-lg text-rose-700">{fmtMoney(statementData.closingBalance)}</strong>
                </div>
              </div>
              <table className="w-full">
                <thead className="bg-stone-50 text-slate-500 border-b border-stone-200">
                  <tr>
                    <th className="p-2.5 text-left">Date</th>
                    <th className="p-2.5 text-left">Ref</th>
                    <th className="p-2.5 text-left">Type / Description</th>
                    <th className="p-2.5 text-right">Debit</th>
                    <th className="p-2.5 text-right">Credit</th>
                    <th className="p-2.5 text-right">Running Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {statementData.statement.map((row: any, i: number) => (
                    <tr key={i}>
                      <td className="p-2.5">{row.date}</td>
                      <td className="p-2.5 font-mono font-bold">{row.ref}</td>
                      <td className="p-2.5"><strong>{row.type}</strong> — {row.description}</td>
                      <td className="p-2.5 text-right font-mono">{row.debit > 0 ? fmtMoney(row.debit) : '-'}</td>
                      <td className="p-2.5 text-right font-mono text-emerald-700">{row.credit > 0 ? fmtMoney(row.credit) : '-'}</td>
                      <td className="p-2.5 text-right font-mono font-bold">{fmtMoney(row.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'notes' && (
        <div className="space-y-4">
          <form onSubmit={issueNote} className="bg-white rounded-2xl border border-stone-200 p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
            <div>
              <label className="font-semibold block mb-1">Invoice</label>
              <select
                required
                value={noteForm.invoice_id}
                onChange={(e) => setNoteForm({ ...noteForm, invoice_id: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              >
                <option value="">-- Select --</option>
                {financeData.invoices.map((i: any) => (
                  <option key={i.id} value={i.id}>{i.invoice_number}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">Note Type</label>
              <select
                value={noteForm.note_type}
                onChange={(e) => setNoteForm({ ...noteForm, note_type: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              >
                <option value="Credit Note">Credit Note (-)</option>
                <option value="Debit Note">Debit Note (+)</option>
              </select>
            </div>
            <div>
              <label className="font-semibold block mb-1">Amount ($)</label>
              <input
                type="number"
                step="0.01"
                required
                value={noteForm.amount}
                onChange={(e) => setNoteForm({ ...noteForm, amount: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Reason</label>
              <input
                required
                value={noteForm.reason}
                onChange={(e) => setNoteForm({ ...noteForm, reason: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-200"
              />
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-900 text-white font-semibold">
              Issue Note
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2">
            {financeData.notes.length === 0 ? (
              <p className="text-slate-500">No credit or debit notes issued yet.</p>
            ) : (
              financeData.notes.map((n: any) => (
                <div key={n.id} className="flex justify-between p-2.5 rounded-lg bg-stone-50">
                  <div>
                    <span className="font-mono font-bold">{n.note_number}</span> · {n.note_type} on {n.invoice_number} — {n.reason}
                  </div>
                  <strong className="font-mono">{fmtMoney(n.amount)}</strong>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {subTab === 'arap' && (
        <div className="space-y-5">
          <form onSubmit={recordExpense} className="bg-white rounded-2xl border border-stone-200 p-4 grid grid-cols-1 sm:grid-cols-6 gap-2 items-end">
            <div>
              <label className="font-semibold block mb-1">Expense Category</label>
              <select
                value={expForm.category}
                onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
                className="w-full px-2 py-2 rounded-lg border border-stone-200"
              >
                {[
                  'Electricity Expenses',
                  'Water Expenses',
                  'Staff Salaries',
                  'Maintenance Expenses',
                  'Cleaning Expenses',
                  'Fuel & Transport',
                  'Furniture Purchases',
                  'Restaurant Purchases',
                  'Other Expenses',
                ].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <input
              placeholder="Vendor"
              value={expForm.vendor_name}
              onChange={(e) => setExpForm({ ...expForm, vendor_name: e.target.value })}
              className="px-3 py-2 rounded-lg border border-stone-200"
            />
            <input
              required
              placeholder="Description"
              value={expForm.description}
              onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
              className="px-3 py-2 rounded-lg border border-stone-200"
            />
            <input
              type="number"
              step="0.01"
              required
              placeholder="Amount $"
              value={expForm.amount}
              onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
              className="px-3 py-2 rounded-lg border border-stone-200 font-mono"
            />
            <select
              value={expForm.payment_status}
              onChange={(e) => setExpForm({ ...expForm, payment_status: e.target.value })}
              className="px-2 py-2 rounded-lg border border-stone-200"
            >
              <option value="Paid">Paid</option>
              <option value="Payable">Accounts Payable</option>
            </select>
            <button type="submit" className="px-3 py-2 rounded-xl bg-amber-600 text-white font-semibold">
              Add Expense
            </button>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2">
              <h3 className="font-bold text-sm text-rose-800">Accounts Receivable (Customer Balances)</h3>
              {financeData.accountsReceivable.map((ar: any) => (
                <div key={ar.id} className="flex justify-between p-2.5 rounded-lg bg-stone-50">
                  <span>{ar.invoice_number} · {ar.resident_name || 'Client'} ({ar.unit_number})</span>
                  <strong className="font-mono text-rose-700">{fmtMoney(ar.balance_due)}</strong>
                </div>
              ))}
            </div>

            <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2">
              <h3 className="font-bold text-sm text-amber-800">Accounts Payable (Unpaid Vendor Bills)</h3>
              {financeData.accountsPayable.map((ap: any) => (
                <div key={ap.id} className="flex items-center justify-between p-2.5 rounded-lg bg-stone-50">
                  <div>
                    <span className="font-mono font-bold">{ap.voucher_number}</span> · {ap.vendor_name || ap.category}
                  </div>
                  <div className="flex items-center gap-2">
                    <strong className="font-mono">{fmtMoney(ap.amount)}</strong>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/admin/finance/expenses/${ap.id}/pay`, { method: 'PATCH', token });
                        onRefresh();
                      }}
                      className="px-2 py-1 rounded bg-emerald-900 text-white text-[11px]"
                    >
                      Mark Paid
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'cashbook' && (
        <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
          <table className="w-full">
            <thead className="bg-stone-50 text-slate-500 border-b border-stone-200">
              <tr>
                <th className="p-3 text-left">Date</th>
                <th className="p-3 text-left">Reference</th>
                <th className="p-3 text-left">Type</th>
                <th className="p-3 text-left">Description</th>
                <th className="p-3 text-left">Method</th>
                <th className="p-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {financeData.cashbook.map((row: any, idx: number) => (
                <tr key={idx}>
                  <td className="p-3">{row.date}</td>
                  <td className="p-3 font-mono font-bold">{row.ref}</td>
                  <td className="p-3">
                    <span className={row.type === 'Inflow' ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                      {row.type}
                    </span>
                  </td>
                  <td className="p-3">{row.description}</td>
                  <td className="p-3">{row.method}</td>
                  <td className={`p-3 text-right font-mono font-bold ${row.amount >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {fmtMoney(row.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'deposits' && (
        <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
          <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900">
            <strong>Accounting Policy:</strong> Security Deposits are strictly recorded as Tenant Trust Liabilities (not operational revenue) until refunded or deducted for verified damages/final utilities.
          </div>
          <table className="w-full">
            <thead className="bg-stone-50 text-slate-500 border-b border-stone-200">
              <tr>
                <th className="p-2 text-left">Contract</th>
                <th className="p-2 text-left">Resident</th>
                <th className="p-2 text-left">Transaction</th>
                <th className="p-2 text-left">Notes</th>
                <th className="p-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {financeData.depositLedger.map((dl: any) => (
                <tr key={dl.id}>
                  <td className="p-2 font-mono">{dl.contract_number}</td>
                  <td className="p-2 font-semibold">{dl.resident_name}</td>
                  <td className="p-2">{dl.transaction_type}</td>
                  <td className="p-2 text-slate-600">{dl.notes}</td>
                  <td className="p-2 text-right font-mono font-bold">{fmtMoney(dl.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'pnl' && (
        <div className="bg-white rounded-2xl border border-stone-200 p-6 space-y-5 print-sheet">
          <div className="flex justify-between items-center border-b border-stone-200 pb-3">
            <div>
              <h3 className="font-bold text-base text-slate-900">Profit & Loss Statement (Deposits Excluded)</h3>
              <p className="text-slate-500">Earned property & hospitality income minus operational expenses</p>
            </div>
            <button type="button" onClick={() => window.print()} className="no-print inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200">
              <Printer className="w-3.5 h-3.5" /> Print P&L
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h4 className="font-bold text-emerald-900 mb-2">Operating Income</h4>
              {pnl.incomeBreakdown.map((inc: any) => (
                <div key={inc.category} className="flex justify-between py-1.5 border-b border-stone-100">
                  <span>{inc.category}</span>
                  <strong className="font-mono">{fmtMoney(inc.total)}</strong>
                </div>
              ))}
              <div className="flex justify-between py-2 font-bold text-emerald-900 text-sm">
                <span>Total Operating Income</span>
                <span className="font-mono">{fmtMoney(pnl.totalIncome)}</span>
              </div>
            </div>

            <div>
              <h4 className="font-bold text-rose-900 mb-2">Operating Expenses</h4>
              {pnl.expenseBreakdown.map((exp: any) => (
                <div key={exp.category} className="flex justify-between py-1.5 border-b border-stone-100">
                  <span>{exp.category}</span>
                  <strong className="font-mono">{fmtMoney(exp.total)}</strong>
                </div>
              ))}
              <div className="flex justify-between py-2 font-bold text-rose-900 text-sm">
                <span>Total Operating Expenses</span>
                <span className="font-mono">{fmtMoney(pnl.totalExpenses)}</span>
              </div>
            </div>
          </div>
          <div className={`p-4 rounded-xl flex justify-between items-center text-base font-bold ${pnl.netProfit >= 0 ? 'bg-emerald-50 text-emerald-900' : 'bg-rose-50 text-rose-900'}`}>
            <span>Net Profit / (Loss)</span>
            <span className="font-mono">{fmtMoney(pnl.netProfit)}</span>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminHospitalityPanel({
  mode,
  token,
  opsData,
  onRefresh,
  setBanner,
}: {
  mode: 'restaurant' | 'transfers' | 'tickets';
  token: string;
  opsData: any;
  onRefresh: () => void;
  setBanner: (msg: string) => void;
}) {
  const [newMenu, setNewMenu] = useState({ name: '', name_so: '', category: 'Lunch & Dinner', price: 12, description: '' });
  const [hoursEdit, setHoursEdit] = useState({
    open_time: opsData?.restaurantSettings?.[0]?.open_time || '06:30',
    close_time: opsData?.restaurantSettings?.[0]?.close_time || '23:00',
  });

  if (!opsData) return null;

  if (mode === 'restaurant') {
    const setting = opsData.restaurantSettings?.[0];
    return (
      <div className="space-y-5 text-xs">
        <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-base text-slate-900">Restaurant Kitchen Display (KDS) & Operating Hours</h2>
            <p className="text-slate-500">Active Hours: {setting?.open_time} – {setting?.close_time}</p>
          </div>
          {setting && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="time"
                value={hoursEdit.open_time}
                onChange={(e) => setHoursEdit({ ...hoursEdit, open_time: e.target.value })}
                className="px-2 py-1.5 rounded-lg border border-stone-200"
              />
              <span>–</span>
              <input
                type="time"
                value={hoursEdit.close_time}
                onChange={(e) => setHoursEdit({ ...hoursEdit, close_time: e.target.value })}
                className="px-2 py-1.5 rounded-lg border border-stone-200"
              />
              <button
                type="button"
                onClick={async () => {
                  await apiRequest(`/api/admin/restaurant/settings/${setting.property_id}`, {
                    method: 'PATCH',
                    token,
                    body: hoursEdit,
                  });
                  setBanner(`Updated restaurant hours to ${hoursEdit.open_time} – ${hoursEdit.close_time}.`);
                  onRefresh();
                }}
                className="px-3 py-1.5 rounded-lg border border-stone-200 bg-stone-50 font-semibold"
              >
                Save Hours
              </button>
              <button
                type="button"
                onClick={async () => {
                  await apiRequest(`/api/admin/restaurant/settings/${setting.property_id}`, {
                    method: 'PATCH',
                    token,
                    body: { is_open: !setting.is_open },
                  });
                  setBanner(`Restaurant is now ${!setting.is_open ? 'OPEN' : 'CLOSED'}.`);
                  onRefresh();
                }}
                className={`px-4 py-2 rounded-xl font-semibold text-white ${setting.is_open ? 'bg-emerald-800' : 'bg-rose-700'}`}
              >
                {setting.is_open ? 'Status: OPEN (Click to Close)' : 'Status: CLOSED (Click to Open)'}
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {opsData.foodOrders.map((ord: any) => {
            let parsedItems: any[] = [];
            try {
              parsedItems = JSON.parse(ord.items_json || '[]');
            } catch {}
            return (
              <div key={ord.id} className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="font-mono font-bold text-sm">{ord.order_number} · Unit {ord.unit_number}</span>
                  <StatusBadge status={ord.status} />
                </div>
                <div className="text-slate-700">
                  Resident: <strong>{ord.resident_name}</strong> · {ord.payment_method} ({fmtMoney(ord.total_amount)})
                </div>
                <div className="p-2 rounded-lg bg-stone-50 text-[11px] space-y-0.5">
                  {parsedItems.map((it, idx) => (
                    <div key={idx} className="font-semibold text-slate-800">
                      {it.qty}x {it.name}
                    </div>
                  ))}
                  {ord.notes && <div className="text-amber-800 italic">Note: {ord.notes}</div>}
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {['Placed', 'Received', 'Preparing', 'Delivered'].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/admin/food-orders/${ord.id}`, {
                          method: 'PATCH',
                          token,
                          body: { status: st },
                        });
                        onRefresh();
                      }}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                        ord.status === st ? 'bg-emerald-900 text-white border-emerald-900' : 'bg-stone-50 border-stone-200'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Digital Menu Management */}
        <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4">
          <h3 className="font-bold text-sm text-slate-900">Digital Menu Items & Availability</h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiRequest('/api/admin/restaurant/menu', { method: 'POST', token, body: newMenu });
              setNewMenu({ name: '', name_so: '', category: 'Lunch & Dinner', price: 12, description: '' });
              setBanner('Added new menu item!');
              onRefresh();
            }}
            className="grid grid-cols-2 sm:grid-cols-5 gap-2"
          >
            <input
              required
              placeholder="Dish Name (EN)"
              value={newMenu.name}
              onChange={(e) => setNewMenu({ ...newMenu, name: e.target.value })}
              className="px-3 py-2 rounded-lg border border-stone-200"
            />
            <input
              placeholder="Dish Name (SO)"
              value={newMenu.name_so}
              onChange={(e) => setNewMenu({ ...newMenu, name_so: e.target.value })}
              className="px-3 py-2 rounded-lg border border-stone-200"
            />
            <select
              value={newMenu.category}
              onChange={(e) => setNewMenu({ ...newMenu, category: e.target.value })}
              className="px-3 py-2 rounded-lg border border-stone-200"
            >
              <option value="Breakfast">Breakfast</option>
              <option value="Lunch & Dinner">Lunch & Dinner</option>
              <option value="Cafeteria">Cafeteria</option>
              <option value="Beverages">Beverages</option>
            </select>
            <input
              type="number"
              step="0.5"
              required
              value={newMenu.price}
              onChange={(e) => setNewMenu({ ...newMenu, price: Number(e.target.value) })}
              className="px-3 py-2 rounded-lg border border-stone-200 font-mono"
            />
            <button type="submit" className="px-3 py-2 rounded-xl bg-emerald-900 text-white font-semibold">
              + Add Dish
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {(opsData.menuItems || []).map((m: any) => (
              <div key={m.id} className="p-3 rounded-xl bg-stone-50 border border-stone-200 flex justify-between items-center gap-2">
                <div>
                  <div className="font-semibold text-slate-900">{m.name}</div>
                  <div className="text-[11px] text-slate-500">{m.category} · {fmtMoney(m.price)}</div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest(`/api/admin/restaurant/menu/${m.id}`, {
                      method: 'PATCH',
                      token,
                      body: { available: !m.available },
                    });
                    onRefresh();
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                    m.available ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {m.available ? 'In Stock' : 'Out'}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'transfers') {
    return (
      <div className="space-y-6 text-xs">
        <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
          <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-amber-700" />
            Serviced Office Bookings & Calendar Schedule
          </h3>
          {(opsData.officeBookings || []).map((ob: any) => (
            <div key={ob.id} className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 flex flex-wrap justify-between items-center gap-3">
              <div>
                <div className="font-mono font-bold">{ob.booking_code} · {ob.unit_number} ({ob.sub_type})</div>
                <div className="text-slate-700">
                  {ob.customer_name} ({ob.company_name || 'Individual'}) · {ob.start_datetime.replace('T', ' ')} → {ob.end_datetime.replace('T', ' ')}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <strong className="font-mono">{fmtMoney(ob.total_amount)}</strong>
                <StatusBadge status={ob.payment_status} />
                <StatusBadge status={ob.status} />
                <select
                  value={ob.status}
                  onChange={async (e) => {
                    await apiRequest(`/api/admin/office-bookings/${ob.id}`, {
                      method: 'PATCH',
                      token,
                      body: { status: e.target.value },
                    });
                    onRefresh();
                  }}
                  className="px-2 py-1 rounded-lg border border-stone-200 bg-white"
                >
                  <option value="Confirmed">Confirmed</option>
                  <option value="Checked In">Checked In</option>
                  <option value="Completed">Completed</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
          <h3 className="font-bold text-base text-slate-900">Airport Pickup & Drop-off Dispatch</h3>
          {opsData.transfers.map((tr: any) => (
            <div key={tr.id} className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 flex flex-wrap justify-between items-center gap-3">
              <div>
                <div className="font-mono font-bold">{tr.transfer_code} · {tr.service_type} ({tr.airline} {tr.flight_number})</div>
                <div className="text-slate-600">{tr.resident_name || 'Applicant'} · {tr.arrival_datetime.replace('T', ' ')} · {tr.vehicle_type}</div>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={tr.status} />
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest(`/api/admin/transfers/${tr.id}`, {
                      method: 'PATCH',
                      token,
                      body: { driver_name: 'Mahad Abdulle', status: 'Confirmed' },
                    });
                    onRefresh();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-900 text-white font-semibold"
                >
                  Confirm & Assign Driver
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest(`/api/admin/transfers/${tr.id}`, {
                      method: 'PATCH',
                      token,
                      body: { status: 'Completed' },
                    });
                    onRefresh();
                  }}
                  className="px-3 py-1.5 rounded-lg border border-stone-300 bg-white font-semibold"
                >
                  Mark Completed
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
          <h3 className="font-bold text-base text-slate-900">Tours & Private Transport Bookings</h3>
          {opsData.tourBookings.map((tb: any) => (
            <div key={tb.id} className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 flex flex-wrap justify-between items-center gap-3">
              <div>
                <div className="font-mono font-bold">{tb.booking_code} · {tb.package_name} ({fmtMoney(tb.total_price)})</div>
                <div className="text-slate-600">{tb.resident_name} · {tb.tour_date} @ {tb.tour_time} · {tb.destinations}</div>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={tb.status} />
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest(`/api/admin/tours/${tb.id}`, {
                      method: 'PATCH',
                      token,
                      body: { guide_driver: 'Mahad Abdulle', security_cleared: true, status: 'Confirmed' },
                    });
                    onRefresh();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-900 text-white font-semibold"
                >
                  Security Clear & Assign Guide
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3 text-xs">
      <h3 className="font-bold text-base text-slate-900">Household Services, Maintenance & Emergency Queue</h3>
      {opsData.tickets.map((st: any) => (
        <div key={st.id} className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 flex flex-wrap justify-between items-center gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono font-bold">{st.ticket_number}</span>
              <span className="font-semibold text-emerald-900">{st.category}</span>
              <span>Unit {st.unit_number}</span>
              {st.priority !== 'Normal' && <StatusBadge status={st.priority} />}
            </div>
            <div className="font-semibold text-slate-900 mt-1">{st.title}</div>
            <div className="text-slate-500">{st.description}</div>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={st.status} />
            <select
              value={st.status}
              onChange={async (e) => {
                await apiRequest(`/api/admin/tickets/${st.id}`, {
                  method: 'PATCH',
                  token,
                  body: { status: e.target.value, assigned_staff: st.assigned_staff || 'Eng. Liban Jama' },
                });
                onRefresh();
              }}
              className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white font-semibold"
            >
              <option value="Open">Open</option>
              <option value="Assigned">Assigned</option>
              <option value="In Progress">In Progress</option>
              <option value="Completed">Completed</option>
              <option value="Closed">Closed</option>
            </select>
          </div>
        </div>
      ))}
    </div>
  );
}

export function AdminReportsPanel({
  token,
  reportsData,
  financeData,
}: {
  token: string;
  reportsData: any;
  financeData: any;
}) {
  const [selectedReport, setSelectedReport] = useState('occupancy');
  const [periodView, setPeriodView] = useState<'Daily' | 'Weekly' | 'Monthly'>('Monthly');

  if (!reportsData) return null;

  const reportList: Array<[string, string, any[]]> = [
    ['occupancy', '1. Occupancy Report', reportsData.occupancy],
    ['availability', '2. Availability Report', reportsData.availability],
    ['tenants', '3. Tenant Report', reportsData.tenants],
    ['rentCollections', '4. Rent Collection Report', reportsData.rentCollections],
    ['outstanding', '5. Outstanding Balances Report', reportsData.outstanding],
    ['deposits', '6. Security Deposit Liability Report', reportsData.deposits],
    ['utilities', '7. Electricity & Water Utility Report', reportsData.utilities],
    ['restaurantSales', '8. Restaurant Sales Report', reportsData.restaurantSales],
    ['serviceRevenue', '9. Service Revenue Report', reportsData.serviceRevenue],
    ['inventory', '10. Furniture Inventory Report', reportsData.inventory],
    ['damages', '11. Damage & Loss Report', reportsData.damages],
    ['maintenance', '12. Maintenance & Service Tickets Report', reportsData.maintenance],
    ['pnl', '13. Profit & Loss Summary', financeData?.profitAndLoss?.incomeBreakdown || []],
  ];

  const active = reportList.find((r) => r[0] === selectedReport) || reportList[0];
  const rows = active[2] || [];
  const columns = rows.length > 0 ? Object.keys(rows[0]).slice(0, 7) : [];

  return (
    <div className="space-y-4 text-xs">
      <div className="no-print bg-white rounded-2xl border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedReport}
            onChange={(e) => setSelectedReport(e.target.value)}
            className="px-3 py-2 rounded-xl border border-stone-200 font-semibold bg-stone-50"
          >
            {reportList.map(([id, title]) => (
              <option key={id} value={id}>{title}</option>
            ))}
          </select>
          <div className="flex bg-stone-100 rounded-xl p-1">
            {(['Daily', 'Weekly', 'Monthly'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriodView(p)}
                className={`px-3 py-1 rounded-lg font-semibold ${
                  periodView === p ? 'bg-white shadow-2xs text-slate-900' : 'text-slate-500'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href={`/api/admin/export-excel?token=${encodeURIComponent(token)}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Download 15-Sheet Excel (.xlsx)
          </a>
          <button
            type="button"
            onClick={() => downloadCsv(`${selectedReport}-${periodView.toLowerCase()}.csv`, rows)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200 bg-white font-semibold"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-900 text-white font-semibold"
          >
            <Printer className="w-3.5 h-3.5" /> Print Report
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-stone-200 p-5 print-sheet overflow-x-auto">
        <div className="flex justify-between items-center mb-3">
          <h3 className="font-bold text-base text-slate-900">{active[1]} ({periodView})</h3>
          <span className="text-slate-500">{rows.length} records</span>
        </div>
        {rows.length === 0 ? (
          <p className="text-slate-500 py-6 text-center">No records in this report category.</p>
        ) : (
          <table className="w-full">
            <thead className="bg-stone-50 text-slate-500 border-b border-stone-200">
              <tr>
                {columns.map((c) => (
                  <th key={c} className="p-2.5 text-left capitalize">{c.replace(/_/g, ' ')}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map((r, idx) => (
                <tr key={idx}>
                  {columns.map((c) => (
                    <td key={c} className="p-2.5 font-mono text-[11px]">{String(r[c] ?? '')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function AdminSecurityAndAlertsPanel({
  mode,
  token,
  notifications,
  staff,
  roles = [],
  auditLogs,
  smartDevices,
  visitors = [],
  units = [],
  onRefresh,
  setBanner,
}: {
  mode: 'notifications' | 'security';
  token: string;
  notifications: any[];
  staff: any[];
  roles?: any[];
  auditLogs: any[];
  smartDevices: any[];
  visitors?: any[];
  units?: any[];
  onRefresh: () => void;
  setBanner: (msg: string) => void;
}) {
  const ALL_ADMIN_TABS = [
    { id: 'overview', label: 'Overview' },
    { id: 'units', label: 'Apartments & Offices' },
    { id: 'applications', label: 'Applications' },
    { id: 'residents', label: 'Residents & Contracts' },
    { id: 'checkinout', label: 'Check-In / Check-Out' },
    { id: 'utilities', label: 'Electricity & Water' },
    { id: 'inventory', label: 'Inventory & Damages' },
    { id: 'finance', label: 'Finance & Accounting' },
    { id: 'restaurant', label: 'Restaurant' },
    { id: 'transfers', label: 'Transfers & Tours' },
    { id: 'tickets', label: 'Service Tickets' },
    { id: 'forms', label: 'Printable Forms' },
    { id: 'reports', label: 'Reports' },
    { id: 'notifications', label: 'Notifications' },
    { id: 'security', label: 'Staff & Security' },
  ];

  const [newRole, setNewRole] = useState({
    name: '',
    priority: 5,
    description: '',
    allowed_tabs: ['overview', 'units', 'applications', 'notifications'] as string[],
  });

  const [newStaff, setNewStaff] = useState({
    username: '',
    full_name: '',
    role: 'Receptionist',
    email: '',
    phone: '',
    password: 'Staff123!',
    allowed_tabs: [] as string[],
  });
  const [staffStatusMsg, setStaffStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [editingStaffPerms, setEditingStaffPerms] = useState<any | null>(null);
  const [visitorForm, setVisitorForm] = useState({
    unit_id: units?.[0]?.id || 1,
    visitor_name: '',
    visitor_phone: '',
    id_number: '',
    purpose: 'Resident Visit',
  });

  const allRoleNames = Array.from(
    new Set([
      'Super Admin',
      'Property Manager',
      'Receptionist',
      'Accountant',
      'Restaurant Manager',
      'Kitchen Staff',
      'Housekeeping',
      'Maintenance Staff',
      'Driver / Tour Guide',
      'Security',
      ...roles.map((r: any) => r.name),
    ])
  );

  if (mode === 'notifications') {
    return (
      <div className="space-y-4 text-xs">
        <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-wrap justify-between items-center gap-3">
          <div>
            <h2 className="font-bold text-base text-slate-900">Cashier Booking Alerts & Automated Reminders</h2>
            <p className="text-slate-500">Live notifications for new Apartment/Office bookings, Rent, Overdue Payment & Contract Expiry.</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={async () => {
                await apiRequest('/api/admin/notifications/mark-read', { method: 'POST', token });
                setBanner('All notifications marked as read.');
                onRefresh();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200 bg-white text-slate-700 font-semibold"
            >
              Mark All Read
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await apiRequest('/api/admin/notifications/run-reminders', {
                  method: 'POST',
                  token,
                });
                setBanner(`Dispatched ${res.createdCount} automated reminders!`);
                onRefresh();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-900 text-white font-semibold"
            >
              <Bell className="w-4 h-4" /> Run Automated Reminder Sweep
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 divide-y divide-stone-100">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`p-3.5 flex justify-between items-start gap-3 ${
                n.recipient_type === 'Staff' && !n.is_read ? 'bg-amber-50/70' : ''
              }`}
            >
              <div>
                <div className="font-bold text-slate-900">
                  [{n.channel}] {n.trigger_type} → {n.recipient_name} ({n.recipient_contact})
                </div>
                <p className="text-slate-600 mt-0.5">{n.message}</p>
                <span className="text-[10px] text-slate-400 font-mono">{n.created_at}</span>
              </div>
              <StatusBadge status={n.is_read ? 'Read' : n.status} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-xs">
      <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-wrap justify-between items-center gap-3">
        <div>
          <h2 className="font-bold text-base text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            Staff Permissions, Two-Factor Auth (2FA), Smart Devices & Backup
          </h2>
          <p className="text-slate-500">AES-256-GCM encrypted ID vault, scrypt passwords, Phase 3 smart hardware & immutable audit logs.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/api/admin/export-excel?token=${encodeURIComponent(token)}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 text-white font-semibold"
          >
            <FileSpreadsheet className="w-4 h-4" /> 15-Sheet Excel (.xlsx)
          </a>
          <a
            href={`/api/admin/backup?token=${encodeURIComponent(token)}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-900 text-white font-semibold"
          >
            <Download className="w-4 h-4" /> JSON Backup
          </a>
        </div>
      </div>

      {/* Create Custom Staff Role & Allowed Tabs */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await apiRequest('/api/admin/roles', { method: 'POST', token, body: newRole });
            setBanner(`Saved custom role "${newRole.name}" with ${newRole.allowed_tabs.length} permitted sections.`);
            setNewRole({ name: '', priority: 5, description: '', allowed_tabs: ['overview'] });
            onRefresh();
          } catch (err) {
            setBanner((err as Error).message);
          }
        }}
        className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3"
      >
        <div className="font-bold text-sm text-slate-900">Create Custom Staff Role (Choose What Admin Sections to Show/Hide)</div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input
            required
            placeholder="Role Name (e.g. Cashier / Front Desk)"
            value={newRole.name}
            onChange={(e) => setNewRole({ ...newRole, name: e.target.value })}
            className="px-3 py-2 rounded-lg border border-stone-200"
          />
          <input
            type="number"
            min={1}
            max={99}
            placeholder="Priority (1 = Highest)"
            value={newRole.priority}
            onChange={(e) => setNewRole({ ...newRole, priority: Number(e.target.value) })}
            className="px-3 py-2 rounded-lg border border-stone-200 font-mono"
          />
          <input
            placeholder="Description (Optional)"
            value={newRole.description}
            onChange={(e) => setNewRole({ ...newRole, description: e.target.value })}
            className="px-3 py-2 rounded-lg border border-stone-200"
          />
          <button type="submit" className="px-4 py-2 rounded-xl bg-amber-600 text-white font-semibold">
            Save Role Permissions
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {ALL_ADMIN_TABS.map((tItem) => {
            const checked = newRole.allowed_tabs.includes(tItem.id);
            return (
              <label key={tItem.id} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border cursor-pointer ${
                checked ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold' : 'bg-stone-50 border-stone-200 text-slate-600'
              }`}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => {
                    const next = e.target.checked
                      ? [...newRole.allowed_tabs, tItem.id]
                      : newRole.allowed_tabs.filter((x) => x !== tItem.id);
                    setNewRole({ ...newRole, allowed_tabs: next });
                  }}
                />
                {tItem.label}
              </label>
            );
          })}
        </div>
        {roles.length > 0 && (
          <div className="pt-2 border-t border-stone-100 flex flex-wrap gap-2">
            {roles.map((r: any) => (
              <div key={r.id} className="px-2.5 py-1 rounded-lg bg-stone-100 text-[11px] flex items-center gap-2">
                <strong>{r.name}</strong> ({(r.allowed_tabs || []).length} tabs)
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest(`/api/admin/roles/${r.id}`, { method: 'DELETE', token });
                    onRefresh();
                  }}
                  className="text-rose-600 font-bold"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </form>

      {/* Add Staff User */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setStaffStatusMsg(null);
          try {
            await apiRequest('/api/admin/staff', { method: 'POST', token, body: newStaff });
            const msg = `Added staff account ${newStaff.full_name} (${newStaff.role}).`;
            setStaffStatusMsg({ type: 'ok', text: msg });
            setBanner(msg);
            setNewStaff({ username: '', full_name: '', role: 'Receptionist', email: '', phone: '', password: 'Staff123!', allowed_tabs: [] });
            onRefresh();
          } catch (err) {
            const errMsg = (err as Error).message;
            setStaffStatusMsg({ type: 'err', text: errMsg });
            setBanner(errMsg);
          }
        }}
        className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3"
      >
        <div className="font-bold text-sm text-slate-900">Create Staff User Account</div>
        {staffStatusMsg && (
          <div className={`p-2.5 rounded-lg text-xs font-semibold ${
            staffStatusMsg.type === 'ok'
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border border-rose-200 text-rose-800'
          }`}>
            {staffStatusMsg.text}
          </div>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
          <input
            required
            placeholder="Username"
            value={newStaff.username}
            onChange={(e) => setNewStaff({ ...newStaff, username: e.target.value })}
            className="px-3 py-2 rounded-lg border border-stone-200"
          />
          <input
            required
            placeholder="Full Name"
            value={newStaff.full_name}
            onChange={(e) => setNewStaff({ ...newStaff, full_name: e.target.value })}
            className="px-3 py-2 rounded-lg border border-stone-200"
          />
          <select
            value={newStaff.role}
            onChange={(e) => setNewStaff({ ...newStaff, role: e.target.value })}
            className="px-2 py-2 rounded-lg border border-stone-200"
          >
            {allRoleNames.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          <input
            placeholder="Phone"
            value={newStaff.phone}
            onChange={(e) => setNewStaff({ ...newStaff, phone: e.target.value })}
            className="px-3 py-2 rounded-lg border border-stone-200"
          />
          <input
            required
            type="password"
            placeholder="Password"
            value={newStaff.password}
            onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })}
            className="px-3 py-2 rounded-lg border border-stone-200"
          />
          <button type="submit" className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-emerald-900 text-white font-semibold">
            <Plus className="w-3.5 h-3.5" /> Add Staff
          </button>
        </div>
        <div>
          <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
            Custom Visible Sections for this User (leave unchecked to use Role defaults):
          </div>
          <div className="flex flex-wrap gap-1.5">
            {ALL_ADMIN_TABS.map((tItem) => {
              const checked = newStaff.allowed_tabs.includes(tItem.id);
              return (
                <label key={tItem.id} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] cursor-pointer ${
                  checked ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold' : 'bg-stone-50 border-stone-200 text-slate-600'
                }`}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...newStaff.allowed_tabs, tItem.id]
                        : newStaff.allowed_tabs.filter((x) => x !== tItem.id);
                      setNewStaff({ ...newStaff, allowed_tabs: next });
                    }}
                  />
                  {tItem.label}
                </label>
              );
            })}
          </div>
        </div>
      </form>

      <div className="bg-white rounded-2xl border border-stone-200 overflow-x-auto">
        <table className="w-full">
          <thead className="bg-stone-50 text-slate-500 border-b border-stone-200">
            <tr>
              <th className="p-3 text-left">Staff Name</th>
              <th className="p-3 text-left">Username</th>
              <th className="p-3 text-left">Role</th>
              <th className="p-3 text-left">Visible Tabs</th>
              <th className="p-3 text-left">2FA Security</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {staff.map((s) => (
              <tr key={s.id}>
                <td className="p-3 font-semibold">{s.full_name}</td>
                <td className="p-3 font-mono">{s.username}</td>
                <td className="p-3"><StatusBadge status={s.role} /></td>
                <td className="p-3">
                  <button
                    type="button"
                    onClick={() => setEditingStaffPerms({ ...s, allowed_tabs: s.allowed_tabs || [] })}
                    className="px-2.5 py-1 rounded-lg border border-stone-200 bg-stone-50 hover:bg-stone-100 font-semibold text-slate-700"
                  >
                    {(s.allowed_tabs || []).length > 0 ? `${s.allowed_tabs.length} Custom Tabs` : 'Role Default'} · Edit
                  </button>
                </td>
                <td className="p-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest(`/api/admin/staff/${s.id}`, {
                        method: 'PATCH',
                        token,
                        body: { two_factor_enabled: !s.two_factor_enabled },
                      });
                      onRefresh();
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold ${
                      s.two_factor_enabled ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-stone-50 border-stone-200 text-slate-600'
                    }`}
                  >
                    <Lock className="w-3 h-3" /> {s.two_factor_enabled ? '2FA Enabled' : 'Enable 2FA'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm(`Delete staff user ${s.username}?`)) return;
                      try {
                        await apiRequest(`/api/admin/staff/${s.id}`, { method: 'DELETE', token });
                        setBanner(`Deleted staff user ${s.username}.`);
                        onRefresh();
                      } catch (err) {
                        setBanner((err as Error).message);
                      }
                    }}
                    className="px-2 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editingStaffPerms && (
        <div className="bg-white rounded-2xl border-2 border-emerald-700 p-4 space-y-3">
          <div className="flex justify-between items-center">
            <div className="font-bold text-sm text-slate-900">
              Edit Permissions for {editingStaffPerms.full_name} ({editingStaffPerms.username})
            </div>
            <button type="button" onClick={() => setEditingStaffPerms(null)} className="text-slate-500 underline">
              Close
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {ALL_ADMIN_TABS.map((tItem) => {
              const checked = (editingStaffPerms.allowed_tabs || []).includes(tItem.id);
              return (
                <label key={tItem.id} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border cursor-pointer ${
                  checked ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold' : 'bg-stone-50 border-stone-200 text-slate-600'
                }`}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      const curr = editingStaffPerms.allowed_tabs || [];
                      const next = e.target.checked ? [...curr, tItem.id] : curr.filter((x: string) => x !== tItem.id);
                      setEditingStaffPerms({ ...editingStaffPerms, allowed_tabs: next });
                    }}
                  />
                  {tItem.label}
                </label>
              );
            })}
          </div>
          <button
            type="button"
            onClick={async () => {
              await apiRequest(`/api/admin/staff/${editingStaffPerms.id}`, {
                method: 'PATCH',
                token,
                body: { allowed_tabs: editingStaffPerms.allowed_tabs },
              });
              setBanner(`Updated visible Admin sections for ${editingStaffPerms.full_name}.`);
              setEditingStaffPerms(null);
              onRefresh();
            }}
            className="px-4 py-2 rounded-xl bg-emerald-900 text-white font-semibold"
          >
            Save User Permissions
          </button>
        </div>
      )}

      {/* Phase 3 Smart Locks & Smart Meters Readiness */}
      <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3">
        <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
          <Cpu className="w-4 h-4 text-emerald-700" />
          Phase 3 Readiness: Smart Locks & Smart Meters Telemetry
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {smartDevices.map((sd) => (
            <div key={sd.id} className="p-3 rounded-xl bg-stone-50 border border-stone-200 flex justify-between items-center gap-2">
              <div>
                <div className="font-bold text-slate-900">{sd.unit_number} · {sd.device_type}</div>
                <div className="font-mono text-[11px] text-slate-500">
                  SN: {sd.serial_number} ·{' '}
                  {sd.device_type === 'Smart Lock'
                    ? `Active PIN: ${sd.active_pin || 'None'}`
                    : `Reading: ${sd.last_reading}`}
                </div>
              </div>
              {sd.device_type === 'Smart Lock' ? (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await apiRequest(`/api/admin/smart-devices/${sd.id}/generate-pin`, {
                      method: 'POST',
                      token,
                    });
                    setBanner(`New Smart Lock PIN issued for ${sd.unit_number}: ${res.active_pin}`);
                    onRefresh();
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-900 text-white font-semibold"
                >
                  <KeyRound className="w-3 h-3" /> Rotate PIN
                </button>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await apiRequest(`/api/admin/smart-devices/${sd.id}/sync-meter`, {
                      method: 'POST',
                      token,
                    });
                    setBanner(`Synced ${sd.serial_number}: +${res.delta} units (now ${res.last_reading}).`);
                    onRefresh();
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-sky-700 text-white font-semibold"
                >
                  Sync Telemetry
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Security Gate Visitor Access Control */}
      <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3">
        <h3 className="font-bold text-sm text-slate-900">Security Gate Visitor Access Log</h3>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await apiRequest('/api/admin/visitors', { method: 'POST', token, body: visitorForm });
              setBanner(`Visitor ${visitorForm.visitor_name} cleared & checked in.`);
              setVisitorForm({ ...visitorForm, visitor_name: '', visitor_phone: '', id_number: '' });
              onRefresh();
            } catch (err) {
              setBanner((err as Error).message);
            }
          }}
          className="grid grid-cols-2 sm:grid-cols-6 gap-2"
        >
          <select
            value={visitorForm.unit_id}
            onChange={(e) => setVisitorForm({ ...visitorForm, unit_id: Number(e.target.value) })}
            className="px-2 py-2 rounded-lg border border-stone-200"
          >
            {units.map((u: any) => (
              <option key={u.id} value={u.id}>{u.unit_number}</option>
            ))}
          </select>
          <input
            required
            placeholder="Visitor Name"
            value={visitorForm.visitor_name}
            onChange={(e) => setVisitorForm({ ...visitorForm, visitor_name: e.target.value })}
            className="px-2.5 py-2 rounded-lg border border-stone-200"
          />
          <input
            required
            placeholder="Phone"
            value={visitorForm.visitor_phone}
            onChange={(e) => setVisitorForm({ ...visitorForm, visitor_phone: e.target.value })}
            className="px-2.5 py-2 rounded-lg border border-stone-200"
          />
          <input
            placeholder="ID / Badge"
            value={visitorForm.id_number}
            onChange={(e) => setVisitorForm({ ...visitorForm, id_number: e.target.value })}
            className="px-2.5 py-2 rounded-lg border border-stone-200 font-mono"
          />
          <input
            placeholder="Purpose"
            value={visitorForm.purpose}
            onChange={(e) => setVisitorForm({ ...visitorForm, purpose: e.target.value })}
            className="px-2.5 py-2 rounded-lg border border-stone-200"
          />
          <button type="submit" className="px-3 py-2 rounded-xl bg-emerald-900 text-white font-semibold">
            Log Visitor In
          </button>
        </form>
        <div className="divide-y divide-stone-100">
          {visitors.map((v: any) => (
            <div key={v.id} className="py-2 flex flex-wrap justify-between items-center gap-2">
              <div>
                <span className="font-mono font-bold">{v.badge_number}</span> · <strong>{v.visitor_name}</strong> ({v.visitor_phone}) → Unit <strong>{v.unit_number}</strong> · {v.purpose}
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={v.status} />
                {v.status === 'Checked In' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest(`/api/admin/visitors/${v.id}/checkout`, { method: 'PATCH', token });
                      onRefresh();
                    }}
                    className="px-2.5 py-1 rounded-lg border border-stone-200 bg-stone-50 font-semibold"
                  >
                    Check Out
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2">
        <h3 className="font-bold text-sm text-slate-900">Immutable Audit Log</h3>
        <div className="max-h-72 overflow-y-auto divide-y divide-stone-100">
          {auditLogs.map((log) => (
            <div key={log.id} className="py-2 flex justify-between gap-2">
              <div>
                <span className="font-mono font-bold text-emerald-900">{log.action}</span> ·{' '}
                <strong>{log.actor_name}</strong> ({log.actor_role}) — {log.details}
              </div>
              <span className="text-[10px] font-mono text-slate-400 shrink-0">{log.created_at}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
