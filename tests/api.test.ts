import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { setDbPath, closeDb } from '../server/db.js';
import { createApp } from '../server/index.js';

let server: http.Server;
let baseUrl = '';
let tempDir = '';

async function api(
  method: string,
  route: string,
  body?: unknown,
  token?: string
): Promise<{ status: number; data: any }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jowhara-pms-test-'));
  setDbPath(path.join(tempDir, 'test.sqlite'));
  const app = createApp();
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  closeDb();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('Public API returns seeded Jowhara Apartment 2 apartments & offices', async () => {
  const props = await api('GET', '/api/public/properties');
  assert.equal(props.status, 200);
  assert.ok(props.data.length >= 1);
  assert.equal(props.data[0].name, 'Jowhara Apartment 2');

  const units = await api('GET', '/api/public/units');
  assert.equal(units.status, 200);
  assert.ok(units.data.some((u: any) => u.unit_number === 'A-101' && u.category === 'apartment'));
  assert.ok(units.data.some((u: any) => u.unit_number === 'O-301' && u.category === 'office'));
});

test('Serviced office booking prevents double-booking overlaps', async () => {
  const units = await api('GET', '/api/public/units?category=office');
  const o301 = units.data.find((u: any) => u.unit_number === 'O-301');
  assert.ok(o301);

  const okBooking = await api('POST', '/api/public/office-bookings', {
    unit_id: o301.id,
    customer_name: 'Warsame Tech',
    customer_phone: '+252615998877',
    rate_type: 'hourly',
    start_datetime: '2026-12-20T09:00',
    end_datetime: '2026-12-20T12:00',
    extra_services: { internet: true, printing: false, refreshments: true },
    pay_now: true,
  });
  assert.equal(okBooking.status, 201);
  assert.equal(okBooking.data.total_amount, 3 * 12 + 15);

  const conflictBooking = await api('POST', '/api/public/office-bookings', {
    unit_id: o301.id,
    customer_name: 'Overlap Corp',
    customer_phone: '+252615000999',
    rate_type: 'hourly',
    start_datetime: '2026-12-20T11:00',
    end_datetime: '2026-12-20T14:00',
  });
  assert.equal(conflictBooking.status, 409);

  const adjacentBooking = await api('POST', '/api/public/office-bookings', {
    unit_id: o301.id,
    customer_name: 'Afternoon Legal',
    customer_phone: '+252615111222',
    rate_type: 'hourly',
    start_datetime: '2026-12-20T13:00',
    end_datetime: '2026-12-20T15:00',
  });
  assert.equal(adjacentBooking.status, 201);
});

test('Application validation, PII masking, 10-step onboarding & resident portal login', async () => {
  const units = await api('GET', '/api/public/units?category=apartment&status=Available');
  const a203 = units.data.find((u: any) => u.unit_number === 'A-203');
  assert.ok(a203);

  // Missing guarantor consent should reject
  const badApp = await api('POST', '/api/public/applications', {
    unit_id: a203.id,
    full_name: 'Test Applicant',
    photo_url: '/images/apartment-living.jpg',
    phone: '+252615777888',
    nationality: 'Somali',
    id_number: 'P99887766',
    id_document_url: 'passport.pdf',
    current_address: 'Hodan',
    workplace: 'Bank',
    emergency_contact: 'Sister',
    move_in_date: '2026-12-22',
    lease_duration_months: 6,
    occupants_count: 1,
    guarantor_name: 'Guarantor Test',
    guarantor_phone: '+252615666777',
    guarantor_id_number: 'NID-11223344',
    guarantor_id_doc_url: 'gid.pdf',
    guarantor_address: 'Waberi',
    guarantor_relationship: 'Uncle',
    guarantor_consent: false,
  });
  assert.equal(badApp.status, 400);

  // Complete valid application
  const goodApp = await api('POST', '/api/public/applications', {
    unit_id: a203.id,
    full_name: 'Khadar Muse',
    photo_url: '/images/apartment-living.jpg',
    phone: '+252615777888',
    nationality: 'Somali',
    id_number: 'P99887766',
    id_document_url: 'passport.pdf',
    current_address: 'Hodan, Mogadishu',
    workplace: 'Hormuud Engineering',
    emergency_contact: 'Farah Muse (+252615123456)',
    move_in_date: '2026-12-22',
    lease_duration_months: 6,
    occupants_count: 1,
    guarantor_name: 'Hassan Muse',
    guarantor_phone: '+252615666777',
    guarantor_id_number: 'NID-11223344',
    guarantor_id_doc_url: 'gid.pdf',
    guarantor_address: 'Waberi, Mogadishu',
    guarantor_relationship: 'Brother',
    guarantor_consent: true,
    airport_pickup_requested: true,
    airport_pickup: {
      serviceType: 'Pickup',
      flightNumber: 'TK686',
      airline: 'Turkish Airlines',
      arrivalDatetime: '2026-12-22T10:30',
      passengers: 1,
      luggage: 2,
      vehicleType: 'Executive Sedan',
    },
  });
  assert.equal(goodApp.status, 201);
  assert.ok(goodApp.data.ref_code.startsWith('APP-'));

  // Accountant cannot reveal unmasked PII
  const acctLogin = await api('POST', '/api/public/auth/staff-login', {
    username: 'accountant',
    password: 'Admin123!',
  });
  assert.equal(acctLogin.status, 200);
  const acctReveal = await api('GET', '/api/admin/applications?reveal=1', undefined, acctLogin.data.token);
  assert.equal(acctReveal.status, 403);

  // Property Manager CAN reveal unmasked PII and advance workflow
  const mgrLogin = await api('POST', '/api/public/auth/staff-login', {
    username: 'manager',
    password: 'Admin123!',
  });
  assert.equal(mgrLogin.status, 200);
  const mgrToken = mgrLogin.data.token;

  const revealed = await api('GET', '/api/admin/applications?reveal=1', undefined, mgrToken);
  assert.equal(revealed.status, 200);
  const khadarApp = revealed.data.applications.find((a: any) => a.ref_code === goodApp.data.ref_code);
  assert.equal(khadarApp.id_number_display, 'P99887766');

  for (const action of ['approve', 'generate_invoice', 'verify_payment', 'sign_contract', 'complete_checkin']) {
    const step = await api(
      'POST',
      `/api/admin/applications/${khadarApp.id}/advance`,
      { action, payment_method: 'EVC Plus', electricity_reading: 100, water_reading: 20, keys_count: 2 },
      mgrToken
    );
    assert.equal(step.status, 200);
    if (action === 'complete_checkin') {
      const portalLogin = await api('POST', '/api/public/auth/resident-login', {
        username: step.data.portal_username,
        password: 'Resident123!',
      });
      assert.equal(portalLogin.status, 200);
      assert.equal(portalLogin.data.user.full_name, 'Khadar Muse');
    }
  }
});

test('Utility billing preserves historical rates & deposit liability is excluded from Profit & Loss', async () => {
  const adminLogin = await api('POST', '/api/public/auth/staff-login', {
    username: 'superadmin',
    password: 'Admin123!',
  });
  const token = adminLogin.data.token;

  // Snapshot original P&L and INV-000125 utility reading before rate change
  const beforeFinance = await api('GET', '/api/admin/finance?propertyId=1', undefined, token);
  const beforeUtils = await api('GET', '/api/admin/utilities', undefined, token);
  const oldReading = beforeUtils.data.readings.find((r: any) => r.period_label === 'December 2026');
  assert.equal(oldReading.electricity_rate_applied, 0.5);
  assert.equal(oldReading.electricity_amount, 75);

  // Security deposit ($1100+) must NOT be inside P&L incomeBreakdown
  assert.equal(
    beforeFinance.data.profitAndLoss.incomeBreakdown.some((x: any) => x.category === 'Security Deposit'),
    false
  );

  // Update electricity rate to $0.75/kWh
  const rateUpdate = await api(
    'POST',
    '/api/admin/utilities/rates',
    { property_id: 1, electricity_rate: 0.75, water_rate: 2.5 },
    token
  );
  assert.equal(rateUpdate.status, 201);

  // Old reading must still be $0.50/kWh and $75
  const afterRateUtils = await api('GET', '/api/admin/utilities', undefined, token);
  const stillOldReading = afterRateUtils.data.readings.find((r: any) => r.id === oldReading.id);
  assert.equal(stillOldReading.electricity_rate_applied, 0.5);
  assert.equal(stillOldReading.electricity_amount, 75);

  // New reading for A-101 uses new rate ($0.75/kWh)
  const units = await api('GET', '/api/public/units');
  const a101 = units.data.find((u: any) => u.unit_number === 'A-101');
  const newReading = await api(
    'POST',
    '/api/admin/utilities/readings',
    {
      unit_id: a101.id,
      period_label: 'January 2027',
      electricity_prev: 1350,
      electricity_curr: 1450,
      water_prev: 96,
      water_curr: 106,
      reader_name: 'Eng. Liban Jama',
    },
    token
  );
  assert.equal(newReading.status, 201);
  assert.equal(newReading.data.electricity_rate_applied, 0.75);
  assert.equal(newReading.data.electricity_amount, 75); // 100 kWh * 0.75
  assert.equal(newReading.data.water_amount, 25); // 10 m3 * 2.50
});

test('Resident portal food ordering charges to apartment invoice & updates balance', async () => {
  const login = await api('POST', '/api/public/auth/resident-login', {
    username: 'mohamed',
    password: 'Resident123!',
  });
  assert.equal(login.status, 200);
  const token = login.data.token;

  const before = await api('GET', '/api/portal/dashboard', undefined, token);
  const initialBalance = before.data.outstandingBalance;
  const menuItem = before.data.menuItems[0];

  const order = await api(
    'POST',
    '/api/portal/food-orders',
    {
      items: [{ menu_item_id: menuItem.id, qty: 2 }],
      payment_method: 'Charge to Apartment',
      notes: 'Deliver hot',
    },
    token
  );
  assert.equal(order.status, 201);
  assert.equal(order.data.payment_status, 'Billed to Invoice');

  const after = await api('GET', '/api/portal/dashboard', undefined, token);
  assert.equal(
    Math.round((after.data.outstandingBalance - initialBalance) * 100) / 100,
    Math.round(menuItem.price * 2 * 100) / 100
  );
});

test('15-sheet Excel export, Word form export, batch rent, customer statement & smart lock PIN work', async () => {
  const adminLogin = await api('POST', '/api/public/auth/staff-login', {
    username: 'superadmin',
    password: 'Admin123!',
  });
  const token = adminLogin.data.token;

  // Batch rent generation
  const batch = await api(
    'POST',
    '/api/admin/finance/generate-monthly-rent',
    { period_label: 'February 2027' },
    token
  );
  assert.equal(batch.status, 200);
  assert.ok(batch.data.generated >= 1);

  // Customer statement
  const stmt = await api('GET', '/api/admin/finance/customer-statement/1', undefined, token);
  assert.equal(stmt.status, 200);
  assert.ok(Array.isArray(stmt.data.statement) && stmt.data.statement.length > 0);

  // Smart lock PIN rotation
  const devices = await api('GET', '/api/admin/smart-devices', undefined, token);
  const lock = devices.data.find((d: any) => d.device_type === 'Smart Lock');
  assert.ok(lock);
  const pinRes = await api('POST', `/api/admin/smart-devices/${lock.id}/generate-pin`, {}, token);
  assert.equal(pinRes.status, 200);
  assert.equal(String(pinRes.data.active_pin).length, 6);

  // 15-sheet Excel export
  const xlsxRes = await fetch(`${baseUrl}/api/admin/export-excel`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(xlsxRes.status, 200);
  const xlsxBuf = Buffer.from(await xlsxRes.arrayBuffer());
  assert.equal(xlsxBuf.subarray(0, 2).toString('utf8'), 'PK');

  // Editable Word (.docx) form export
  const docxRes = await fetch(`${baseUrl}/api/admin/export-form-docx/0?token=${encodeURIComponent(token)}`);
  assert.equal(docxRes.status, 200);
  const docxBuf = Buffer.from(await docxRes.arrayBuffer());
  assert.equal(docxBuf.subarray(0, 2).toString('utf8'), 'PK');

  // Visitor gate log check-in & check-out
  const units = await api('GET', '/api/public/units');
  const visIn = await api(
    'POST',
    '/api/admin/visitors',
    { unit_id: units.data[0].id, visitor_name: 'Omar Farah', visitor_phone: '+252615889900', purpose: 'Delivery' },
    token
  );
  assert.equal(visIn.status, 201);
  const visOut = await api('PATCH', `/api/admin/visitors/${visIn.data.id}/checkout`, {}, token);
  assert.equal(visOut.status, 200);

  // Contract renewal
  const residentsRes = await api('GET', '/api/admin/residents?reveal=1', undefined, token);
  assert.equal(residentsRes.status, 200);
  const activeRes = residentsRes.data.residents.find((r: any) => r.contract_id);
  const renew = await api(
    'POST',
    `/api/admin/contracts/${activeRes.contract_id}/renew`,
    { new_end_date: '2028-06-30', new_rent_amount: 525 },
    token
  );
  assert.equal(renew.status, 200);
});
