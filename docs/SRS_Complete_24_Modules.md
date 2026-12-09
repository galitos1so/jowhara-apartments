# Software Requirements Specification (SRS)
## Integrated Furnished Apartment & Serviced Office Management System
**System Name:** Jowhara Apartments — Property & Hospitality Management System  
**Architecture:** Multi-Property Web Application (Customer Website, Resident Portal, Admin & Staff Dashboard)  
**Languages:** Bilingual English (`en`) & Somali (`so`)  
**Stack:** React 19 + TypeScript + Tailwind CSS v4 | Node.js 24 + Express 5 + SQLite (`node:sqlite`)

---

## 1. System Overview & 3 Major Interfaces
1. **Customer Website (`/`)** — Public listing of furnished apartments and serviced offices, date availability search, photo & inventory previews, online 2-part Rental Application (Tenant + Guarantor + Optional Airport Transfer), 10-step Application Status Tracker, and conflict-free Serviced Office Reservation Calendar.
2. **Resident Portal (`/portal`)** — Authenticated mobile-first self-service portal displaying outstanding balances, monthly rent & utility meter breakdowns, Restaurant & Cafeteria digital menu & live order tracker (`Charge to Apartment` or direct payment), Airport Transfers, Gas Refill & Drinking Water, Housekeeping & Laundry, Maintenance & Internet Support (with photo upload), Emergency Assistance, City Tours & Transport (6 packages), Itemized Invoices & Receipts, Lease Contract & Handover records, and Profile / 2FA security.
3. **Admin & Staff Dashboard (`/admin`)** — Role-based control center for all 10 staff roles covering Multi-Property Management, Unit & Office Register, 10-Step Application Onboarding, Side-by-Side Check-in vs Check-out Comparison & Final Settlement, Electricity & Water Utility Billing (with historical rate preservation), Furniture Inventory & Damage Cost Recovery, Double-Entry-Aligned Finance & Accounting, Restaurant KDS, Dispatch & Tickets, 15 Official Printable/Word Forms, 13 Reports (CSV/Print), Automated 15-Sheet Excel Workbook Export, Smart Lock / Smart Meter Phase 3 Foundations, Automated Reminders, Staff RBAC & Audit Logs.

---

## 2. All 24 Modules & Implementation Matrix

| No. | Module | Phase | Implementation |
| --- | --- | --- | --- |
| 1 | Public Website | Phase 1 | `src/pages/public/CustomerWebsite.tsx` |
| 2 | Apartment Management | Phase 1 | `units` table (`category='apartment'`), `AdminUnitsPanel` |
| 3 | Office Management | Phase 1 | `units` table (`category='office'`), `office_bookings` |
| 4 | Online Booking & Application | Phase 1 | `POST /api/public/applications`, 10-step tracker |
| 5 | Tenant & Guarantor Management | Phase 1 | `residents` & `guarantors` tables with encrypted IDs |
| 6 | Contract Management | Phase 1 | `contracts` table, start/end, renewal & expiry alerts |
| 7 | Deposit Management | Phase 1 | `deposit_ledger` (Trust Liability accounting) |
| 8 | Check-in & Check-out | Phase 1 | `inspections` table, side-by-side comparison & settlement |
| 9 | Electricity & Water Billing | Phase 1 | `utility_rates` + `meter_readings` (rate snapshotting) |
| 10 | Finance & Accounting | Phase 1 | `invoices`, `invoice_items`, `payments`, `credit_debit_notes`, `expenses`, P&L, AR/AP, Cashbook |
| 11 | Furniture & Inventory | Phase 1 | `inventory_items` register per unit |
| 12 | Damage Management | Phase 1 | `damage_reports` with Invoice or Security Deposit recovery |
| 13 | Resident Portal | Phase 1 | `src/pages/portal/ResidentPortal.tsx` & `/api/portal/*` |
| 14 | Maintenance & Support | Phase 1 | `service_tickets` with ticket IDs, priority & photo evidence |
| 15 | Restaurant & Cafeteria | Phase 2 | `menu_items`, `restaurant_settings`, `food_orders` KDS |
| 16 | Gas & Water Ordering | Phase 2 | `service_tickets` (`Gas Refill`, `Drinking Water`) |
| 17 | Housekeeping & Laundry | Phase 2 | `service_tickets` (`Housekeeping`, `Laundry`) |
| 18 | Airport Transfer | Phase 2 | `airport_transfers` (pre-booking or portal dispatch) |
| 19 | Tours & Transport | Phase 2 | `tour_packages` (6 packages) & `tour_bookings` |
| 20 | Payment Integration | Phase 1 | `EVC Plus`, `eDahab`, `ZAAD`, `Bank Transfer`, `Cash`, `Card` |
| 21 | Automatic Notifications | Phase 1 | `notifications` table + automated sweep triggers |
| 22 | Reports & Analytics | Phase 1 | All 13 management reports + CSV / Print + 15-Sheet `.xlsx` |
| 23 | Staff & User Permissions | Phase 1 | 10 RBAC roles, scoped UI & API guards |
| 24 | Security & Audit Logs | Phase 1 | `scrypt` passwords, AES-256-GCM PII, 2FA, `audit_logs`, JSON backup |
| + | Phase 3 Readiness | Phase 3 | Multi-property schema, `smart_devices` (Smart Lock PINs & Smart Meter sync) |

---

## 3. Core Data Model & Accounting Rules
1. **Security Deposit Liability Isolation:** Invoice items for `Security Deposit` carry `is_liability = 1`. Dashboard Revenue and the Profit & Loss report strictly query `WHERE is_liability = 0` so deposits held in trust never inflate income.
2. **Historical Utility Rate Preservation:** Each `meter_readings` row snapshots `electricity_rate_applied` and `water_rate_applied` at billing time, and invoice items store computed `unit_price` and `amount`. Updating rates in `utility_rates` appends a new effective row without touching historical bills.
3. **Serviced Office Conflict Guard:** Every office reservation enforces `newStart < existingEnd AND newEnd > existingStart` across all non-cancelled bookings, returning `HTTP 409` on overlap.
4. **Encrypted PII & Audit Trail:** Tenant and guarantor ID/Passport numbers are encrypted using AES-256-GCM (`id_number_encrypted`) and stored masked (`id_number_masked`). Decryption via `?reveal=1` is restricted to `Super Admin`, `Property Manager`, `Receptionist`, and `Security`, and writes an immutable `VIEWED_SENSITIVE_ID` audit log entry.
