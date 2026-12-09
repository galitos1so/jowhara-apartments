import { Router } from 'express';
import { getDb } from '../db.js';
import { AuthedRequest, requireResident } from '../auth.js';
import {
  addInvoiceCharge,
  computeDepositBalance,
  generateCode,
  getOrCreateCurrentInvoice,
  recalculateInvoice,
  round2,
} from '../utils/billing.js';
import { createNotification, logAudit } from '../utils/audit.js';

export const portalRouter = Router();
portalRouter.use(requireResident);

function getResidentContext(residentId: number) {
  const db = getDb();
  const resident = db
    .prepare(
      `SELECT id, property_id, full_name, photo_url, phone, whatsapp, email, nationality,
              id_type, id_number_masked, current_address, workplace, emergency_contact,
              portal_username, charge_to_apartment_allowed, two_factor_enabled, created_at
       FROM residents WHERE id = ?`
    )
    .get(residentId) as Record<string, unknown> | undefined;

  if (!resident) return null;

  const contract = db
    .prepare(
      `SELECT c.*, u.unit_number, u.sub_type, u.floor, u.bedrooms, u.bathrooms, u.photos_json,
              p.name as property_name, p.name_so as property_name_so, p.phone as property_phone
       FROM contracts c
       JOIN units u ON u.id = c.unit_id
       JOIN properties p ON p.id = c.property_id
       WHERE c.resident_id = ?
       ORDER BY CASE WHEN c.status = 'Active' THEN 0 ELSE 1 END, c.id DESC
       LIMIT 1`
    )
    .get(residentId) as Record<string, unknown> | undefined;

  return { resident, contract };
}

portalRouter.get('/dashboard', (req: AuthedRequest, res) => {
  const db = getDb();
  const residentId = req.auth!.user_id;
  const ctx = getResidentContext(residentId);
  if (!ctx) {
    res.status(404).json({ error: 'Resident profile not found' });
    return;
  }

  const { resident, contract } = ctx;
  const propertyId = Number(resident.property_id);

  const invoices = db
    .prepare(
      `SELECT * FROM invoices WHERE resident_id = ? AND status != 'Void' ORDER BY id DESC`
    )
    .all(residentId) as Array<Record<string, unknown>>;

  const invoicesWithItems = invoices.map((inv) => ({
    ...inv,
    items: db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(Number(inv.id)),
    payments: db.prepare('SELECT * FROM payments WHERE invoice_id = ?').all(Number(inv.id)),
    notes: db.prepare('SELECT * FROM credit_debit_notes WHERE invoice_id = ?').all(Number(inv.id)),
  }));

  const outstandingBalance = round2(
    invoices.reduce((acc, inv) => acc + Number(inv.balance_due || 0), 0)
  );

  const meterReadings = db
    .prepare('SELECT * FROM meter_readings WHERE resident_id = ? ORDER BY id DESC LIMIT 12')
    .all(residentId);

  const foodOrders = db
    .prepare('SELECT * FROM food_orders WHERE resident_id = ? ORDER BY id DESC LIMIT 20')
    .all(residentId);

  const airportTransfers = db
    .prepare('SELECT * FROM airport_transfers WHERE resident_id = ? ORDER BY id DESC LIMIT 20')
    .all(residentId);

  const serviceTickets = db
    .prepare('SELECT * FROM service_tickets WHERE resident_id = ? ORDER BY id DESC LIMIT 30')
    .all(residentId);

  const tourBookings = db
    .prepare('SELECT * FROM tour_bookings WHERE resident_id = ? ORDER BY id DESC LIMIT 20')
    .all(residentId);

  const tourPackages = db.prepare('SELECT * FROM tour_packages ORDER BY id ASC').all();

  const restaurantSettings = db
    .prepare('SELECT * FROM restaurant_settings WHERE property_id = ?')
    .get(propertyId);

  const menuItems = db
    .prepare('SELECT * FROM menu_items WHERE property_id = ? AND available = 1 ORDER BY category ASC, id ASC')
    .all(propertyId);

  const depositSummary = contract ? computeDepositBalance(Number(contract.id)) : null;
  const checkInInspection = contract
    ? db
        .prepare("SELECT * FROM inspections WHERE contract_id = ? AND type = 'Check-in' ORDER BY id DESC LIMIT 1")
        .get(Number(contract.id))
    : null;

  const inventory = contract
    ? db
        .prepare('SELECT id, item_name, category, quantity, condition, location_detail FROM inventory_items WHERE unit_id = ?')
        .all(Number(contract.unit_id))
    : [];

  const notifications = db
    .prepare(
      `SELECT * FROM notifications WHERE recipient_type = 'Resident' AND recipient_name = ? ORDER BY id DESC LIMIT 15`
    )
    .all(String(resident.full_name));

  const guarantor = db
    .prepare('SELECT id, full_name, phone, id_number_masked, address, relationship, consent_confirmed FROM guarantors WHERE resident_id = ?')
    .get(residentId);

  res.json({
    resident,
    guarantor,
    contract: contract
      ? {
          ...contract,
          photos: JSON.parse(String(contract.photos_json || '[]')),
        }
      : null,
    outstandingBalance,
    depositSummary,
    checkInInspection,
    inventory,
    invoices: invoicesWithItems,
    meterReadings,
    restaurantSettings,
    menuItems,
    foodOrders,
    airportTransfers,
    serviceTickets,
    tourPackages,
    tourBookings,
    notifications,
  });
});

portalRouter.post('/invoices/:id/pay', (req: AuthedRequest, res) => {
  const db = getDb();
  const residentId = req.auth!.user_id;
  const invoiceId = Number(req.params.id);
  const { amount, method, reference_code } = req.body || {};

  const invoice = db
    .prepare('SELECT * FROM invoices WHERE id = ? AND resident_id = ?')
    .get(invoiceId, residentId) as
    | { id: number; property_id: number; invoice_number: string; balance_due: number }
    | undefined;

  if (!invoice) {
    res.status(404).json({ error: 'Invoice not found' });
    return;
  }

  const payAmount = round2(Number(amount));
  if (!payAmount || payAmount <= 0) {
    res.status(400).json({ error: 'Payment amount must be greater than zero' });
    return;
  }
  if (payAmount > invoice.balance_due + 0.01) {
    res.status(400).json({ error: `Payment exceeds remaining balance ($${invoice.balance_due})` });
    return;
  }

  const validMethods = ['EVC Plus', 'eDahab', 'ZAAD', 'Bank Transfer', 'Cash', 'Card'];
  if (!validMethods.includes(String(method))) {
    res.status(400).json({ error: 'Unsupported payment method' });
    return;
  }

  const receiptNum = generateCode('RCP');
  const today = new Date().toISOString().slice(0, 10);

  db.prepare(
    `INSERT INTO payments (receipt_number, property_id, invoice_id, resident_id, amount, method, reference_code, payment_date, recorded_by, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    receiptNum,
    invoice.property_id,
    invoice.id,
    residentId,
    payAmount,
    String(method),
    String(reference_code || receiptNum),
    today,
    req.auth!.full_name,
    `Resident Portal payment via ${method}`
  );

  const updated = recalculateInvoice(invoice.id);

  logAudit({
    actorName: req.auth!.full_name,
    actorRole: 'Customer',
    action: 'RESIDENT_PAYMENT_RECORDED',
    entityType: 'Invoice',
    entityId: invoice.invoice_number,
    details: `Paid $${payAmount} via ${method} (Receipt ${receiptNum}).`,
  });

  res.status(201).json({ receipt_number: receiptNum, invoice: updated });
});

portalRouter.post('/food-orders', (req: AuthedRequest, res) => {
  const db = getDb();
  const residentId = req.auth!.user_id;
  const ctx = getResidentContext(residentId);
  if (!ctx || !ctx.contract) {
    res.status(400).json({ error: 'Active apartment contract required for room delivery orders' });
    return;
  }

  const { items, payment_method, notes } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Order must contain at least one menu item' });
    return;
  }

  const propertyId = Number(ctx.resident.property_id);
  const unitId = Number(ctx.contract.unit_id);
  const contractId = Number(ctx.contract.id);

  const settings = db
    .prepare('SELECT * FROM restaurant_settings WHERE property_id = ?')
    .get(propertyId) as { is_open: number; open_time: string; close_time: string } | undefined;

  if (settings && !settings.is_open) {
    res.status(400).json({
      error: `Restaurant is currently closed (Operating hours: ${settings.open_time} - ${settings.close_time})`,
    });
    return;
  }

  let totalAmount = 0;
  const normalizedItems: Array<{ id: number; name: string; qty: number; price: number }> = [];

  for (const entry of items) {
    const menuItem = db
      .prepare('SELECT id, name, price, available FROM menu_items WHERE id = ? AND property_id = ?')
      .get(Number(entry.menu_item_id), propertyId) as
      | { id: number; name: string; price: number; available: number }
      | undefined;

    if (!menuItem || !menuItem.available) {
      res.status(400).json({ error: 'One or more selected menu items are unavailable' });
      return;
    }
    const qty = Math.max(1, Number(entry.qty || 1));
    totalAmount += menuItem.price * qty;
    normalizedItems.push({ id: menuItem.id, name: menuItem.name, qty, price: menuItem.price });
  }
  totalAmount = round2(totalAmount);

  const method = String(payment_method || 'Charge to Apartment');
  if (method === 'Charge to Apartment' && !ctx.resident.charge_to_apartment_allowed) {
    res.status(403).json({ error: 'Charge to Apartment is disabled for your account; please choose direct payment' });
    return;
  }

  let invoiceId: number | null = null;
  let paymentStatus = 'Paid';

  const orderNumber = generateCode('ORD');
  if (method === 'Charge to Apartment') {
    invoiceId = getOrCreateCurrentInvoice({
      propertyId,
      residentId,
      unitId,
      contractId,
    });
    addInvoiceCharge({
      invoiceId,
      category: 'Restaurant Orders',
      description: `Restaurant Order ${orderNumber} (${normalizedItems.map((i) => `${i.qty}x ${i.name}`).join(', ')})`,
      unitPrice: totalAmount,
    });
    paymentStatus = 'Billed to Invoice';
  }

  const result = db
    .prepare(
      `INSERT INTO food_orders (
        order_number, property_id, unit_id, resident_id, items_json, total_amount,
        payment_method, payment_status, invoice_id, status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Placed', ?)`
    )
    .run(
      orderNumber,
      propertyId,
      unitId,
      residentId,
      JSON.stringify(normalizedItems),
      totalAmount,
      method,
      paymentStatus,
      invoiceId,
      String(notes || '')
    );

  createNotification({
    propertyId,
    recipientType: 'Resident',
    recipientName: String(ctx.resident.full_name),
    recipientContact: String(ctx.resident.phone),
    channel: 'Portal',
    triggerType: 'Food Order',
    message: `Order ${orderNumber} ($${totalAmount.toFixed(2)}) placed and sent to kitchen.`,
  });

  res.status(201).json({
    id: Number(result.lastInsertRowid),
    order_number: orderNumber,
    total_amount: totalAmount,
    payment_status: paymentStatus,
    status: 'Placed',
  });
});

portalRouter.post('/airport-transfers', (req: AuthedRequest, res) => {
  const db = getDb();
  const residentId = req.auth!.user_id;
  const ctx = getResidentContext(residentId);
  if (!ctx) {
    res.status(404).json({ error: 'Resident not found' });
    return;
  }

  const body = req.body || {};
  if (!body.service_type || !body.flight_number || !body.airline || !body.arrival_datetime) {
    res.status(400).json({ error: 'Service type, flight number, airline, and date/time are required' });
    return;
  }

  const propertyId = Number(ctx.resident.property_id);
  const unitId = ctx.contract ? Number(ctx.contract.unit_id) : null;
  const contractId = ctx.contract ? Number(ctx.contract.id) : null;
  const vehicle = String(body.vehicle_type || 'Executive Sedan');
  const charge = vehicle === 'SUV 4x4' ? 30 : vehicle === 'Minivan' ? 35 : 20;
  const code = generateCode('TRF');

  let invoiceId: number | null = null;
  if (body.charge_to_apartment && unitId && ctx.resident.charge_to_apartment_allowed) {
    invoiceId = getOrCreateCurrentInvoice({ propertyId, residentId, unitId, contractId });
    addInvoiceCharge({
      invoiceId,
      category: 'Airport Pickup',
      description: `Airport ${body.service_type} (${body.airline} ${body.flight_number}) - ${code}`,
      unitPrice: charge,
    });
  }

  const result = db
    .prepare(
      `INSERT INTO airport_transfers (
        transfer_code, property_id, unit_id, resident_id, service_type, flight_number,
        airline, arrival_datetime, passengers, luggage, vehicle_type, service_charge,
        status, billed_to_invoice_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?)`
    )
    .run(
      code,
      propertyId,
      unitId,
      residentId,
      String(body.service_type),
      String(body.flight_number),
      String(body.airline),
      String(body.arrival_datetime),
      Number(body.passengers || 1),
      Number(body.luggage || 1),
      vehicle,
      charge,
      invoiceId
    );

  createNotification({
    propertyId,
    recipientType: 'Resident',
    recipientName: String(ctx.resident.full_name),
    recipientContact: String(ctx.resident.phone),
    channel: 'WhatsApp',
    triggerType: 'Airport Pickup',
    message: `Airport ${body.service_type} request ${code} received for flight ${body.flight_number}.`,
  });

  res.status(201).json({
    id: Number(result.lastInsertRowid),
    transfer_code: code,
    service_charge: charge,
    status: 'Pending',
  });
});

portalRouter.post('/service-tickets', (req: AuthedRequest, res) => {
  const db = getDb();
  const residentId = req.auth!.user_id;
  const ctx = getResidentContext(residentId);
  if (!ctx || !ctx.contract) {
    res.status(400).json({ error: 'Active apartment contract required' });
    return;
  }

  const body = req.body || {};
  const validCategories = [
    'Gas Refill',
    'Drinking Water',
    'Housekeeping',
    'Laundry',
    'Maintenance',
    'Internet Support',
    'Customer Support',
    'Emergency Assistance',
  ];

  if (!validCategories.includes(String(body.category)) || !body.title) {
    res.status(400).json({ error: 'Valid service category and title are required' });
    return;
  }

  const propertyId = Number(ctx.resident.property_id);
  const unitId = Number(ctx.contract.unit_id);
  const contractId = Number(ctx.contract.id);
  const qty = Math.max(1, Number(body.quantity || 1));

  const defaultPrices: Record<string, number> = {
    'Gas Refill': 25,
    'Drinking Water': 3,
    Housekeeping: 15,
    Laundry: 12,
    Maintenance: 0,
    'Internet Support': 0,
    'Customer Support': 0,
    'Emergency Assistance': 0,
  };

  const fee = round2((defaultPrices[String(body.category)] ?? 0) * qty);
  const ticketNum = generateCode('TKT');
  const priority =
    body.category === 'Emergency Assistance'
      ? 'Emergency'
      : String(body.priority || 'Normal');

  let invoiceId: number | null = null;
  if (fee > 0 && ctx.resident.charge_to_apartment_allowed) {
    invoiceId = getOrCreateCurrentInvoice({ propertyId, residentId, unitId, contractId });
    const invoiceCat =
      body.category === 'Housekeeping'
        ? 'Cleaning Service'
        : body.category === 'Gas Refill'
        ? 'Gas Refill'
        : body.category === 'Drinking Water'
        ? 'Drinking Water'
        : 'Laundry';
    addInvoiceCharge({
      invoiceId,
      category: invoiceCat,
      description: `${body.category}: ${body.title} (${ticketNum})`,
      quantity: qty,
      unitPrice: defaultPrices[String(body.category)] ?? 0,
    });
  }

  const result = db
    .prepare(
      `INSERT INTO service_tickets (
        ticket_number, property_id, unit_id, resident_id, category, title,
        description, priority, fee_amount, photo_url, status, billed_to_invoice_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Open', ?)`
    )
    .run(
      ticketNum,
      propertyId,
      unitId,
      residentId,
      String(body.category),
      String(body.title),
      String(body.description || ''),
      priority,
      fee,
      String(body.photo_url || ''),
      invoiceId
    );

  createNotification({
    propertyId,
    recipientType: 'Staff',
    recipientName: 'Operations Team',
    recipientContact: '+252 61 555 0100',
    channel: 'Portal',
    triggerType: priority === 'Emergency' ? 'Emergency Assistance' : 'Service Ticket',
    message: `[${priority}] ${ticketNum} from ${ctx.contract.unit_number} (${body.category}): ${body.title}`,
  });

  res.status(201).json({
    id: Number(result.lastInsertRowid),
    ticket_number: ticketNum,
    fee_amount: fee,
    status: 'Open',
  });
});

portalRouter.post('/tour-bookings', (req: AuthedRequest, res) => {
  const db = getDb();
  const residentId = req.auth!.user_id;
  const ctx = getResidentContext(residentId);
  if (!ctx) {
    res.status(404).json({ error: 'Resident not found' });
    return;
  }

  const body = req.body || {};
  if (!body.package_id || !body.tour_date || !body.tour_time || !body.destinations) {
    res.status(400).json({ error: 'Tour package, date, time, and destinations are required' });
    return;
  }

  const pkg = db
    .prepare('SELECT * FROM tour_packages WHERE id = ?')
    .get(Number(body.package_id)) as
    | { id: number; name: string; price: number; is_custom: number }
    | undefined;

  if (!pkg) {
    res.status(404).json({ error: 'Tour package not found' });
    return;
  }

  const propertyId = Number(ctx.resident.property_id);
  const unitId = ctx.contract ? Number(ctx.contract.unit_id) : null;
  const totalPrice = pkg.is_custom ? Number(body.custom_budget || 0) : pkg.price;
  const code = generateCode('TOR');

  const result = db
    .prepare(
      `INSERT INTO tour_bookings (
        booking_code, property_id, unit_id, resident_id, package_id, package_name,
        tour_date, tour_time, destinations, passengers, vehicle_type, total_price, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')`
    )
    .run(
      code,
      propertyId,
      unitId,
      residentId,
      pkg.id,
      pkg.name,
      String(body.tour_date),
      String(body.tour_time),
      String(body.destinations),
      Number(body.passengers || 1),
      String(body.vehicle_type || 'SUV 4x4'),
      totalPrice
    );

  res.status(201).json({
    id: Number(result.lastInsertRowid),
    booking_code: code,
    total_price: totalPrice,
    status: 'Pending',
  });
});

portalRouter.post('/profile', (req: AuthedRequest, res) => {
  const db = getDb();
  const residentId = req.auth!.user_id;
  const { phone, whatsapp, email, emergency_contact, two_factor_enabled } = req.body || {};

  db.prepare(
    `UPDATE residents
     SET phone = COALESCE(?, phone),
         whatsapp = COALESCE(?, whatsapp),
         email = COALESCE(?, email),
         emergency_contact = COALESCE(?, emergency_contact),
         two_factor_enabled = COALESCE(?, two_factor_enabled)
     WHERE id = ?`
  ).run(
    phone ?? null,
    whatsapp ?? null,
    email ?? null,
    emergency_contact ?? null,
    two_factor_enabled === undefined ? null : two_factor_enabled ? 1 : 0,
    residentId
  );

  res.json({ ok: true });
});
