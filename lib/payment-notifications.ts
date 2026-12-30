'use client';

import type { User } from 'firebase/auth';
import { logAuditEvent } from './emk-store';
import {
  EMK_NOTIFICATION_RECIPIENTS,
  type PaymentCurrency,
} from './payment-config';

export interface PaymentNotificationPayload {
  eventType:
    | 'plan_activation'
    | 'receipt_validated'
    | 'admin_decision'
    | 'manual_resend';
  planName: string;
  ibanSlot: string;
  ibanNumber: string;
  originCurrency: PaymentCurrency;
  originAmount: number;
  amountAoa: number;
  payerName: string;
  transferRef: string;
  keilaVerdict?: string;
  subscriptionId?: string;
  extraNote?: string;
}

export interface PaymentNotificationResult {
  ok: boolean;
  emailDelivered: boolean;
  recipients: string[];
  subject: string;
  executiveSummary: string;
  plainText: string;
  deliveryNote: string;
}

export async function dispatchKeilaPaymentNotification(
  user: User,
  payload: PaymentNotificationPayload
): Promise<PaymentNotificationResult> {
  const fallbackRecipients = [...EMK_NOTIFICATION_RECIPIENTS];

  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/keila/notify-payment', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });

    const data = (await res.json()) as Partial<PaymentNotificationResult> & {
      error?: string;
    };

    if (!res.ok) {
      return {
        ok: false,
        emailDelivered: false,
        recipients: fallbackRecipients,
        subject: `Pagamento ${payload.planName}`,
        executiveSummary: '',
        plainText: '',
        deliveryNote:
          data.error ||
          'Não foi possível contactar a Keila para emitir a notificação de pagamento.',
      };
    }

    const deliveredTag = data.emailDelivered
      ? '[Email Enviado]'
      : '[Painel ADM · Configurar SMTP/Resend]';

    const recipientsList = Array.isArray(data.recipients)
      ? data.recipients
      : fallbackRecipients;

    const auditSummary = `${deliveredTag} Para: ${recipientsList.join(', ')} | ${payload.planName} · ${Math.round(payload.amountAoa).toLocaleString('pt-PT')} Kz (${payload.ibanSlot}) · Ref: ${payload.transferRef} · ${data.executiveSummary || ''}`;

    // Persist in immutable audit_logs so Admin always sees Keila payment notifications in Painel ADM
    try {
      await logAuditEvent({
        user,
        action: 'KEILA_PAYMENT_NOTIFICATION',
        entityType: 'subscriptions',
        entityId: payload.subscriptionId || 'iban_payment',
        summary: auditSummary.slice(0, 300),
        severity: data.emailDelivered ? 'info' : 'warning',
      });
    } catch {
      // Do not fail payment flow if audit log write transiently retries
    }

    return {
      ok: true,
      emailDelivered: Boolean(data.emailDelivered),
      recipients: recipientsList,
      subject: data.subject || `Pagamento ${payload.planName}`,
      executiveSummary: data.executiveSummary || '',
      plainText: data.plainText || '',
      deliveryNote:
        data.deliveryNote ||
        `Notificação Keila processada para ${recipientsList.join(' e ')}.`,
    };
  } catch {
    return {
      ok: false,
      emailDelivered: false,
      recipients: fallbackRecipients,
      subject: `Pagamento ${payload.planName}`,
      executiveSummary: '',
      plainText: '',
      deliveryNote:
        'Pagamento registado, mas houve falha de rede ao emitir a notificação por email da Keila.',
    };
  }
}

export function buildNotificationMailtoHref(params: {
  subject: string;
  body: string;
}): string {
  const to = EMK_NOTIFICATION_RECIPIENTS.join(',');
  const q = new URLSearchParams({
    subject: params.subject.slice(0, 140),
    body: params.body.slice(0, 1400),
  });
  return `mailto:${to}?${q.toString()}`;
}
