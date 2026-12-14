import path from 'node:path';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

let dbInstance: DatabaseSync | null = null;
let activeDbPath: string =
  process.env.DB_PATH ||
  (process.env.VERCEL ? '/tmp/jowhara-pms.sqlite' : path.join(process.cwd(), 'data', 'pms.sqlite'));

export function setDbPath(customPath: string) {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
  activeDbPath = customPath;
}

export function getDbPath(): string {
  return activeDbPath;
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  if (activeDbPath !== ':memory:') {
    const dir = path.dirname(activeDbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
  dbInstance = new DatabaseSync(activeDbPath);
  dbInstance.exec('PRAGMA foreign_keys = ON;');
  if (activeDbPath !== ':memory:') {
    dbInstance.exec('PRAGMA journal_mode = WAL;');
  }
  initSchema(dbInstance);
  return dbInstance;
}

export function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export function initSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS properties (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      name_so TEXT NOT NULL,
      city TEXT NOT NULL,
      address TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      total_floors INTEGER NOT NULL DEFAULT 4,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS units (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
      unit_number TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('apartment', 'office')),
      sub_type TEXT NOT NULL,
      tier TEXT NOT NULL DEFAULT 'Normal',
      floor INTEGER NOT NULL DEFAULT 1,
      location_wing TEXT NOT NULL DEFAULT 'Main Wing',
      bedrooms INTEGER NOT NULL DEFAULT 0,
      bathrooms INTEGER NOT NULL DEFAULT 1,
      max_occupants INTEGER NOT NULL DEFAULT 2,
      hourly_rate REAL NOT NULL DEFAULT 0,
      daily_rate REAL NOT NULL DEFAULT 0,
      weekly_rate REAL NOT NULL DEFAULT 0,
      monthly_rate REAL NOT NULL DEFAULT 0,
      security_deposit REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Available' CHECK(status IN ('Available', 'Occupied', 'Reserved', 'Cleaning', 'Maintenance')),
      available_from TEXT,
      next_available_date TEXT,
      amenities_json TEXT NOT NULL DEFAULT '[]',
      photos_json TEXT NOT NULL DEFAULT '[]',
      description_en TEXT NOT NULL DEFAULT '',
      description_so TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(property_id, unit_number)
    );

    CREATE TABLE IF NOT EXISTS staff_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      two_factor_enabled INTEGER NOT NULL DEFAULT 0,
      two_factor_code TEXT NOT NULL DEFAULT '123456',
      allowed_tabs_json TEXT NOT NULL DEFAULT '[]',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS staff_roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      priority INTEGER NOT NULL DEFAULT 10,
      allowed_tabs_json TEXT NOT NULL DEFAULT '[]',
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS residents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      full_name TEXT NOT NULL,
      photo_url TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL,
      whatsapp TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      nationality TEXT NOT NULL,
      id_type TEXT NOT NULL DEFAULT 'Passport',
      id_number_encrypted TEXT NOT NULL,
      id_number_masked TEXT NOT NULL,
      id_document_url TEXT NOT NULL DEFAULT '',
      current_address TEXT NOT NULL,
      workplace TEXT NOT NULL,
      emergency_contact TEXT NOT NULL,
      portal_username TEXT UNIQUE,
      password_hash TEXT,
      charge_to_apartment_allowed INTEGER NOT NULL DEFAULT 1,
      two_factor_enabled INTEGER NOT NULL DEFAULT 0,
      two_factor_code TEXT NOT NULL DEFAULT '123456',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS guarantors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      id_number_encrypted TEXT NOT NULL,
      id_number_masked TEXT NOT NULL,
      id_document_url TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL,
      relationship TEXT NOT NULL,
      consent_confirmed INTEGER NOT NULL DEFAULT 1,
      consent_timestamp TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ref_code TEXT NOT NULL UNIQUE,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      unit_id INTEGER NOT NULL REFERENCES units(id),
      resident_id INTEGER REFERENCES residents(id),
      guarantor_id INTEGER REFERENCES guarantors(id),
      full_name TEXT NOT NULL,
      photo_url TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      nationality TEXT NOT NULL,
      id_type TEXT NOT NULL DEFAULT 'National ID',
      id_number_encrypted TEXT NOT NULL,
      id_number_masked TEXT NOT NULL,
      id_document_url TEXT NOT NULL DEFAULT '',
      current_address TEXT NOT NULL,
      workplace TEXT NOT NULL,
      emergency_contact TEXT NOT NULL,
      move_in_date TEXT NOT NULL,
      lease_duration_months INTEGER NOT NULL DEFAULT 1,
      occupants_count INTEGER NOT NULL DEFAULT 1,
      co_occupants_json TEXT NOT NULL DEFAULT '[]',
      guarantor_name TEXT NOT NULL,
      guarantor_phone TEXT NOT NULL,
      guarantor_id_encrypted TEXT NOT NULL,
      guarantor_id_masked TEXT NOT NULL,
      guarantor_id_doc_url TEXT NOT NULL DEFAULT '',
      guarantor_address TEXT NOT NULL,
      guarantor_relationship TEXT NOT NULL,
      guarantor_consent INTEGER NOT NULL DEFAULT 1,
      airport_pickup_requested INTEGER NOT NULL DEFAULT 0,
      airport_pickup_json TEXT NOT NULL DEFAULT '{}',
      workflow_step INTEGER NOT NULL DEFAULT 4,
      status TEXT NOT NULL DEFAULT 'Pending Review',
      rejection_reason TEXT NOT NULL DEFAULT '',
      reviewed_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS contracts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      contract_number TEXT NOT NULL UNIQUE,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      unit_id INTEGER NOT NULL REFERENCES units(id),
      resident_id INTEGER NOT NULL REFERENCES residents(id),
      application_id INTEGER REFERENCES applications(id),
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      billing_cycle TEXT NOT NULL DEFAULT 'monthly',
      rent_amount REAL NOT NULL,
      security_deposit_amount REAL NOT NULL,
      deposit_status TEXT NOT NULL DEFAULT 'Pending',
      signed_by_resident INTEGER NOT NULL DEFAULT 0,
      signed_at TEXT,
      rules_accepted INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'Draft',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS office_bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_code TEXT NOT NULL UNIQUE,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      unit_id INTEGER NOT NULL REFERENCES units(id),
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      customer_email TEXT NOT NULL DEFAULT '',
      company_name TEXT NOT NULL DEFAULT '',
      customer_id_number TEXT NOT NULL DEFAULT '',
      customer_id_doc_url TEXT NOT NULL DEFAULT '',
      rate_type TEXT NOT NULL CHECK(rate_type IN ('hourly', 'daily', 'weekly', 'monthly')),
      start_datetime TEXT NOT NULL,
      end_datetime TEXT NOT NULL,
      extra_services_json TEXT NOT NULL DEFAULT '{}',
      base_amount REAL NOT NULL,
      extras_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'Unpaid',
      status TEXT NOT NULL DEFAULT 'Confirmed',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS inspections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      contract_id INTEGER NOT NULL REFERENCES contracts(id),
      unit_id INTEGER NOT NULL REFERENCES units(id),
      resident_id INTEGER NOT NULL REFERENCES residents(id),
      type TEXT NOT NULL CHECK(type IN ('Check-in', 'Check-out')),
      inspection_date TEXT NOT NULL,
      electricity_reading REAL NOT NULL DEFAULT 0,
      water_reading REAL NOT NULL DEFAULT 0,
      meter_photo_url TEXT NOT NULL DEFAULT '',
      room_photos_json TEXT NOT NULL DEFAULT '[]',
      inventory_checklist_json TEXT NOT NULL DEFAULT '[]',
      keys_count INTEGER NOT NULL DEFAULT 2,
      resident_signature TEXT NOT NULL DEFAULT '',
      staff_name TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      final_settlement_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS utility_rates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      electricity_rate REAL NOT NULL DEFAULT 0.50,
      water_rate REAL NOT NULL DEFAULT 2.00,
      effective_from TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS meter_readings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      unit_id INTEGER NOT NULL REFERENCES units(id),
      contract_id INTEGER REFERENCES contracts(id),
      resident_id INTEGER REFERENCES residents(id),
      reading_date TEXT NOT NULL,
      period_label TEXT NOT NULL,
      electricity_prev REAL NOT NULL,
      electricity_curr REAL NOT NULL,
      electricity_rate_applied REAL NOT NULL,
      electricity_amount REAL NOT NULL,
      water_prev REAL NOT NULL,
      water_curr REAL NOT NULL,
      water_rate_applied REAL NOT NULL,
      water_amount REAL NOT NULL,
      meter_photo_url TEXT NOT NULL DEFAULT '',
      reader_name TEXT NOT NULL,
      invoice_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS inventory_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      unit_id INTEGER NOT NULL REFERENCES units(id) ON DELETE CASCADE,
      item_name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Furniture',
      quantity INTEGER NOT NULL DEFAULT 1,
      condition TEXT NOT NULL DEFAULT 'Good' CHECK(condition IN ('Good', 'Fair', 'Damaged', 'Missing')),
      purchase_price REAL NOT NULL DEFAULT 0,
      purchase_date TEXT NOT NULL DEFAULT '',
      location_detail TEXT NOT NULL DEFAULT '',
      photo_url TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS damage_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_number TEXT NOT NULL UNIQUE,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      unit_id INTEGER NOT NULL REFERENCES units(id),
      resident_id INTEGER REFERENCES residents(id),
      contract_id INTEGER REFERENCES contracts(id),
      inventory_item_id INTEGER REFERENCES inventory_items(id),
      description TEXT NOT NULL,
      photo_url TEXT NOT NULL DEFAULT '',
      repair_cost REAL NOT NULL DEFAULT 0,
      responsibility_evidence TEXT NOT NULL DEFAULT '',
      recovery_method TEXT NOT NULL DEFAULT 'Pending' CHECK(recovery_method IN ('Invoice', 'Security Deposit', 'Pending')),
      invoice_id INTEGER,
      status TEXT NOT NULL DEFAULT 'Open',
      reported_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_number TEXT NOT NULL UNIQUE,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      resident_id INTEGER REFERENCES residents(id),
      unit_id INTEGER REFERENCES units(id),
      contract_id INTEGER REFERENCES contracts(id),
      period_label TEXT NOT NULL,
      issue_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      subtotal REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      amount_paid REAL NOT NULL DEFAULT 0,
      balance_due REAL NOT NULL DEFAULT 0,
      invoice_type TEXT NOT NULL DEFAULT 'Monthly Rent & Services',
      status TEXT NOT NULL DEFAULT 'Unpaid',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invoice_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 1,
      unit_price REAL NOT NULL DEFAULT 0,
      amount REAL NOT NULL DEFAULT 0,
      is_liability INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_number TEXT NOT NULL UNIQUE,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      invoice_id INTEGER NOT NULL REFERENCES invoices(id),
      resident_id INTEGER REFERENCES residents(id),
      amount REAL NOT NULL,
      method TEXT NOT NULL CHECK(method IN ('EVC Plus', 'eDahab', 'ZAAD', 'Bank Transfer', 'Cash', 'Card')),
      reference_code TEXT NOT NULL DEFAULT '',
      payment_date TEXT NOT NULL,
      recorded_by TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS credit_debit_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      note_number TEXT NOT NULL UNIQUE,
      note_type TEXT NOT NULL CHECK(note_type IN ('Credit Note', 'Debit Note')),
      property_id INTEGER NOT NULL REFERENCES properties(id),
      invoice_id INTEGER NOT NULL REFERENCES invoices(id),
      resident_id INTEGER REFERENCES residents(id),
      amount REAL NOT NULL,
      reason TEXT NOT NULL,
      issued_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      voucher_number TEXT NOT NULL UNIQUE,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      category TEXT NOT NULL,
      vendor_name TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      amount REAL NOT NULL,
      expense_date TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'Paid' CHECK(payment_status IN ('Paid', 'Payable')),
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      recorded_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS deposit_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      contract_id INTEGER NOT NULL REFERENCES contracts(id),
      resident_id INTEGER NOT NULL REFERENCES residents(id),
      transaction_type TEXT NOT NULL CHECK(transaction_type IN ('Collected', 'Damage Deduction', 'Utility Deduction', 'Rent Deduction', 'Refunded')),
      amount REAL NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS restaurant_settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL UNIQUE REFERENCES properties(id),
      is_open INTEGER NOT NULL DEFAULT 1,
      open_time TEXT NOT NULL DEFAULT '06:30',
      close_time TEXT NOT NULL DEFAULT '23:00',
      allow_charge_to_apartment_default INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      name TEXT NOT NULL,
      name_so TEXT NOT NULL,
      category TEXT NOT NULL,
      price REAL NOT NULL,
      available INTEGER NOT NULL DEFAULT 1,
      image_url TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS food_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      unit_id INTEGER NOT NULL REFERENCES units(id),
      resident_id INTEGER REFERENCES residents(id),
      items_json TEXT NOT NULL,
      total_amount REAL NOT NULL,
      payment_method TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'Unpaid',
      invoice_id INTEGER,
      status TEXT NOT NULL DEFAULT 'Placed' CHECK(status IN ('Placed', 'Received', 'Preparing', 'Delivered', 'Cancelled')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS airport_transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transfer_code TEXT NOT NULL UNIQUE,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      unit_id INTEGER REFERENCES units(id),
      resident_id INTEGER REFERENCES residents(id),
      application_id INTEGER REFERENCES applications(id),
      service_type TEXT NOT NULL CHECK(service_type IN ('Pickup', 'Drop-off')),
      flight_number TEXT NOT NULL,
      airline TEXT NOT NULL,
      arrival_datetime TEXT NOT NULL,
      passengers INTEGER NOT NULL DEFAULT 1,
      luggage INTEGER NOT NULL DEFAULT 1,
      vehicle_type TEXT NOT NULL DEFAULT 'Executive Sedan',
      driver_name TEXT NOT NULL DEFAULT '',
      service_charge REAL NOT NULL DEFAULT 20,
      status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending', 'Confirmed', 'Completed', 'Cancelled')),
      billed_to_invoice_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS service_tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_number TEXT NOT NULL UNIQUE,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      unit_id INTEGER NOT NULL REFERENCES units(id),
      resident_id INTEGER REFERENCES residents(id),
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'Normal' CHECK(priority IN ('Normal', 'Urgent', 'Emergency')),
      fee_amount REAL NOT NULL DEFAULT 0,
      assigned_staff TEXT NOT NULL DEFAULT '',
      photo_url TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Open' CHECK(status IN ('Open', 'Assigned', 'In Progress', 'Completed', 'Closed')),
      billed_to_invoice_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tour_packages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      name_so TEXT NOT NULL,
      duration_label TEXT NOT NULL,
      price REAL NOT NULL,
      is_custom INTEGER NOT NULL DEFAULT 0,
      description TEXT NOT NULL,
      image_url TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS tour_bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_code TEXT NOT NULL UNIQUE,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      unit_id INTEGER REFERENCES units(id),
      resident_id INTEGER NOT NULL REFERENCES residents(id),
      package_id INTEGER REFERENCES tour_packages(id),
      package_name TEXT NOT NULL,
      tour_date TEXT NOT NULL,
      tour_time TEXT NOT NULL,
      destinations TEXT NOT NULL,
      passengers INTEGER NOT NULL DEFAULT 1,
      vehicle_type TEXT NOT NULL DEFAULT 'SUV 4x4',
      guide_driver TEXT NOT NULL DEFAULT '',
      total_price REAL NOT NULL,
      security_cleared INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending', 'Confirmed', 'Completed', 'Cancelled')),
      billed_to_invoice_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      recipient_type TEXT NOT NULL,
      recipient_name TEXT NOT NULL,
      recipient_contact TEXT NOT NULL,
      channel TEXT NOT NULL CHECK(channel IN ('WhatsApp', 'SMS', 'Email', 'Portal')),
      trigger_type TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Sent',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_type TEXT NOT NULL CHECK(user_type IN ('staff', 'resident')),
      user_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      two_factor_verified INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS smart_devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      unit_id INTEGER NOT NULL REFERENCES units(id),
      device_type TEXT NOT NULL CHECK(device_type IN ('Smart Lock', 'Smart Electric Meter', 'Smart Water Meter')),
      serial_number TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'Online',
      active_pin TEXT NOT NULL DEFAULT '',
      last_reading REAL NOT NULL DEFAULT 0,
      last_sync_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS visitor_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL REFERENCES properties(id),
      unit_id INTEGER NOT NULL REFERENCES units(id),
      visitor_name TEXT NOT NULL,
      visitor_phone TEXT NOT NULL,
      id_number TEXT NOT NULL DEFAULT '',
      badge_number TEXT NOT NULL DEFAULT '',
      purpose TEXT NOT NULL DEFAULT 'Resident Visit',
      time_in TEXT NOT NULL DEFAULT (datetime('now')),
      time_out TEXT,
      cleared_by TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Checked In' CHECK(status IN ('Checked In', 'Checked Out'))
    );
  `);

  // Safe schema migrations for existing SQLite databases
  const safeAlters = [
    "ALTER TABLE units ADD COLUMN tier TEXT NOT NULL DEFAULT 'Normal'",
    "ALTER TABLE staff_users ADD COLUMN allowed_tabs_json TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE office_bookings ADD COLUMN customer_id_number TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE office_bookings ADD COLUMN customer_id_doc_url TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE notifications ADD COLUMN is_read INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE staff_roles ADD COLUMN priority INTEGER NOT NULL DEFAULT 10",
  ];
  for (const sql of safeAlters) {
    try {
      db.exec(sql);
    } catch {
      // Column already exists
    }
  }
}
