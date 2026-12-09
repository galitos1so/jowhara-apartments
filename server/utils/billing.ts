import { getDb } from '../db.js';

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function generateCode(prefix: string): string {
  const random = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}-${random}`;
}

export function calculateUtilityCharge(
  prevReading: number,
  currReading: number,
  rate: number
): { consumption: number; amount: number } {
  if (currReading < prevReading) {
    throw new Error('Current meter reading cannot be less than previous reading');
  }
  if (rate < 0) {
    throw new Error('Utility rate cannot be negative');
  }
  const consumption = round2(currReading - prevReading);
  const amount = round2(consumption * rate);
  return { consumption, amount };
}

export function hasOfficeBookingConflict(
  unitId: number,
  startDatetime: string,
  endDatetime: string,
  excludeBookingId?: number
): boolean {
  const db = getDb();
  const startMs = new Date(startDatetime).getTime();
  const endMs = new Date(endDatetime).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    throw new Error('End date/time must be after start date/time');
  }

  const rows = db
    .prepare(
      `SELECT id, start_datetime, end_datetime FROM office_bookings
       WHERE unit_id = ? AND status != 'Cancelled'`
    )
    .all(unitId) as Array<{ id: number; start_datetime: string; end_datetime: string }>;

  return rows.some((row) => {
    if (excludeBookingId && row.id === excludeBookingId) return false;
    const existingStart = new Date(row.start_datetime).getTime();
    const existingEnd = new Date(row.end_datetime).getTime();
    return startMs < existingEnd && endMs > existingStart;
  });
}

export function recalculateInvoice(invoiceId: number) {
  const db = getDb();
  const invoice = db
    .prepare('SELECT id, due_date, status FROM invoices WHERE id = ?')
    .get(invoiceId) as { id: number; due_date: string; status: string } | undefined;

  if (!invoice) return null;

  const itemsSumRow = db
    .prepare('SELECT COALESCE(SUM(amount), 0) as total FROM invoice_items WHERE invoice_id = ?')
    .get(invoiceId) as { total: number };

  const notesRows = db
    .prepare('SELECT note_type, amount FROM credit_debit_notes WHERE invoice_id = ?')
    .all(invoiceId) as Array<{ note_type: 'Credit Note' | 'Debit Note'; amount: number }>;

  let debitTotal = 0;
  let creditTotal = 0;
  for (const n of notesRows) {
    if (n.note_type === 'Debit Note') debitTotal += n.amount;
    else creditTotal += n.amount;
  }

  const paymentsRow = db
    .prepare('SELECT COALESCE(SUM(amount), 0) as paid FROM payments WHERE invoice_id = ?')
    .get(invoiceId) as { paid: number };

  const subtotal = round2(itemsSumRow.total);
  const totalAmount = Math.max(0, round2(subtotal + debitTotal - creditTotal));
  const amountPaid = round2(paymentsRow.paid);
  const balanceDue = Math.max(0, round2(totalAmount - amountPaid));

  let status = invoice.status;
  if (status !== 'Void') {
    if (balanceDue <= 0.005) {
      status = 'Paid';
    } else if (amountPaid > 0) {
      status = 'Partially Paid';
    } else if (new Date(invoice.due_date).getTime() < Date.now() - 86400000) {
      status = 'Overdue';
    } else {
      status = 'Unpaid';
    }
  }

  db.prepare(
    `UPDATE invoices
     SET subtotal = ?, total_amount = ?, amount_paid = ?, balance_due = ?, status = ?
     WHERE id = ?`
  ).run(subtotal, totalAmount, amountPaid, balanceDue, status, invoiceId);

  return db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId);
}

export function getOrCreateCurrentInvoice(params: {
  propertyId: number;
  residentId: number;
  unitId: number;
  contractId: number | null;
  periodLabel?: string;
}): number {
  const db = getDb();
  const now = new Date();
  const monthLabel =
    params.periodLabel ||
    now.toLocaleString('en-US', { month: 'long', year: 'numeric' });

  const existing = db
    .prepare(
      `SELECT id FROM invoices
       WHERE resident_id = ? AND period_label = ? AND status != 'Void' AND invoice_type = 'Monthly Rent & Services'
       ORDER BY id DESC LIMIT 1`
    )
    .get(params.residentId, monthLabel) as { id: number } | undefined;

  if (existing) return existing.id;

  const issueDate = now.toISOString().slice(0, 10);
  const dueDate = new Date(now.getTime() + 7 * 86400000).toISOString().slice(0, 10);
  const invNum = generateCode('INV');

  const res = db
    .prepare(
      `INSERT INTO invoices (invoice_number, property_id, resident_id, unit_id, contract_id, period_label, issue_date, due_date, invoice_type, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Monthly Rent & Services', 'Unpaid')`
    )
    .run(
      invNum,
      params.propertyId,
      params.residentId,
      params.unitId,
      params.contractId,
      monthLabel,
      issueDate,
      dueDate
    );

  return Number(res.lastInsertRowid);
}

export function addInvoiceCharge(params: {
  invoiceId: number;
  category: string;
  description: string;
  quantity?: number;
  unitPrice: number;
  isLiability?: boolean;
}) {
  const db = getDb();
  const qty = params.quantity ?? 1;
  const amount = round2(qty * params.unitPrice);
  db.prepare(
    `INSERT INTO invoice_items (invoice_id, category, description, quantity, unit_price, amount, is_liability)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.invoiceId,
    params.category,
    params.description,
    qty,
    round2(params.unitPrice),
    amount,
    params.isLiability ? 1 : 0
  );
  return recalculateInvoice(params.invoiceId);
}

export function computeDepositBalance(contractId: number) {
  const db = getDb();
  const rows = db
    .prepare('SELECT transaction_type, amount FROM deposit_ledger WHERE contract_id = ?')
    .all(contractId) as Array<{ transaction_type: string; amount: number }>;

  let collected = 0;
  let deductions = 0;
  let refunded = 0;

  for (const row of rows) {
    if (row.transaction_type === 'Collected') {
      collected += row.amount;
    } else if (row.transaction_type === 'Refunded') {
      refunded += row.amount;
    } else {
      deductions += row.amount;
    }
  }

  return {
    collected: round2(collected),
    deductions: round2(deductions),
    refunded: round2(refunded),
    heldBalance: Math.max(0, round2(collected - deductions - refunded)),
  };
}
