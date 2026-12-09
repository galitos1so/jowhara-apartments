import React, { useState } from 'react';
import { Download, FileText, Printer } from 'lucide-react';
import { fmtMoney } from '../utils/export';

const FORM_TITLES = [
  '1. Customer Registration Form',
  '2. Rental Agreement',
  '3. Apartment Rules and Regulations',
  '4. Reservation Form',
  '5. Check-in & Handover Form',
  '6. Furniture and Inventory Checklist',
  '7. Rental Invoice',
  '8. Payment Receipt Voucher',
  '9. Security Deposit Form',
  '10. Customer Account Statement',
  '11. Utility Bill Statement',
  '12. Maintenance Request Form',
  '13. Property Damage and Loss Report',
  '14. Check-out Inspection Form',
  '15. Final Settlement and Clearance Form',
];

export function PrintableForms({ context, token }: { context: any; token?: string }) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [selectedContractId, setSelectedContractId] = useState<number>(
    context?.contracts?.[0]?.id || 1
  );

  if (!context) return null;

  const contract =
    context.contracts.find((c: any) => c.id === Number(selectedContractId)) ||
    context.contracts[0];
  const resident =
    context.residents.find((r: any) => r.id === contract?.resident_id) ||
    context.residents[0];
  const invoice =
    context.invoices.find((i: any) => i.resident_id === resident?.id) ||
    context.invoices[0];
  const payment =
    context.payments.find((p: any) => p.invoice_id === invoice?.id) ||
    context.payments[0];
  const checkIn =
    context.inspections.find(
      (x: any) => x.contract_id === contract?.id && x.type === 'Check-in'
    ) || context.inspections[0];
  const checkOut =
    context.inspections.find(
      (x: any) => x.contract_id === contract?.id && x.type === 'Check-out'
    ) || null;
  const meter =
    context.meterReadings.find((m: any) => m.unit_id === contract?.unit_id) ||
    context.meterReadings[0];
  const unitInv = context.inventory.filter(
    (ii: any) => ii.unit_id === contract?.unit_id
  );
  const ticket = context.tickets[0];
  const damage = context.damages[0];
  const booking = context.officeBookings[0];

  const residentInvoices = context.invoices.filter(
    (i: any) => i.resident_id === resident?.id
  );

  return (
    <div className="space-y-4">
      <div className="no-print bg-white rounded-2xl border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 uppercase">
              Select Official Document (15 Forms)
            </label>
            <select
              value={selectedIdx}
              onChange={(e) => setSelectedIdx(Number(e.target.value))}
              className="mt-1 px-3 py-2 rounded-xl border border-stone-200 text-xs font-semibold bg-stone-50"
            >
              {FORM_TITLES.map((title, idx) => (
                <option key={title} value={idx}>
                  {title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 uppercase">
              Resident / Contract Context
            </label>
            <select
              value={selectedContractId}
              onChange={(e) => setSelectedContractId(Number(e.target.value))}
              className="mt-1 px-3 py-2 rounded-xl border border-stone-200 text-xs font-semibold bg-stone-50"
            >
              {context.contracts.map((c: any) => (
                <option key={c.id} value={c.id}>
                  {c.contract_number} — {c.resident_name} ({c.unit_number})
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {token && (
            <a
              href={`/api/admin/export-form-docx/${selectedIdx}?contractId=${selectedContractId}&token=${encodeURIComponent(token)}`}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-700 text-emerald-900 hover:bg-emerald-50 text-xs font-semibold"
            >
              <Download className="w-4 h-4" />
              Download Word (.docx)
            </a>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold"
          >
            <Printer className="w-4 h-4" />
            Print / Save Official Form
          </button>
        </div>
      </div>

      {/* Printable Official Sheet */}
      <div className="bg-white rounded-2xl border border-stone-200 p-8 sm:p-10 shadow-xs print-sheet max-w-4xl mx-auto text-xs space-y-6">
        <div className="flex justify-between items-start border-b-2 border-emerald-900 pb-4">
          <div className="flex items-center gap-3">
            <img
              src="/images/jowhara-logo.jpg"
              alt="Jowhara Apartments"
              className="h-16 w-16 rounded-xl bg-white p-0.5 object-contain border border-stone-200"
            />
            <div>
              <div className="font-serif text-2xl text-emerald-950">
                Jowhara Apartments — Furnished Residences &amp; Serviced Offices
              </div>
              <p className="text-slate-500">
                {contract?.property_address || 'Maka Al-Mukarama Road, KM4, Mogadishu'} · +252 61 555 0100
              </p>
            </div>
          </div>
          <div className="text-right">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-emerald-50 text-emerald-900 font-bold">
              <FileText className="w-3.5 h-3.5" />
              {FORM_TITLES[selectedIdx]}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Date: {new Date().toISOString().slice(0, 10)}
            </div>
          </div>
        </div>

        {/* Form Bodies */}
        {selectedIdx === 0 && resident && (
          <div className="space-y-4">
            <h3 className="font-bold text-sm uppercase tracking-wider">1. Tenant & Guarantor Registration</h3>
            <div className="grid grid-cols-2 gap-3 border border-stone-200 p-4 rounded-xl">
              <div><span className="text-slate-500">Full Name:</span> <strong>{resident.full_name}</strong></div>
              <div><span className="text-slate-500">Phone / WhatsApp:</span> <strong>{resident.phone}</strong></div>
              <div><span className="text-slate-500">Nationality:</span> <strong>{resident.nationality}</strong></div>
              <div><span className="text-slate-500">ID ({resident.id_type}):</span> <strong className="font-mono">{resident.id_number_masked}</strong></div>
              <div><span className="text-slate-500">Current Address:</span> <strong>{resident.current_address}</strong></div>
              <div><span className="text-slate-500">Workplace:</span> <strong>{resident.workplace}</strong></div>
              <div className="col-span-2"><span className="text-slate-500">Emergency Contact:</span> <strong>{resident.emergency_contact}</strong></div>
            </div>
            <div className="grid grid-cols-2 gap-3 border border-stone-200 p-4 rounded-xl bg-stone-50">
              <div className="col-span-2 font-bold">Guarantor (Damiin) Details</div>
              <div><span className="text-slate-500">Guarantor Name:</span> <strong>{resident.guarantor_name || 'N/A'}</strong></div>
              <div><span className="text-slate-500">Guarantor Phone:</span> <strong>{resident.guarantor_phone || 'N/A'}</strong></div>
              <div><span className="text-slate-500">Guarantor ID:</span> <strong className="font-mono">{resident.guarantor_id_masked || 'N/A'}</strong></div>
              <div><span className="text-slate-500">Relationship:</span> <strong>{resident.guarantor_relationship || 'N/A'}</strong></div>
            </div>
          </div>
        )}

        {selectedIdx === 1 && contract && (
          <div className="space-y-4 leading-relaxed">
            <h3 className="font-bold text-sm uppercase tracking-wider">
              2. Residential Rental Agreement ({contract.contract_number})
            </h3>
            <p>
              This Rental Agreement is entered between <strong>Jowhara Apartments</strong> (Landlord) and{' '}
              <strong>{contract.resident_name}</strong> (Tenant, ID: {contract.id_number_masked}) for furnished
              Apartment <strong>{contract.unit_number}</strong> (Floor {contract.floor}).
            </p>
            <div className="grid grid-cols-2 gap-3 bg-stone-50 p-4 rounded-xl border border-stone-200">
              <div>Start Date: <strong>{contract.start_date}</strong></div>
              <div>End Date: <strong>{contract.end_date}</strong></div>
              <div>Monthly Rent: <strong className="font-mono">{fmtMoney(contract.rent_amount)}</strong></div>
              <div>Refundable Security Deposit: <strong className="font-mono">{fmtMoney(contract.security_deposit_amount)}</strong></div>
            </div>
            <p>
              The Tenant agrees to pay rent on time, maintain all listed furniture & appliances in good condition,
              pay metered electricity and water charges, and provide notice prior to check-out inspection.
            </p>
          </div>
        )}

        {selectedIdx === 2 && (
          <div className="space-y-3 leading-relaxed">
            <h3 className="font-bold text-sm uppercase tracking-wider">3. Apartment Rules and Regulations</h3>
            <ol className="list-decimal pl-5 space-y-1.5">
              <li>No structural alterations, drilling nails into walls, or moving major furniture without written permission.</li>
              <li>Quiet hours are observed between 22:30 and 06:30 to ensure comfort for all residents.</li>
              <li>All visitors must register with Security at reception; maximum occupancy limits must be respected.</li>
              <li>Security deposit is held as a trust liability and reconciled against final utilities and damage checklist upon check-out.</li>
              <li>Residents must report water leaks, electrical faults, or AC issues promptly via the Resident Portal.</li>
            </ol>
          </div>
        )}

        {selectedIdx === 3 && (
          <div className="space-y-3">
            <h3 className="font-bold text-sm uppercase tracking-wider">4. Unit / Office Reservation Form</h3>
            {booking ? (
              <div className="grid grid-cols-2 gap-3 border border-stone-200 p-4 rounded-xl">
                <div>Reservation Code: <strong className="font-mono">{booking.booking_code}</strong></div>
                <div>Unit: <strong>{booking.unit_number} ({booking.sub_type})</strong></div>
                <div>Customer: <strong>{booking.customer_name}</strong></div>
                <div>Company: <strong>{booking.company_name || 'Individual'}</strong></div>
                <div>Window: <strong>{booking.start_datetime} → {booking.end_datetime}</strong></div>
                <div>Total Amount: <strong className="font-mono">{fmtMoney(booking.total_amount)}</strong></div>
              </div>
            ) : (
              <p>Reservation reference recorded for Unit {contract?.unit_number}.</p>
            )}
          </div>
        )}

        {selectedIdx === 4 && checkIn && (
          <div className="space-y-3">
            <h3 className="font-bold text-sm uppercase tracking-wider">5. Check-in & Key Handover Form</h3>
            <div className="grid grid-cols-2 gap-3 border border-stone-200 p-4 rounded-xl">
              <div>Apartment: <strong>{checkIn.unit_number}</strong></div>
              <div>Tenant: <strong>{checkIn.resident_name}</strong></div>
              <div>Check-in Date: <strong>{checkIn.inspection_date}</strong></div>
              <div>Keys Handed Over: <strong>{checkIn.keys_count} keys</strong></div>
              <div>Initial Electricity Reading: <strong className="font-mono">{checkIn.electricity_reading} kWh</strong></div>
              <div>Initial Water Reading: <strong className="font-mono">{checkIn.water_reading} m³</strong></div>
              <div className="col-span-2">Inspection Notes: {checkIn.notes}</div>
            </div>
          </div>
        )}

        {selectedIdx === 5 && (
          <div className="space-y-3">
            <h3 className="font-bold text-sm uppercase tracking-wider">
              6. Furniture and Inventory Checklist — Unit {contract?.unit_number}
            </h3>
            <table className="w-full border border-stone-200">
              <thead className="bg-stone-100">
                <tr>
                  <th className="p-2 text-left">Item</th>
                  <th className="p-2 text-left">Location</th>
                  <th className="p-2 text-center">Qty</th>
                  <th className="p-2 text-left">Condition</th>
                  <th className="p-2 text-right">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {unitInv.map((it: any) => (
                  <tr key={it.id}>
                    <td className="p-2 font-semibold">{it.item_name}</td>
                    <td className="p-2">{it.location_detail}</td>
                    <td className="p-2 text-center font-mono">{it.quantity}</td>
                    <td className="p-2">{it.condition}</td>
                    <td className="p-2 text-right font-mono">{fmtMoney(it.purchase_price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {selectedIdx === 6 && invoice && (
          <div className="space-y-4">
            <div className="flex justify-between">
              <div>
                <div className="font-mono font-bold text-sm">{invoice.invoice_number}</div>
                <div>Customer: <strong>{invoice.resident_name}</strong> · Unit: <strong>{invoice.unit_number}</strong></div>
              </div>
              <div>Period: <strong>{invoice.period_label}</strong> · Due: {invoice.due_date}</div>
            </div>
            <table className="w-full border border-stone-200">
              <thead className="bg-stone-100">
                <tr>
                  <th className="p-2 text-left">Category</th>
                  <th className="p-2 text-left">Description</th>
                  <th className="p-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {(invoice.items || []).map((it: any) => (
                  <tr key={it.id}>
                    <td className="p-2 font-semibold">{it.category}</td>
                    <td className="p-2">{it.description}</td>
                    <td className="p-2 text-right font-mono">{fmtMoney(it.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-end gap-8 font-bold text-sm pt-2">
              <span>Total: {fmtMoney(invoice.total_amount)}</span>
              <span>Paid: {fmtMoney(invoice.amount_paid)}</span>
              <span>Balance Due: {fmtMoney(invoice.balance_due)}</span>
            </div>
          </div>
        )}

        {selectedIdx === 7 && payment && (
          <div className="space-y-4 border border-stone-200 p-5 rounded-xl bg-stone-50">
            <h3 className="font-bold text-sm uppercase">8. Official Payment Receipt Voucher</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>Receipt No: <strong className="font-mono">{payment.receipt_number}</strong></div>
              <div>Date: <strong>{payment.payment_date}</strong></div>
              <div>Received From: <strong>{payment.resident_name || 'Customer'}</strong></div>
              <div>Against Invoice: <strong className="font-mono">{payment.invoice_number}</strong></div>
              <div>Amount Paid: <strong className="font-mono text-emerald-800 text-sm">{fmtMoney(payment.amount)}</strong></div>
              <div>Payment Method: <strong>{payment.method} ({payment.reference_code})</strong></div>
            </div>
          </div>
        )}

        {selectedIdx === 8 && contract && (
          <div className="space-y-3 border border-stone-200 p-5 rounded-xl">
            <h3 className="font-bold text-sm uppercase">9. Security Deposit Acknowledgement Form</h3>
            <p>
              Received and held in trust (Liability Account) from <strong>{contract.resident_name}</strong> the sum of{' '}
              <strong className="font-mono">{fmtMoney(contract.security_deposit_amount)}</strong> as refundable security
              deposit for Apartment <strong>{contract.unit_number}</strong> under Contract{' '}
              <strong className="font-mono">{contract.contract_number}</strong>.
            </p>
            <div>Current Deposit Status: <strong>{contract.deposit_status}</strong></div>
          </div>
        )}

        {selectedIdx === 9 && (
          <div className="space-y-3">
            <h3 className="font-bold text-sm uppercase">10. Customer Account Statement — {resident?.full_name}</h3>
            <table className="w-full border border-stone-200">
              <thead className="bg-stone-100">
                <tr>
                  <th className="p-2 text-left">Invoice</th>
                  <th className="p-2 text-left">Period</th>
                  <th className="p-2 text-right">Billed</th>
                  <th className="p-2 text-right">Paid</th>
                  <th className="p-2 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {residentInvoices.map((inv: any) => (
                  <tr key={inv.id}>
                    <td className="p-2 font-mono">{inv.invoice_number}</td>
                    <td className="p-2">{inv.period_label}</td>
                    <td className="p-2 text-right font-mono">{fmtMoney(inv.total_amount)}</td>
                    <td className="p-2 text-right font-mono">{fmtMoney(inv.amount_paid)}</td>
                    <td className="p-2 text-right font-mono font-bold">{fmtMoney(inv.balance_due)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {selectedIdx === 10 && meter && (
          <div className="space-y-3 border border-stone-200 p-5 rounded-xl">
            <h3 className="font-bold text-sm uppercase">11. Utility Bill Statement ({meter.period_label})</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>Unit: <strong>{meter.unit_number}</strong></div>
              <div>Meter Reader: <strong>{meter.reader_name}</strong></div>
              <div>Electricity: {meter.electricity_prev} → {meter.electricity_curr} kWh @ ${meter.electricity_rate_applied} = <strong>{fmtMoney(meter.electricity_amount)}</strong></div>
              <div>Water: {meter.water_prev} → {meter.water_curr} m³ @ ${meter.water_rate_applied} = <strong>{fmtMoney(meter.water_amount)}</strong></div>
            </div>
          </div>
        )}

        {selectedIdx === 11 && (
          <div className="space-y-3 border border-stone-200 p-5 rounded-xl">
            <h3 className="font-bold text-sm uppercase">12. Maintenance & Service Request Form</h3>
            {ticket ? (
              <div className="grid grid-cols-2 gap-3">
                <div>Ticket No: <strong className="font-mono">{ticket.ticket_number}</strong></div>
                <div>Category: <strong>{ticket.category}</strong></div>
                <div>Unit: <strong>{ticket.unit_number}</strong></div>
                <div>Assigned Technician: <strong>{ticket.assigned_staff || 'Pending'}</strong></div>
                <div className="col-span-2">Issue: {ticket.title} — {ticket.description}</div>
              </div>
            ) : (
              <p>No maintenance requests recorded yet.</p>
            )}
          </div>
        )}

        {selectedIdx === 12 && (
          <div className="space-y-3 border border-stone-200 p-5 rounded-xl">
            <h3 className="font-bold text-sm uppercase">13. Property Damage & Loss Report</h3>
            {damage ? (
              <div className="grid grid-cols-2 gap-3">
                <div>Report No: <strong className="font-mono">{damage.report_number}</strong></div>
                <div>Unit: <strong>{damage.unit_number}</strong></div>
                <div>Repair Cost: <strong className="font-mono">{fmtMoney(damage.repair_cost)}</strong></div>
                <div>Recovery Method: <strong>{damage.recovery_method}</strong></div>
                <div className="col-span-2">Description: {damage.description}</div>
              </div>
            ) : (
              <p>Zero property damages reported for the selected record — all inventory intact.</p>
            )}
          </div>
        )}

        {selectedIdx === 13 && (
          <div className="space-y-3 border border-stone-200 p-5 rounded-xl">
            <h3 className="font-bold text-sm uppercase">14. Check-out Inspection Form</h3>
            {checkOut ? (
              <div className="grid grid-cols-2 gap-3">
                <div>Check-out Date: <strong>{checkOut.inspection_date}</strong></div>
                <div>Keys Returned: <strong>{checkOut.keys_count}</strong></div>
                <div>Final Electricity: <strong className="font-mono">{checkOut.electricity_reading} kWh</strong></div>
                <div>Final Water: <strong className="font-mono">{checkOut.water_reading} m³</strong></div>
                <div className="col-span-2">Notes: {checkOut.notes}</div>
              </div>
            ) : (
              <p>Check-out inspection pending completion for contract {contract?.contract_number}. Use Check-in / Check-out tab to finalize.</p>
            )}
          </div>
        )}

        {selectedIdx === 14 && (
          <div className="space-y-3 border border-stone-200 p-5 rounded-xl">
            <h3 className="font-bold text-sm uppercase">15. Final Settlement & Clearance Form</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>Tenant: <strong>{contract?.resident_name}</strong></div>
              <div>Unit: <strong>{contract?.unit_number}</strong></div>
              <div>Security Deposit Held: <strong className="font-mono">{fmtMoney(contract?.security_deposit_amount)}</strong></div>
              <div>Deposit Status: <strong>{contract?.deposit_status}</strong></div>
            </div>
            <p className="text-slate-600">
              Upon completion of Check-out Inspection, final meter settlement, key return, and inventory clearance,
              any remaining security deposit is refunded to the tenant and clearance is granted.
            </p>
          </div>
        )}

        {/* Signature Footer */}
        <div className="grid grid-cols-2 gap-10 pt-8 border-t border-stone-200">
          <div>
            <div className="h-10 border-b border-slate-400" />
            <div className="text-[11px] text-slate-500 mt-1">Customer / Resident Signature & Date</div>
          </div>
          <div>
            <div className="h-10 border-b border-slate-400" />
            <div className="text-[11px] text-slate-500 mt-1">Authorized Property Manager / Stamp</div>
          </div>
        </div>
      </div>
    </div>
  );
}
