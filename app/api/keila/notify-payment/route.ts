import { GoogleGenAI } from '@google/genai';
import nodemailer from 'nodemailer';
import { NextRequest, NextResponse } from 'next/server';
import firebaseConfig from '@/firebase-applet-config.json';
import {
  EMK_ADMIN_EMAIL,
  EMK_BUSINESS_EMAIL,
  EMK_FIXED_IBANS,
  EMK_NOTIFICATION_RECIPIENTS,
  formatAoa,
  formatByCurrency,
  type PaymentCurrency,
} from '@/lib/payment-config';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface NotifyPaymentBody {
  eventType?: 'plan_activation' | 'receipt_validated' | 'admin_decision' | 'manual_resend';
  planName?: string;
  ibanSlot?: string;
  ibanNumber?: string;
  originCurrency?: string;
  originAmount?: number;
  amountAoa?: number;
  payerName?: string;
  transferRef?: string;
  keilaVerdict?: string;
  subscriptionId?: string;
  extraNote?: string;
}

interface KeilaComposedNotification {
  subject: string;
  executiveSummary: string;
  recommendedAdminStep: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHeaderLine(raw: string, maxLen = 140): string {
  return raw.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

function cleanText(raw: unknown, maxLen: number): string {
  return typeof raw === 'string' ? raw.trim().slice(0, maxLen) : '';
}

async function verifyFirebaseIdToken(
  authHeader: string | null
): Promise<{ uid: string; email: string } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        cache: 'no-store',
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string }>;
    };
    const account = data.users?.[0];
    if (!account?.localId || !account?.email) return null;
    return { uid: account.localId, email: account.email };
  } catch {
    return null;
  }
}

function buildHtmlEmail(params: {
  subject: string;
  executiveSummary: string;
  recommendedAdminStep: string;
  planName: string;
  ibanSlot: string;
  ibanNumber: string;
  originFormatted: string;
  aoaFormatted: string;
  payerName: string;
  userEmail: string;
  transferRef: string;
  keilaVerdict: string;
  eventLabel: string;
  timestampIso: string;
}): string {
  return `<!DOCTYPE html>
<html lang="pt">
<head><meta charset="utf-8" /><title>${escapeHtml(params.subject)}</title></head>
<body style="margin:0;padding:24px;background-color:#09090b;color:#f4f4f5;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;margin:0 auto;background-color:#18181b;border:1px solid #27272a;border-radius:12px;overflow:hidden;">
    <tr>
      <td style="padding:20px 24px;border-bottom:1px solid #27272a;background-color:#09090b;">
        <p style="margin:0;font-size:12px;color:#f59e0b;font-weight:700;letter-spacing:0.4px;">EMK MUSIC PRO · ASSISTENTE IA KEILA</p>
        <h1 style="margin:6px 0 0 0;font-size:18px;color:#fafafa;line-height:1.3;">${escapeHtml(params.subject)}</h1>
      </td>
    </tr>
    <tr>
      <td style="padding:22px 24px;">
        <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#e4e4e7;">${escapeHtml(params.executiveSummary)}</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #27272a;border-radius:8px;background-color:#09090b;">
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #27272a;font-size:12px;color:#a1a1aa;">Evento</td>
            <td style="padding:10px 14px;border-bottom:1px solid #27272a;font-size:12px;color:#fafafa;font-weight:600;text-align:right;">${escapeHtml(params.eventLabel)}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #27272a;font-size:12px;color:#a1a1aa;">Plano EMK</td>
            <td style="padding:10px 14px;border-bottom:1px solid #27272a;font-size:12px;color:#fafafa;font-weight:600;text-align:right;">${escapeHtml(params.planName)}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #27272a;font-size:12px;color:#a1a1aa;">Valor em Kwanzas (AOA)</td>
            <td style="padding:10px 14px;border-bottom:1px solid #27272a;font-size:13px;color:#f59e0b;font-weight:700;font-family:monospace;text-align:right;">${escapeHtml(params.aoaFormatted)}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #27272a;font-size:12px;color:#a1a1aa;">Equivalente Origem</td>
            <td style="padding:10px 14px;border-bottom:1px solid #27272a;font-size:12px;color:#e4e4e7;font-family:monospace;text-align:right;">${escapeHtml(params.originFormatted)}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #27272a;font-size:12px;color:#a1a1aa;">IBAN Destino EMK</td>
            <td style="padding:10px 14px;border-bottom:1px solid #27272a;font-size:12px;color:#f59e0b;font-family:monospace;text-align:right;">${escapeHtml(params.ibanSlot)} · ${escapeHtml(params.ibanNumber)}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #27272a;font-size:12px;color:#a1a1aa;">Titular Pagador / Conta</td>
            <td style="padding:10px 14px;border-bottom:1px solid #27272a;font-size:12px;color:#fafafa;text-align:right;">${escapeHtml(params.payerName)} (${escapeHtml(params.userEmail)})</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #27272a;font-size:12px;color:#a1a1aa;">Referência Bancária</td>
            <td style="padding:10px 14px;border-bottom:1px solid #27272a;font-size:12px;color:#fafafa;font-family:monospace;text-align:right;">${escapeHtml(params.transferRef)}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;font-size:12px;color:#a1a1aa;">Parecer Keila</td>
            <td style="padding:10px 14px;font-size:12px;color:#34d399;font-weight:600;text-align:right;">${escapeHtml(params.keilaVerdict)}</td>
          </tr>
        </table>
        <p style="margin:16px 0 0 0;font-size:12px;line-height:1.5;color:#a1a1aa;">
          <strong style="color:#fafafa;">Ação recomendada para ADM:</strong> ${escapeHtml(params.recommendedAdminStep)}
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding:14px 24px;border-top:1px solid #27272a;font-size:11px;color:#71717a;">
        Notificação automática enviada para ${escapeHtml(EMK_BUSINESS_EMAIL)} e ${escapeHtml(EMK_ADMIN_EMAIL)} · ${escapeHtml(params.timestampIso)}
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendRealEmail(params: {
  recipients: string[];
  subject: string;
  text: string;
  html: string;
}): Promise<{
  delivered: boolean;
  provider: 'smtp' | 'resend' | 'none';
  reason?: string;
}> {
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();
  const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromAddress = sanitizeHeaderLine(
    process.env.EMAIL_FROM ||
      (smtpUser
        ? `EMK MUSIC PRO <${smtpUser}>`
        : `EMK MUSIC PRO <${EMK_BUSINESS_EMAIL}>`),
    160
  );

  // Provider 1: SMTP (Gmail App Password or custom SMTP)
  if (smtpUser && smtpPass) {
    const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
    const port = Number(process.env.SMTP_PORT || 465);
    const secure = port === 465;

    const transporter = nodemailer.createTransport({
      host,
      port: Number.isFinite(port) ? port : 465,
      secure,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    await transporter.sendMail({
      from: fromAddress,
      to: params.recipients.join(', '),
      subject: params.subject,
      text: params.text,
      html: params.html,
    });

    return { delivered: true, provider: 'smtp' };
  }

  // Provider 2: Resend REST API
  if (resendApiKey) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddress,
        to: params.recipients,
        subject: params.subject,
        text: params.text,
        html: params.html,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      return {
        delivered: false,
        provider: 'resend',
        reason: `Resend devolveu HTTP ${res.status}: ${errBody.slice(0, 120)}`,
      };
    }

    return { delivered: true, provider: 'resend' };
  }

  return {
    delivered: false,
    provider: 'none',
    reason:
      'Credenciais de envio de email (SMTP_USER/SMTP_PASS ou RESEND_API_KEY) ainda não configuradas nos Secrets do projeto.',
  };
}

export async function POST(req: NextRequest) {
  try {
    // 1. Authenticate caller via Firebase Auth ID token
    const caller = await verifyFirebaseIdToken(req.headers.get('authorization'));
    if (!caller) {
      return NextResponse.json(
        { error: 'Autenticação necessária para emitir notificações de pagamento.' },
        { status: 401 }
      );
    }

    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        {
          error:
            'A chave GEMINI_API_KEY não está configurada no servidor para a Keila compor a notificação.',
        },
        { status: 503 }
      );
    }

    const body = (await req.json()) as NotifyPaymentBody;
    const planName = cleanText(body.planName, 100) || 'Plano EMK';
    const rawIban = cleanText(body.ibanNumber, 40);
    const matchedOfficialIban =
      EMK_FIXED_IBANS.find((i) => i.iban === rawIban) || EMK_FIXED_IBANS[0];
    const ibanSlot =
      cleanText(body.ibanSlot, 20) || matchedOfficialIban.slotLabel;
    const ibanNumber = matchedOfficialIban.iban;

    const originCurrency: PaymentCurrency =
      body.originCurrency === 'USD' || body.originCurrency === 'EUR'
        ? body.originCurrency
        : 'AOA';
    const originAmount = Number.isFinite(Number(body.originAmount))
      ? Math.min(1_000_000_000, Math.max(0, Number(body.originAmount)))
      : 0;
    const amountAoa = Number.isFinite(Number(body.amountAoa))
      ? Math.min(1_000_000_000, Math.max(0, Math.round(Number(body.amountAoa))))
      : 0;
    const payerName = cleanText(body.payerName, 120) || caller.email;
    const transferRef = cleanText(body.transferRef, 80) || 'SEM-REF';
    const keilaVerdict = cleanText(body.keilaVerdict, 40) || 'Submetido para revisão';
    const extraNote = cleanText(body.extraNote, 240);

    const requestedEventType = body.eventType || 'plan_activation';
    const isAdminCaller =
      caller.email.toLowerCase() === EMK_ADMIN_EMAIL.toLowerCase();
    const eventType =
      (requestedEventType === 'admin_decision' ||
        requestedEventType === 'manual_resend') &&
      !isAdminCaller
        ? 'plan_activation'
        : requestedEventType;
    const eventLabelMap: Record<string, string> = {
      plan_activation: 'Novo Pagamento / Pedido de Ativação IBAN',
      receipt_validated: 'Comprovativo IBAN Auditado por Keila',
      admin_decision: 'Atualização Administrativa de Ativação IBAN',
      manual_resend: 'Reenvio de Notificação Financeira EMK',
    };
    const eventLabel = eventLabelMap[eventType] || eventLabelMap.plan_activation;

    const aoaFormatted = formatAoa(amountAoa);
    const originFormatted = formatByCurrency(originAmount, originCurrency);
    const timestampIso = new Date().toISOString();

    // 2. Ask Keila (Gemini Interactions API) to draft the structured executive notification
    const prompt = `Redige uma notificação executiva em Português para o email oficial da EMK Business (${EMK_BUSINESS_EMAIL}) e para o Administrador (${EMK_ADMIN_EMAIL}) sobre este pagamento:
- Evento: ${eventLabel}
- Plano: ${planName}
- Valor em Kwanzas: ${aoaFormatted} (Origem: ${originFormatted})
- IBAN Oficial EMK: ${ibanSlot} (${ibanNumber})
- Titular Pagador: ${payerName}
- Email da Conta EMK: ${caller.email}
- Referência da Transferência: ${transferRef}
- Parecer Keila: ${keilaVerdict}
${extraNote ? `- Nota adicional: ${extraNote}` : ''}

Mantém o assunto conciso (máximo 90 caracteres) e o resumo claro em 2 frases objetivas.`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'És a Keila, assistente financeira de notificações da EMK MUSIC PRO. Rediges alertas bancários claros, rigorosos e concisos em Português para a equipa financeira (emkbusiness039@gmail.com) e administração.',
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            subject: { type: 'string' },
            executiveSummary: { type: 'string' },
            recommendedAdminStep: { type: 'string' },
          },
          required: ['subject', 'executiveSummary', 'recommendedAdminStep'],
        },
      },
    });

    const rawJson = interaction.output_text?.trim();
    if (!rawJson) {
      return NextResponse.json(
        { error: 'A Keila não devolveu o texto da notificação.' },
        { status: 502 }
      );
    }

    let composed: Partial<KeilaComposedNotification> = {};
    try {
      composed = JSON.parse(rawJson) as KeilaComposedNotification;
    } catch {
      composed = {
        subject: `[EMK Pagamento] ${planName} · ${aoaFormatted} (${ibanSlot})`,
        executiveSummary: `Registo de pagamento do plano ${planName} no valor de ${aoaFormatted} via ${ibanSlot} (Ref: ${transferRef}).`,
        recommendedAdminStep:
          'Conferir o extrato bancário do IBAN indicado e confirmar a ativação no Painel ADM.',
      };
    }
    const subject = sanitizeHeaderLine(
      composed.subject ||
        `[EMK Pagamento] ${planName} · ${aoaFormatted} (${ibanSlot})`,
      120
    );
    const executiveSummary =
      cleanText(composed.executiveSummary, 500) ||
      `Registo de pagamento do plano ${planName} no valor de ${aoaFormatted} via ${ibanSlot} (Ref: ${transferRef}).`;
    const recommendedAdminStep =
      cleanText(composed.recommendedAdminStep, 260) ||
      'Conferir o extrato bancário do IBAN indicado e confirmar a ativação no Painel ADM.';

    const plainText = [
      `EMK MUSIC PRO — Notificação da Assistente IA Keila`,
      ``,
      executiveSummary,
      ``,
      `Detalhes do Pagamento:`,
      `- Evento: ${eventLabel}`,
      `- Plano: ${planName}`,
      `- Valor em Kwanzas (AOA): ${aoaFormatted}`,
      `- Equivalente Origem: ${originFormatted}`,
      `- IBAN Destino EMK: ${ibanSlot} (${ibanNumber})`,
      `- Titular Pagador: ${payerName} (${caller.email})`,
      `- Referência Bancária: ${transferRef}`,
      `- Parecer Keila: ${keilaVerdict}`,
      ``,
      `Próximo passo ADM: ${recommendedAdminStep}`,
      `Destinatários: ${EMK_NOTIFICATION_RECIPIENTS.join(', ')}`,
    ].join('\n');

    const html = buildHtmlEmail({
      subject,
      executiveSummary,
      recommendedAdminStep,
      planName,
      ibanSlot,
      ibanNumber,
      originFormatted,
      aoaFormatted,
      payerName,
      userEmail: caller.email,
      transferRef,
      keilaVerdict,
      eventLabel,
      timestampIso,
    });

    // 3. Dispatch real email to locked official recipients (emkbusiness039@gmail.com + Admin)
    const recipients = [...EMK_NOTIFICATION_RECIPIENTS];
    let emailStatus: {
      delivered: boolean;
      provider: 'smtp' | 'resend' | 'none';
      reason?: string;
    };

    try {
      emailStatus = await sendRealEmail({
        recipients,
        subject,
        text: plainText,
        html,
      });
    } catch (mailErr) {
      const msg = mailErr instanceof Error ? mailErr.message : String(mailErr);
      emailStatus = {
        delivered: false,
        provider: 'smtp',
        reason: `Falha no servidor SMTP: ${msg.slice(0, 140)}`,
      };
    }

    return NextResponse.json({
      recipients,
      subject,
      executiveSummary,
      recommendedAdminStep,
      plainText,
      emailDelivered: emailStatus.delivered,
      provider: emailStatus.provider,
      deliveryNote: emailStatus.delivered
        ? `Email enviado automaticamente por Keila para ${recipients.join(' e ')}.`
        : emailStatus.reason ||
          'Notificação registada para o Painel ADM (configura SMTP ou Resend para envio automático por email).',
      sentAt: timestampIso,
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const status =
      rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')
        ? 429
        : 500;
    return NextResponse.json(
      {
        error:
          status === 429
            ? 'Limite temporário atingido ao gerar notificação por Keila.'
            : 'Erro ao processar notificação de pagamento com a Keila.',
      },
      { status }
    );
  }
}
