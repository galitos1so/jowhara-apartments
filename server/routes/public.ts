import { Router } from 'express';
import { getDb } from '../db.js';
import {
  createSession,
  encryptSensitive,
  getSessionFromToken,
  extractBearerToken,
  maskIdNumber,
  verifyPassword,
} from '../auth.js';
import {
  generateCode,
  hasOfficeBookingConflict,
  round2,
} from '../utils/billing.js';
import { createNotification, logAudit } from '../utils/audit.js';

export const publicRouter = Router();

publicRouter.get('/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

publicRouter.get('/properties', (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM properties ORDER BY id ASC').all();
  res.json(rows);
});

publicRouter.get('/units', (req, res) => {
  const db = getDb();
  const { propertyId, category, status, bedrooms, minOccupants, checkIn } = req.query;

  let sql = `
    SELECT u.*, p.name as property_name, p.name_so as property_name_so, p.city as property_city
    FROM units u
    JOIN properties p ON p.id = u.property_id
    WHERE 1=1
  `;
  const params: Array<string | number> = [];

  if (propertyId && propertyId !== 'all') {
    sql += ' AND u.property_id = ?';
    params.push(Number(propertyId));
  }
  if (category && category !== 'all') {
    sql += ' AND u.category = ?';
    params.push(String(category));
  }
  if (status && status !== 'all') {
    sql += ' AND u.status = ?';
    params.push(String(status));
  }
  if (bedrooms && Number(bedrooms) > 0) {
    sql += ' AND u.bedrooms >= ?';
    params.push(Number(bedrooms));
  }
  if (minOccupants && Number(minOccupants) > 0) {
    sql += ' AND u.max_occupants >= ?';
    params.push(Number(minOccupants));
  }
  if (checkIn && String(checkIn).trim() !== '') {
    sql += " AND (u.status = 'Available' OR u.next_available_date <= ?)";
    params.push(String(checkIn).trim());
  }

  sql += ' ORDER BY u.property_id ASC, u.unit_number ASC';

  const units = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;

  const enriched = units.map((u) => {
    const inv = db
      .prepare('SELECT id, item_name, category, quantity, condition FROM inventory_items WHERE unit_id = ?')
      .all(Number(u.id));
    const bookings =
      u.category === 'office'
        ? db
            .prepare(
              `SELECT id, booking_code, start_datetime, end_datetime, rate_type, status
               FROM office_bookings WHERE unit_id = ? AND status != 'Cancelled'
               ORDER BY start_datetime ASC`
            )
            .all(Number(u.id))
        : [];
    return {
      ...u,
      amenities: JSON.parse(String(u.amenities_json || '[]')),
      photos: JSON.parse(String(u.photos_json || '[]')),
      inventory: inv,
      office_bookings: bookings,
    };
  });

  res.json(enriched);
});

publicRouter.get('/units/:id', (req, res) => {
  const db = getDb();
  const unit = db
    .prepare(
      `SELECT u.*, p.name as property_name, p.name_so as property_name_so, p.address as property_address
       FROM units u JOIN properties p ON p.id = u.property_id WHERE u.id = ?`
    )
    .get(Number(req.params.id)) as Record<string, unknown> | undefined;

  if (!unit) {
    res.status(404).json({ error: 'Unit not found' });
    return;
  }

  const inventory = db
    .prepare('SELECT id, item_name, category, quantity, condition, location_detail FROM inventory_items WHERE unit_id = ?')
    .all(Number(unit.id));

  const bookings =
    unit.category === 'office'
      ? db
          .prepare(
            `SELECT id, booking_code, start_datetime, end_datetime, rate_type, status
             FROM office_bookings WHERE unit_id = ? AND status != 'Cancelled'
             ORDER BY start_datetime ASC`
          )
          .all(Number(unit.id))
      : [];

  res.json({
    ...unit,
    amenities: JSON.parse(String(unit.amenities_json || '[]')),
    photos: JSON.parse(String(unit.photos_json || '[]')),
    inventory,
    office_bookings: bookings,
  });
});

publicRouter.post('/applications', (req, res) => {
  const db = getDb();
  const body = req.body || {};

  const requiredTenantFields: Array<[string, string]> = [
    ['full_name', 'Full Name'],
    ['photo_url', 'Tenant Photo'],
    ['phone', 'Telephone / WhatsApp'],
    ['nationality', 'Nationality'],
    ['id_number', 'Passport or National ID'],
    ['id_document_url', 'ID Document Upload'],
    ['current_address', 'Current Address'],
    ['workplace', 'Occupation / Workplace'],
    ['emergency_contact', 'Emergency Contact'],
    ['unit_id', 'Selected Unit'],
    ['move_in_date', 'Move-in Date'],
    ['lease_duration_months', 'Lease Duration'],
    ['occupants_count', 'Number of Occupants'],
  ];

  for (const [key, label] of requiredTenantFields) {
    if (
      body[key] === undefined ||
      body[key] === null ||
      String(body[key]).trim() === ''
    ) {
      res.status(400).json({ error: `Tenant field '${label}' is required` });
      return;
    }
  }

  const requiredGuarantorFields: Array<[string, string]> = [
    ['guarantor_name', 'Guarantor Full Name'],
    ['guarantor_phone', 'Guarantor Telephone'],
    ['guarantor_id_number', 'Guarantor ID Number'],
    ['guarantor_id_doc_url', 'Guarantor ID Document'],
    ['guarantor_address', 'Guarantor Address'],
    ['guarantor_relationship', 'Relationship to Applicant'],
  ];

  for (const [key, label] of requiredGuarantorFields) {
    if (!body[key] || String(body[key]).trim() === '') {
      res.status(400).json({ error: `Guarantor field '${label}' is required` });
      return;
    }
  }

  if (!body.guarantor_consent) {
    res.status(400).json({ error: 'Guarantor consent confirmation is required' });
    return;
  }

  const occupantsCount = Number(body.occupants_count);
  const coOccupants = Array.isArray(body.co_occupants) ? body.co_occupants : [];
  if (occupantsCount > 1 && coOccupants.length === 0) {
    res.status(400).json({ error: 'Co-occupants details are required when occupants count > 1' });
    return;
  }

  const unit = db
    .prepare('SELECT id, property_id, unit_number, max_occupants, status FROM units WHERE id = ?')
    .get(Number(body.unit_id)) as
    | { id: number; property_id: number; unit_number: string; max_occupants: number; status: string }
    | undefined;

  if (!unit) {
    res.status(404).json({ error: 'Selected unit not found' });
    return;
  }

  if (occupantsCount > unit.max_occupants) {
    res.status(400).json({
      error: `Unit ${unit.unit_number} supports a maximum of ${unit.max_occupants} occupants`,
    });
    return;
  }

  const refCode = generateCode('APP');
  const idEncrypted = encryptSensitive(String(body.id_number));
  const idMasked = maskIdNumber(String(body.id_number));
  const guarEncrypted = encryptSensitive(String(body.guarantor_id_number));
  const guarMasked = maskIdNumber(String(body.guarantor_id_number));

  const pickupRequested = body.airport_pickup_requested ? 1 : 0;
  const pickupJson = JSON.stringify(body.airport_pickup || {});

  const result = db
    .prepare(
      `INSERT INTO applications (
        ref_code, property_id, unit_id, full_name, photo_url, phone, email, nationality,
        id_type, id_number_encrypted, id_number_masked, id_document_url,
        current_address, workplace, emergency_contact, move_in_date,
        lease_duration_months, occupants_count, co_occupants_json,
        guarantor_name, guarantor_phone, guarantor_id_encrypted, guarantor_id_masked,
        guarantor_id_doc_url, guarantor_address, guarantor_relationship, guarantor_consent,
        airport_pickup_requested, airport_pickup_json, workflow_step, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 4, 'Pending Review')`
    )
    .run(
      refCode,
      unit.property_id,
      unit.id,
      String(body.full_name).trim(),
      String(body.photo_url).trim(),
      String(body.phone).trim(),
      String(body.email || '').trim(),
      String(body.nationality).trim(),
      String(body.id_type || 'Passport').trim(),
      idEncrypted,
      idMasked,
      String(body.id_document_url).trim(),
      String(body.current_address).trim(),
      String(body.workplace).trim(),
      String(body.emergency_contact).trim(),
      String(body.move_in_date).trim(),
      Number(body.lease_duration_months),
      occupantsCount,
      JSON.stringify(coOccupants),
      String(body.guarantor_name).trim(),
      String(body.guarantor_phone).trim(),
      guarEncrypted,
      guarMasked,
      String(body.guarantor_id_doc_url).trim(),
      String(body.guarantor_address).trim(),
      String(body.guarantor_relationship).trim(),
      pickupRequested,
      pickupJson
    );

  createNotification({
    propertyId: unit.property_id,
    recipientType: 'Applicant',
    recipientName: String(body.full_name).trim(),
    recipientContact: String(body.phone).trim(),
    channel: 'WhatsApp',
    triggerType: 'Application Received',
    message: `Your rental application ${refCode} for ${unit.unit_number} was received and is under management review.`,
  });

  createNotification({
    propertyId: unit.property_id,
    recipientType: 'Staff',
    recipientName: 'Cashier & Front Desk',
    recipientContact: 'Admin Portal',
    channel: 'Portal',
    triggerType: 'New Apartment Booking',
    message: `New apartment booking ${refCode} by ${String(body.full_name).trim()} (${String(body.phone).trim()}) for Unit ${unit.unit_number}.`,
  });

  logAudit({
    actorName: String(body.full_name).trim(),
    actorRole: 'Public Applicant',
    action: 'APPLICATION_SUBMITTED',
    entityType: 'Application',
    entityId: refCode,
    details: `Submitted online application for unit ${unit.unit_number} (${body.lease_duration_months} months).`,
  });

  res.status(201).json({
    id: Number(result.lastInsertRowid),
    ref_code: refCode,
    status: 'Pending Review',
    workflow_step: 4,
    unit_number: unit.unit_number,
  });
});

publicRouter.get('/applications/track/:refCode', (req, res) => {
  const db = getDb();
  const app = db
    .prepare(
      `SELECT a.ref_code, a.full_name, a.move_in_date, a.lease_duration_months, a.workflow_step,
              a.status, a.rejection_reason, a.created_at, a.updated_at,
              u.unit_number, u.sub_type, p.name as property_name
       FROM applications a
       JOIN units u ON u.id = a.unit_id
       JOIN properties p ON p.id = a.property_id
       WHERE UPPER(a.ref_code) = UPPER(?)`
    )
    .get(req.params.refCode.trim());

  if (!app) {
    res.status(404).json({ error: 'Application reference not found' });
    return;
  }

  res.json(app);
});

publicRouter.post('/office-bookings', (req, res) => {
  const db = getDb();
  const body = req.body || {};
  const unitId = Number(body.unit_id);

  if (!unitId || !body.customer_name || !body.customer_phone || !body.start_datetime || !body.end_datetime || !body.rate_type) {
    res.status(400).json({ error: 'Missing required office booking details' });
    return;
  }

  const unit = db
    .prepare('SELECT * FROM units WHERE id = ? AND category = ?')
    .get(unitId, 'office') as
    | {
        id: number;
        property_id: number;
        unit_number: string;
        hourly_rate: number;
        daily_rate: number;
        weekly_rate: number;
        monthly_rate: number;
      }
    | undefined;

  if (!unit) {
    res.status(404).json({ error: 'Serviced office unit not found' });
    return;
  }

  let conflict = false;
  try {
    conflict = hasOfficeBookingConflict(unitId, String(body.start_datetime), String(body.end_datetime));
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
    return;
  }

  if (conflict) {
    res.status(409).json({
      error: `Office ${unit.unit_number} is already booked for the selected time window. Overlapping reservations are prevented.`,
    });
    return;
  }

  const startMs = new Date(String(body.start_datetime)).getTime();
  const endMs = new Date(String(body.end_datetime)).getTime();
  const hours = Math.max(1, Math.ceil((endMs - startMs) / 3600000));
  const days = Math.max(1, Math.ceil((endMs - startMs) / 86400000));

  let baseAmount = 0;
  const rateType = String(body.rate_type);
  if (rateType === 'hourly') baseAmount = round2(hours * unit.hourly_rate);
  else if (rateType === 'daily') baseAmount = round2(days * unit.daily_rate);
  else if (rateType === 'weekly') baseAmount = round2(Math.max(1, Math.ceil(days / 7)) * unit.weekly_rate);
  else if (rateType === 'monthly') baseAmount = round2(Math.max(1, Math.ceil(days / 30)) * unit.monthly_rate);
  else {
    res.status(400).json({ error: 'Invalid rate_type' });
    return;
  }

  const extras = body.extra_services || {};
  let extrasAmount = 0;
  if (extras.internet) extrasAmount += 5;
  if (extras.printing) extrasAmount += 5;
  if (extras.refreshments) extrasAmount += 10;
  extrasAmount = round2(extrasAmount);

  const totalAmount = round2(baseAmount + extrasAmount);
  const bookingCode = generateCode('OBK');
  const paymentStatus = body.pay_now ? 'Paid' : 'Unpaid';

  const result = db
    .prepare(
      `INSERT INTO office_bookings (
        booking_code, property_id, unit_id, customer_name, customer_phone, customer_email,
        company_name, customer_id_number, customer_id_doc_url, rate_type, start_datetime, end_datetime, extra_services_json,
        base_amount, extras_amount, total_amount, payment_status, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Confirmed')`
    )
    .run(
      bookingCode,
      unit.property_id,
      unit.id,
      String(body.customer_name).trim(),
      String(body.customer_phone).trim(),
      String(body.customer_email || '').trim(),
      String(body.company_name || '').trim(),
      String(body.customer_id_number || '').trim(),
      String(body.customer_id_doc_url || '').trim(),
      rateType,
      String(body.start_datetime),
      String(body.end_datetime),
      JSON.stringify(extras),
      baseAmount,
      extrasAmount,
      totalAmount,
      paymentStatus
    );

  createNotification({
    propertyId: unit.property_id,
    recipientType: 'Staff',
    recipientName: 'Cashier & Front Desk',
    recipientContact: 'Admin Portal',
    channel: 'Portal',
    triggerType: 'New Office Booking',
    message: `New office booking ${bookingCode} by ${String(body.customer_name).trim()} (${String(body.customer_phone).trim()}) for ${unit.unit_number} — $${totalAmount.toFixed(2)} (${paymentStatus}).`,
  });

  // Create invoice for office booking so Finance & Profit/Loss reflect Office Rent accurately
  const invNum = generateCode('INV');
  const today = new Date().toISOString().slice(0, 10);
  const invRes = db
    .prepare(
      `INSERT INTO invoices (
        invoice_number, property_id, resident_id, unit_id, contract_id,
        period_label, issue_date, due_date, subtotal, total_amount, amount_paid, balance_due,
        invoice_type, status
      ) VALUES (?, ?, NULL, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 'Office Booking', ?)`
    )
    .run(
      invNum,
      unit.property_id,
      unit.id,
      `Office ${bookingCode}`,
      today,
      today,
      totalAmount,
      totalAmount,
      paymentStatus === 'Paid' ? totalAmount : 0,
      paymentStatus === 'Paid' ? 0 : totalAmount,
      paymentStatus === 'Paid' ? 'Paid' : 'Unpaid'
    );

  const invoiceId = Number(invRes.lastInsertRowid);
  db.prepare(
    `INSERT INTO invoice_items (invoice_id, category, description, quantity, unit_price, amount, is_liability)
     VALUES (?, 'Office Rent', ?, 1, ?, ?, 0)`
  ).run(invoiceId, `Serviced Office ${unit.unit_number} (${rateType}) - ${bookingCode}`, baseAmount, baseAmount);

  if (extrasAmount > 0) {
    db.prepare(
      `INSERT INTO invoice_items (invoice_id, category, description, quantity, unit_price, amount, is_liability)
       VALUES (?, 'Other', 'Office Extras (Internet / Printing / Refreshments)', 1, ?, ?, 0)`
    ).run(invoiceId, extrasAmount, extrasAmount);
  }

  if (paymentStatus === 'Paid') {
    db.prepare(
      `INSERT INTO payments (receipt_number, property_id, invoice_id, resident_id, amount, method, reference_code, payment_date, recorded_by, notes)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 'Online Checkout', ?)`
    ).run(
      generateCode('RCP'),
      unit.property_id,
      invoiceId,
      totalAmount,
      String(body.payment_method || 'EVC Plus'),
      bookingCode,
      today,
      `Online office booking ${bookingCode}`
    );
  }

  logAudit({
    actorName: String(body.customer_name).trim(),
    actorRole: 'Public Customer',
    action: 'OFFICE_BOOKING_CREATED',
    entityType: 'OfficeBooking',
    entityId: bookingCode,
    details: `Booked ${unit.unit_number} (${rateType}) from ${body.start_datetime} to ${body.end_datetime} ($${totalAmount}).`,
  });

  res.status(201).json({
    id: Number(result.lastInsertRowid),
    booking_code: bookingCode,
    invoice_number: invNum,
    base_amount: baseAmount,
    extras_amount: extrasAmount,
    total_amount: totalAmount,
    payment_status: paymentStatus,
    status: 'Confirmed',
  });
});

publicRouter.get('/tours', (_req, res) => {
  const db = getDb();
  res.json(db.prepare('SELECT * FROM tour_packages ORDER BY id ASC').all());
});

publicRouter.get('/menu', (req, res) => {
  const db = getDb();
  const propertyId = Number(req.query.propertyId || 1);
  const settings = db
    .prepare('SELECT * FROM restaurant_settings WHERE property_id = ?')
    .get(propertyId);
  const items = db
    .prepare('SELECT * FROM menu_items WHERE property_id = ? ORDER BY category ASC, id ASC')
    .all(propertyId);
  res.json({ settings, items });
});

// Authentication endpoints (Staff & Residents with 2FA support)
publicRouter.post('/auth/staff-login', (req, res) => {
  const db = getDb();
  const { username, password, totpCode } = req.body || {};
  if (!username || !password) {
    res.status(400).json({ error: 'Username and password are required' });
    return;
  }

  const user = db
    .prepare('SELECT * FROM staff_users WHERE username = ? AND active = 1')
    .get(String(username).trim()) as
    | {
        id: number;
        username: string;
        full_name: string;
        role: string;
        email: string;
        phone: string;
        password_hash: string;
        two_factor_enabled: number;
        two_factor_code: string;
        allowed_tabs_json?: string;
      }
    | undefined;

  if (!user || !verifyPassword(String(password), user.password_hash)) {
    res.status(401).json({ error: 'Invalid staff credentials' });
    return;
  }

  if (user.two_factor_enabled) {
    if (!totpCode) {
      res.status(200).json({ requires_2fa: true, username: user.username });
      return;
    }
    if (String(totpCode).trim() !== user.two_factor_code) {
      res.status(401).json({ error: 'Invalid 2FA verification code (demo code: 123456)' });
      return;
    }
  }

  const token = createSession('staff', user.id, user.role, true);
  logAudit({
    actorName: user.full_name,
    actorRole: user.role,
    action: 'STAFF_LOGIN',
    entityType: 'StaffUser',
    entityId: user.id,
    details: `Logged into Admin Dashboard (${user.role}).`,
  });

  let allowedTabs: string[] = [];
  try {
    const parsed = JSON.parse(user.allowed_tabs_json || '[]');
    if (Array.isArray(parsed) && parsed.length > 0) allowedTabs = parsed;
  } catch {
    allowedTabs = [];
  }
  if (allowedTabs.length === 0) {
    const roleRow = db
      .prepare('SELECT allowed_tabs_json FROM staff_roles WHERE name = ?')
      .get(user.role) as { allowed_tabs_json?: string } | undefined;
    if (roleRow?.allowed_tabs_json) {
      try {
        const parsedRole = JSON.parse(roleRow.allowed_tabs_json);
        if (Array.isArray(parsedRole)) allowedTabs = parsedRole;
      } catch {
        allowedTabs = [];
      }
    }
  }

  res.json({
    token,
    user: {
      id: user.id,
      user_type: 'staff',
      username: user.username,
      full_name: user.full_name,
      role: user.role,
      email: user.email,
      two_factor_enabled: Boolean(user.two_factor_enabled),
      allowed_tabs: allowedTabs,
    },
  });
});

publicRouter.post('/auth/resident-login', (req, res) => {
  const db = getDb();
  const { username, password, totpCode } = req.body || {};
  if (!username || !password) {
    res.status(400).json({ error: 'Username and password are required' });
    return;
  }

  const resident = db
    .prepare('SELECT * FROM residents WHERE portal_username = ?')
    .get(String(username).trim()) as
    | {
        id: number;
        property_id: number;
        full_name: string;
        portal_username: string;
        password_hash: string;
        two_factor_enabled: number;
        two_factor_code: string;
        allowed_tabs_json?: string;
      }
    | undefined;

  if (!resident || !resident.password_hash || !verifyPassword(String(password), resident.password_hash)) {
    res.status(401).json({ error: 'Invalid resident portal credentials' });
    return;
  }

  if (resident.two_factor_enabled) {
    if (!totpCode) {
      res.status(200).json({ requires_2fa: true, username: resident.portal_username });
      return;
    }
    if (String(totpCode).trim() !== resident.two_factor_code) {
      res.status(401).json({ error: 'Invalid 2FA verification code' });
      return;
    }
  }

  const token = createSession('resident', resident.id, 'Customer', true);
  res.json({
    token,
    user: {
      id: resident.id,
      user_type: 'resident',
      username: resident.portal_username,
      full_name: resident.full_name,
      role: 'Customer',
      property_id: resident.property_id,
      two_factor_enabled: Boolean(resident.two_factor_enabled),
    },
  });
});

publicRouter.get('/auth/me', (req, res) => {
  const token = extractBearerToken(req);
  const session = getSessionFromToken(token);
  if (!session) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }
  res.json({ user: session });
});

publicRouter.post('/auth/logout', (req, res) => {
  const token = extractBearerToken(req);
  if (token) {
    getDb().prepare('DELETE FROM sessions WHERE token = ?').run(token);
  }
  res.json({ ok: true });
});
