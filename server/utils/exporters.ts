import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { getDb } from '../db.js';

function styleHeaderRow(row: ExcelJS.Row) {
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F4C3A' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });
  row.height = 24;
}

export async function buildAutomatedExcelWorkbook(): Promise<Buffer> {
  const db = getDb();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Jowhara Apartments — Property & Hospitality Management System';
  wb.created = new Date();

  // Sheet 1: Dashboard (Formulas referencing Sheets 2–15)
  const dash = wb.addWorksheet('Dashboard');
  dash.columns = [
    { header: 'KPI Metric', key: 'metric', width: 38 },
    { header: 'Value (Live Formula)', key: 'value', width: 22 },
    { header: 'Source Worksheet', key: 'source', width: 30 },
  ];
  styleHeaderRow(dash.getRow(1));

  const logoPath = path.join(process.cwd(), 'public', 'images', 'jowhara-logo.jpg');
  if (fs.existsSync(logoPath)) {
    const logoId = wb.addImage({ filename: logoPath, extension: 'jpeg' });
    dash.addImage(logoId, {
      tl: { col: 3.2, row: 0.5 },
      ext: { width: 96, height: 96 },
    });
  }

  const units = db
    .prepare(
      `SELECT u.*, p.name as property_name FROM units u JOIN properties p ON p.id = u.property_id ORDER BY u.unit_number`
    )
    .all() as Array<Record<string, any>>;
  const residents = db
    .prepare(
      `SELECT r.*, g.full_name as guarantor_name, g.phone as guarantor_phone FROM residents r LEFT JOIN guarantors g ON g.resident_id = r.id`
    )
    .all() as Array<Record<string, any>>;
  const reservations = db
    .prepare(
      `SELECT a.ref_code, a.full_name, a.phone, u.unit_number, a.move_in_date, a.lease_duration_months, a.status
       FROM applications a JOIN units u ON u.id = a.unit_id`
    )
    .all() as Array<Record<string, any>>;
  const officeBookings = db
    .prepare(
      `SELECT ob.booking_code, ob.customer_name, ob.customer_phone, u.unit_number, ob.start_datetime, ob.total_amount, ob.status
       FROM office_bookings ob JOIN units u ON u.id = ob.unit_id`
    )
    .all() as Array<Record<string, any>>;
  const contracts = db
    .prepare(
      `SELECT c.*, u.unit_number, r.full_name as resident_name FROM contracts c JOIN units u ON u.id = c.unit_id JOIN residents r ON r.id = c.resident_id`
    )
    .all() as Array<Record<string, any>>;
  const inspections = db
    .prepare(
      `SELECT i.*, u.unit_number, r.full_name as resident_name FROM inspections i JOIN units u ON u.id = i.unit_id JOIN residents r ON r.id = i.resident_id`
    )
    .all() as Array<Record<string, any>>;
  const invoices = db
    .prepare(
      `SELECT i.*, r.full_name as resident_name, u.unit_number FROM invoices i LEFT JOIN residents r ON r.id = i.resident_id LEFT JOIN units u ON u.id = i.unit_id WHERE i.status != 'Void'`
    )
    .all() as Array<Record<string, any>>;
  const deposits = db
    .prepare(
      `SELECT dl.*, r.full_name as resident_name, c.contract_number FROM deposit_ledger dl JOIN residents r ON r.id = dl.resident_id JOIN contracts c ON c.id = dl.contract_id`
    )
    .all() as Array<Record<string, any>>;
  const inventory = db
    .prepare(
      `SELECT ii.*, u.unit_number FROM inventory_items ii JOIN units u ON u.id = ii.unit_id`
    )
    .all() as Array<Record<string, any>>;
  const damages = db
    .prepare(
      `SELECT d.*, u.unit_number, r.full_name as resident_name FROM damage_reports d JOIN units u ON u.id = d.unit_id LEFT JOIN residents r ON r.id = d.resident_id`
    )
    .all() as Array<Record<string, any>>;
  const utilities = db
    .prepare(
      `SELECT mr.*, u.unit_number FROM meter_readings mr JOIN units u ON u.id = mr.unit_id`
    )
    .all() as Array<Record<string, any>>;
  const maintenance = db
    .prepare(
      `SELECT st.*, u.unit_number FROM service_tickets st JOIN units u ON u.id = st.unit_id WHERE st.category IN ('Maintenance', 'Internet Support', 'Gas Refill', 'Emergency Assistance', 'Customer Support')`
    )
    .all() as Array<Record<string, any>>;
  const housekeeping = db
    .prepare(
      `SELECT st.*, u.unit_number FROM service_tickets st JOIN units u ON u.id = st.unit_id WHERE st.category IN ('Housekeeping', 'Laundry', 'Drinking Water')`
    )
    .all() as Array<Record<string, any>>;
  const expenses = db.prepare(`SELECT * FROM expenses`).all() as Array<Record<string, any>>;
  const pnlIncome = db
    .prepare(
      `SELECT ii.category, SUM(ii.amount) as total FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id WHERE i.status != 'Void' AND ii.is_liability = 0 GROUP BY ii.category`
    )
    .all() as Array<Record<string, any>>;

  const unitEnd = Math.max(2, units.length + 1);
  const invEnd = Math.max(2, invoices.length + 1);
  const expEnd = Math.max(2, expenses.length + 1);
  const dmgEnd = Math.max(2, damages.length + 1);
  const utilEnd = Math.max(2, utilities.length + 1);

  dash.addRow({ metric: 'Total Registered Units (Apartments & Offices)', value: { formula: `COUNTA('Apartment Register'!A2:A${unitEnd})` }, source: 'Apartment Register' });
  dash.addRow({ metric: 'Available Units', value: { formula: `COUNTIF('Apartment Register'!F2:F${unitEnd},"Available")` }, source: 'Apartment Register' });
  dash.addRow({ metric: 'Occupied Units', value: { formula: `COUNTIF('Apartment Register'!F2:F${unitEnd},"Occupied")` }, source: 'Apartment Register' });
  dash.addRow({ metric: 'Total Billed Invoices ($)', value: { formula: `SUM('Rent Collection & Balances'!D2:D${invEnd})` }, source: 'Rent Collection & Balances' });
  dash.addRow({ metric: 'Total Collected Payments ($)', value: { formula: `SUM('Rent Collection & Balances'!E2:E${invEnd})` }, source: 'Rent Collection & Balances' });
  dash.addRow({ metric: 'Total Outstanding Balance ($)', value: { formula: `SUM('Rent Collection & Balances'!F2:F${invEnd})` }, source: 'Rent Collection & Balances' });
  dash.addRow({ metric: 'Total Utility Charges ($)', value: { formula: `SUM('Utility Bills'!I2:I${utilEnd})` }, source: 'Utility Bills' });
  dash.addRow({ metric: 'Total Property Damage Costs ($)', value: { formula: `SUM('Damage & Loss Register'!D2:D${dmgEnd})` }, source: 'Damage & Loss Register' });
  dash.addRow({ metric: 'Total Operating Expenses ($)', value: { formula: `SUM(Expenses!E2:E${expEnd})` }, source: 'Expenses' });

  // Sheet 2: Apartment Register
  const s2 = wb.addWorksheet('Apartment Register');
  s2.columns = [
    { header: 'Unit No', key: 'unit_number', width: 12 },
    { header: 'Property', key: 'property_name', width: 32 },
    { header: 'Category', key: 'category', width: 12 },
    { header: 'Type', key: 'sub_type', width: 18 },
    { header: 'Monthly Rate', key: 'monthly_rate', width: 14 },
    { header: 'Status', key: 'status', width: 14 },
    { header: 'Deposit', key: 'security_deposit', width: 14 },
  ];
  styleHeaderRow(s2.getRow(1));
  units.forEach((u) => s2.addRow(u));

  // Sheet 3: Customer Register
  const s3 = wb.addWorksheet('Customer Register');
  s3.columns = [
    { header: 'Resident Name', key: 'full_name', width: 24 },
    { header: 'Phone', key: 'phone', width: 18 },
    { header: 'Nationality', key: 'nationality', width: 15 },
    { header: 'ID (Masked)', key: 'id_number_masked', width: 16 },
    { header: 'Workplace', key: 'workplace', width: 24 },
    { header: 'Guarantor Name', key: 'guarantor_name', width: 24 },
    { header: 'Guarantor Phone', key: 'guarantor_phone', width: 18 },
  ];
  styleHeaderRow(s3.getRow(1));
  residents.forEach((r) => s3.addRow(r));

  // Sheet 4: Reservations
  const s4 = wb.addWorksheet('Reservations');
  s4.columns = [
    { header: 'Reference', key: 'ref', width: 16 },
    { header: 'Customer', key: 'name', width: 24 },
    { header: 'Phone', key: 'phone', width: 18 },
    { header: 'Unit', key: 'unit', width: 12 },
    { header: 'Start Date', key: 'start', width: 20 },
    { header: 'Amount / Months', key: 'val', width: 16 },
    { header: 'Status', key: 'status', width: 16 },
  ];
  styleHeaderRow(s4.getRow(1));
  reservations.forEach((a) =>
    s4.addRow({ ref: a.ref_code, name: a.full_name, phone: a.phone, unit: a.unit_number, start: a.move_in_date, val: `${a.lease_duration_months} mo`, status: a.status })
  );
  officeBookings.forEach((o) =>
    s4.addRow({ ref: o.booking_code, name: o.customer_name, phone: o.customer_phone, unit: o.unit_number, start: o.start_datetime, val: o.total_amount, status: o.status })
  );

  // Sheet 5: Rental Agreements
  const s5 = wb.addWorksheet('Rental Agreements');
  s5.columns = [
    { header: 'Contract No', key: 'contract_number', width: 18 },
    { header: 'Unit', key: 'unit_number', width: 12 },
    { header: 'Resident', key: 'resident_name', width: 24 },
    { header: 'Start Date', key: 'start_date', width: 14 },
    { header: 'End Date', key: 'end_date', width: 14 },
    { header: 'Monthly Rent', key: 'rent_amount', width: 14 },
    { header: 'Deposit', key: 'security_deposit_amount', width: 14 },
    { header: 'Status', key: 'status', width: 14 },
  ];
  styleHeaderRow(s5.getRow(1));
  contracts.forEach((c) => s5.addRow(c));

  // Sheet 6: Check-in & Check-out
  const s6 = wb.addWorksheet('Check-in & Check-out');
  s6.columns = [
    { header: 'Type', key: 'type', width: 12 },
    { header: 'Date', key: 'inspection_date', width: 14 },
    { header: 'Unit', key: 'unit_number', width: 12 },
    { header: 'Resident', key: 'resident_name', width: 24 },
    { header: 'Electricity (kWh)', key: 'electricity_reading', width: 18 },
    { header: 'Water (m3)', key: 'water_reading', width: 14 },
    { header: 'Keys', key: 'keys_count', width: 10 },
    { header: 'Staff', key: 'staff_name', width: 18 },
  ];
  styleHeaderRow(s6.getRow(1));
  inspections.forEach((i) => s6.addRow(i));

  // Sheet 7: Rent Collection & Balances
  const s7 = wb.addWorksheet('Rent Collection & Balances');
  s7.columns = [
    { header: 'Invoice No', key: 'invoice_number', width: 16 },
    { header: 'Resident', key: 'resident_name', width: 22 },
    { header: 'Unit', key: 'unit_number', width: 10 },
    { header: 'Total Billed', key: 'total_amount', width: 14 },
    { header: 'Amount Paid', key: 'amount_paid', width: 14 },
    { header: 'Balance Due', key: 'balance_due', width: 14 },
    { header: 'Status', key: 'status', width: 16 },
  ];
  styleHeaderRow(s7.getRow(1));
  invoices.forEach((inv, idx) => {
    const r = idx + 2;
    s7.addRow({
      invoice_number: inv.invoice_number,
      resident_name: inv.resident_name || 'Office Client',
      unit_number: inv.unit_number || '',
      total_amount: inv.total_amount,
      amount_paid: inv.amount_paid,
      balance_due: { formula: `MAX(0, D${r}-E${r})` },
      status: inv.status,
    });
  });

  // Sheet 8: Security Deposits
  const s8 = wb.addWorksheet('Security Deposits');
  s8.columns = [
    { header: 'Contract', key: 'contract_number', width: 18 },
    { header: 'Resident', key: 'resident_name', width: 22 },
    { header: 'Transaction Type', key: 'transaction_type', width: 20 },
    { header: 'Amount', key: 'amount', width: 14 },
    { header: 'Notes', key: 'notes', width: 38 },
  ];
  styleHeaderRow(s8.getRow(1));
  deposits.forEach((d) => s8.addRow(d));

  // Sheet 9: Furniture & Inventory
  const s9 = wb.addWorksheet('Furniture & Inventory');
  s9.columns = [
    { header: 'Unit', key: 'unit_number', width: 12 },
    { header: 'Item', key: 'item_name', width: 22 },
    { header: 'Category', key: 'category', width: 14 },
    { header: 'Qty', key: 'quantity', width: 8 },
    { header: 'Condition', key: 'condition', width: 12 },
    { header: 'Purchase Price', key: 'purchase_price', width: 14 },
    { header: 'Location', key: 'location_detail', width: 22 },
  ];
  styleHeaderRow(s9.getRow(1));
  inventory.forEach((ii) => s9.addRow(ii));

  // Sheet 10: Damage & Loss Register
  const s10 = wb.addWorksheet('Damage & Loss Register');
  s10.columns = [
    { header: 'Report No', key: 'report_number', width: 16 },
    { header: 'Unit', key: 'unit_number', width: 12 },
    { header: 'Description', key: 'description', width: 32 },
    { header: 'Repair Cost', key: 'repair_cost', width: 14 },
    { header: 'Recovery Method', key: 'recovery_method', width: 18 },
    { header: 'Status', key: 'status', width: 18 },
  ];
  styleHeaderRow(s10.getRow(1));
  damages.forEach((d) => s10.addRow(d));

  // Sheet 11: Utility Bills
  const s11 = wb.addWorksheet('Utility Bills');
  s11.columns = [
    { header: 'Period', key: 'period_label', width: 18 },
    { header: 'Unit', key: 'unit_number', width: 10 },
    { header: 'Elec Prev', key: 'electricity_prev', width: 12 },
    { header: 'Elec Curr', key: 'electricity_curr', width: 12 },
    { header: 'Elec Amount', key: 'electricity_amount', width: 14 },
    { header: 'Water Prev', key: 'water_prev', width: 12 },
    { header: 'Water Curr', key: 'water_curr', width: 12 },
    { header: 'Water Amount', key: 'water_amount', width: 14 },
    { header: 'Combined Total', key: 'combined', width: 15 },
  ];
  styleHeaderRow(s11.getRow(1));
  utilities.forEach((u, idx) => {
    const r = idx + 2;
    s11.addRow({
      ...u,
      combined: { formula: `E${r}+H${r}` },
    });
  });

  // Sheet 12: Maintenance
  const s12 = wb.addWorksheet('Maintenance');
  s12.columns = [
    { header: 'Ticket No', key: 'ticket_number', width: 16 },
    { header: 'Unit', key: 'unit_number', width: 10 },
    { header: 'Category', key: 'category', width: 20 },
    { header: 'Title', key: 'title', width: 32 },
    { header: 'Priority', key: 'priority', width: 12 },
    { header: 'Assigned', key: 'assigned_staff', width: 20 },
    { header: 'Status', key: 'status', width: 14 },
  ];
  styleHeaderRow(s12.getRow(1));
  maintenance.forEach((m) => s12.addRow(m));

  // Sheet 13: Housekeeping
  const s13 = wb.addWorksheet('Housekeeping');
  s13.columns = [
    { header: 'Ticket No', key: 'ticket_number', width: 16 },
    { header: 'Unit', key: 'unit_number', width: 10 },
    { header: 'Service', key: 'category', width: 18 },
    { header: 'Details', key: 'title', width: 32 },
    { header: 'Fee', key: 'fee_amount', width: 12 },
    { header: 'Staff', key: 'assigned_staff', width: 20 },
    { header: 'Status', key: 'status', width: 14 },
  ];
  styleHeaderRow(s13.getRow(1));
  housekeeping.forEach((h) => s13.addRow(h));

  // Sheet 14: Expenses
  const s14 = wb.addWorksheet('Expenses');
  s14.columns = [
    { header: 'Voucher', key: 'voucher_number', width: 16 },
    { header: 'Category', key: 'category', width: 22 },
    { header: 'Vendor', key: 'vendor_name', width: 24 },
    { header: 'Description', key: 'description', width: 32 },
    { header: 'Amount', key: 'amount', width: 14 },
    { header: 'Status', key: 'payment_status', width: 14 },
    { header: 'Date', key: 'expense_date', width: 14 },
  ];
  styleHeaderRow(s14.getRow(1));
  expenses.forEach((e) => s14.addRow(e));

  // Sheet 15: Financial Reports
  const s15 = wb.addWorksheet('Financial Reports');
  s15.columns = [
    { header: 'Income Category (Deposits Excluded)', key: 'category', width: 34 },
    { header: 'Amount ($)', key: 'total', width: 18 },
  ];
  styleHeaderRow(s15.getRow(1));
  pnlIncome.forEach((inc) => s15.addRow(inc));
  const incEnd = Math.max(2, pnlIncome.length + 1);
  s15.addRow({ category: 'TOTAL OPERATING INCOME', total: { formula: `SUM(B2:B${incEnd})` } });
  s15.addRow({ category: 'TOTAL OPERATING EXPENSES', total: { formula: `SUM(Expenses!E2:E${expEnd})` } });
  const totIncRow = incEnd + 1;
  const totExpRow = incEnd + 2;
  s15.addRow({ category: 'NET PROFIT / (LOSS)', total: { formula: `B${totIncRow}-B${totExpRow}` } });

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export const OFFICIAL_FORM_TITLES = [
  'Customer Registration Form',
  'Rental Agreement',
  'Apartment Rules and Regulations',
  'Reservation Form',
  'Check-in & Handover Form',
  'Furniture and Inventory Checklist',
  'Rental Invoice',
  'Payment Receipt Voucher',
  'Security Deposit Form',
  'Customer Account Statement',
  'Utility Bill Statement',
  'Maintenance Request Form',
  'Property Damage and Loss Report',
  'Check-out Inspection Form',
  'Final Settlement and Clearance Form',
];

function makeTable(rows: Array<[string, string]>) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map(
      ([label, value]) =>
        new TableRow({
          children: [
            new TableCell({
              width: { size: 35, type: WidthType.PERCENTAGE },
              borders: {
                top: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                bottom: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                left: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                right: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
              },
              children: [new Paragraph({ children: [new TextRun({ text: label, bold: true })] })],
            }),
            new TableCell({
              width: { size: 65, type: WidthType.PERCENTAGE },
              borders: {
                top: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                bottom: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                left: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
                right: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
              },
              children: [new Paragraph({ text: value || '' })],
            }),
          ],
        })
    ),
  });
}

export async function buildOfficialFormDocx(
  formIndex: number,
  contractId?: number
): Promise<{ filename: string; buffer: Buffer }> {
  const db = getDb();
  const idx = Math.max(0, Math.min(14, formIndex));
  const title = OFFICIAL_FORM_TITLES[idx];

  const contract = (contractId
    ? db
        .prepare(
          `SELECT c.*, u.unit_number, u.floor, r.full_name as resident_name, r.phone, r.nationality, r.id_type, r.id_number_masked, r.workplace, r.current_address, r.emergency_contact, p.name as property_name, p.address as property_address
           FROM contracts c JOIN units u ON u.id = c.unit_id JOIN residents r ON r.id = c.resident_id JOIN properties p ON p.id = c.property_id
           WHERE c.id = ?`
        )
        .get(contractId)
    : db
        .prepare(
          `SELECT c.*, u.unit_number, u.floor, r.full_name as resident_name, r.phone, r.nationality, r.id_type, r.id_number_masked, r.workplace, r.current_address, r.emergency_contact, p.name as property_name, p.address as property_address
           FROM contracts c JOIN units u ON u.id = c.unit_id JOIN residents r ON r.id = c.resident_id JOIN properties p ON p.id = c.property_id
           ORDER BY c.id ASC LIMIT 1`
        )
        .get()) as Record<string, any> | undefined;

  const guarantor = contract
    ? (db.prepare('SELECT * FROM guarantors WHERE resident_id = ?').get(contract.resident_id) as Record<string, any> | undefined)
    : undefined;

  const invoice = contract
    ? (db.prepare('SELECT * FROM invoices WHERE resident_id = ? ORDER BY id DESC LIMIT 1').get(contract.resident_id) as Record<string, any> | undefined)
    : undefined;

  const rows: Array<[string, string]> = [
    ['Property', contract?.property_name || 'Jowhara Apartments'],
    ['Unit Number', `${contract?.unit_number || 'A-101'} (Floor ${contract?.floor || 1})`],
    ['Resident / Customer', contract?.resident_name || '____________________________'],
    ['Telephone / WhatsApp', contract?.phone || '____________________________'],
    ['ID / Passport (Masked)', `${contract?.id_type || 'Passport'}: ${contract?.id_number_masked || '_________'}`],
    ['Contract Number', contract?.contract_number || 'CNT-2026-____'],
    ['Lease Period', `${contract?.start_date || '____-__-__'} to ${contract?.end_date || '____-__-__'}`],
    ['Monthly Rent', `$${Number(contract?.rent_amount || 0).toFixed(2)}`],
    ['Security Deposit (Trust)', `$${Number(contract?.security_deposit_amount || 0).toFixed(2)}`],
    ['Guarantor (Damiin)', `${guarantor?.full_name || '__________________'} (${guarantor?.phone || ''})`],
  ];

  if (idx === 6 && invoice) {
    rows.push(['Invoice Number', invoice.invoice_number]);
    rows.push(['Total Billed / Paid / Due', `$${invoice.total_amount} / $${invoice.amount_paid} / $${invoice.balance_due}`]);
  }

  const logoPath = path.join(process.cwd(), 'public', 'images', 'jowhara-logo.jpg');
  const logoChildren: Paragraph[] = fs.existsSync(logoPath)
    ? [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 150 },
          children: [
            new ImageRun({
              type: 'jpg',
              data: fs.readFileSync(logoPath),
              transformation: { width: 88, height: 88 },
            }),
          ],
        }),
      ]
    : [];

  const doc = new Document({
    sections: [
      {
        children: [
          ...logoChildren,
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: 'JOWHARA APARTMENTS — PROPERTY & HOSPITALITY', bold: true, color: '0F4C3A' })],
          }),
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            alignment: AlignmentType.CENTER,
            spacing: { after: 300 },
            children: [new TextRun({ text: `FORM ${idx + 1}: ${title.toUpperCase()}`, bold: true })],
          }),
          makeTable(rows),
          new Paragraph({
            spacing: { before: 400, after: 200 },
            text:
              'Declaration: By signing below, both Management and Customer/Resident confirm that all recorded information, furniture inventory condition, utility readings, and financial terms above are true and binding.',
          }),
          new Paragraph({
            spacing: { before: 400 },
            text: 'Customer / Resident Signature: ________________________      Date: ______________',
          }),
          new Paragraph({
            spacing: { before: 300 },
            text: 'Authorized Manager Signature & Stamp: ___________________      Date: ______________',
          }),
        ],
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return { filename: `form-${String(idx + 1).padStart(2, '0')}-${slug}.docx`, buffer };
}
