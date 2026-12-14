import { Router } from 'express';
import { getDb } from '../db.js';
import {
  AuthedRequest,
  canViewSensitiveIds,
  decryptSensitive,
  encryptSensitive,
  hashPassword,
  maskIdNumber,
  requireStaff,
} from '../auth.js';
import {
  addInvoiceCharge,
  calculateUtilityCharge,
  computeDepositBalance,
  generateCode,
  getOrCreateCurrentInvoice,
  hasOfficeBookingConflict,
  recalculateInvoice,
  round2,
} from '../utils/billing.js';
import { createNotification, logAudit } from '../utils/audit.js';
import { buildAutomatedExcelWorkbook, buildOfficialFormDocx } from '../utils/exporters.js';

export const adminRouter = Router();
adminRouter.use(requireStaff());

// 1. Management Dashboard Overview (Section 14)
adminRouter.get('/overview', (req: AuthedRequest, res) => {
  const db = getDb();
  const propFilter = req.query.propertyId && req.query.propertyId !== 'all' ? Number(req.query.propertyId) : null;
  const propClause = propFilter ? ' AND property_id = ?' : '';
  const propParams = propFilter ? [propFilter] : [];

  const units = db
    .prepare(`SELECT category, status FROM units WHERE 1=1${propClause}`)
    .all(...propParams) as Array<{ category: string; status: string }>;

  const apartments = units.filter((u) => u.category === 'apartment');
  const offices = units.filter((u) => u.category === 'office');

  const occupiedApts = apartments.filter((u) => u.status === 'Occupied').length;
  const availableApts = apartments.filter((u) => u.status === 'Available').length;
  const reservedApts = apartments.filter((u) => u.status === 'Reserved').length;
  const cleaningApts = apartments.filter((u) => u.status === 'Cleaning').length;
  const maintenanceApts = apartments.filter((u) => u.status === 'Maintenance').length;
  const occupancyRate = apartments.length > 0 ? Math.round((occupiedApts / apartments.length) * 100) : 0;

  const officesOccupied = offices.filter((u) => u.status === 'Occupied').length;

  // Revenue EXCLUDING security deposits (is_liability = 0)
  const revenueItems = db
    .prepare(
      `SELECT ii.category, SUM(ii.amount) as total
       FROM invoice_items ii
       JOIN invoices i ON i.id = ii.invoice_id
       WHERE i.status != 'Void' AND ii.is_liability = 0 ${propFilter ? 'AND i.property_id = ?' : ''}
       GROUP BY ii.category`
    )
    .all(...propParams) as Array<{ category: string; total: number }>;

  const serviceGroups = {
    'Apartment Rent': 0,
    'Office Rent': 0,
    Restaurant: 0,
    Utilities: 0,
    'Other Services': 0,
  };

  for (const row of revenueItems) {
    if (row.category === 'Apartment Rent') serviceGroups['Apartment Rent'] += row.total;
    else if (row.category === 'Office Rent') serviceGroups['Office Rent'] += row.total;
    else if (row.category === 'Restaurant Orders') serviceGroups.Restaurant += row.total;
    else if (row.category === 'Electricity' || row.category === 'Water') serviceGroups.Utilities += row.total;
    else serviceGroups['Other Services'] += row.total;
  }

  const monthlyRevenue = round2(Object.values(serviceGroups).reduce((a, b) => a + b, 0));

  const outstandingRow = db
    .prepare(
      `SELECT COALESCE(SUM(balance_due), 0) as total FROM invoices
       WHERE status != 'Void' AND balance_due > 0 ${propClause}`
    )
    .get(...propParams) as { total: number };

  const pendingAppsRow = db
    .prepare(
      `SELECT COUNT(*) as c FROM applications WHERE status IN ('Pending Review', 'Approved', 'Invoiced', 'Paid', 'Contract Signed') ${propClause}`
    )
    .get(...propParams) as { c: number };

  const openTicketsRow = db
    .prepare(
      `SELECT COUNT(*) as c FROM service_tickets WHERE status IN ('Open', 'Assigned', 'In Progress') ${propClause}`
    )
    .get(...propParams) as { c: number };

  const depositRows = db
    .prepare(`SELECT transaction_type, amount FROM deposit_ledger WHERE 1=1 ${propClause}`)
    .all(...propParams) as Array<{ transaction_type: string; amount: number }>;

  let depositLiability = 0;
  for (const d of depositRows) {
    if (d.transaction_type === 'Collected') depositLiability += d.amount;
    else depositLiability -= d.amount;
  }

  const recentNotifications = db
    .prepare(`SELECT * FROM notifications WHERE 1=1 ${propClause} ORDER BY id DESC LIMIT 8`)
    .all(...propParams);

  const collectionsByMethod = db
    .prepare(
      `SELECT method, COALESCE(SUM(amount), 0) as total, COUNT(*) as count
       FROM payments WHERE 1=1 ${propClause}
       GROUP BY method ORDER BY total DESC`
    )
    .all(...propParams);

  const properties = db.prepare('SELECT * FROM properties ORDER BY id ASC').all();

  res.json({
    properties,
    collectionsByMethod,
    kpis: {
      totalApartments: apartments.length,
      occupiedApartments: occupiedApts,
      availableApartments: availableApts,
      reservedApartments: reservedApts,
      cleaningApartments: cleaningApts,
      maintenanceApartments: maintenanceApts,
      occupancyRate,
      totalOffices: offices.length,
      officesOccupied,
      monthlyRevenue,
      outstandingRent: round2(outstandingRow.total),
      pendingApplications: pendingAppsRow.c,
      openServiceRequests: openTicketsRow.c,
      depositLiability: Math.max(0, round2(depositLiability)),
    },
    revenueByService: Object.entries(serviceGroups).map(([name, amount]) => ({
      name,
      amount: round2(amount),
    })),
    recentNotifications,
  });
});

// 2. Properties & Units Management
adminRouter.post('/properties', requireStaff(['Super Admin', 'Property Manager']), (req: AuthedRequest, res) => {
  const db = getDb();
  const { code, name, name_so, city, address, phone, email, total_floors } = req.body || {};
  if (!code || !name || !city || !address) {
    res.status(400).json({ error: 'Property code, name, city, and address are required' });
    return;
  }
  const result = db
    .prepare(
      `INSERT INTO properties (code, name, name_so, city, address, phone, email, total_floors)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      String(code).toUpperCase().trim(),
      String(name).trim(),
      String(name_so || name).trim(),
      String(city).trim(),
      String(address).trim(),
      String(phone || '+252 61 555 0100'),
      String(email || 'info@jowharaapartments.so'),
      Number(total_floors || 4)
    );
  logAudit({
    actorName: req.auth!.full_name,
    actorRole: req.auth!.role,
    action: 'PROPERTY_CREATED',
    entityType: 'Property',
    entityId: code,
    details: `Created property ${name} in ${city}.`,
  });
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

adminRouter.post('/units', requireStaff(['Super Admin', 'Property Manager']), (req: AuthedRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  if (!b.property_id || !b.unit_number || !b.category || !b.sub_type) {
    res.status(400).json({ error: 'Property, unit number, category, and type are required' });
    return;
  }
  const photosArr = Array.isArray(b.photos) ? b.photos.filter(Boolean) : [];

  const result = db
    .prepare(
      `INSERT INTO units (
        property_id, unit_number, category, sub_type, tier, floor, location_wing,
        bedrooms, bathrooms, max_occupants, hourly_rate, daily_rate, weekly_rate,
        monthly_rate, security_deposit, status, available_from, next_available_date,
        amenities_json, photos_json, description_en, description_so
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      Number(b.property_id),
      String(b.unit_number).trim(),
      String(b.category),
      String(b.sub_type),
      String(b.tier || 'Normal'),
      Number(b.floor || 1),
      String(b.location_wing || 'Main Wing'),
      Number(b.bedrooms || 0),
      Number(b.bathrooms || 1),
      Number(b.max_occupants || 2),
      Number(b.hourly_rate || 0),
      Number(b.daily_rate || 0),
      Number(b.weekly_rate || 0),
      Number(b.monthly_rate || 0),
      Number(b.security_deposit || 0),
      String(b.status || 'Available'),
      String(b.available_from || new Date().toISOString().slice(0, 10)),
      String(b.next_available_date || new Date().toISOString().slice(0, 10)),
      JSON.stringify(Array.isArray(b.amenities) ? b.amenities : ['High-Speed WiFi', 'AC']),
      JSON.stringify(photosArr),
      String(b.description_en || ''),
      String(b.description_so || '')
    );

  logAudit({
    actorName: req.auth!.full_name,
    actorRole: req.auth!.role,
    action: 'UNIT_CREATED',
    entityType: 'Unit',
    entityId: b.unit_number,
    details: `Added ${b.category} unit ${b.unit_number} (${b.sub_type}).`,
  });

  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

adminRouter.patch('/units/:id', requireStaff(['Super Admin', 'Property Manager', 'Receptionist', 'Housekeeping', 'Maintenance Staff']), (req: AuthedRequest, res) => {
  const db = getDb();
  const unitId = Number(req.params.id);
  const b = req.body || {};

  db.prepare(
    `UPDATE units
     SET unit_number = COALESCE(?, unit_number),
         category = COALESCE(?, category),
         sub_type = COALESCE(?, sub_type),
         tier = COALESCE(?, tier),
         floor = COALESCE(?, floor),
         location_wing = COALESCE(?, location_wing),
         bedrooms = COALESCE(?, bedrooms),
         bathrooms = COALESCE(?, bathrooms),
         max_occupants = COALESCE(?, max_occupants),
         status = COALESCE(?, status),
         daily_rate = COALESCE(?, daily_rate),
         weekly_rate = COALESCE(?, weekly_rate),
         monthly_rate = COALESCE(?, monthly_rate),
         hourly_rate = COALESCE(?, hourly_rate),
         security_deposit = COALESCE(?, security_deposit),
         available_from = COALESCE(?, available_from),
         next_available_date = COALESCE(?, next_available_date),
         description_en = COALESCE(?, description_en),
         description_so = COALESCE(?, description_so),
         photos_json = COALESCE(?, photos_json),
         amenities_json = COALESCE(?, amenities_json)
     WHERE id = ?`
  ).run(
    b.unit_number ?? null,
    b.category ?? null,
    b.sub_type ?? null,
    b.tier ?? null,
    b.floor !== undefined ? Number(b.floor) : null,
    b.location_wing ?? null,
    b.bedrooms !== undefined ? Number(b.bedrooms) : null,
    b.bathrooms !== undefined ? Number(b.bathrooms) : null,
    b.max_occupants !== undefined ? Number(b.max_occupants) : null,
    b.status ?? null,
    b.daily_rate !== undefined ? Number(b.daily_rate) : null,
    b.weekly_rate !== undefined ? Number(b.weekly_rate) : null,
    b.monthly_rate !== undefined ? Number(b.monthly_rate) : null,
    b.hourly_rate !== undefined ? Number(b.hourly_rate) : null,
    b.security_deposit !== undefined ? Number(b.security_deposit) : null,
    b.available_from ?? null,
    b.next_available_date ?? null,
    b.description_en ?? null,
    b.description_so ?? null,
    Array.isArray(b.photos) ? JSON.stringify(b.photos) : null,
    Array.isArray(b.amenities) ? JSON.stringify(b.amenities) : null,
    unitId
  );

  logAudit({
    actorName: req.auth!.full_name,
    actorRole: req.auth!.role,
    action: 'UNIT_UPDATED',
    entityType: 'Unit',
    entityId: unitId,
    details: `Updated unit status/rates: ${JSON.stringify(b)}`,
  });

  res.json({ ok: true });
});

// 3. Applications & Residents (with PII Role Masking & 10-Step Workflow)
adminRouter.delete('/units/:id', requireStaff(['Super Admin', 'Property Manager']), (req: AuthedRequest, res) => {
  const db = getDb();
  const unitId = Number(req.params.id);
  try {
    db.prepare('DELETE FROM units WHERE id = ?').run(unitId);
    logAudit({
      actorName: req.auth!.full_name,
      actorRole: req.auth!.role,
      action: 'UNIT_DELETED',
      entityType: 'Unit',
      entityId: unitId,
      details: `Deleted unit #${unitId}.`,
    });
    res.json({ ok: true });
  } catch {
    res.status(409).json({ error: 'Cannot delete unit with active contracts, invoices, or bookings.' });
  }
});

adminRouter.get('/applications', (req: AuthedRequest, res) => {
  const db = getDb();
  const reveal = req.query.reveal === '1';
  const authorizedPii = canViewSensitiveIds(req.auth!.role);

  if (reveal && !authorizedPii) {
    res.status(403).json({ error: 'Only Super Admin, Property Manager, Receptionist, or Security may view unmasked IDs' });
    return;
  }

  const rows = db
    .prepare(
      `SELECT a.*, u.unit_number, u.monthly_rate, u.security_deposit, p.name as property_name
       FROM applications a
       JOIN units u ON u.id = a.unit_id
       JOIN properties p ON p.id = a.property_id
       ORDER BY a.id DESC`
    )
    .all() as Array<Record<string, unknown>>;

  if (reveal && authorizedPii) {
    logAudit({
      actorName: req.auth!.full_name,
      actorRole: req.auth!.role,
      action: 'VIEWED_SENSITIVE_ID',
      entityType: 'Application',
      entityId: 'ALL',
      details: 'Decrypted tenant & guarantor passport/ID numbers for verification.',
    });
  }

  const sanitized = rows.map((row) => ({
    ...row,
    co_occupants: JSON.parse(String(row.co_occupants_json || '[]')),
    airport_pickup: JSON.parse(String(row.airport_pickup_json || '{}')),
    id_number_display:
      reveal && authorizedPii
        ? decryptSensitive(String(row.id_number_encrypted))
        : row.id_number_masked,
    guarantor_id_display:
      reveal && authorizedPii
        ? decryptSensitive(String(row.guarantor_id_encrypted))
        : row.guarantor_id_masked,
    id_number_encrypted: undefined,
    guarantor_id_encrypted: undefined,
  }));

  res.json({ canRevealPii: authorizedPii, applications: sanitized });
});

adminRouter.post('/applications/:id/advance', requireStaff(['Super Admin', 'Property Manager', 'Receptionist', 'Accountant']), (req: AuthedRequest, res) => {
  const db = getDb();
  const appId = Number(req.params.id);
  const { action, rejection_reason, payment_method } = req.body || {};

  const app = db
    .prepare(
      `SELECT a.*, u.unit_number, u.monthly_rate, u.security_deposit
       FROM applications a JOIN units u ON u.id = a.unit_id
       WHERE a.id = ?`
    )
    .get(appId) as Record<string, unknown> | undefined;

  if (!app) {
    res.status(404).json({ error: 'Application not found' });
    return;
  }

  const propertyId = Number(app.property_id);
  const unitId = Number(app.unit_id);

  if (action === 'reject') {
    db.prepare(
      `UPDATE applications SET status = 'Rejected', rejection_reason = ?, reviewed_by = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(String(rejection_reason || 'Did not meet verification criteria'), req.auth!.full_name, appId);

    logAudit({
      actorName: req.auth!.full_name,
      actorRole: req.auth!.role,
      action: 'APPLICATION_REJECTED',
      entityType: 'Application',
      entityId: String(app.ref_code),
      details: String(rejection_reason || 'Rejected'),
    });
    res.json({ status: 'Rejected' });
    return;
  }

  if (action === 'approve') {
    db.prepare(
      `UPDATE applications SET status = 'Approved', workflow_step = 5, reviewed_by = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(req.auth!.full_name, appId);

    db.prepare("UPDATE units SET status = 'Reserved' WHERE id = ? AND status = 'Available'").run(unitId);

    createNotification({
      propertyId,
      recipientType: 'Applicant',
      recipientName: String(app.full_name),
      recipientContact: String(app.phone),
      channel: 'WhatsApp',
      triggerType: 'Application Approved',
      message: `Congratulations! Application ${app.ref_code} for unit ${app.unit_number} was approved.`,
    });

    logAudit({
      actorName: req.auth!.full_name,
      actorRole: req.auth!.role,
      action: 'APPLICATION_APPROVED',
      entityType: 'Application',
      entityId: String(app.ref_code),
      details: `Approved rental application for ${app.full_name}.`,
    });
    res.json({ status: 'Approved', workflow_step: 5 });
    return;
  }

  if (action === 'generate_invoice') {
    let residentId = app.resident_id ? Number(app.resident_id) : null;
    if (!residentId) {
      const slug =
        String(app.full_name)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '')
          .slice(0, 12) + Math.floor(10 + Math.random() * 89);

      const resInsert = db
        .prepare(
          `INSERT INTO residents (
            property_id, full_name, photo_url, phone, whatsapp, email, nationality,
            id_type, id_number_encrypted, id_number_masked, id_document_url,
            current_address, workplace, emergency_contact, portal_username, password_hash
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          propertyId,
          String(app.full_name),
          String(app.photo_url || ''),
          String(app.phone),
          String(app.phone),
          String(app.email || ''),
          String(app.nationality),
          String(app.id_type || 'Passport'),
          String(app.id_number_encrypted),
          String(app.id_number_masked),
          String(app.id_document_url || ''),
          String(app.current_address),
          String(app.workplace),
          String(app.emergency_contact),
          slug,
          hashPassword('Resident123!')
        );
      residentId = Number(resInsert.lastInsertRowid);

      const guarInsert = db
        .prepare(
          `INSERT INTO guarantors (
            resident_id, full_name, phone, id_number_encrypted, id_number_masked,
            id_document_url, address, relationship, consent_confirmed
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
        )
        .run(
          residentId,
          String(app.guarantor_name),
          String(app.guarantor_phone),
          String(app.guarantor_id_encrypted),
          String(app.guarantor_id_masked),
          String(app.guarantor_id_doc_url || ''),
          String(app.guarantor_address),
          String(app.guarantor_relationship)
        );

      db.prepare('UPDATE applications SET resident_id = ?, guarantor_id = ? WHERE id = ?').run(
        residentId,
        Number(guarInsert.lastInsertRowid),
        appId
      );
    }

    // Create Draft Contract
    const startDate = String(app.move_in_date);
    const endDateObj = new Date(startDate);
    endDateObj.setMonth(endDateObj.getMonth() + Number(app.lease_duration_months || 1));
    const endDate = endDateObj.toISOString().slice(0, 10);

    let contract = db
      .prepare('SELECT id FROM contracts WHERE application_id = ?')
      .get(appId) as { id: number } | undefined;

    if (!contract) {
      const cntNum = generateCode('CNT');
      const cntInsert = db
        .prepare(
          `INSERT INTO contracts (
            contract_number, property_id, unit_id, resident_id, application_id,
            start_date, end_date, billing_cycle, rent_amount, security_deposit_amount,
            deposit_status, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'monthly', ?, ?, 'Pending', 'Draft')`
        )
        .run(
          cntNum,
          propertyId,
          unitId,
          residentId,
          appId,
          startDate,
          endDate,
          Number(app.monthly_rate),
          Number(app.security_deposit)
        );
      contract = { id: Number(cntInsert.lastInsertRowid) };
    }

    // Generate Initial Rent + Deposit Invoice (Deposit marked as Liability!)
    const invNum = generateCode('INV');
    const today = new Date().toISOString().slice(0, 10);
    const invInsert = db
      .prepare(
        `INSERT INTO invoices (
          invoice_number, property_id, resident_id, unit_id, contract_id,
          period_label, issue_date, due_date, invoice_type, status
        ) VALUES (?, ?, ?, ?, ?, 'Initial Move-in', ?, ?, 'Initial Rent & Deposit', 'Unpaid')`
      )
      .run(invNum, propertyId, residentId, unitId, contract.id, today, startDate);

    const invoiceId = Number(invInsert.lastInsertRowid);
    addInvoiceCharge({
      invoiceId,
      category: 'Apartment Rent',
      description: `First Month Rent - Unit ${app.unit_number}`,
      unitPrice: Number(app.monthly_rate),
      isLiability: false,
    });
    addInvoiceCharge({
      invoiceId,
      category: 'Security Deposit',
      description: `Refundable Security Deposit (Held Liability) - Unit ${app.unit_number}`,
      unitPrice: Number(app.security_deposit),
      isLiability: true,
    });

    if (app.airport_pickup_requested) {
      const pickup = JSON.parse(String(app.airport_pickup_json || '{}'));
      const trfCode = generateCode('TRF');
      db.prepare(
        `INSERT INTO airport_transfers (
          transfer_code, property_id, unit_id, resident_id, application_id,
          service_type, flight_number, airline, arrival_datetime, passengers, luggage,
          vehicle_type, service_charge, status, billed_to_invoice_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 20, 'Pending', ?)`
      ).run(
        trfCode,
        propertyId,
        unitId,
        residentId,
        appId,
        pickup.serviceType || 'Pickup',
        pickup.flightNumber || 'TBD',
        pickup.airline || 'TBD',
        pickup.arrivalDatetime || `${startDate}T12:00`,
        Number(pickup.passengers || 1),
        Number(pickup.luggage || 1),
        pickup.vehicleType || 'Executive Sedan',
        invoiceId
      );
      addInvoiceCharge({
        invoiceId,
        category: 'Airport Pickup',
        description: `Pre-booked Airport ${pickup.serviceType || 'Pickup'} (${trfCode})`,
        unitPrice: 20,
      });
    }

    db.prepare(
      `UPDATE applications SET status = 'Invoiced', workflow_step = 6, updated_at = datetime('now') WHERE id = ?`
    ).run(appId);

    createNotification({
      propertyId,
      recipientType: 'Applicant',
      recipientName: String(app.full_name),
      recipientContact: String(app.phone),
      channel: 'WhatsApp',
      triggerType: 'Deposit Reminder',
      message: `Invoice ${invNum} issued for ${app.unit_number} (Rent + Security Deposit). Please complete payment to finalize check-in.`,
    });

    res.json({ status: 'Invoiced', workflow_step: 6, invoice_number: invNum });
    return;
  }

  if (action === 'verify_payment') {
    const contract = db
      .prepare('SELECT * FROM contracts WHERE application_id = ? ORDER BY id DESC LIMIT 1')
      .get(appId) as { id: number; resident_id: number; security_deposit_amount: number } | undefined;

    const invoice = contract
      ? (db
          .prepare("SELECT * FROM invoices WHERE contract_id = ? AND invoice_type = 'Initial Rent & Deposit' ORDER BY id DESC LIMIT 1")
          .get(contract.id) as { id: number; balance_due: number } | undefined)
      : undefined;

    if (invoice && invoice.balance_due > 0) {
      db.prepare(
        `INSERT INTO payments (receipt_number, property_id, invoice_id, resident_id, amount, method, reference_code, payment_date, recorded_by, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        generateCode('RCP'),
        propertyId,
        invoice.id,
        contract!.resident_id,
        invoice.balance_due,
        String(payment_method || 'EVC Plus'),
        String(app.ref_code),
        new Date().toISOString().slice(0, 10),
        req.auth!.full_name,
        'Initial rent & security deposit verified'
      );
      recalculateInvoice(invoice.id);
    }

    if (contract) {
      const existingDep = db
        .prepare("SELECT COUNT(*) as c FROM deposit_ledger WHERE contract_id = ? AND transaction_type = 'Collected'")
        .get(contract.id) as { c: number };
      if (existingDep.c === 0) {
        db.prepare(
          `INSERT INTO deposit_ledger (property_id, contract_id, resident_id, transaction_type, amount, notes)
           VALUES (?, ?, ?, 'Collected', ?, ?)`
        ).run(
          propertyId,
          contract.id,
          contract.resident_id,
          contract.security_deposit_amount,
          `Security deposit received for ${app.ref_code}`
        );
      }
      db.prepare("UPDATE contracts SET deposit_status = 'Held' WHERE id = ?").run(contract.id);
    }

    db.prepare(
      `UPDATE applications SET status = 'Paid', workflow_step = 7, updated_at = datetime('now') WHERE id = ?`
    ).run(appId);

    res.json({ status: 'Paid', workflow_step: 7 });
    return;
  }

  if (action === 'sign_contract') {
    db.prepare(
      `UPDATE contracts SET signed_by_resident = 1, signed_at = datetime('now') WHERE application_id = ?`
    ).run(appId);
    db.prepare(
      `UPDATE applications SET status = 'Contract Signed', workflow_step = 8, updated_at = datetime('now') WHERE id = ?`
    ).run(appId);
    res.json({ status: 'Contract Signed', workflow_step: 8 });
    return;
  }

  if (action === 'complete_checkin') {
    const contract = db
      .prepare('SELECT * FROM contracts WHERE application_id = ? ORDER BY id DESC LIMIT 1')
      .get(appId) as { id: number; resident_id: number } | undefined;

    if (!contract) {
      res.status(400).json({ error: 'Contract must be generated before check-in' });
      return;
    }

    const invItems = db
      .prepare('SELECT item_name, quantity, condition FROM inventory_items WHERE unit_id = ?')
      .all(unitId);

    db.prepare(
      `INSERT INTO inspections (
        contract_id, unit_id, resident_id, type, inspection_date,
        electricity_reading, water_reading, inventory_checklist_json, keys_count,
        resident_signature, staff_name, notes
      ) VALUES (?, ?, ?, 'Check-in', ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      contract.id,
      unitId,
      contract.resident_id,
      new Date().toISOString().slice(0, 10),
      Number(req.body.electricity_reading || 0),
      Number(req.body.water_reading || 0),
      JSON.stringify(invItems),
      Number(req.body.keys_count || 2),
      String(app.full_name),
      req.auth!.full_name,
      'Move-in handover & key transfer completed.'
    );

    db.prepare("UPDATE contracts SET status = 'Active' WHERE id = ?").run(contract.id);
    db.prepare("UPDATE units SET status = 'Occupied' WHERE id = ?").run(unitId);
    db.prepare(
      `UPDATE applications SET status = 'Active', workflow_step = 10, updated_at = datetime('now') WHERE id = ?`
    ).run(appId);

    const resRow = db
      .prepare('SELECT portal_username FROM residents WHERE id = ?')
      .get(contract.resident_id) as { portal_username: string };

    createNotification({
      propertyId,
      recipientType: 'Resident',
      recipientName: String(app.full_name),
      recipientContact: String(app.phone),
      channel: 'WhatsApp',
      triggerType: 'Portal Activated',
      message: `Welcome to ${app.unit_number}! Your Resident Portal is now active (Username: ${resRow.portal_username}).`,
    });

    logAudit({
      actorName: req.auth!.full_name,
      actorRole: req.auth!.role,
      action: 'CHECKIN_AND_PORTAL_ACTIVATED',
      entityType: 'Application',
      entityId: String(app.ref_code),
      details: `Completed move-in handover for ${app.full_name} in ${app.unit_number}.`,
    });

    res.json({ status: 'Active', workflow_step: 10, portal_username: resRow.portal_username });
    return;
  }

  res.status(400).json({ error: 'Unknown workflow action' });
});

adminRouter.get('/residents', (req: AuthedRequest, res) => {
  const db = getDb();
  const reveal = req.query.reveal === '1';
  const authorizedPii = canViewSensitiveIds(req.auth!.role);
  if (reveal && !authorizedPii) {
    res.status(403).json({ error: 'Not authorized to reveal encrypted IDs' });
    return;
  }

  const rows = db
    .prepare(
      `SELECT r.*, c.id as contract_id, c.contract_number, c.start_date, c.end_date,
              c.rent_amount, c.security_deposit_amount, c.deposit_status, c.status as contract_status,
              u.id as unit_id, u.unit_number, p.name as property_name,
              g.full_name as guarantor_name, g.phone as guarantor_phone,
              g.id_number_encrypted as guarantor_id_encrypted, g.id_number_masked as guarantor_id_masked,
              g.address as guarantor_address, g.relationship as guarantor_relationship, g.consent_confirmed as guarantor_consent
       FROM residents r
       LEFT JOIN contracts c ON c.resident_id = r.id
       LEFT JOIN units u ON u.id = c.unit_id
       LEFT JOIN guarantors g ON g.resident_id = r.id
       JOIN properties p ON p.id = r.property_id
       ORDER BY r.id DESC`
    )
    .all() as Array<Record<string, unknown>>;

  if (reveal && authorizedPii) {
    logAudit({
      actorName: req.auth!.full_name,
      actorRole: req.auth!.role,
      action: 'VIEWED_RESIDENT_SENSITIVE_ID',
      entityType: 'Resident',
      entityId: 'ALL',
      details: 'Decrypted resident & guarantor passport/ID numbers in Residents Directory.',
    });
  }

  const formatted = rows.map((r) => ({
    ...r,
    id_number_display: reveal ? decryptSensitive(String(r.id_number_encrypted)) : r.id_number_masked,
    guarantor_id_display: reveal && r.guarantor_id_encrypted
      ? decryptSensitive(String(r.guarantor_id_encrypted))
      : r.guarantor_id_masked,
    id_number_encrypted: undefined,
    guarantor_id_encrypted: undefined,
    password_hash: undefined,
  }));

  res.json({ canRevealPii: authorizedPii, residents: formatted });
});

adminRouter.post('/contracts/:id/renew', requireStaff(['Super Admin', 'Property Manager', 'Receptionist']), (req: AuthedRequest, res) => {
  const db = getDb();
  const contractId = Number(req.params.id);
  const { new_end_date, new_rent_amount } = req.body || {};
  const contract = db.prepare('SELECT * FROM contracts WHERE id = ?').get(contractId) as Record<string, any> | undefined;
  if (!contract || !new_end_date) {
    res.status(400).json({ error: 'Valid contract and new_end_date are required' });
    return;
  }

  const nextRent = new_rent_amount !== undefined ? round2(Number(new_rent_amount)) : Number(contract.rent_amount);
  db.prepare("UPDATE contracts SET end_date = ?, rent_amount = ?, status = 'Active' WHERE id = ?").run(
    String(new_end_date),
    nextRent,
    contractId
  );
  db.prepare('UPDATE units SET next_available_date = ? WHERE id = ?').run(String(new_end_date), Number(contract.unit_id));

  logAudit({
    actorName: req.auth!.full_name,
    actorRole: req.auth!.role,
    action: 'CONTRACT_RENEWED',
    entityType: 'Contract',
    entityId: contract.contract_number,
    details: `Renewed contract until ${new_end_date} at $${nextRent}/month.`,
  });

  res.json({ ok: true });
});

adminRouter.post('/contracts/:id/terminate', requireStaff(['Super Admin', 'Property Manager']), (req: AuthedRequest, res) => {
  const db = getDb();
  const contractId = Number(req.params.id);
  const contract = db.prepare('SELECT * FROM contracts WHERE id = ?').get(contractId) as Record<string, any> | undefined;
  if (!contract) {
    res.status(404).json({ error: 'Contract not found' });
    return;
  }

  db.prepare("UPDATE contracts SET status = 'Terminated' WHERE id = ?").run(contractId);
  db.prepare("UPDATE units SET status = 'Cleaning' WHERE id = ?").run(Number(contract.unit_id));

  logAudit({
    actorName: req.auth!.full_name,
    actorRole: req.auth!.role,
    action: 'CONTRACT_TERMINATED',
    entityType: 'Contract',
    entityId: contract.contract_number,
    details: 'Terminated lease agreement and scheduled unit for turnaround cleaning.',
  });

  res.json({ ok: true });
});

// 4. Check-in & Check-out Management & Comparison (Section 4)
adminRouter.get('/inspections', (_req, res) => {
  const db = getDb();
  const inspections = db
    .prepare(
      `SELECT i.*, u.unit_number, r.full_name as resident_name, c.contract_number
       FROM inspections i
       JOIN units u ON u.id = i.unit_id
       JOIN residents r ON r.id = i.resident_id
       JOIN contracts c ON c.id = i.contract_id
       ORDER BY i.id DESC`
    )
    .all();

  const contracts = db
    .prepare(
      `SELECT c.*, u.unit_number, r.full_name as resident_name
       FROM contracts c
       JOIN units u ON u.id = c.unit_id
       JOIN residents r ON r.id = c.resident_id
       ORDER BY c.id DESC`
    )
    .all();

  res.json({ inspections, contracts });
});

adminRouter.get('/inspections/compare/:contractId', (req, res) => {
  const db = getDb();
  const contractId = Number(req.params.contractId);
  const contract = db
    .prepare(
      `SELECT c.*, u.unit_number, u.property_id, r.full_name as resident_name, r.phone as resident_phone
       FROM contracts c
       JOIN units u ON u.id = c.unit_id
       JOIN residents r ON r.id = c.resident_id
       WHERE c.id = ?`
    )
    .get(contractId) as Record<string, unknown> | undefined;

  if (!contract) {
    res.status(404).json({ error: 'Contract not found' });
    return;
  }

  const checkIn = db
    .prepare("SELECT * FROM inspections WHERE contract_id = ? AND type = 'Check-in' ORDER BY id ASC LIMIT 1")
    .get(contractId);
  const checkOut = db
    .prepare("SELECT * FROM inspections WHERE contract_id = ? AND type = 'Check-out' ORDER BY id DESC LIMIT 1")
    .get(contractId);

  const inventory = db
    .prepare('SELECT * FROM inventory_items WHERE unit_id = ?')
    .all(Number(contract.unit_id));

  const damages = db
    .prepare('SELECT * FROM damage_reports WHERE contract_id = ? ORDER BY id DESC')
    .all(contractId);

  const unpaidRow = db
    .prepare("SELECT COALESCE(SUM(balance_due), 0) as total FROM invoices WHERE resident_id = ? AND status != 'Void'")
    .get(Number(contract.resident_id)) as { total: number };

  const deposit = computeDepositBalance(contractId);
  const rates = db
    .prepare('SELECT * FROM utility_rates WHERE property_id = ? ORDER BY id DESC LIMIT 1')
    .get(Number(contract.property_id));

  const lastMeter = db
    .prepare('SELECT * FROM meter_readings WHERE unit_id = ? ORDER BY id DESC LIMIT 1')
    .get(Number(contract.unit_id));

  res.json({
    contract,
    checkIn,
    checkOut,
    inventory,
    damages,
    unpaidInvoiceBalance: round2(unpaidRow.total),
    deposit,
    currentRates: rates,
    lastMeter,
  });
});

adminRouter.post('/inspections', requireStaff(['Super Admin', 'Property Manager', 'Receptionist']), (req: AuthedRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const contractId = Number(b.contract_id);
  const type = String(b.type);

  const contract = db
    .prepare('SELECT c.*, u.unit_number FROM contracts c JOIN units u ON u.id = c.unit_id WHERE c.id = ?')
    .get(contractId) as
    | { id: number; property_id: number; unit_id: number; unit_number: string; resident_id: number }
    | undefined;

  if (!contract || (type !== 'Check-in' && type !== 'Check-out')) {
    res.status(400).json({ error: 'Valid contract and inspection type (Check-in or Check-out) required' });
    return;
  }

  let settlementSummary: Record<string, unknown> = {};

  if (type === 'Check-out') {
    const rateRow = db
      .prepare('SELECT electricity_rate, water_rate FROM utility_rates WHERE property_id = ? ORDER BY id DESC LIMIT 1')
      .get(contract.property_id) as { electricity_rate: number; water_rate: number } | undefined;

    const elecRate = rateRow ? rateRow.electricity_rate : 0.5;
    const waterRate = rateRow ? rateRow.water_rate : 2.0;

    const checkInIns = db
      .prepare("SELECT electricity_reading, water_reading FROM inspections WHERE contract_id = ? AND type = 'Check-in' ORDER BY id DESC LIMIT 1")
      .get(contract.id) as { electricity_reading: number; water_reading: number } | undefined;

    const lastMeter = db
      .prepare('SELECT electricity_curr, water_curr FROM meter_readings WHERE unit_id = ? ORDER BY id DESC LIMIT 1')
      .get(contract.unit_id) as { electricity_curr: number; water_curr: number } | undefined;

    const baselineElec = Math.max(lastMeter?.electricity_curr ?? 0, checkInIns?.electricity_reading ?? 0);
    const baselineWater = Math.max(lastMeter?.water_curr ?? 0, checkInIns?.water_reading ?? 0);

    const prevElec = b.electricity_prev !== undefined ? Number(b.electricity_prev) : baselineElec;
    const prevWater = b.water_prev !== undefined ? Number(b.water_prev) : baselineWater;
    const currElec = Number(b.electricity_reading ?? prevElec);
    const currWater = Number(b.water_reading ?? prevWater);

    const elecCharge = calculateUtilityCharge(prevElec, Math.max(prevElec, currElec), elecRate);
    const waterCharge = calculateUtilityCharge(prevWater, Math.max(prevWater, currWater), waterRate);
    const finalUtilities = round2(elecCharge.amount + waterCharge.amount);

    const damageDeduction = round2(Number(b.damage_deduction || 0));
    const missingKeyFee = round2(Number(b.missing_key_fee || 0));
    const unpaidInvoices = round2(
      (
        db
          .prepare("SELECT COALESCE(SUM(balance_due), 0) as total FROM invoices WHERE resident_id = ? AND status != 'Void'")
          .get(contract.resident_id) as { total: number }
      ).total
    );

    const deposit = computeDepositBalance(contract.id);
    const totalDeductions = round2(finalUtilities + damageDeduction + missingKeyFee + unpaidInvoices);
    const netBalance = round2(deposit.heldBalance - totalDeductions);
    const refundDue = Math.max(0, netBalance);
    const additionalBalanceOwed = Math.max(0, round2(-netBalance));

    if (damageDeduction + missingKeyFee > 0) {
      db.prepare(
        `INSERT INTO deposit_ledger (property_id, contract_id, resident_id, transaction_type, amount, notes)
         VALUES (?, ?, ?, 'Damage Deduction', ?, 'Check-out damage & key settlement deduction')`
      ).run(contract.property_id, contract.id, contract.resident_id, round2(damageDeduction + missingKeyFee));
    }
    if (finalUtilities > 0) {
      db.prepare(
        `INSERT INTO deposit_ledger (property_id, contract_id, resident_id, transaction_type, amount, notes)
         VALUES (?, ?, ?, 'Utility Deduction', ?, 'Final electricity & water meter settlement')`
      ).run(contract.property_id, contract.id, contract.resident_id, finalUtilities);
    }
    if (refundDue > 0) {
      db.prepare(
        `INSERT INTO deposit_ledger (property_id, contract_id, resident_id, transaction_type, amount, notes)
         VALUES (?, ?, ?, 'Refunded', ?, 'Deposit balance refunded at check-out')`
      ).run(contract.property_id, contract.id, contract.resident_id, refundDue);
    }

    db.prepare(
      `UPDATE contracts SET status = 'Completed', deposit_status = ? WHERE id = ?`
    ).run(refundDue > 0 ? 'Partially Refunded' : 'Refunded', contract.id);
    db.prepare("UPDATE units SET status = 'Cleaning' WHERE id = ?").run(contract.unit_id);

    settlementSummary = {
      depositHeldBefore: deposit.heldBalance,
      prevElec,
      currElec,
      elecConsumption: elecCharge.consumption,
      elecRate,
      elecAmount: elecCharge.amount,
      prevWater,
      currWater,
      waterConsumption: waterCharge.consumption,
      waterRate,
      waterAmount: waterCharge.amount,
      finalUtilities,
      damageDeduction,
      missingKeyFee,
      unpaidInvoices,
      totalDeductions,
      netBalance,
      refundDue,
      additionalBalanceOwed,
    };
  }

  const insResult = db
    .prepare(
      `INSERT INTO inspections (
        contract_id, unit_id, resident_id, type, inspection_date,
        electricity_reading, water_reading, meter_photo_url, room_photos_json,
        inventory_checklist_json, keys_count, resident_signature, staff_name, notes, final_settlement_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      contract.id,
      contract.unit_id,
      contract.resident_id,
      type,
      String(b.inspection_date || new Date().toISOString().slice(0, 10)),
      Number(b.electricity_reading || 0),
      Number(b.water_reading || 0),
      String(b.meter_photo_url || ''),
      JSON.stringify(Array.isArray(b.room_photos) ? b.room_photos : []),
      JSON.stringify(Array.isArray(b.inventory_checklist) ? b.inventory_checklist : []),
      Number(b.keys_count ?? 2),
      String(b.resident_signature || ''),
      req.auth!.full_name,
      String(b.notes || ''),
      JSON.stringify(settlementSummary)
    );

  logAudit({
    actorName: req.auth!.full_name,
    actorRole: req.auth!.role,
    action: type === 'Check-in' ? 'CHECKIN_RECORDED' : 'CHECKOUT_SETTLED',
    entityType: 'Contract',
    entityId: contract.id,
    details: `${type} recorded for unit ${contract.unit_number}.`,
  });

  res.status(201).json({ id: Number(insResult.lastInsertRowid), settlement: settlementSummary });
});

// 5. Electricity & Water Utility Management (with Historical Rate Preservation!)
adminRouter.get('/utilities', (_req, res) => {
  const db = getDb();
  const rates = db
    .prepare(
      `SELECT ur.*, p.name as property_name FROM utility_rates ur
       JOIN properties p ON p.id = ur.property_id ORDER BY ur.id DESC`
    )
    .all();

  const readings = db
    .prepare(
      `SELECT mr.*, u.unit_number, r.full_name as resident_name, p.name as property_name
       FROM meter_readings mr
       JOIN units u ON u.id = mr.unit_id
       LEFT JOIN residents r ON r.id = mr.resident_id
       JOIN properties p ON p.id = mr.property_id
       ORDER BY mr.id DESC`
    )
    .all();

  const activeContracts = db
    .prepare(
      `SELECT c.id as contract_id, c.contract_number, c.unit_id, c.resident_id, c.security_deposit_amount,
              u.unit_number, r.full_name as resident_name, r.phone as resident_phone,
              (SELECT electricity_reading FROM inspections WHERE contract_id = c.id AND type = 'Check-in' ORDER BY id DESC LIMIT 1) as checkin_electricity,
              (SELECT water_reading FROM inspections WHERE contract_id = c.id AND type = 'Check-in' ORDER BY id DESC LIMIT 1) as checkin_water,
              (SELECT electricity_curr FROM meter_readings WHERE unit_id = c.unit_id ORDER BY id DESC LIMIT 1) as latest_electricity,
              (SELECT water_curr FROM meter_readings WHERE unit_id = c.unit_id ORDER BY id DESC LIMIT 1) as latest_water
       FROM contracts c
       JOIN units u ON u.id = c.unit_id
       JOIN residents r ON r.id = c.resident_id
       WHERE c.status = 'Active'
       ORDER BY u.unit_number ASC`
    )
    .all()
    .map((row: any) => {
      const dep = computeDepositBalance(row.contract_id);
      return { ...row, deposit_held: dep.heldBalance };
    });

  res.json({ rates, readings, activeContracts });
});

adminRouter.post('/utilities/rates', requireStaff(['Super Admin', 'Property Manager', 'Accountant']), (req: AuthedRequest, res) => {
  const db = getDb();
  const { property_id, electricity_rate, water_rate } = req.body || {};
  if (!property_id || electricity_rate === undefined || water_rate === undefined) {
    res.status(400).json({ error: 'Property, electricity rate, and water rate are required' });
    return;
  }
  const elecRate = Number(electricity_rate);
  const waterRate = Number(water_rate);
  if (elecRate < 0 || waterRate < 0) {
    res.status(400).json({ error: 'Rates cannot be negative' });
    return;
  }

  // Insert NEW rate record — historical readings and past invoices remain untouched!
  const result = db
    .prepare(
      `INSERT INTO utility_rates (property_id, electricity_rate, water_rate, effective_from, updated_by)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(Number(property_id), elecRate, waterRate, new Date().toISOString().slice(0, 10), req.auth!.full_name);

  logAudit({
    actorName: req.auth!.full_name,
    actorRole: req.auth!.role,
    action: 'UTILITY_RATE_UPDATED',
    entityType: 'Property',
    entityId: property_id,
    details: `Updated active rates to $${elecRate}/kWh & $${waterRate}/m³ (historical bills preserved).`,
  });

  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

adminRouter.post('/utilities/readings', requireStaff(['Super Admin', 'Property Manager', 'Receptionist', 'Accountant', 'Maintenance Staff']), (req: AuthedRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const unitId = Number(b.unit_id);

  const unit = db
    .prepare('SELECT id, property_id, unit_number FROM units WHERE id = ?')
    .get(unitId) as { id: number; property_id: number; unit_number: string } | undefined;

  if (!unit) {
    res.status(404).json({ error: 'Unit not found' });
    return;
  }

  const activeRate = db
    .prepare('SELECT electricity_rate, water_rate FROM utility_rates WHERE property_id = ? ORDER BY id DESC LIMIT 1')
    .get(unit.property_id) as { electricity_rate: number; water_rate: number } | undefined;

  const elecRate = activeRate ? activeRate.electricity_rate : 0.5;
  const waterRate = activeRate ? activeRate.water_rate : 2.0;

  let elecCalc;
  let waterCalc;
  try {
    elecCalc = calculateUtilityCharge(Number(b.electricity_prev), Number(b.electricity_curr), elecRate);
    waterCalc = calculateUtilityCharge(Number(b.water_prev), Number(b.water_curr), waterRate);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
    return;
  }

  const contract = db
    .prepare("SELECT id, resident_id FROM contracts WHERE unit_id = ? AND status = 'Active' ORDER BY id DESC LIMIT 1")
    .get(unitId) as { id: number; resident_id: number } | undefined;

  const periodLabel =
    String(b.period_label || new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' }));

  let invoiceId: number | null = null;
  if (contract && b.post_to_invoice !== false) {
    invoiceId = getOrCreateCurrentInvoice({
      propertyId: unit.property_id,
      residentId: contract.resident_id,
      unitId,
      contractId: contract.id,
      periodLabel,
    });

    if (elecCalc.amount > 0) {
      addInvoiceCharge({
        invoiceId,
        category: 'Electricity',
        description: `Electricity Meter: ${b.electricity_prev} -> ${b.electricity_curr} (${elecCalc.consumption} kWh @ $${elecRate}/kWh)`,
        quantity: elecCalc.consumption,
        unitPrice: elecRate,
      });
    }
    if (waterCalc.amount > 0) {
      addInvoiceCharge({
        invoiceId,
        category: 'Water',
        description: `Water Meter: ${b.water_prev} -> ${b.water_curr} (${waterCalc.consumption} m³ @ $${waterRate}/m³)`,
        quantity: waterCalc.consumption,
        unitPrice: waterRate,
      });
    }

    const resident = db
      .prepare('SELECT full_name, phone FROM residents WHERE id = ?')
      .get(contract.resident_id) as { full_name: string; phone: string };
    createNotification({
      propertyId: unit.property_id,
      recipientType: 'Resident',
      recipientName: resident.full_name,
      recipientContact: resident.phone,
      channel: 'WhatsApp',
      triggerType: 'Utility Invoice',
      message: `Utility statement for ${unit.unit_number} (${periodLabel}): Electricity $${elecCalc.amount.toFixed(2)}, Water $${waterCalc.amount.toFixed(2)}.`,
    });
  }

  const readingInsert = db
    .prepare(
      `INSERT INTO meter_readings (
        property_id, unit_id, contract_id, resident_id, reading_date, period_label,
        electricity_prev, electricity_curr, electricity_rate_applied, electricity_amount,
        water_prev, water_curr, water_rate_applied, water_amount, meter_photo_url, reader_name, invoice_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      unit.property_id,
      unitId,
      contract?.id ?? null,
      contract?.resident_id ?? null,
      String(b.reading_date || new Date().toISOString().slice(0, 10)),
      periodLabel,
      Number(b.electricity_prev),
      Number(b.electricity_curr),
      elecRate,
      elecCalc.amount,
      Number(b.water_prev),
      Number(b.water_curr),
      waterRate,
      waterCalc.amount,
      String(b.meter_photo_url || '/images/apartment-kitchen.jpg'),
      String(b.reader_name || req.auth!.full_name),
      invoiceId
    );

  res.status(201).json({
    id: Number(readingInsert.lastInsertRowid),
    electricity_amount: elecCalc.amount,
    water_amount: waterCalc.amount,
    electricity_rate_applied: elecRate,
    water_rate_applied: waterRate,
    invoice_id: invoiceId,
  });
});

// 6. Furniture Inventory & Damage/Loss Management (Section 12)
adminRouter.get('/inventory', (_req, res) => {
  const db = getDb();
  const items = db
    .prepare(
      `SELECT i.*, u.unit_number, p.name as property_name
       FROM inventory_items i
       JOIN units u ON u.id = i.unit_id
       JOIN properties p ON p.id = i.property_id
       ORDER BY u.unit_number ASC, i.id ASC`
    )
    .all();

  const damages = db
    .prepare(
      `SELECT d.*, u.unit_number, r.full_name as resident_name, i.item_name
       FROM damage_reports d
       JOIN units u ON u.id = d.unit_id
       LEFT JOIN residents r ON r.id = d.resident_id
       LEFT JOIN inventory_items i ON i.id = d.inventory_item_id
       ORDER BY d.id DESC`
    )
    .all();

  res.json({ items, damages });
});

adminRouter.post('/inventory', requireStaff(['Super Admin', 'Property Manager', 'Housekeeping']), (req: AuthedRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const unit = db.prepare('SELECT property_id FROM units WHERE id = ?').get(Number(b.unit_id)) as
    | { property_id: number }
    | undefined;
  if (!unit || !b.item_name) {
    res.status(400).json({ error: 'Valid unit and item name are required' });
    return;
  }

  const result = db
    .prepare(
      `INSERT INTO inventory_items (
        property_id, unit_id, item_name, category, quantity, condition,
        purchase_price, purchase_date, location_detail, photo_url, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      unit.property_id,
      Number(b.unit_id),
      String(b.item_name),
      String(b.category || 'Furniture'),
      Number(b.quantity || 1),
      String(b.condition || 'Good'),
      Number(b.purchase_price || 0),
      String(b.purchase_date || new Date().toISOString().slice(0, 10)),
      String(b.location_detail || ''),
      String(b.photo_url || '/images/apartment-living.jpg'),
      String(b.notes || '')
    );

  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

adminRouter.patch('/inventory/:id', requireStaff(['Super Admin', 'Property Manager', 'Housekeeping', 'Maintenance Staff']), (req, res) => {
  const db = getDb();
  const b = req.body || {};
  db.prepare(
    `UPDATE inventory_items
     SET condition = COALESCE(?, condition),
         quantity = COALESCE(?, quantity),
         notes = COALESCE(?, notes),
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(b.condition ?? null, b.quantity ?? null, b.notes ?? null, Number(req.params.id));
  res.json({ ok: true });
});

adminRouter.post('/damages', requireStaff(['Super Admin', 'Property Manager', 'Receptionist', 'Housekeeping', 'Maintenance Staff']), (req: AuthedRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const unitId = Number(b.unit_id);
  const unit = db.prepare('SELECT property_id, unit_number FROM units WHERE id = ?').get(unitId) as
    | { property_id: number; unit_number: string }
    | undefined;

  if (!unit || !b.description || b.repair_cost === undefined) {
    res.status(400).json({ error: 'Unit, description, and repair cost are required' });
    return;
  }

  const contract = db
    .prepare("SELECT id, resident_id FROM contracts WHERE unit_id = ? AND status = 'Active' ORDER BY id DESC LIMIT 1")
    .get(unitId) as { id: number; resident_id: number } | undefined;

  const repairCost = round2(Number(b.repair_cost));
  const method = String(b.recovery_method || 'Pending');
  const reportNum = generateCode('DMG');
  let invoiceId: number | null = null;
  let status = 'Open';

  if (contract && repairCost > 0) {
    if (method === 'Invoice') {
      invoiceId = getOrCreateCurrentInvoice({
        propertyId: unit.property_id,
        residentId: contract.resident_id,
        unitId,
        contractId: contract.id,
      });
      addInvoiceCharge({
        invoiceId,
        category: 'Damage Charge',
        description: `Damage/Loss Report ${reportNum}: ${b.description}`,
        unitPrice: repairCost,
      });
      status = 'Billed';
    } else if (method === 'Security Deposit') {
      db.prepare(
        `INSERT INTO deposit_ledger (property_id, contract_id, resident_id, transaction_type, amount, notes)
         VALUES (?, ?, ?, 'Damage Deduction', ?, ?)`
      ).run(unit.property_id, contract.id, contract.resident_id, repairCost, `Damage ${reportNum}: ${b.description}`);
      status = 'Deducted from Deposit';
    }
  }

  if (b.inventory_item_id) {
    db.prepare("UPDATE inventory_items SET condition = 'Damaged' WHERE id = ?").run(Number(b.inventory_item_id));
  }

  const resInsert = db
    .prepare(
      `INSERT INTO damage_reports (
        report_number, property_id, unit_id, resident_id, contract_id, inventory_item_id,
        description, photo_url, repair_cost, responsibility_evidence, recovery_method,
        invoice_id, status, reported_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      reportNum,
      unit.property_id,
      unitId,
      contract?.resident_id ?? null,
      contract?.id ?? null,
      b.inventory_item_id ? Number(b.inventory_item_id) : null,
      String(b.description),
      String(b.photo_url || '/images/apartment-living.jpg'),
      repairCost,
      String(b.responsibility_evidence || ''),
      method,
      invoiceId,
      status,
      req.auth!.full_name
    );

  logAudit({
    actorName: req.auth!.full_name,
    actorRole: req.auth!.role,
    action: 'DAMAGE_REPORTED',
    entityType: 'DamageReport',
    entityId: reportNum,
    details: `Logged $${repairCost} damage in ${unit.unit_number} (${method}).`,
  });

  res.status(201).json({ id: Number(resInsert.lastInsertRowid), report_number: reportNum, status });
});

// 7. Finance & Accounting (Section 13 — Invoices, Receipts, Credit/Debit Notes, AR, AP, Cashbook, Deposit Liability, P&L)
adminRouter.get('/finance', (req, res) => {
  const db = getDb();
  const propFilter = req.query.propertyId && req.query.propertyId !== 'all' ? Number(req.query.propertyId) : null;
  const propWhere = propFilter ? ' WHERE i.property_id = ?' : '';
  const propParams = propFilter ? [propFilter] : [];

  const invoices = db
    .prepare(
      `SELECT i.*, r.full_name as resident_name, u.unit_number, p.name as property_name
       FROM invoices i
       LEFT JOIN residents r ON r.id = i.resident_id
       LEFT JOIN units u ON u.id = i.unit_id
       JOIN properties p ON p.id = i.property_id
       ${propWhere}
       ORDER BY i.id DESC`
    )
    .all(...propParams) as Array<Record<string, unknown>>;

  const invoicesDetailed: Array<Record<string, unknown>> = invoices.map((inv) => ({
    ...inv,
    items: db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(Number(inv.id)),
    payments: db.prepare('SELECT * FROM payments WHERE invoice_id = ?').all(Number(inv.id)),
    notes: db.prepare('SELECT * FROM credit_debit_notes WHERE invoice_id = ?').all(Number(inv.id)),
  }));

  const payments = db
    .prepare(
      `SELECT pay.*, i.invoice_number, r.full_name as resident_name
       FROM payments pay
       JOIN invoices i ON i.id = pay.invoice_id
       LEFT JOIN residents r ON r.id = pay.resident_id
       ${propFilter ? 'WHERE pay.property_id = ?' : ''}
       ORDER BY pay.id DESC`
    )
    .all(...propParams);

  const notes = db
    .prepare(
      `SELECT n.*, i.invoice_number, r.full_name as resident_name
       FROM credit_debit_notes n
       JOIN invoices i ON i.id = n.invoice_id
       LEFT JOIN residents r ON r.id = n.resident_id
       ${propFilter ? 'WHERE n.property_id = ?' : ''}
       ORDER BY n.id DESC`
    )
    .all(...propParams);

  const expenses = db
    .prepare(
      `SELECT * FROM expenses ${propFilter ? 'WHERE property_id = ?' : ''} ORDER BY id DESC`
    )
    .all(...propParams) as Array<{
    id: number;
    voucher_number: string;
    category: string;
    amount: number;
    expense_date: string;
    payment_status: string;
    payment_method: string;
    description: string;
    vendor_name: string;
  }>;

  const depositLedger = db
    .prepare(
      `SELECT dl.*, r.full_name as resident_name, c.contract_number
       FROM deposit_ledger dl
       JOIN residents r ON r.id = dl.resident_id
       JOIN contracts c ON c.id = dl.contract_id
       ${propFilter ? 'WHERE dl.property_id = ?' : ''}
       ORDER BY dl.id DESC`
    )
    .all(...propParams);

  // Profit & Loss Statement (Strictly EXCLUDES Security Deposit liability items!)
  const incomeBreakdown = db
    .prepare(
      `SELECT ii.category, SUM(ii.amount) as total
       FROM invoice_items ii
       JOIN invoices i ON i.id = ii.invoice_id
       WHERE i.status != 'Void' AND ii.is_liability = 0 ${propFilter ? 'AND i.property_id = ?' : ''}
       GROUP BY ii.category
       ORDER BY total DESC`
    )
    .all(...propParams) as Array<{ category: string; total: number }>;

  const expenseBreakdown = db
    .prepare(
      `SELECT category, SUM(amount) as total FROM expenses
       ${propFilter ? 'WHERE property_id = ?' : ''}
       GROUP BY category ORDER BY total DESC`
    )
    .all(...propParams) as Array<{ category: string; total: number }>;

  const totalIncome = round2(incomeBreakdown.reduce((acc, r) => acc + r.total, 0));
  const totalExpenses = round2(expenseBreakdown.reduce((acc, r) => acc + r.total, 0));
  const netProfit = round2(totalIncome - totalExpenses);

  const accountsReceivable = invoicesDetailed.filter((i) => Number(i.balance_due) > 0 && i.status !== 'Void');
  const accountsPayable = expenses.filter((e) => e.payment_status === 'Payable');

  // Cashbook (inflows from payments + outflows from Paid expenses)
  const cashbook = [
    ...(payments as Array<Record<string, unknown>>).map((p) => ({
      date: p.payment_date,
      ref: p.receipt_number,
      type: 'Inflow',
      description: `Receipt ${p.invoice_number} (${p.resident_name || 'Office Client'})`,
      method: p.method,
      amount: Number(p.amount),
    })),
    ...expenses
      .filter((e) => e.payment_status === 'Paid')
      .map((e) => ({
        date: e.expense_date,
        ref: e.voucher_number,
        type: 'Outflow',
        description: `${e.category}: ${e.description}`,
        method: e.payment_method,
        amount: -Number(e.amount),
      })),
  ].sort((a, b) => String(b.date).localeCompare(String(a.date)));

  res.json({
    invoices: invoicesDetailed,
    payments,
    notes,
    expenses,
    depositLedger,
    accountsReceivable,
    accountsPayable,
    cashbook,
    profitAndLoss: {
      incomeBreakdown,
      expenseBreakdown,
      totalIncome,
      totalExpenses,
      netProfit,
    },
  });
});

adminRouter.post('/finance/invoices', requireStaff(['Super Admin', 'Property Manager', 'Accountant', 'Receptionist']), (req: AuthedRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const contract = db
    .prepare('SELECT c.*, u.unit_number FROM contracts c JOIN units u ON u.id = c.unit_id WHERE c.id = ?')
    .get(Number(b.contract_id)) as
    | { id: number; property_id: number; unit_id: number; unit_number: string; resident_id: number; rent_amount: number }
    | undefined;

  if (!contract) {
    res.status(404).json({ error: 'Active contract not found' });
    return;
  }

  const periodLabel = String(b.period_label || new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' }));
  const invId = getOrCreateCurrentInvoice({
    propertyId: contract.property_id,
    residentId: contract.resident_id,
    unitId: contract.unit_id,
    contractId: contract.id,
    periodLabel,
  });

  addInvoiceCharge({
    invoiceId: invId,
    category: String(b.category || 'Apartment Rent'),
    description: String(b.description || `Monthly Rent - Apartment ${contract.unit_number} (${periodLabel})`),
    unitPrice: Number(b.amount ?? contract.rent_amount),
    isLiability: Boolean(b.is_liability),
  });

  res.status(201).json({ invoice: recalculateInvoice(invId) });
});

adminRouter.post('/finance/payments', requireStaff(['Super Admin', 'Property Manager', 'Accountant', 'Receptionist']), (req: AuthedRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const invoiceId = Number(b.invoice_id);
  const amount = round2(Number(b.amount));
  const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId) as
    | { id: number; property_id: number; resident_id: number | null; invoice_number: string; balance_due: number }
    | undefined;

  if (!invoice || !amount || amount <= 0) {
    res.status(400).json({ error: 'Valid invoice and positive payment amount are required' });
    return;
  }
  if (amount > invoice.balance_due + 0.01) {
    res.status(400).json({ error: `Payment exceeds remaining balance ($${invoice.balance_due})` });
    return;
  }

  const receiptNum = generateCode('RCP');
  db.prepare(
    `INSERT INTO payments (receipt_number, property_id, invoice_id, resident_id, amount, method, reference_code, payment_date, recorded_by, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    receiptNum,
    invoice.property_id,
    invoice.id,
    invoice.resident_id,
    amount,
    String(b.method || 'Cash'),
    String(b.reference_code || receiptNum),
    String(b.payment_date || new Date().toISOString().slice(0, 10)),
    req.auth!.full_name,
    String(b.notes || '')
  );

  const updated = recalculateInvoice(invoice.id);
  logAudit({
    actorName: req.auth!.full_name,
    actorRole: req.auth!.role,
    action: 'PAYMENT_RECORDED',
    entityType: 'Invoice',
    entityId: invoice.invoice_number,
    details: `Recorded $${amount} via ${b.method || 'Cash'} (${receiptNum}).`,
  });

  res.status(201).json({ receipt_number: receiptNum, invoice: updated });
});

adminRouter.post('/finance/notes', requireStaff(['Super Admin', 'Accountant', 'Property Manager']), (req: AuthedRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(Number(b.invoice_id)) as
    | { id: number; property_id: number; resident_id: number | null; invoice_number: string }
    | undefined;

  if (!invoice || !b.note_type || !b.amount || !b.reason) {
    res.status(400).json({ error: 'Invoice, note type, amount, and reason are required' });
    return;
  }

  const noteNum = generateCode(b.note_type === 'Credit Note' ? 'CRN' : 'DBN');
  db.prepare(
    `INSERT INTO credit_debit_notes (note_number, note_type, property_id, invoice_id, resident_id, amount, reason, issued_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    noteNum,
    String(b.note_type),
    invoice.property_id,
    invoice.id,
    invoice.resident_id,
    round2(Number(b.amount)),
    String(b.reason),
    req.auth!.full_name
  );

  const updated = recalculateInvoice(invoice.id);
  logAudit({
    actorName: req.auth!.full_name,
    actorRole: req.auth!.role,
    action: 'CREDIT_DEBIT_NOTE_ISSUED',
    entityType: 'Invoice',
    entityId: invoice.invoice_number,
    details: `Issued ${b.note_type} ${noteNum} for $${b.amount}: ${b.reason}`,
  });

  res.status(201).json({ note_number: noteNum, invoice: updated });
});

adminRouter.post('/finance/expenses', requireStaff(['Super Admin', 'Accountant', 'Property Manager', 'Restaurant Manager']), (req: AuthedRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  if (!b.property_id || !b.category || !b.description || !b.amount) {
    res.status(400).json({ error: 'Property, category, description, and amount are required' });
    return;
  }

  const voucher = generateCode('EXP');
  const result = db
    .prepare(
      `INSERT INTO expenses (voucher_number, property_id, category, vendor_name, description, amount, expense_date, payment_status, payment_method, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      voucher,
      Number(b.property_id),
      String(b.category),
      String(b.vendor_name || ''),
      String(b.description),
      round2(Number(b.amount)),
      String(b.expense_date || new Date().toISOString().slice(0, 10)),
      String(b.payment_status || 'Paid'),
      String(b.payment_method || 'Cash'),
      req.auth!.full_name
    );

  res.status(201).json({ id: Number(result.lastInsertRowid), voucher_number: voucher });
});

adminRouter.patch('/finance/expenses/:id/pay', requireStaff(['Super Admin', 'Accountant']), (req: AuthedRequest, res) => {
  const db = getDb();
  db.prepare("UPDATE expenses SET payment_status = 'Paid', payment_method = ? WHERE id = ?").run(
    String(req.body?.payment_method || 'Bank Transfer'),
    Number(req.params.id)
  );
  res.json({ ok: true });
});

// 8. Hospitality Operations (Restaurant, Transfers, Service Tickets, Tours, Office Bookings)
adminRouter.get('/operations', (_req, res) => {
  const db = getDb();
  const foodOrders = db
    .prepare(
      `SELECT f.*, u.unit_number, r.full_name as resident_name
       FROM food_orders f
       JOIN units u ON u.id = f.unit_id
       LEFT JOIN residents r ON r.id = f.resident_id
       ORDER BY f.id DESC`
    )
    .all();

  const menuItems = db.prepare('SELECT * FROM menu_items ORDER BY property_id ASC, category ASC').all();
  const restaurantSettings = db.prepare('SELECT * FROM restaurant_settings').all();

  const transfers = db
    .prepare(
      `SELECT t.*, u.unit_number, r.full_name as resident_name
       FROM airport_transfers t
       LEFT JOIN units u ON u.id = t.unit_id
       LEFT JOIN residents r ON r.id = t.resident_id
       ORDER BY t.id DESC`
    )
    .all();

  const tickets = db
    .prepare(
      `SELECT st.*, u.unit_number, r.full_name as resident_name
       FROM service_tickets st
       JOIN units u ON u.id = st.unit_id
       LEFT JOIN residents r ON r.id = st.resident_id
       ORDER BY st.id DESC`
    )
    .all();

  const tourBookings = db
    .prepare(
      `SELECT tb.*, u.unit_number, r.full_name as resident_name
       FROM tour_bookings tb
       LEFT JOIN units u ON u.id = tb.unit_id
       JOIN residents r ON r.id = tb.resident_id
       ORDER BY tb.id DESC`
    )
    .all();

  const officeBookings = db
    .prepare(
      `SELECT ob.*, u.unit_number, u.sub_type
       FROM office_bookings ob
       JOIN units u ON u.id = ob.unit_id
       ORDER BY ob.start_datetime DESC`
    )
    .all();

  res.json({
    foodOrders,
    menuItems,
    restaurantSettings,
    transfers,
    tickets,
    tourBookings,
    officeBookings,
  });
});

adminRouter.patch('/restaurant/settings/:propertyId', requireStaff(['Super Admin', 'Restaurant Manager', 'Property Manager']), (req, res) => {
  const db = getDb();
  const b = req.body || {};
  db.prepare(
    `UPDATE restaurant_settings
     SET is_open = COALESCE(?, is_open),
         open_time = COALESCE(?, open_time),
         close_time = COALESCE(?, close_time),
         allow_charge_to_apartment_default = COALESCE(?, allow_charge_to_apartment_default)
     WHERE property_id = ?`
  ).run(
    b.is_open === undefined ? null : b.is_open ? 1 : 0,
    b.open_time ?? null,
    b.close_time ?? null,
    b.allow_charge_to_apartment_default === undefined ? null : b.allow_charge_to_apartment_default ? 1 : 0,
    Number(req.params.propertyId)
  );
  res.json({ ok: true });
});

adminRouter.post('/restaurant/menu', requireStaff(['Super Admin', 'Restaurant Manager']), (req, res) => {
  const db = getDb();
  const b = req.body || {};
  const result = db
    .prepare(
      `INSERT INTO menu_items (property_id, name, name_so, category, price, available, image_url, description)
       VALUES (?, ?, ?, ?, ?, 1, '/images/restaurant-dining.svg', ?)`
    )
    .run(
      Number(b.property_id || 1),
      String(b.name),
      String(b.name_so || b.name),
      String(b.category || 'Lunch & Dinner'),
      round2(Number(b.price)),
      String(b.description || '')
    );
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

adminRouter.patch('/food-orders/:id', requireStaff(['Super Admin', 'Restaurant Manager', 'Kitchen Staff']), (req, res) => {
  const db = getDb();
  const orderId = Number(req.params.id);
  const { status } = req.body || {};
  db.prepare("UPDATE food_orders SET status = ?, updated_at = datetime('now') WHERE id = ?").run(String(status), orderId);

  const ord = db
    .prepare(
      `SELECT f.order_number, f.property_id, r.full_name, r.phone
       FROM food_orders f LEFT JOIN residents r ON r.id = f.resident_id WHERE f.id = ?`
    )
    .get(orderId) as { order_number: string; property_id: number; full_name?: string; phone?: string } | undefined;

  if (ord?.full_name) {
    createNotification({
      propertyId: ord.property_id,
      recipientType: 'Resident',
      recipientName: ord.full_name,
      recipientContact: ord.phone || '',
      channel: 'Portal',
      triggerType: 'Food Order',
      message: `Restaurant order ${ord.order_number} is now: ${status}.`,
    });
  }
  res.json({ ok: true });
});

adminRouter.patch('/transfers/:id', requireStaff(['Super Admin', 'Property Manager', 'Receptionist', 'Driver / Tour Guide']), (req, res) => {
  const db = getDb();
  const b = req.body || {};
  const id = Number(req.params.id);
  db.prepare(
    `UPDATE airport_transfers
     SET driver_name = COALESCE(?, driver_name),
         status = COALESCE(?, status)
     WHERE id = ?`
  ).run(b.driver_name ?? null, b.status ?? null, id);

  const trf = db
    .prepare(
      `SELECT t.*, r.full_name, r.phone FROM airport_transfers t
       LEFT JOIN residents r ON r.id = t.resident_id WHERE t.id = ?`
    )
    .get(id) as { transfer_code: string; property_id: number; driver_name: string; status: string; full_name?: string; phone?: string } | undefined;

  if (trf?.full_name && b.status === 'Confirmed') {
    createNotification({
      propertyId: trf.property_id,
      recipientType: 'Resident',
      recipientName: trf.full_name,
      recipientContact: trf.phone || '',
      channel: 'WhatsApp',
      triggerType: 'Airport Pickup',
      message: `Airport transfer ${trf.transfer_code} confirmed. Driver: ${trf.driver_name || 'Assigned'}.`,
    });
  }
  res.json({ ok: true });
});

adminRouter.patch('/tickets/:id', requireStaff(['Super Admin', 'Property Manager', 'Receptionist', 'Housekeeping', 'Maintenance Staff', 'Security']), (req, res) => {
  const db = getDb();
  const b = req.body || {};
  const id = Number(req.params.id);
  db.prepare(
    `UPDATE service_tickets
     SET assigned_staff = COALESCE(?, assigned_staff),
         status = COALESCE(?, status),
         fee_amount = COALESCE(?, fee_amount),
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(b.assigned_staff ?? null, b.status ?? null, b.fee_amount ?? null, id);

  const tkt = db
    .prepare(
      `SELECT st.*, r.full_name, r.phone FROM service_tickets st
       LEFT JOIN residents r ON r.id = st.resident_id WHERE st.id = ?`
    )
    .get(id) as { ticket_number: string; property_id: number; status: string; full_name?: string; phone?: string } | undefined;

  if (tkt?.full_name && (b.status === 'Completed' || b.status === 'Closed')) {
    createNotification({
      propertyId: tkt.property_id,
      recipientType: 'Resident',
      recipientName: tkt.full_name,
      recipientContact: tkt.phone || '',
      channel: 'WhatsApp',
      triggerType: 'Maintenance Update',
      message: `Service ticket ${tkt.ticket_number} has been marked ${tkt.status}.`,
    });
  }

  res.json({ ok: true });
});

adminRouter.patch('/tours/:id', requireStaff(['Super Admin', 'Property Manager', 'Receptionist', 'Driver / Tour Guide', 'Security']), (req, res) => {
  const db = getDb();
  const b = req.body || {};
  const id = Number(req.params.id);
  db.prepare(
    `UPDATE tour_bookings
     SET guide_driver = COALESCE(?, guide_driver),
         security_cleared = COALESCE(?, security_cleared),
         total_price = COALESCE(?, total_price),
         status = COALESCE(?, status)
     WHERE id = ?`
  ).run(
    b.guide_driver ?? null,
    b.security_cleared === undefined ? null : b.security_cleared ? 1 : 0,
    b.total_price ?? null,
    b.status ?? null,
    id
  );
  res.json({ ok: true });
});

adminRouter.patch('/office-bookings/:id', requireStaff(['Super Admin', 'Property Manager', 'Receptionist', 'Accountant']), (req, res) => {
  const db = getDb();
  const b = req.body || {};
  const id = Number(req.params.id);

  if (b.start_datetime && b.end_datetime) {
    const existing = db.prepare('SELECT unit_id FROM office_bookings WHERE id = ?').get(id) as { unit_id: number } | undefined;
    if (existing && hasOfficeBookingConflict(existing.unit_id, String(b.start_datetime), String(b.end_datetime), id)) {
      res.status(409).json({ error: 'Office time slot conflicts with another booking' });
      return;
    }
  }

  db.prepare(
    `UPDATE office_bookings
     SET status = COALESCE(?, status),
         payment_status = COALESCE(?, payment_status)
     WHERE id = ?`
  ).run(b.status ?? null, b.payment_status ?? null, id);
  res.json({ ok: true });
});

// 9. Official 15 Printable Forms Context & 13 Management Reports (Section 17 & Summary Section 3)
adminRouter.get('/forms/context', (_req, res) => {
  const db = getDb();
  res.json({
    properties: db.prepare('SELECT * FROM properties').all(),
    residents: db
      .prepare(
        `SELECT r.id, r.full_name, r.phone, r.whatsapp, r.email, r.nationality, r.id_type,
                r.id_number_masked, r.current_address, r.workplace, r.emergency_contact,
                g.full_name as guarantor_name, g.phone as guarantor_phone, g.id_number_masked as guarantor_id_masked,
                g.address as guarantor_address, g.relationship as guarantor_relationship
         FROM residents r LEFT JOIN guarantors g ON g.resident_id = r.id`
      )
      .all(),
    contracts: db
      .prepare(
        `SELECT c.*, u.unit_number, u.floor, u.bedrooms, r.full_name as resident_name, r.phone as resident_phone,
                r.id_number_masked, p.name as property_name, p.address as property_address
         FROM contracts c
         JOIN units u ON u.id = c.unit_id
         JOIN residents r ON r.id = c.resident_id
         JOIN properties p ON p.id = c.property_id`
      )
      .all(),
    invoices: db
      .prepare(
        `SELECT i.*, r.full_name as resident_name, u.unit_number, p.name as property_name
         FROM invoices i
         LEFT JOIN residents r ON r.id = i.resident_id
         LEFT JOIN units u ON u.id = i.unit_id
         JOIN properties p ON p.id = i.property_id`
      )
      .all()
      .map((inv: Record<string, unknown>) => ({
        ...inv,
        items: db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(Number(inv.id)),
      })),
    payments: db
      .prepare(
        `SELECT pay.*, i.invoice_number, r.full_name as resident_name
         FROM payments pay JOIN invoices i ON i.id = pay.invoice_id
         LEFT JOIN residents r ON r.id = pay.resident_id`
      )
      .all(),
    inspections: db
      .prepare(
        `SELECT ins.*, u.unit_number, r.full_name as resident_name, c.contract_number
         FROM inspections ins
         JOIN units u ON u.id = ins.unit_id
         JOIN residents r ON r.id = ins.resident_id
         JOIN contracts c ON c.id = ins.contract_id`
      )
      .all(),
    damages: db
      .prepare(
        `SELECT d.*, u.unit_number, r.full_name as resident_name
         FROM damage_reports d JOIN units u ON u.id = d.unit_id
         LEFT JOIN residents r ON r.id = d.resident_id`
      )
      .all(),
    tickets: db
      .prepare(
        `SELECT st.*, u.unit_number, r.full_name as resident_name
         FROM service_tickets st JOIN units u ON u.id = st.unit_id
         LEFT JOIN residents r ON r.id = st.resident_id`
      )
      .all(),
    meterReadings: db
      .prepare(
        `SELECT mr.*, u.unit_number, r.full_name as resident_name
         FROM meter_readings mr JOIN units u ON u.id = mr.unit_id
         LEFT JOIN residents r ON r.id = mr.resident_id`
      )
      .all(),
    inventory: db
      .prepare(
        `SELECT ii.*, u.unit_number FROM inventory_items ii JOIN units u ON u.id = ii.unit_id`
      )
      .all(),
    officeBookings: db
      .prepare(
        `SELECT ob.*, u.unit_number, u.sub_type FROM office_bookings ob JOIN units u ON u.id = ob.unit_id`
      )
      .all(),
  });
});

adminRouter.get('/reports', (req, res) => {
  const db = getDb();
  const propFilter = req.query.propertyId && req.query.propertyId !== 'all' ? Number(req.query.propertyId) : null;
  const pWhere = propFilter ? ' WHERE property_id = ?' : '';
  const pParams = propFilter ? [propFilter] : [];

  const units = db.prepare(`SELECT * FROM units ${pWhere} ORDER BY unit_number`).all(...pParams);
  const tenants = db
    .prepare(
      `SELECT r.id, r.full_name, r.phone, r.nationality, r.workplace, u.unit_number, c.contract_number, c.start_date, c.end_date, c.rent_amount, c.status as contract_status
       FROM contracts c JOIN residents r ON r.id = c.resident_id JOIN units u ON u.id = c.unit_id
       ${propFilter ? 'WHERE c.property_id = ?' : ''} ORDER BY c.id DESC`
    )
    .all(...pParams);

  const rentCollections = db
    .prepare(
      `SELECT pay.receipt_number, pay.payment_date, pay.amount, pay.method, r.full_name as resident_name, i.invoice_number
       FROM payments pay JOIN invoices i ON i.id = pay.invoice_id LEFT JOIN residents r ON r.id = pay.resident_id
       ${propFilter ? 'WHERE pay.property_id = ?' : ''} ORDER BY pay.id DESC`
    )
    .all(...pParams);

  const outstanding = db
    .prepare(
      `SELECT i.invoice_number, i.period_label, i.due_date, i.total_amount, i.amount_paid, i.balance_due, i.status, r.full_name as resident_name, u.unit_number
       FROM invoices i LEFT JOIN residents r ON r.id = i.resident_id LEFT JOIN units u ON u.id = i.unit_id
       WHERE i.balance_due > 0 AND i.status != 'Void' ${propFilter ? 'AND i.property_id = ?' : ''} ORDER BY i.balance_due DESC`
    )
    .all(...pParams);

  const deposits = db
    .prepare(
      `SELECT c.contract_number, r.full_name as resident_name, u.unit_number, c.security_deposit_amount, c.deposit_status,
              (SELECT COALESCE(SUM(CASE WHEN transaction_type = 'Collected' THEN amount ELSE -amount END), 0) FROM deposit_ledger dl WHERE dl.contract_id = c.id) as current_held
       FROM contracts c JOIN residents r ON r.id = c.resident_id JOIN units u ON u.id = c.unit_id
       ${propFilter ? 'WHERE c.property_id = ?' : ''}`
    )
    .all(...pParams);

  const utilities = db
    .prepare(
      `SELECT mr.*, u.unit_number FROM meter_readings mr JOIN units u ON u.id = mr.unit_id
       ${propFilter ? 'WHERE mr.property_id = ?' : ''} ORDER BY mr.id DESC`
    )
    .all(...pParams);

  const restaurantSales = db
    .prepare(
      `SELECT f.order_number, f.created_at, f.total_amount, f.payment_method, f.status, u.unit_number
       FROM food_orders f JOIN units u ON u.id = f.unit_id
       ${propFilter ? 'WHERE f.property_id = ?' : ''} ORDER BY f.id DESC`
    )
    .all(...pParams);

  const serviceRevenue = db
    .prepare(
      `SELECT ii.category, COUNT(*) as items_count, SUM(ii.amount) as total_amount
       FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
       WHERE i.status != 'Void' AND ii.is_liability = 0 ${propFilter ? 'AND i.property_id = ?' : ''}
       GROUP BY ii.category ORDER BY total_amount DESC`
    )
    .all(...pParams);

  const inventory = db
    .prepare(
      `SELECT ii.*, u.unit_number FROM inventory_items ii JOIN units u ON u.id = ii.unit_id
       ${propFilter ? 'WHERE ii.property_id = ?' : ''} ORDER BY u.unit_number`
    )
    .all(...pParams);

  const damages = db
    .prepare(
      `SELECT d.*, u.unit_number, r.full_name as resident_name FROM damage_reports d
       JOIN units u ON u.id = d.unit_id LEFT JOIN residents r ON r.id = d.resident_id
       ${propFilter ? 'WHERE d.property_id = ?' : ''} ORDER BY d.id DESC`
    )
    .all(...pParams);

  const maintenance = db
    .prepare(
      `SELECT st.*, u.unit_number FROM service_tickets st JOIN units u ON u.id = st.unit_id
       ${propFilter ? 'WHERE st.property_id = ?' : ''} ORDER BY st.id DESC`
    )
    .all(...pParams);

  res.json({
    occupancy: units,
    availability: (units as Array<Record<string, unknown>>).filter((u) => u.status === 'Available'),
    tenants,
    rentCollections,
    outstanding,
    deposits,
    utilities,
    restaurantSales,
    serviceRevenue,
    inventory,
    damages,
    maintenance,
  });
});

// 10. Notifications Sweep, Staff Management, Security, Audit Logs & Backup (Sections 15 & 16)
adminRouter.get('/notifications', (_req, res) => {
  const db = getDb();
  res.json(db.prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT 100').all());
});

adminRouter.post('/notifications/mark-read', (_req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE is_read = 0').run();
  res.json({ ok: true });
});

adminRouter.post('/notifications/run-reminders', requireStaff(['Super Admin', 'Property Manager', 'Accountant', 'Receptionist']), (req: AuthedRequest, res) => {
  const db = getDb();
  const today = new Date();
  let createdCount = 0;

  // Overdue & Upcoming Rent Reminders
  const unpaidInvoices = db
    .prepare(
      `SELECT i.*, r.full_name, r.phone FROM invoices i
       JOIN residents r ON r.id = i.resident_id
       WHERE i.balance_due > 0 AND i.status != 'Void'`
    )
    .all() as Array<{
    property_id: number;
    invoice_number: string;
    due_date: string;
    balance_due: number;
    full_name: string;
    phone: string;
  }>;

  for (const inv of unpaidInvoices) {
    const diffDays = Math.ceil((new Date(inv.due_date).getTime() - today.getTime()) / 86400000);
    if (diffDays < 0) {
      createNotification({
        propertyId: inv.property_id,
        recipientType: 'Resident',
        recipientName: inv.full_name,
        recipientContact: inv.phone,
        channel: 'WhatsApp',
        triggerType: 'Overdue Payment',
        message: `Overdue notice: Invoice ${inv.invoice_number} has an unpaid balance of $${inv.balance_due.toFixed(2)}.`,
      });
      createdCount++;
    } else if ([7, 3, 1, 0].includes(diffDays)) {
      createNotification({
        propertyId: inv.property_id,
        recipientType: 'Resident',
        recipientName: inv.full_name,
        recipientContact: inv.phone,
        channel: 'SMS',
        triggerType: 'Rent Reminder',
        message: `Reminder: Invoice ${inv.invoice_number} ($${inv.balance_due.toFixed(2)}) is due in ${diffDays} day(s).`,
      });
      createdCount++;
    }
  }

  // Contract Expiry Reminders (30, 15, 7 days)
  const activeContracts = db
    .prepare(
      `SELECT c.*, r.full_name, r.phone, u.unit_number FROM contracts c
       JOIN residents r ON r.id = c.resident_id JOIN units u ON u.id = c.unit_id
       WHERE c.status = 'Active'`
    )
    .all() as Array<{
    property_id: number;
    contract_number: string;
    end_date: string;
    full_name: string;
    phone: string;
    unit_number: string;
  }>;

  for (const cnt of activeContracts) {
    const daysLeft = Math.ceil((new Date(cnt.end_date).getTime() - today.getTime()) / 86400000);
    if (daysLeft <= 30 && daysLeft >= 0) {
      createNotification({
        propertyId: cnt.property_id,
        recipientType: 'Resident',
        recipientName: cnt.full_name,
        recipientContact: cnt.phone,
        channel: 'Email',
        triggerType: 'Contract Expiry',
        message: `Contract ${cnt.contract_number} for ${cnt.unit_number} expires in ${daysLeft} days (${cnt.end_date}).`,
      });
      createdCount++;
    }
  }

  logAudit({
    actorName: req.auth!.full_name,
    actorRole: req.auth!.role,
    action: 'REMINDERS_TRIGGERED',
    entityType: 'Notifications',
    details: `Dispatched ${createdCount} automated rent/overdue/contract reminders.`,
  });

  res.json({ createdCount });
});

adminRouter.get('/roles', (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM staff_roles ORDER BY priority ASC, id ASC').all() as Array<{
    id: number;
    name: string;
    priority: number;
    allowed_tabs_json: string;
    description: string;
    created_at: string;
  }>;
  res.json(
    rows.map((r) => ({
      ...r,
      allowed_tabs: (() => {
        try {
          return JSON.parse(r.allowed_tabs_json || '[]');
        } catch {
          return [];
        }
      })(),
    }))
  );
});

adminRouter.post('/roles', requireStaff(['Super Admin', 'Property Manager']), (req: AuthedRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  if (!b.name || !Array.isArray(b.allowed_tabs)) {
    res.status(400).json({ error: 'Role name and allowed_tabs array are required' });
    return;
  }
  const allowedJson = JSON.stringify(b.allowed_tabs);
  const priority = Number(b.priority || 10);
  const existing = db.prepare('SELECT id FROM staff_roles WHERE name = ?').get(String(b.name).trim()) as { id: number } | undefined;
  if (existing) {
    db.prepare('UPDATE staff_roles SET priority = ?, allowed_tabs_json = ?, description = ? WHERE id = ?').run(
      priority,
      allowedJson,
      String(b.description || ''),
      existing.id
    );
    res.json({ id: existing.id, updated: true });
    return;
  }
  const result = db
    .prepare('INSERT INTO staff_roles (name, priority, allowed_tabs_json, description) VALUES (?, ?, ?, ?)')
    .run(String(b.name).trim(), priority, allowedJson, String(b.description || ''));
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

adminRouter.delete('/roles/:id', requireStaff(['Super Admin', 'Property Manager']), (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM staff_roles WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

adminRouter.get('/staff', (_req, res) => {
  const db = getDb();
  const staff = db
    .prepare('SELECT id, username, full_name, role, email, phone, two_factor_enabled, allowed_tabs_json, active, created_at FROM staff_users ORDER BY id ASC')
    .all() as Array<Record<string, unknown>>;
  res.json(
    staff.map((s) => ({
      ...s,
      allowed_tabs: (() => {
        try {
          return JSON.parse(String(s.allowed_tabs_json || '[]'));
        } catch {
          return [];
        }
      })(),
    }))
  );
});

adminRouter.post('/staff', requireStaff(['Super Admin', 'Property Manager']), (req: AuthedRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  if (!b.username || !b.full_name || !b.role || !b.password) {
    res.status(400).json({ error: 'Username, full name, role, and password are required' });
    return;
  }
  const cleanUsername = String(b.username).trim();
  const existing = db.prepare('SELECT id FROM staff_users WHERE LOWER(username) = LOWER(?)').get(cleanUsername) as { id: number } | undefined;
  if (existing) {
    res.status(409).json({ error: `Username "${cleanUsername}" already exists. Please choose another username.` });
    return;
  }
  const allowedTabsJson = JSON.stringify(Array.isArray(b.allowed_tabs) ? b.allowed_tabs : []);
  const result = db
    .prepare(
      `INSERT INTO staff_users (username, full_name, role, email, phone, password_hash, two_factor_enabled, allowed_tabs_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      cleanUsername,
      String(b.full_name).trim(),
      String(b.role).trim(),
      String(b.email || ''),
      String(b.phone || ''),
      hashPassword(String(b.password)),
      b.two_factor_enabled ? 1 : 0,
      allowedTabsJson
    );

  logAudit({
    actorName: req.auth!.full_name,
    actorRole: req.auth!.role,
    action: 'STAFF_CREATED',
    entityType: 'StaffUser',
    entityId: b.username,
    details: `Added ${b.full_name} with role ${b.role}.`,
  });
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

adminRouter.patch('/staff/:id', requireStaff(['Super Admin', 'Property Manager']), (req: AuthedRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  db.prepare(
    `UPDATE staff_users
     SET role = COALESCE(?, role),
         full_name = COALESCE(?, full_name),
         email = COALESCE(?, email),
         phone = COALESCE(?, phone),
         two_factor_enabled = COALESCE(?, two_factor_enabled),
         allowed_tabs_json = COALESCE(?, allowed_tabs_json),
         active = COALESCE(?, active)
     WHERE id = ?`
  ).run(
    b.role ?? null,
    b.full_name ?? null,
    b.email ?? null,
    b.phone ?? null,
    b.two_factor_enabled === undefined ? null : b.two_factor_enabled ? 1 : 0,
    Array.isArray(b.allowed_tabs) ? JSON.stringify(b.allowed_tabs) : null,
    b.active === undefined ? null : b.active ? 1 : 0,
    Number(req.params.id)
  );
  if (b.password && String(b.password).trim().length >= 4) {
    db.prepare('UPDATE staff_users SET password_hash = ? WHERE id = ?').run(
      hashPassword(String(b.password)),
      Number(req.params.id)
    );
  }
  res.json({ ok: true });
});

adminRouter.delete('/staff/:id', requireStaff(['Super Admin', 'Property Manager']), (req: AuthedRequest, res) => {
  const db = getDb();
  const staffId = Number(req.params.id);
  if (staffId === req.auth!.user_id) {
    res.status(400).json({ error: 'Cannot delete your own active account' });
    return;
  }
  db.prepare('DELETE FROM staff_users WHERE id = ?').run(staffId);
  res.json({ ok: true });
});

adminRouter.get('/audit-logs', (_req, res) => {
  const db = getDb();
  res.json(db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 150').all());
});

adminRouter.get('/backup', requireStaff(['Super Admin', 'Property Manager', 'Accountant']), (req: AuthedRequest, res) => {
  const db = getDb();
  const tables = [
    'properties',
    'units',
    'residents',
    'guarantors',
    'applications',
    'contracts',
    'office_bookings',
    'inspections',
    'utility_rates',
    'meter_readings',
    'inventory_items',
    'damage_reports',
    'invoices',
    'invoice_items',
    'payments',
    'credit_debit_notes',
    'expenses',
    'deposit_ledger',
    'menu_items',
    'food_orders',
    'airport_transfers',
    'service_tickets',
    'tour_packages',
    'tour_bookings',
    'notifications',
    'audit_logs',
  ];

  const snapshot: Record<string, unknown> = {
    exportedAt: new Date().toISOString(),
    exportedBy: req.auth!.full_name,
  };

  for (const t of tables) {
    snapshot[t] = db.prepare(`SELECT * FROM ${t}`).all();
  }

  logAudit({
    actorName: req.auth!.full_name,
    actorRole: req.auth!.role,
    action: 'DATABASE_BACKUP_EXPORTED',
    entityType: 'System',
    details: 'Exported full JSON backup snapshot.',
  });

  res.setHeader('Content-Disposition', 'attachment; filename="jowhara-apartments-backup.json"');
  res.json(snapshot);
});

adminRouter.post('/residents/:id/toggle-charge', requireStaff(['Super Admin', 'Property Manager', 'Accountant']), (req, res) => {
  const db = getDb();
  const allowed = req.body?.allowed ? 1 : 0;
  db.prepare('UPDATE residents SET charge_to_apartment_allowed = ? WHERE id = ?').run(allowed, Number(req.params.id));
  res.json({ ok: true });
});

// Batch Monthly Rent Invoice Generator (Idempotent per period)
adminRouter.post('/finance/generate-monthly-rent', requireStaff(['Super Admin', 'Property Manager', 'Accountant']), (req: AuthedRequest, res) => {
  const db = getDb();
  const periodLabel = String(
    req.body?.period_label || new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' })
  );

  const activeContracts = db
    .prepare(
      `SELECT c.*, u.unit_number, r.full_name, r.phone
       FROM contracts c
       JOIN units u ON u.id = c.unit_id
       JOIN residents r ON r.id = c.resident_id
       WHERE c.status = 'Active'`
    )
    .all() as Array<Record<string, any>>;

  let generated = 0;
  for (const c of activeContracts) {
    const exists = db
      .prepare(
        `SELECT COUNT(*) as cnt FROM invoices i
         JOIN invoice_items ii ON ii.invoice_id = i.id
         WHERE i.contract_id = ? AND i.period_label = ? AND ii.category = 'Apartment Rent' AND i.status != 'Void'`
      )
      .get(c.id, periodLabel) as { cnt: number };

    if (exists.cnt === 0) {
      const invId = getOrCreateCurrentInvoice({
        propertyId: Number(c.property_id),
        residentId: Number(c.resident_id),
        unitId: Number(c.unit_id),
        contractId: Number(c.id),
        periodLabel,
      });
      addInvoiceCharge({
        invoiceId: invId,
        category: 'Apartment Rent',
        description: `Monthly Rent - Apartment ${c.unit_number} (${periodLabel})`,
        unitPrice: Number(c.rent_amount),
      });
      createNotification({
        propertyId: Number(c.property_id),
        recipientType: 'Resident',
        recipientName: String(c.full_name),
        recipientContact: String(c.phone),
        channel: 'WhatsApp',
        triggerType: 'Rent Reminder',
        message: `Monthly rent invoice for ${c.unit_number} (${periodLabel}) issued: $${Number(c.rent_amount).toFixed(2)}.`,
      });
      generated++;
    }
  }

  logAudit({
    actorName: req.auth!.full_name,
    actorRole: req.auth!.role,
    action: 'MONTHLY_RENT_BATCH_GENERATED',
    entityType: 'Invoice',
    entityId: periodLabel,
    details: `Generated monthly rent invoices for ${generated} active lease(s).`,
  });

  res.json({ generated, period_label: periodLabel });
});

// Chronological Customer Statement
adminRouter.get('/finance/customer-statement/:residentId', (req, res) => {
  const db = getDb();
  const residentId = Number(req.params.residentId);
  const resident = db
    .prepare('SELECT id, full_name, phone, email, id_number_masked FROM residents WHERE id = ?')
    .get(residentId);

  if (!resident) {
    res.status(404).json({ error: 'Resident not found' });
    return;
  }

  const invoices = db
    .prepare("SELECT * FROM invoices WHERE resident_id = ? AND status != 'Void' ORDER BY issue_date ASC, id ASC")
    .all(residentId) as Array<Record<string, any>>;

  const payments = db
    .prepare('SELECT * FROM payments WHERE resident_id = ? ORDER BY payment_date ASC, id ASC')
    .all(residentId) as Array<Record<string, any>>;

  const notes = db
    .prepare('SELECT * FROM credit_debit_notes WHERE resident_id = ? ORDER BY created_at ASC, id ASC')
    .all(residentId) as Array<Record<string, any>>;

  const entries: Array<{ date: string; ref: string; type: string; description: string; debit: number; credit: number }> = [];

  for (const inv of invoices) {
    entries.push({
      date: inv.issue_date,
      ref: inv.invoice_number,
      type: 'Invoice',
      description: `${inv.period_label} — ${inv.invoice_type}`,
      debit: round2(inv.subtotal),
      credit: 0,
    });
  }
  for (const n of notes) {
    entries.push({
      date: String(n.created_at).slice(0, 10),
      ref: n.note_number,
      type: n.note_type,
      description: n.reason,
      debit: n.note_type === 'Debit Note' ? round2(n.amount) : 0,
      credit: n.note_type === 'Credit Note' ? round2(n.amount) : 0,
    });
  }
  for (const pay of payments) {
    entries.push({
      date: pay.payment_date,
      ref: pay.receipt_number,
      type: `Payment (${pay.method})`,
      description: pay.notes || 'Payment received',
      debit: 0,
      credit: round2(pay.amount),
    });
  }

  entries.sort((a, b) => a.date.localeCompare(b.date));
  let running = 0;
  const statement = entries.map((e) => {
    running = round2(running + e.debit - e.credit);
    return { ...e, balance: running };
  });

  res.json({ resident, statement, closingBalance: running });
});

// Toggle menu availability / price
adminRouter.patch('/restaurant/menu/:id', requireStaff(['Super Admin', 'Restaurant Manager']), (req, res) => {
  const db = getDb();
  const b = req.body || {};
  db.prepare(
    `UPDATE menu_items
     SET available = COALESCE(?, available),
         price = COALESCE(?, price)
     WHERE id = ?`
  ).run(
    b.available === undefined ? null : b.available ? 1 : 0,
    b.price !== undefined ? round2(Number(b.price)) : null,
    Number(req.params.id)
  );
  res.json({ ok: true });
});

// Phase 3 Smart Devices (Smart Locks & Smart Meters)
adminRouter.get('/smart-devices', (_req, res) => {
  const db = getDb();
  const devices = db
    .prepare(
      `SELECT sd.*, u.unit_number, u.status as unit_status, p.name as property_name
       FROM smart_devices sd
       JOIN units u ON u.id = sd.unit_id
       JOIN properties p ON p.id = sd.property_id
       ORDER BY u.unit_number ASC, sd.device_type ASC`
    )
    .all();
  res.json(devices);
});

adminRouter.post('/smart-devices/:id/generate-pin', requireStaff(['Super Admin', 'Property Manager', 'Receptionist', 'Security']), (req: AuthedRequest, res) => {
  const db = getDb();
  const deviceId = Number(req.params.id);
  const newPin = String(Math.floor(100000 + Math.random() * 900000));
  db.prepare("UPDATE smart_devices SET active_pin = ?, last_sync_at = datetime('now') WHERE id = ? AND device_type = 'Smart Lock'").run(
    newPin,
    deviceId
  );
  logAudit({
    actorName: req.auth!.full_name,
    actorRole: req.auth!.role,
    action: 'SMART_LOCK_PIN_ROTATED',
    entityType: 'SmartDevice',
    entityId: deviceId,
    details: 'Generated fresh 6-digit door access PIN.',
  });
  res.json({ active_pin: newPin });
});

adminRouter.post('/smart-devices/:id/sync-meter', requireStaff(['Super Admin', 'Property Manager', 'Maintenance Staff']), (req: AuthedRequest, res) => {
  const db = getDb();
  const deviceId = Number(req.params.id);
  const dev = db.prepare('SELECT * FROM smart_devices WHERE id = ?').get(deviceId) as Record<string, any> | undefined;
  if (!dev || dev.device_type === 'Smart Lock') {
    res.status(400).json({ error: 'Smart meter device not found' });
    return;
  }
  const delta = dev.device_type === 'Smart Electric Meter' ? 35 : 4;
  const nextReading = round2(Number(dev.last_reading) + delta);
  db.prepare("UPDATE smart_devices SET last_reading = ?, last_sync_at = datetime('now') WHERE id = ?").run(
    nextReading,
    deviceId
  );
  res.json({ last_reading: nextReading, delta });
});

// Live 15-Sheet Automated Excel Workbook (.xlsx) Export
adminRouter.get('/export-excel', requireStaff(['Super Admin', 'Property Manager', 'Accountant']), async (req: AuthedRequest, res) => {
  const buffer = await buildAutomatedExcelWorkbook();
  logAudit({
    actorName: req.auth!.full_name,
    actorRole: req.auth!.role,
    action: 'EXCEL_15SHEET_EXPORTED',
    entityType: 'System',
    details: 'Exported live 15-worksheet Automated Excel Management System (.xlsx).',
  });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="Jowhara-Apartments-15-Sheet-Management-System.xlsx"');
  res.send(buffer);
});

// Live Editable Word (.docx) Export for any of the 15 Official Forms
adminRouter.get('/export-form-docx/:formIndex', async (req, res) => {
  const formIndex = Number(req.params.formIndex);
  const contractId = req.query.contractId ? Number(req.query.contractId) : undefined;
  const { filename, buffer } = await buildOfficialFormDocx(formIndex, contractId);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buffer);
});

// Security Gate Visitor Logs (Section 16 & Summary Section 9)
adminRouter.get('/visitors', (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT v.*, u.unit_number, p.name as property_name
       FROM visitor_logs v
       JOIN units u ON u.id = v.unit_id
       JOIN properties p ON p.id = v.property_id
       ORDER BY v.id DESC LIMIT 100`
    )
    .all();
  res.json(rows);
});

adminRouter.post('/visitors', requireStaff(['Super Admin', 'Property Manager', 'Receptionist', 'Security']), (req: AuthedRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const unit = db.prepare('SELECT id, property_id, unit_number FROM units WHERE id = ?').get(Number(b.unit_id)) as
    | { id: number; property_id: number; unit_number: string }
    | undefined;
  if (!unit || !b.visitor_name || !b.visitor_phone) {
    res.status(400).json({ error: 'Unit, visitor name, and phone are required' });
    return;
  }
  const result = db
    .prepare(
      `INSERT INTO visitor_logs (property_id, unit_id, visitor_name, visitor_phone, id_number, badge_number, purpose, cleared_by, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Checked In')`
    )
    .run(
      unit.property_id,
      unit.id,
      String(b.visitor_name),
      String(b.visitor_phone),
      String(b.id_number || ''),
      String(b.badge_number || `VIS-${Math.floor(100 + Math.random() * 900)}`),
      String(b.purpose || 'Resident Visit'),
      req.auth!.full_name
    );
  logAudit({
    actorName: req.auth!.full_name,
    actorRole: req.auth!.role,
    action: 'VISITOR_CHECKED_IN',
    entityType: 'Unit',
    entityId: unit.unit_number,
    details: `Cleared visitor ${b.visitor_name} for ${unit.unit_number}.`,
  });
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

adminRouter.patch('/visitors/:id/checkout', requireStaff(['Super Admin', 'Property Manager', 'Receptionist', 'Security']), (req, res) => {
  const db = getDb();
  db.prepare("UPDATE visitor_logs SET time_out = datetime('now'), status = 'Checked Out' WHERE id = ?").run(
    Number(req.params.id)
  );
  res.json({ ok: true });
});
