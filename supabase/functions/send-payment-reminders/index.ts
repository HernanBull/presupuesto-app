import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") || "";
const RESEND_FROM = Deno.env.get("RESEND_FROM_EMAIL") || "AxonMarket Delivery <noreply@axonmarket.vip>";
const TELEGRAM_BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
const WHATSAPP_CLOUD_TOKEN = Deno.env.get("WHATSAPP_CLOUD_TOKEN") || "";
const WHATSAPP_PHONE_NUMBER_ID = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") || "";

function jsonRes(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(s: string) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildEmailHtml({ agencyName, merchantName, subject, messageText, amountUsd, amountBs, payDate, cutoffLabel }: Record<string, string>) {
  const formattedBody = escapeHtml(messageText)
    .replace(/\*([^*]+)\*/g, "<strong>$1</strong>")
    .replace(/\n/g, "<br/>");

  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8" /><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:24px;background:#F6F8FA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1F2328;">
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;margin:0 auto;background:#FFFFFF;border:1px solid #D0D7DE;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="padding:20px 24px;background:#2F81F7;color:#FFFFFF;">
        <div style="font-size:11px;font-weight:800;letter-spacing:0.6px;text-transform:uppercase;opacity:0.9;">Recordatorio de Pago</div>
        <div style="font-size:19px;font-weight:900;margin-top:4px;">${escapeHtml(agencyName)}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:20px 24px;">
        <div style="display:inline-block;padding:6px 12px;border-radius:10px;background:#F3F4F6;border:1px solid #D0D7DE;font-size:12px;margin-bottom:14px;">
          <b>${escapeHtml(merchantName)}</b> · Corte: ${escapeHtml(cutoffLabel)} · Pago: <b>${escapeHtml(payDate)}</b>
        </div>
        <div style="font-size:14px;line-height:1.55;color:#1F2328;">
          ${formattedBody}
        </div>
        ${amountUsd ? `
        <div style="margin-top:18px;padding:12px 16px;border-radius:12px;background:#ECFDF5;border:1px solid #A7F3D0;">
          <div style="font-size:10px;font-weight:800;text-transform:uppercase;color:#047857;">Monto del Corte</div>
          <div style="font-size:20px;font-weight:900;font-family:monospace;color:#065F46;">${escapeHtml(amountUsd)}</div>
          ${amountBs ? `<div style="font-size:12px;font-family:monospace;color:#047857;">${escapeHtml(amountBs)}</div>` : ""}
        </div>` : ""}
      </td>
    </tr>
    <tr>
      <td style="padding:14px 24px;background:#F6F8FA;border-top:1px solid #D0D7DE;font-size:11px;color:#59636E;">
        Mensaje transaccional enviado automáticamente por ${escapeHtml(agencyName)} a través de AxonMarket. Si ya realizaste el pago, ignora este recordatorio.
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendEmailResend({ to, subject, html, text }: { to: string; subject: string; html: string; text: string }) {
  if (!RESEND_API_KEY) {
    return { ok: false, error: "RESEND_API_KEY no está configurada en Supabase." };
  }
  const resp = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: RESEND_FROM,
      to: [to],
      subject,
      html,
      text: text.replace(/\*/g, ""),
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return { ok: false, error: data?.message || `Resend HTTP ${resp.status}` };
  }
  return { ok: true, id: data?.id || null };
}

async function sendTelegramMessage(token: string, chatId: string, text: string) {
  if (!token || !chatId) return { ok: false, error: "Falta token o Telegram Chat ID." };
  const htmlText = escapeHtml(text).replace(/\*([^*]+)\*/g, "<b>$1</b>");
  const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: htmlText,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.ok) {
    return { ok: false, error: data?.description || `Telegram HTTP ${resp.status}` };
  }
  return { ok: true, id: data?.result?.message_id || null };
}

// Conector OFICIAL Meta WhatsApp Business Cloud API (cero riesgo de baneo; requiere secretos y plantilla aprobada)
async function sendOfficialWhatsAppCloud({ phone, text }: { phone: string; text: string }) {
  if (!WHATSAPP_CLOUD_TOKEN || !WHATSAPP_PHONE_NUMBER_ID) {
    return { ok: false, skipped: true, error: "WhatsApp Cloud API oficial no configurada aún." };
  }
  const cleanPhone = String(phone || "").replace(/\D+/g, "");
  if (!cleanPhone) return { ok: false, error: "Número de WhatsApp inválido." };
  const resp = await fetch(`https://graph.facebook.com/v20.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${WHATSAPP_CLOUD_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: cleanPhone,
      type: "text",
      text: { body: text.replace(/\*/g, "") },
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return { ok: false, error: data?.error?.message || `Meta Cloud API HTTP ${resp.status}` };
  }
  return { ok: true, id: data?.messages?.[0]?.id || null };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const mode = body.mode || "send_one";

    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const supabase = createClient(supabaseUrl, serviceKey);

    if (mode === "status") {
      return jsonRes({
        success: true,
        emailReady: Boolean(RESEND_API_KEY),
        whatsappCloudReady: Boolean(WHATSAPP_CLOUD_TOKEN && WHATSAPP_PHONE_NUMBER_ID),
        telegramReady: Boolean(TELEGRAM_BOT_TOKEN),
      });
    }

    if (mode === "send_one") {
      const {
        agencyId,
        channels = ["email"],
        email = "",
        telegramChatId = "",
        whatsappPhone = "",
        optIn = false,
        agencyName = "Agencia Delivery",
        merchantName = "Comercio",
        subject = "Recordatorio de pago",
        messageText = "",
        amountUsd = "",
        amountBs = "",
        payDate = "",
        cutoffLabel = "",
      } = body;

      if (!messageText) {
        return jsonRes({ success: false, error: "El mensaje no puede estar vacío." }, 400);
      }

      let tgToken = TELEGRAM_BOT_TOKEN;
      if (agencyId && channels.includes("telegram")) {
        const { data: ag } = await supabase
          .from("delivery_agencies")
          .select("telegram_bot_token")
          .eq("id", agencyId)
          .maybeSingle();
        if (ag?.telegram_bot_token) tgToken = ag.telegram_bot_token;
      }

      const results: Record<string, unknown> = {};

      if (channels.includes("email")) {
        if (!email) {
          results.email = { ok: false, error: "El comercio no tiene correo registrado." };
        } else {
          const html = buildEmailHtml({ agencyName, merchantName, subject, messageText, amountUsd, amountBs, payDate, cutoffLabel });
          results.email = await sendEmailResend({ to: email, subject, html, text: messageText });
        }
      }

      if (channels.includes("telegram")) {
        results.telegram = await sendTelegramMessage(tgToken, telegramChatId, messageText);
      }

      if (channels.includes("whatsapp_cloud")) {
        if (!optIn) {
          results.whatsapp_cloud = { ok: false, error: "El comercio debe tener consentimiento (opt-in) activo." };
        } else {
          results.whatsapp_cloud = await sendOfficialWhatsAppCloud({ phone: whatsappPhone, text: messageText });
        }
      }

      const anyOk = Object.values(results).some((r: any) => r && r.ok);
      return jsonRes({
        success: anyOk,
        results,
        error: anyOk ? undefined : "Ningún canal pudo completar el envío.",
      });
    }

    // Modo cron automático diario (ejecutado por pg_cron a las 09:00 AM VZLA)
    if (mode === "run_cron") {
      const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas" }).format(new Date());
      const { data: agencies } = await supabase
        .from("delivery_agencies")
        .select("id, name, moto_base_fee, telegram_bot_token, working_hours")
        .eq("is_active", true);

      let totalSent = 0;
      const summary: unknown[] = [];

      for (const ag of agencies || []) {
        const wh = (ag.working_hours || {}) as Record<string, any>;
        const pr = wh.payment_reminders;
        if (!pr || (!pr.auto_email_enabled && !pr.auto_telegram_enabled && !pr.auto_whatsapp_cloud_enabled)) {
          continue;
        }
        const bm = wh.business_model || {};
        const contactsMap = pr.merchant_contacts || {};
        const paidMap = pr.paid_cutoffs || {};
        const log = Array.isArray(pr.reminder_log) ? [...pr.reminder_log] : [];

        // Calcular corte vigente (semanal / cada N días / quincenal / mensual)
        const freq = bm.cutoff_frequency || "weekly";
        const refDt = new Date(`${todayKey}T12:00:00Z`);
        let startDate = todayKey;
        let endDate = todayKey;
        let payDate = todayKey;
        if (freq === "weekly") {
          const endDow = Number(bm.weekly_cutoff_day ?? 0);
          const startDow = (endDow + 1) % 7;
          const daysSince = (refDt.getUTCDay() - startDow + 7) % 7;
          const sDt = new Date(refDt.getTime() - daysSince * 86400000);
          const eDt = new Date(sDt.getTime() + 6 * 86400000);
          const payOff = (Number(bm.weekly_pay_day ?? 1) - endDow + 7) % 7 || 1;
          const pDt = new Date(eDt.getTime() + payOff * 86400000);
          startDate = sDt.toISOString().slice(0, 10);
          endDate = eDt.toISOString().slice(0, 10);
          payDate = pDt.toISOString().slice(0, 10);
        } else if (freq === "biweekly") {
          const [y, m, d] = todayKey.split("-").map(Number);
          const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
          const ym = `${y}-${String(m).padStart(2, "0")}`;
          startDate = d <= 15 ? `${ym}-01` : `${ym}-16`;
          endDate = d <= 15 ? `${ym}-15` : `${ym}-${String(lastDay).padStart(2, "0")}`;
          const pDt = new Date(`${endDate}T12:00:00Z`);
          pDt.setUTCDate(pDt.getUTCDate() + Number(bm.grace_days ?? 1));
          payDate = pDt.toISOString().slice(0, 10);
        }

        const daysUntilDue = Math.round((new Date(`${payDate}T12:00:00Z`).getTime() - refDt.getTime()) / 86400000);
        const daysBefore = Number(pr.days_before ?? 1);
        const overdueAfter = Number(pr.overdue_after_days ?? 1);

        let stage = "";
        if (daysUntilDue === daysBefore) stage = "before_due";
        else if (pr.send_on_due_day !== false && daysUntilDue === 0) stage = "due_today";
        else if (pr.send_overdue_reminder !== false && daysUntilDue === -overdueAfter) stage = "overdue";
        if (!stage) continue;

        const { data: wss } = await supabase
          .from("workspaces")
          .select("id, name")
          .eq("default_agency_id", ag.id);

        const startIso = new Date(`${startDate}T00:00:00-04:00`).toISOString();
        const endIso = new Date(`${endDate}T23:59:59.999-04:00`).toISOString();
        const { data: ords } = await supabase
          .from("ecommerce_orders_v2")
          .select("workspace_id, shipping_info, status, delivery_telegram_status")
          .eq("agency_id", ag.id)
          .gte("date", startIso)
          .lte("date", endIso);

        const delivered = (ords || []).filter((o: any) => o.status === "Entregado" || o.delivery_telegram_status === "delivered");
        const fallbackFee = Number(ag.moto_base_fee || 2);
        const usdRate = Number(wh.exchange_rates?.bcv_usd || 0);
        const pInfo = pr.payment_info || {};
        const pLines: string[] = [];
        if (pInfo.pago_movil_bank || pInfo.pago_movil_phone) pLines.push(`• Pago Móvil: ${[pInfo.pago_movil_bank, pInfo.pago_movil_phone, pInfo.pago_movil_id].filter(Boolean).join(" · ")}`);
        if (pInfo.zelle) pLines.push(`• Zelle: ${pInfo.zelle}`);
        const datosPago = pLines.join("\n") || "• Solicítanos nuestros datos de pago.";
        const tpl = pr.templates?.[stage] || "";
        if (!tpl) continue;

        let agencyChanged = false;
        for (const ws of wss || []) {
          const contact = contactsMap[ws.id] || {};
          if (contact.paused || contact.opt_in === false) continue;
          const cutoffKey = `${ws.id}__${startDate}_${endDate}`;
          if (paidMap[cutoffKey]) continue;

          const wsOrders = delivered.filter((o: any) => o.workspace_id === ws.id);
          if (wsOrders.length === 0) continue;
          const grossUsd = wsOrders.reduce((a: number, o: any) => a + (Number(o.shipping_info?.cost) > 0 ? Number(o.shipping_info.cost) : fallbackFee), 0);
          const bsVal = grossUsd * usdRate;
          const montoUsd = `$${grossUsd.toFixed(2)} USD`;
          const montoBs = usdRate > 0 ? `Bs. ${bsVal.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "Bs. según BCV";
          const cutoffLabel = `${startDate} al ${endDate}`;

          const messageText = tpl
            .replace(/\{comercio\}/g, ws.name)
            .replace(/\{agencia\}/g, ag.name)
            .replace(/\{viajes\}/g, String(wsOrders.length))
            .replace(/\{corte\}/g, cutoffLabel)
            .replace(/\{fecha_pago\}/g, payDate)
            .replace(/\{monto_usd\}/g, montoUsd)
            .replace(/\{monto_bs\}/g, montoBs)
            .replace(/\{tasa_bcv\}/g, usdRate > 0 ? usdRate.toFixed(2) : "—")
            .replace(/\{datos_pago\}/g, datosPago);

          const already = (ch: string) => log.some((e: any) => e.merchant_id === ws.id && e.cutoff_key === cutoffKey && e.stage === stage && e.channel === ch);

          if (pr.auto_email_enabled && contact.email && !already("email")) {
            const subject = `Recordatorio de pago (${cutoffLabel}) — ${ag.name}`;
            const html = buildEmailHtml({ agencyName: ag.name, merchantName: ws.name, subject, messageText, amountUsd: montoUsd, amountBs: montoBs, payDate, cutoffLabel });
            const r = await sendEmailResend({ to: contact.email, subject, html, text: messageText });
            if (r.ok) {
              log.unshift({ merchant_id: ws.id, merchant_name: ws.name, cutoff_key: cutoffKey, stage, channel: "email", sent_at: new Date().toISOString() });
              agencyChanged = true;
              totalSent++;
            }
          }

          if (pr.auto_telegram_enabled && contact.telegram_chat_id && !already("telegram")) {
            const r = await sendTelegramMessage(ag.telegram_bot_token || TELEGRAM_BOT_TOKEN, contact.telegram_chat_id, messageText);
            if (r.ok) {
              log.unshift({ merchant_id: ws.id, merchant_name: ws.name, cutoff_key: cutoffKey, stage, channel: "telegram", sent_at: new Date().toISOString() });
              agencyChanged = true;
              totalSent++;
            }
          }

          if (pr.auto_whatsapp_cloud_enabled && contact.opt_in === true && contact.whatsapp && !already("whatsapp_cloud")) {
            const r = await sendOfficialWhatsAppCloud({ phone: contact.whatsapp, text: messageText });
            if (r.ok) {
              log.unshift({ merchant_id: ws.id, merchant_name: ws.name, cutoff_key: cutoffKey, stage, channel: "whatsapp_cloud", sent_at: new Date().toISOString() });
              agencyChanged = true;
              totalSent++;
            }
          }
        }

        if (agencyChanged) {
          await supabase.from("delivery_agencies").update({
            working_hours: {
              ...wh,
              payment_reminders: {
                ...pr,
                reminder_log: log.slice(0, 250),
                last_cron_at: new Date().toISOString(),
              },
            },
          }).eq("id", ag.id);
        }
        summary.push({ agency: ag.name, stage, payDate, checked: (wss || []).length });
      }

      return jsonRes({ success: true, totalSent, summary });
    }

    return jsonRes({ success: false, error: `Modo no soportado: ${mode}` }, 400);
  } catch (err) {
    return jsonRes({ success: false, error: err instanceof Error ? err.message : String(err) }, 500);
  }
});
