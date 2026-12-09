import { getDb } from './db.js';
import { encryptSensitive, hashPassword, maskIdNumber } from './auth.js';
import { recalculateInvoice } from './utils/billing.js';

export function seedIfEmpty() {
  const db = getDb();
  const propCount = db.prepare('SELECT COUNT(*) as c FROM properties').get() as { c: number };
  if (propCount.c > 0) return;

  // 1. Properties (Multi-Property Foundation)
  const insertProp = db.prepare(`
    INSERT INTO properties (code, name, name_so, city, address, phone, email, total_floors)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const p1 = Number(
    insertProp.run(
      'JOWHARA-KM4',
      'Jowhara Apartments & Business Hub',
      'Guryaha Goglan & Xafiisyada Jowhara (KM4)',
      'Mogadishu',
      'Maka Al-Mukarama Road, KM4 District, Mogadishu',
      '+252 61 555 0100',
      'info@jowharaapartments.so',
      5
    ).lastInsertRowid
  );

  const p2 = Number(
    insertProp.run(
      'JAZEERA-LIDO',
      'Jowhara Jazeera Suites & Beach Residences',
      'Suites-ka & Guryaha Xeebta Jowhara Jazeera (Lido)',
      'Mogadishu',
      'Lido Beach Promenade, Abdiaziz District, Mogadishu',
      '+252 61 555 0200',
      'jazeera@jowharaapartments.so',
      4
    ).lastInsertRowid
  );

  // 2. Staff Users (All 10 Roles from Section 16)
  const staffHash = hashPassword('Admin123!');
  const insertStaff = db.prepare(`
    INSERT INTO staff_users (username, full_name, role, email, phone, password_hash, two_factor_enabled, two_factor_code)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const staffSeed: Array<[string, string, string, string, string, number]> = [
    ['superadmin', 'Abdirahman Farah (Owner)', 'Super Admin', 'owner@jowharaapartments.so', '+252615000001', 0],
    ['manager', 'Amina Warsame', 'Property Manager', 'manager@jowharaapartments.so', '+252615000002', 0],
    ['reception', 'Hodan Ali', 'Receptionist', 'reception@jowharaapartments.so', '+252615000003', 0],
    ['accountant', 'Yusuf Hassan', 'Accountant', 'finance@jowharaapartments.so', '+252615000004', 0],
    ['restmanager', 'Fartun Omar', 'Restaurant Manager', 'restaurant@jowharaapartments.so', '+252615000005', 0],
    ['kitchen', 'Chef Ismail Nur', 'Kitchen Staff', 'kitchen@jowharaapartments.so', '+252615000006', 0],
    ['housekeeping', 'Sacdiya Mohamed', 'Housekeeping', 'housekeeping@jowharaapartments.so', '+252615000007', 0],
    ['maintenance', 'Eng. Liban Jama', 'Maintenance Staff', 'maintenance@jowharaapartments.so', '+252615000008', 0],
    ['driver', 'Mahad Abdulle', 'Driver / Tour Guide', 'transport@jowharaapartments.so', '+252615000009', 0],
    ['security', 'Capt. Warsame Shire', 'Security', 'security@jowharaapartments.so', '+252615000010', 0],
  ];

  for (const [username, fullName, role, email, phone, twoFa] of staffSeed) {
    insertStaff.run(username, fullName, role, email, phone, staffHash, twoFa, '123456');
  }
  insertStaff.run(
    'jowhara',
    'Jowhara Apartments Manager',
    'Super Admin',
    'admin@jowharaapartments.so',
    '+252615550100',
    hashPassword('Jowhara2026!'),
    0,
    '123456'
  );

  // 3. Units — Furnished Apartments & Serviced Offices
  const aptPhotos = JSON.stringify([
    '/images/apartment-living.jpg',
    '/images/apartment-bedroom.jpg',
    '/images/apartment-kitchen.jpg',
  ]);
  const officePhotos = JSON.stringify(['/images/serviced-office.svg']);

  const insertUnit = db.prepare(`
    INSERT INTO units (
      property_id, unit_number, category, sub_type, floor, location_wing,
      bedrooms, bathrooms, max_occupants, hourly_rate, daily_rate, weekly_rate,
      monthly_rate, security_deposit, status, available_from, next_available_date,
      amenities_json, photos_json, description_en, description_so
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const uA101 = Number(
    insertUnit.run(
      p1, 'A-101', 'apartment', '2BR', 1, 'East Wing',
      2, 2, 4, 0, 45, 220, 500, 500, 'Occupied', '2026-01-01', '2027-06-30',
      JSON.stringify(['High-Speed WiFi', 'Smart TV', '3x AC', 'Washing Machine', 'Full Kitchen', 'Backup Power']),
      aptPhotos,
      'Spacious 2-bedroom fully furnished apartment with bright living room, modern kitchen, and balcony view.',
      'Guri laba qol oo jiif ah oo si buuxda u goglan, leh qol fadhi oo ballaaran, jiko casri ah iyo koronto joogto ah.'
    ).lastInsertRowid
  );

  const uA102 = Number(
    insertUnit.run(
      p1, 'A-102', 'apartment', '2BR', 1, 'West Wing',
      2, 2, 4, 0, 48, 240, 600, 600, 'Occupied', '2026-01-01', '2027-03-15',
      JSON.stringify(['High-Speed WiFi', 'Smart TV', '3x AC', 'Washing Machine', 'Full Kitchen', 'Parking']),
      aptPhotos,
      'Corner 2-bedroom residence with panoramic city windows, ergonomic dining set, and dedicated parking.',
      'Guri laba qol ah oo gees ah, leh daaqado waaweyn, miis cunto iyo baarkin gaar ah.'
    ).lastInsertRowid
  );

  const uA103 = Number(
    insertUnit.run(
      p1, 'A-103', 'apartment', '1BR', 1, 'East Wing',
      1, 1, 2, 0, 35, 175, 450, 450, 'Reserved', '2026-12-15', '2026-12-15',
      JSON.stringify(['High-Speed WiFi', 'Smart TV', '2x AC', 'Kitchenette', 'Housekeeping']),
      aptPhotos,
      'Executive 1-bedroom furnished apartment ideal for diplomats and business travelers.',
      'Guri hal qol oo jiif ah oo loogu talagalay ganacsatada iyo martida muddada dheer.'
    ).lastInsertRowid
  );

  insertUnit.run(
    p1, 'A-201', 'apartment', '2BR', 2, 'East Wing',
    2, 2, 4, 0, 45, 225, 580, 580, 'Cleaning', '2026-12-08', '2026-12-08',
    JSON.stringify(['High-Speed WiFi', 'Smart TV', '3x AC', 'Washing Machine', 'Full Kitchen']),
    aptPhotos,
    'Bright 2-bedroom apartment undergoing scheduled deep cleaning and linen refresh.',
    'Guri laba qol ah oo hadda lagu wado nadiifin buuxda iyo beddelka gogosha.'
  );

  insertUnit.run(
    p1, 'A-202', 'apartment', '3BR', 2, 'West Wing',
    3, 2, 6, 0, 65, 320, 820, 820, 'Maintenance', '2026-12-10', '2026-12-10',
    JSON.stringify(['High-Speed WiFi', 'Smart TV', '4x AC', 'Washing Machine', 'Full Kitchen', 'Balcony']),
    aptPhotos,
    'Family 3-bedroom luxury apartment undergoing preventive AC servicing.',
    'Guri saddex qol oo qoys ah oo lagu samaynayo dayactirka qaboojiyaha (AC).'
  );

  const uA203 = Number(
    insertUnit.run(
      p1, 'A-203', 'apartment', '1BR', 2, 'North Wing',
      1, 1, 2, 0, 32, 160, 400, 400, 'Available', '2026-12-01', '2026-12-01',
      JSON.stringify(['High-Speed WiFi', 'Smart TV', '2x AC', 'Full Kitchen', '24/7 Security']),
      aptPhotos,
      'Cozy 1-bedroom fully furnished residence ready for immediate move-in.',
      'Guri hal qol ah oo si buuxda u goglan oo hadda diyaar u ah degid degdeg ah.'
    ).lastInsertRowid
  );

  insertUnit.run(
    p1, 'A-301', 'apartment', '2BR', 3, 'East Wing',
    2, 2, 4, 0, 50, 250, 600, 600, 'Available', '2026-12-01', '2026-12-01',
    JSON.stringify(['High-Speed WiFi', 'Smart TV', '3x AC', 'Washing Machine', 'Full Kitchen', 'Ocean Breeze']),
    aptPhotos,
    'Signature 2-bedroom floor-3 suite with upgraded dining room and acoustic double glazing.',
    'Guri laba qol ah oo ku yaal dabaqa 3aad, leh qalab cusub iyo deggenaansho sare.'
  );

  // Serviced Offices (All 4 Categories from Section 6)
  const uO301 = Number(
    insertUnit.run(
      p1, 'O-301', 'office', 'Private Office', 3, 'Business Floor',
      0, 1, 4, 12, 55, 240, 750, 350, 'Available', '2026-12-01', '2026-12-01',
      JSON.stringify(['Fiber Internet', 'Printing Access', 'Coffee & Tea', 'Reception Support', 'AC']),
      officePhotos,
      'Quiet lockable private office suite for up to 4 professionals with reception desk support.',
      'Xafiis gaar ah oo xiran oo qaada ilaa 4 qof, leh internet degdeg ah iyo adeeg soo dhaweyn.'
    ).lastInsertRowid
  );

  const uO302 = Number(
    insertUnit.run(
      p1, 'O-302', 'office', 'Meeting Room', 3, 'Business Floor',
      0, 1, 14, 25, 120, 550, 1600, 0, 'Available', '2026-12-01', '2026-12-01',
      JSON.stringify(['4K Projector', 'Video Conferencing', 'Whiteboard', 'Refreshments', 'Fiber WiFi']),
      officePhotos,
      'Glass-walled executive boardroom for up to 14 delegates with AV & refreshments.',
      'Qol shirarka oo muraayad ah oo qaada 14 qof, leh shaashad shirarka iyo cabitaanno.'
    ).lastInsertRowid
  );

  insertUnit.run(
    p1, 'O-303', 'office', 'Shared Office', 3, 'Business Floor',
    0, 1, 8, 6, 25, 110, 320, 100, 'Available', '2026-12-01', '2026-12-01',
    JSON.stringify(['Dedicated Desk', 'Fiber WiFi', 'Printer', 'Cafeteria Access']),
    officePhotos,
    'Collaborative co-working desk bay with dedicated lockers and cafeteria access.',
    'Xafiis wadaag ah oo leh miis shaqo oo gaar ah, internet iyo adeeg kafateeriya.'
  );

  insertUnit.run(
    p1, 'O-304', 'office', 'Executive Office', 4, 'Executive Wing',
    0, 1, 6, 18, 85, 380, 1150, 500, 'Occupied', '2026-06-01', '2027-05-31',
    JSON.stringify(['Corner Suite', 'Private Lounge', 'Fiber WiFi', 'Dedicated Parking', 'Coffee Bar']),
    officePhotos,
    'Premium corner executive office suite with private guest lounge and dedicated parking.',
    'Xafiis sare oo madaxeed (Executive) oo leh fadhi marti iyo baarkin gaar ah.'
  );

  // Second Property Units (Multi-property demonstration)
  insertUnit.run(
    p2, 'J-101', 'apartment', '2BR', 1, 'Sea View',
    2, 2, 4, 0, 55, 280, 720, 720, 'Available', '2026-12-01', '2026-12-01',
    JSON.stringify(['Ocean View', 'Fiber WiFi', '3x AC', 'Full Kitchen', 'Beach Access']),
    aptPhotos,
    'Beachfront furnished 2-bedroom suite overlooking Lido Beach.',
    'Guri laba qol ah oo eegaya xeebta Liido, leh qalab dhammeystiran.'
  );

  insertUnit.run(
    p2, 'J-201', 'office', 'Private Office', 2, 'Beach Hub',
    0, 1, 3, 15, 65, 290, 880, 400, 'Available', '2026-12-01', '2026-12-01',
    JSON.stringify(['Sea View Desk', 'Fiber WiFi', 'Printing', 'Refreshments']),
    officePhotos,
    'Coastal private office ideal for remote executives and NGO teams.',
    'Xafiis gaar ah oo xeebta saaran, ku habboon hay’adaha iyo madaxda.'
  );

  // 4. Residents & Guarantors
  const resHash = hashPassword('Resident123!');
  const insertRes = db.prepare(`
    INSERT INTO residents (
      property_id, full_name, photo_url, phone, whatsapp, email, nationality,
      id_type, id_number_encrypted, id_number_masked, id_document_url,
      current_address, workplace, emergency_contact, portal_username,
      password_hash, charge_to_apartment_allowed, two_factor_enabled
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const rMohamed = Number(
    insertRes.run(
      p1,
      'Mohamed Ahmed',
      '/images/apartment-living.jpg',
      '+252 61 774 1122',
      '+252 61 774 1122',
      'mohamed.ahmed@example.so',
      'Somali',
      'Passport',
      encryptSensitive('P89451209'),
      maskIdNumber('P89451209'),
      'passport-mohamed-ahmed.pdf',
      'KM4, Hodan District, Mogadishu',
      'Horn Telecom Logistics',
      'Sahra Ahmed (+252 61 512 9001)',
      'mohamed',
      resHash,
      1,
      0
    ).lastInsertRowid
  );

  const rHalima = Number(
    insertRes.run(
      p1,
      'Halima Hassan',
      '/images/apartment-bedroom.jpg',
      '+252 61 882 3344',
      '+252 61 882 3344',
      'halima.hassan@example.so',
      'Somali-British',
      'Passport',
      encryptSensitive('UK55401928'),
      maskIdNumber('UK55401928'),
      'passport-halima-hassan.pdf',
      'Waberi District, Mogadishu',
      'East Africa Health Relief',
      'Abdi Hassan (+252 61 599 2211)',
      'halima',
      resHash,
      1,
      0
    ).lastInsertRowid
  );

  const insertGuarantor = db.prepare(`
    INSERT INTO guarantors (
      resident_id, full_name, phone, id_number_encrypted, id_number_masked,
      id_document_url, address, relationship, consent_confirmed
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  const g1 = Number(
    insertGuarantor.run(
      rMohamed,
      'Abdullahi Ahmed Warsame',
      '+252 61 522 8899',
      encryptSensitive('NID-77829104'),
      maskIdNumber('NID-77829104'),
      'nid-abdullahi-warsame.pdf',
      'Bakaara Business Center, Mogadishu',
      'Brother & Business Partner'
    ).lastInsertRowid
  );

  insertGuarantor.run(
    rHalima,
    'Khadija Farah Nur',
    '+252 61 544 7766',
    encryptSensitive('NID-99031255'),
    maskIdNumber('NID-99031255'),
    'nid-khadija-nur.pdf',
    'KM5, Hodan, Mogadishu',
    'Aunt'
  );

  // 5. Rental Applications (including Pending Review & Approved samples)
  const insertApp = db.prepare(`
    INSERT INTO applications (
      ref_code, property_id, unit_id, resident_id, guarantor_id,
      full_name, photo_url, phone, email, nationality, id_type,
      id_number_encrypted, id_number_masked, id_document_url,
      current_address, workplace, emergency_contact, move_in_date,
      lease_duration_months, occupants_count, co_occupants_json,
      guarantor_name, guarantor_phone, guarantor_id_encrypted, guarantor_id_masked,
      guarantor_id_doc_url, guarantor_address, guarantor_relationship, guarantor_consent,
      airport_pickup_requested, airport_pickup_json, workflow_step, status, reviewed_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const appMohamed = Number(
    insertApp.run(
      'APP-2026-001', p1, uA101, rMohamed, g1,
      'Mohamed Ahmed', '/images/apartment-living.jpg', '+252 61 774 1122', 'mohamed.ahmed@example.so', 'Somali', 'Passport',
      encryptSensitive('P89451209'), maskIdNumber('P89451209'), 'passport-mohamed-ahmed.pdf',
      'KM4, Hodan District', 'Horn Telecom Logistics', 'Sahra Ahmed (+252 61 512 9001)', '2026-07-01',
      12, 2, JSON.stringify([{ name: 'Naima Mohamed', relation: 'Spouse', id: 'NID-221034' }]),
      'Abdullahi Ahmed Warsame', '+252 61 522 8899', encryptSensitive('NID-77829104'), maskIdNumber('NID-77829104'),
      'nid-abdullahi-warsame.pdf', 'Bakaara Business Center', 'Brother', 1,
      0, '{}', 10, 'Active', 'Amina Warsame'
    ).lastInsertRowid
  );

  insertApp.run(
    'APP-2026-002', p1, uA203, null, null,
    'Abdirizak Yusuf Duale', '', '+252 61 901 4455', 'abdirizak.duale@example.so', 'Somali', 'Passport',
    encryptSensitive('SO-44901288'), maskIdNumber('SO-44901288'), 'passport-abdirizak.pdf',
    'Hamar Weyne, Mogadishu', 'Benadir Logistics Co.', 'Fadumo Yusuf (+252 61 533 0019)', '2026-12-15',
    6, 1, '[]',
    'Hassan Duale Elmi', '+252 61 577 8811', encryptSensitive('NID-66120933'), maskIdNumber('NID-66120933'),
    'nid-hassan-duale.pdf', 'KM4, Mogadishu', 'Uncle', 1,
    1, JSON.stringify({ serviceType: 'Pickup', flightNumber: 'TK686', airline: 'Turkish Airlines', arrivalDatetime: '2026-12-15T11:30', passengers: 1, luggage: 2, vehicleType: 'Executive Sedan' }),
    4, 'Pending Review', ''
  );

  insertApp.run(
    'APP-2026-003', p1, uA103, null, null,
    'Suleiman Omar Gedi', '', '+252 61 609 7788', 'suleiman.gedi@example.so', 'Somali-Kenyan', 'National ID',
    encryptSensitive('KE-88412009'), maskIdNumber('KE-88412009'), 'id-suleiman.pdf',
    'Nairobi / Mogadishu', 'Somali Diaspora Ventures', 'Amina Omar (+254 712 345 678)', '2026-12-15',
    3, 1, '[]',
    'Dahir Gedi Muse', '+252 61 511 4422', encryptSensitive('NID-33109445'), maskIdNumber('NID-33109445'),
    'nid-dahir-gedi.pdf', 'Waberi, Mogadishu', 'Cousin', 1,
    0, '{}', 6, 'Invoiced', 'Amina Warsame'
  );

  // 6. Contracts & Security Deposit Liability Ledger
  const insertContract = db.prepare(`
    INSERT INTO contracts (
      contract_number, property_id, unit_id, resident_id, application_id,
      start_date, end_date, billing_cycle, rent_amount, security_deposit_amount,
      deposit_status, signed_by_resident, signed_at, rules_accepted, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  const c1 = Number(
    insertContract.run(
      'CNT-2026-0101', p1, uA101, rMohamed, appMohamed,
      '2026-07-01', '2027-06-30', 'monthly', 500, 500,
      'Held', 1, '2026-07-01T10:00:00Z', 'Active'
    ).lastInsertRowid
  );

  const c2 = Number(
    insertContract.run(
      'CNT-2026-0102', p1, uA102, rHalima, null,
      '2026-03-16', '2027-03-15', 'monthly', 600, 600,
      'Held', 1, '2026-03-16T09:30:00Z', 'Active'
    ).lastInsertRowid
  );

  db.prepare(`
    INSERT INTO deposit_ledger (property_id, contract_id, resident_id, transaction_type, amount, notes)
    VALUES (?, ?, ?, 'Collected', ?, ?), (?, ?, ?, 'Collected', ?, ?)
  `).run(
    p1, c1, rMohamed, 500, 'Security deposit held in trust (Liability)',
    p1, c2, rHalima, 600, 'Security deposit held in trust (Liability)'
  );

  // 7. Inventory Items (12 items for A-101 matching Section 12!)
  const insertInv = db.prepare(`
    INSERT INTO inventory_items (
      property_id, unit_id, item_name, category, quantity, condition,
      purchase_price, purchase_date, location_detail, photo_url
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const a101Inventory: Array<[string, string, number, string, number, string]> = [
    ['Sofa Set', 'Furniture', 1, 'Good', 850, 'Living Room'],
    ['Television', 'Electronics', 1, 'Good', 480, 'Living Room'],
    ['Refrigerator', 'Appliances', 1, 'Good', 520, 'Kitchen'],
    ['Bed', 'Furniture', 2, 'Good', 700, 'Master & Guest Bedroom'],
    ['Mattress', 'Furniture', 2, 'Good', 420, 'Master & Guest Bedroom'],
    ['Dining Table', 'Furniture', 1, 'Good', 310, 'Dining Area'],
    ['Dining Chairs', 'Furniture', 6, 'Good', 360, 'Dining Area'],
    ['Air Conditioner', 'Appliances', 3, 'Good', 1350, 'Living + 2 Bedrooms'],
    ['Washing Machine', 'Appliances', 1, 'Good', 450, 'Utility Balcony'],
    ['Kitchen Utensils', 'Kitchen', 25, 'Good', 190, 'Kitchen Cabinets'],
    ['Curtains', 'Furnishing', 6, 'Good', 240, 'All Windows'],
    ['Keys', 'Access', 2, 'Good', 25, 'Main Door & Mailbox'],
  ];

  for (const [name, cat, qty, cond, price, loc] of a101Inventory) {
    insertInv.run(p1, uA101, name, cat, qty, cond, price, '2026-01-15', loc, '/images/apartment-living.jpg');
  }
  // Seed key items for A-102 and A-203 too
  for (const unitId of [uA102, uA203]) {
    insertInv.run(p1, unitId, 'Sofa Set', 'Furniture', 1, 'Good', 820, '2026-01-20', 'Living Room', '/images/apartment-living.jpg');
    insertInv.run(p1, unitId, 'Television', 'Electronics', 1, 'Good', 460, '2026-01-20', 'Living Room', '/images/apartment-living.jpg');
    insertInv.run(p1, unitId, 'Refrigerator', 'Appliances', 1, 'Good', 510, '2026-01-20', 'Kitchen', '/images/apartment-kitchen.jpg');
    insertInv.run(p1, unitId, 'Bed', 'Furniture', 2, 'Good', 680, '2026-01-20', 'Bedrooms', '/images/apartment-bedroom.jpg');
    insertInv.run(p1, unitId, 'Keys', 'Access', 2, 'Good', 25, '2026-01-20', 'Entrance', '/images/apartment-living.jpg');
  }

  // Check-in Inspection for A-101
  db.prepare(`
    INSERT INTO inspections (
      contract_id, unit_id, resident_id, type, inspection_date,
      electricity_reading, water_reading, meter_photo_url, room_photos_json,
      inventory_checklist_json, keys_count, resident_signature, staff_name, notes
    ) VALUES (?, ?, ?, 'Check-in', '2026-07-01', 1050, 72, '/images/apartment-kitchen.jpg', ?, ?, 2, 'Mohamed Ahmed', 'Hodan Ali', 'All furniture & appliances verified in excellent condition.' )
  `).run(
    c1,
    uA101,
    rMohamed,
    aptPhotos,
    JSON.stringify(
      a101Inventory.map(([item_name, , quantity, condition]) => ({
        item_name,
        quantity,
        condition,
      }))
    )
  );

  // 8. Utility Rates & Meter Readings (Matches Section 5 & Section 13 exact numbers!)
  db.prepare(`
    INSERT INTO utility_rates (property_id, electricity_rate, water_rate, effective_from, updated_by)
    VALUES (?, 0.50, 2.00, '2026-01-01', 'Abdirahman Farah (Owner)'),
           (?, 0.55, 2.20, '2026-01-01', 'Abdirahman Farah (Owner)')
  `).run(p1, p2);

  // 9. Invoices, Items, Payments (Matches Section 13 INV-000125 for Mohamed Ahmed!)
  const insertInvoice = db.prepare(`
    INSERT INTO invoices (
      invoice_number, property_id, resident_id, unit_id, contract_id,
      period_label, issue_date, due_date, invoice_type, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const inv125 = Number(
    insertInvoice.run(
      'INV-000125', p1, rMohamed, uA101, c1,
      'December 2026', '2026-12-01', '2026-12-10', 'Monthly Rent & Services', 'Partially Paid'
    ).lastInsertRowid
  );

  const insertInvItem = db.prepare(`
    INSERT INTO invoice_items (invoice_id, category, description, quantity, unit_price, amount, is_liability)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  insertInvItem.run(inv125, 'Apartment Rent', 'Monthly Rent - Apartment A-101 (December 2026)', 1, 500, 500, 0);
  insertInvItem.run(inv125, 'Electricity', 'Electricity Meter: 1200 -> 1350 (150 kWh @ $0.50/kWh)', 150, 0.5, 75, 0);
  insertInvItem.run(inv125, 'Water', 'Water Meter: 84 -> 96 (12 m³ @ $2.00/m³)', 12, 2.0, 24, 0);
  insertInvItem.run(inv125, 'Restaurant Orders', 'Restaurant & Cafeteria Room Delivery Orders', 1, 45, 45, 0);
  insertInvItem.run(inv125, 'Airport Pickup', 'Aden Adde International Airport Pickup', 1, 20, 20, 0);
  insertInvItem.run(inv125, 'Gas Refill', 'Kitchen Gas Cylinder Refill (12kg)', 1, 25, 25, 0);
  insertInvItem.run(inv125, 'Cleaning Service', 'Deep Apartment Cleaning & Linen Change', 1, 15, 15, 0);

  db.prepare(`
    INSERT INTO payments (receipt_number, property_id, invoice_id, resident_id, amount, method, reference_code, payment_date, recorded_by, notes)
    VALUES ('RCP-000841', ?, ?, ?, 500, 'EVC Plus', 'EVC-7741902', '2026-12-02', 'Yusuf Hassan', 'Monthly base rent received via EVC Plus')
  `).run(p1, inv125, rMohamed);

  recalculateInvoice(inv125);

  // Meter Reading linked to INV-000125
  db.prepare(`
    INSERT INTO meter_readings (
      property_id, unit_id, contract_id, resident_id, reading_date, period_label,
      electricity_prev, electricity_curr, electricity_rate_applied, electricity_amount,
      water_prev, water_curr, water_rate_applied, water_amount, meter_photo_url, reader_name, invoice_id
    ) VALUES (?, ?, ?, ?, '2026-12-01', 'December 2026', 1200, 1350, 0.50, 75.00, 84, 96, 2.00, 24.00, '/images/apartment-kitchen.jpg', 'Eng. Liban Jama', ?)
  `).run(p1, uA101, c1, rMohamed, inv125);

  // Paid Invoice for Halima Hassan (A-102)
  const inv124 = Number(
    insertInvoice.run(
      'INV-000124', p1, rHalima, uA102, c2,
      'December 2026', '2026-12-01', '2026-12-10', 'Monthly Rent & Services', 'Paid'
    ).lastInsertRowid
  );
  insertInvItem.run(inv124, 'Apartment Rent', 'Monthly Rent - Apartment A-102 (December 2026)', 1, 600, 600, 0);
  insertInvItem.run(inv124, 'Electricity', 'Electricity Meter: 820 -> 940 (120 kWh @ $0.50/kWh)', 120, 0.5, 60, 0);
  insertInvItem.run(inv124, 'Water', 'Water Meter: 45 -> 55 (10 m³ @ $2.00/m³)', 10, 2.0, 20, 0);
  db.prepare(`
    INSERT INTO payments (receipt_number, property_id, invoice_id, resident_id, amount, method, reference_code, payment_date, recorded_by, notes)
    VALUES ('RCP-000840', ?, ?, ?, 680, 'Bank Transfer', 'IBS-994021', '2026-12-02', 'Yusuf Hassan', 'Full settlement via Bank Transfer')
  `).run(p1, inv124, rHalima);
  recalculateInvoice(inv124);

  // 10. Office Bookings
  db.prepare(`
    INSERT INTO office_bookings (
      booking_code, property_id, unit_id, customer_name, customer_phone, customer_email,
      company_name, rate_type, start_datetime, end_datetime, extra_services_json,
      base_amount, extras_amount, total_amount, payment_status, status
    ) VALUES
      ('OBK-2026-01', ?, ?, 'Dahir Osman', '+252 61 400 9988', 'dahir@hornconsult.so', 'Horn Strategy Consulting', 'daily', '2026-12-08T08:00', '2026-12-08T17:00', '{"internet":true,"printing":true,"refreshments":false}', 55, 10, 65, 'Paid', 'Confirmed'),
      ('OBK-2026-02', ?, ?, 'Nadia Ali', '+252 61 322 1199', 'nadia@somtech.so', 'SomTech Digital', 'hourly', '2026-12-09T10:00', '2026-12-09T13:00', '{"internet":true,"printing":false,"refreshments":true}', 75, 15, 90, 'Paid', 'Confirmed')
  `).run(p1, uO301, p1, uO302);

  // 11. Restaurant Settings, Menu & Orders
  db.prepare(`
    INSERT INTO restaurant_settings (property_id, is_open, open_time, close_time, allow_charge_to_apartment_default)
    VALUES (?, 1, '06:30', '23:00', 1), (?, 1, '07:00', '22:30', 1)
  `).run(p1, p2);

  const insertMenu = db.prepare(`
    INSERT INTO menu_items (property_id, name, name_so, category, price, available, image_url, description)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?)
  `);

  insertMenu.run(p1, 'Jowhara Royal Breakfast Platter', 'Quraacda Boqortooyada Jowhara', 'Breakfast', 12.0, '/images/restaurant-dining.svg', 'Canjeero, suqaar, eggs, fresh mango juice & Somali spiced chai.');
  insertMenu.run(p1, 'Avocado & Poached Egg Toast', 'Rooti Avokaado & Ukun', 'Breakfast', 9.5, '/images/restaurant-dining.svg', 'Artisan sourdough toast, poached eggs, olive oil & herbs.');
  insertMenu.run(p1, 'Grilled Somali Chicken & Basmati Rice', 'Digaag Duban & Bariis Basmati', 'Lunch & Dinner', 15.0, '/images/restaurant-dining.svg', 'Spiced charcoal-grilled chicken quarter with fragrant rice & salad.');
  insertMenu.run(p1, 'Fresh Indian Ocean Kingfish Steak', 'Kalluun Jeed Duban', 'Lunch & Dinner', 18.0, '/images/restaurant-dining.svg', 'Pan-seared local kingfish with lemon butter sauce & roasted vegetables.');
  insertMenu.run(p1, 'Spiced Somali Chai Pot', 'Shaah Xawaash Leh (Baraad)', 'Cafeteria', 3.5, '/images/restaurant-dining.svg', 'Aromatic cardamom & cinnamon black tea pot for 2.');
  insertMenu.run(p1, 'Iced Caramel Latte', 'Kofi Qabow oo Karamel Leh', 'Beverages', 4.5, '/images/restaurant-dining.svg', 'Double espresso over ice with steamed milk and caramel drizzle.');

  db.prepare(`
    INSERT INTO food_orders (order_number, property_id, unit_id, resident_id, items_json, total_amount, payment_method, payment_status, invoice_id, status, notes)
    VALUES
      ('ORD-2026-411', ?, ?, ?, '[{"name":"Grilled Somali Chicken & Basmati Rice","qty":2,"price":15},{"name":"Spiced Somali Chai Pot","qty":1,"price":3.5}]', 33.5, 'Charge to Apartment', 'Billed to Invoice', ?, 'Delivered', 'Extra chili sauce please'),
      ('ORD-2026-412', ?, ?, ?, '[{"name":"Jowhara Royal Breakfast Platter","qty":1,"price":12},{"name":"Iced Caramel Latte","qty":1,"price":4.5}]', 16.5, 'EVC Plus', 'Paid', NULL, 'Preparing', 'Deliver to A-102 balcony')
  `).run(p1, uA101, rMohamed, inv125, p1, uA102, rHalima);

  // 12. Airport Transfers
  db.prepare(`
    INSERT INTO airport_transfers (
      transfer_code, property_id, unit_id, resident_id, service_type,
      flight_number, airline, arrival_datetime, passengers, luggage,
      vehicle_type, driver_name, service_charge, status, billed_to_invoice_id
    ) VALUES
      ('TRF-2026-081', ?, ?, ?, 'Pickup', 'ET376', 'Ethiopian Airlines', '2026-12-03T13:15', 1, 2, 'Executive Sedan', 'Mahad Abdulle', 20, 'Completed', ?),
      ('TRF-2026-082', ?, ?, ?, 'Drop-off', 'KQ363', 'Kenya Airways', '2026-12-12T08:45', 2, 3, 'SUV 4x4', 'Mahad Abdulle', 25, 'Confirmed', NULL)
  `).run(p1, uA101, rMohamed, inv125, p1, uA102, rHalima);

  // 13. Service Tickets (Gas, Drinking Water, Housekeeping, Maintenance, Internet)
  db.prepare(`
    INSERT INTO service_tickets (
      ticket_number, property_id, unit_id, resident_id, category, title,
      description, priority, fee_amount, assigned_staff, status, billed_to_invoice_id
    ) VALUES
      ('TKT-2026-201', ?, ?, ?, 'Gas Refill', '12kg Kitchen Gas Cylinder Refill', 'Replaced empty cylinder and checked regulator safety.', 'Normal', 25, 'Eng. Liban Jama', 'Completed', ?),
      ('TKT-2026-202', ?, ?, ?, 'Housekeeping', 'Weekly Deep Clean & Bed Linen Change', 'Full apartment sanitization and fresh sheets.', 'Normal', 15, 'Sacdiya Mohamed', 'Completed', ?),
      ('TKT-2026-203', ?, ?, ?, 'Maintenance', 'Living Room AC Filter Service', 'AC airflow slightly weak in afternoon hours.', 'Urgent', 0, 'Eng. Liban Jama', 'In Progress', NULL),
      ('TKT-2026-204', ?, ?, ?, 'Drinking Water', '2x 20L Mineral Water Dispenser Bottles', 'Deliver to Apartment A-102 kitchen.', 'Normal', 6, 'Sacdiya Mohamed', 'Open', NULL)
  `).run(p1, uA101, rMohamed, inv125, p1, uA101, rMohamed, inv125, p1, uA101, rMohamed, p1, uA102, rHalima);

  // 14. Tour Packages & Bookings (All 6 from Section 11!)
  const insertPkg = db.prepare(`
    INSERT INTO tour_packages (name, name_so, duration_label, price, is_custom, description, image_url)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const pkgCity = Number(insertPkg.run('City Tour', 'Dalxiiska Magaalada', '3 Hours', 30, 0, 'Guided heritage tour of Hamar Weyne, Peace Garden, and Coastal Promenade.', '/images/coastal-tour.jpg').lastInsertRowid);
  insertPkg.run('Half-Day Tour', 'Dalxiis Nus-Maalin ah', '4–5 Hours', 50, 0, 'Lido Beach, Historic Lighthouse, Bakara craft market, and oceanfront lunch stop.', '/images/coastal-tour.jpg');
  insertPkg.run('Full-Day Tour', 'Dalxiis Maalin Buuxa ah', '8 Hours', 80, 0, 'Full coastal & cultural excursion with dedicated SUV, guide, and refreshments.', '/images/coastal-tour.jpg');
  insertPkg.run('Private Guide', 'Hage Gaar ah', 'Full Day', 40, 0, 'Experienced bilingual local guide for business visits or cultural exploration.', '/images/coastal-tour.jpg');
  insertPkg.run('Car with Driver', 'Gaari & Darawal Gaar ah', 'Full Day', 70, 0, 'Air-conditioned SUV or executive sedan with vetted security-cleared driver.', '/images/coastal-tour.jpg');
  insertPkg.run('Customized Tour', 'Dalxiis Gaar ah oo La Habeeyey', 'Custom', 0, 1, 'Tailored itinerary, destinations, schedule, and security escort as agreed.', '/images/coastal-tour.jpg');

  db.prepare(`
    INSERT INTO tour_bookings (
      booking_code, property_id, unit_id, resident_id, package_id, package_name,
      tour_date, tour_time, destinations, passengers, vehicle_type, guide_driver,
      total_price, security_cleared, status
    ) VALUES ('TOR-2026-014', ?, ?, ?, ?, 'City Tour', '2026-12-11', '09:30', 'Lido Beach, Hamar Weyne Old Quarter, Peace Garden', 2, 'SUV 4x4', 'Mahad Abdulle', 30, 1, 'Confirmed')
  `).run(p1, uA101, rMohamed, pkgCity);

  // 15. Expenses (Finance & AP — Section 13)
  db.prepare(`
    INSERT INTO expenses (voucher_number, property_id, category, vendor_name, description, amount, expense_date, payment_status, payment_method, recorded_by)
    VALUES
      ('EXP-2026-101', ?, 'Electricity Expenses', 'BECO Power Utility', 'Building master meter & solar hybrid power bill', 1450, '2026-12-01', 'Paid', 'Bank Transfer', 'Yusuf Hassan'),
      ('EXP-2026-102', ?, 'Water Expenses', 'Mogadishu Clean Water Co.', 'Monthly clean water supply tankers & treatment', 420, '2026-12-01', 'Paid', 'EVC Plus', 'Yusuf Hassan'),
      ('EXP-2026-103', ?, 'Staff Salaries', 'Jowhara Payroll', 'December hospitality & maintenance staff payroll', 3800, '2026-12-05', 'Payable', 'Bank Transfer', 'Yusuf Hassan'),
      ('EXP-2026-104', ?, 'Restaurant Purchases', 'KM4 Fresh Produce Market', 'Daily kitchen groceries, meat, fish & spices', 680, '2026-12-04', 'Paid', 'Cash', 'Fartun Omar'),
      ('EXP-2026-105', ?, 'Maintenance Expenses', 'CoolAir HVAC Services', 'AC refrigerant & spare parts for A-202', 260, '2026-12-06', 'Payable', 'Bank Transfer', 'Eng. Liban Jama')
  `).run(p1, p1, p1, p1, p1);

  // 16. Notifications & Audit Logs
  db.prepare(`
    INSERT INTO notifications (property_id, recipient_type, recipient_name, recipient_contact, channel, trigger_type, message, status)
    VALUES
      (?, 'Resident', 'Mohamed Ahmed', '+252 61 774 1122', 'WhatsApp', 'Utility Invoice', 'Invoice INV-000125 generated for December 2026. Outstanding balance: $204.00.', 'Sent'),
      (?, 'Applicant', 'Abdirizak Yusuf Duale', '+252 61 901 4455', 'SMS', 'Application Received', 'Your rental application APP-2026-002 for Apartment A-203 has been received and is under review.', 'Sent'),
      (?, 'Resident', 'Halima Hassan', '+252 61 882 3344', 'WhatsApp', 'Airport Pickup', 'Driver Mahad Abdulle confirmed for Drop-off transfer TRF-2026-082 on 2026-12-12.', 'Sent')
  `).run(p1, p1, p1);

  db.prepare(`
    INSERT INTO audit_logs (actor_name, actor_role, action, entity_type, entity_id, details)
    VALUES
      ('Abdirahman Farah (Owner)', 'Super Admin', 'SYSTEM_INITIALIZED', 'Property', 'JOWHARA-KM4', 'Initialized Jowhara Apartments multi-property hospitality platform with encrypted ID vault and historical utility billing.'),
      ('Yusuf Hassan', 'Accountant', 'PAYMENT_RECORDED', 'Invoice', 'INV-000125', 'Recorded $500.00 EVC Plus payment (RCP-000841) for Mohamed Ahmed.'),
      ('Amina Warsame', 'Property Manager', 'APPLICATION_REVIEWED', 'Application', 'APP-2026-003', 'Approved application and generated rent & deposit invoice for Suleiman Omar Gedi.')
  `).run();

  // 17. Phase 3 Smart Devices (Smart Locks & Smart Meters)
  db.prepare(`
    INSERT INTO smart_devices (property_id, unit_id, device_type, serial_number, status, active_pin, last_reading)
    VALUES
      (?, ?, 'Smart Lock', 'SLK-A101-8801', 'Online', '482910', 0),
      (?, ?, 'Smart Electric Meter', 'SEM-A101-2201', 'Online', '', 1350),
      (?, ?, 'Smart Water Meter', 'SWM-A101-3301', 'Online', '', 96),
      (?, ?, 'Smart Lock', 'SLK-A203-8802', 'Online', '', 0),
      (?, ?, 'Smart Lock', 'SLK-O301-8803', 'Online', '719204', 0)
  `).run(p1, uA101, p1, uA101, p1, uA101, p1, uA203, p1, uO301);

  // 18. Security Visitor Gate Logs
  db.prepare(`
    INSERT INTO visitor_logs (property_id, unit_id, visitor_name, visitor_phone, id_number, badge_number, purpose, cleared_by, status)
    VALUES
      (?, ?, 'Faysal Barre', '+252 61 441 9022', 'NID-448102', 'VIS-014', 'Business Meeting with Mohamed Ahmed', 'Capt. Warsame Shire', 'Checked In')
  `).run(p1, uA101);
}
