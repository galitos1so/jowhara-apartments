import { getDb } from '../db.js';

export function logAudit(params: {
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string | number;
  details?: string;
  ipAddress?: string;
}) {
  const db = getDb();
  db.prepare(
    `INSERT INTO audit_logs (actor_name, actor_role, action, entity_type, entity_id, details, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.actorName,
    params.actorRole,
    params.action,
    params.entityType,
    String(params.entityId ?? ''),
    params.details ?? '',
    params.ipAddress ?? '127.0.0.1'
  );
}

export function createNotification(params: {
  propertyId: number;
  recipientType: 'Resident' | 'Applicant' | 'Staff';
  recipientName: string;
  recipientContact: string;
  channel: 'WhatsApp' | 'SMS' | 'Email' | 'Portal';
  triggerType: string;
  message: string;
}) {
  const db = getDb();
  db.prepare(
    `INSERT INTO notifications (property_id, recipient_type, recipient_name, recipient_contact, channel, trigger_type, message, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'Sent')`
  ).run(
    params.propertyId,
    params.recipientType,
    params.recipientName,
    params.recipientContact,
    params.channel,
    params.triggerType,
    params.message
  );
}
