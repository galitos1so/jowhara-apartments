export type Language = 'en' | 'so';

export interface Property {
  id: number;
  code: string;
  name: string;
  name_so: string;
  city: string;
  address: string;
  phone: string;
  email: string;
  total_floors: number;
}

export interface InventoryItem {
  id: number;
  property_id: number;
  unit_id: number;
  unit_number?: string;
  item_name: string;
  category: string;
  quantity: number;
  condition: 'Good' | 'Fair' | 'Damaged' | 'Missing';
  purchase_price: number;
  purchase_date: string;
  location_detail: string;
  photo_url: string;
  notes?: string;
}

export interface OfficeBookingSlot {
  id: number;
  booking_code: string;
  unit_id: number;
  unit_number?: string;
  sub_type?: string;
  customer_name?: string;
  customer_phone?: string;
  company_name?: string;
  start_datetime: string;
  end_datetime: string;
  rate_type: 'hourly' | 'daily' | 'weekly' | 'monthly';
  total_amount?: number;
  payment_status?: string;
  status: string;
}

export interface Unit {
  id: number;
  property_id: number;
  property_name?: string;
  property_name_so?: string;
  property_city?: string;
  unit_number: string;
  category: 'apartment' | 'office';
  sub_type: string;
  tier?: string;
  floor: number;
  location_wing: string;
  bedrooms: number;
  bathrooms: number;
  max_occupants: number;
  hourly_rate: number;
  daily_rate: number;
  weekly_rate: number;
  monthly_rate: number;
  security_deposit: number;
  status: 'Available' | 'Occupied' | 'Reserved' | 'Cleaning' | 'Maintenance';
  available_from: string;
  next_available_date: string;
  amenities: string[];
  photos: string[];
  description_en: string;
  description_so: string;
  inventory?: InventoryItem[];
  office_bookings?: OfficeBookingSlot[];
}

export interface AuthUser {
  id: number;
  user_type: 'staff' | 'resident';
  username: string;
  full_name: string;
  role: string;
  email?: string;
  property_id?: number;
  two_factor_enabled?: boolean;
  allowed_tabs?: string[];
}

export interface InvoiceItem {
  id: number;
  invoice_id: number;
  category: string;
  description: string;
  quantity: number;
  unit_price: number;
  amount: number;
  is_liability: number;
}

export interface PaymentRecord {
  id: number;
  receipt_number: string;
  invoice_id: number;
  invoice_number?: string;
  resident_name?: string;
  amount: number;
  method: string;
  reference_code: string;
  payment_date: string;
  recorded_by: string;
  notes: string;
}

export interface CreditDebitNote {
  id: number;
  note_number: string;
  note_type: 'Credit Note' | 'Debit Note';
  invoice_id: number;
  invoice_number?: string;
  amount: number;
  reason: string;
  issued_by: string;
  created_at: string;
}

export interface Invoice {
  id: number;
  invoice_number: string;
  property_id: number;
  property_name?: string;
  resident_id: number | null;
  resident_name?: string;
  unit_id: number | null;
  unit_number?: string;
  contract_id: number | null;
  period_label: string;
  issue_date: string;
  due_date: string;
  subtotal: number;
  total_amount: number;
  amount_paid: number;
  balance_due: number;
  invoice_type: string;
  status: string;
  items?: InvoiceItem[];
  payments?: PaymentRecord[];
  notes?: CreditDebitNote[];
}

export interface MenuItem {
  id: number;
  property_id: number;
  name: string;
  name_so: string;
  category: string;
  price: number;
  available: number;
  image_url: string;
  description: string;
}

export interface TourPackage {
  id: number;
  name: string;
  name_so: string;
  duration_label: string;
  price: number;
  is_custom: number;
  description: string;
  image_url: string;
}
