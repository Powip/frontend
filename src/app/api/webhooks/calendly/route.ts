// FEAT-23 T16: service role (el rol anon ya no tiene permisos en public).
import { createAdminClient as createClient } from "@/utils/supabase/admin";
import { isValidCalendlySignature } from "@/lib/server/calendlySignature";
import { NextResponse } from "next/server";

// Solo se aceptan webhooks firmados por Calendly.
export async function POST(request: Request) {
  const signingKey = process.env.CALENDLY_WEBHOOK_SIGNING_KEY;
  if (!signingKey) {
    console.error("[CalendlyWebhook] Falta CALENDLY_WEBHOOK_SIGNING_KEY: se rechaza el webhook.");
    return NextResponse.json({ error: "Webhook no configurado" }, { status: 503 });
  }

  const rawBody = await request.text();
  if (!isValidCalendlySignature(rawBody, request.headers.get("Calendly-Webhook-Signature"), signingKey)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabase = createClient();
    const payload = JSON.parse(rawBody);
    const { event, payload: eventData } = payload;

    // 1. Log the webhook receipt
    const { data: log, error: logError } = await supabase.from("webhook_logs").insert({
      source: "calendly",
      event_type: event,
      payload: payload,
      status: "pending"
    }).select().single();

    if (logError) throw logError;

    // 2. Process only 'invitee.created' events
    if (event === "invitee.created") {
      const invitee = eventData.invitee;
      const questions = invitee.questions_and_answers || [];
      
      // Extract business name if it's in the custom questions
      const businessNameQuestion = questions.find((q: any) => 
        q.question.toLowerCase().includes("empresa") || q.question.toLowerCase().includes("negocio")
      );

      const newLead = {
        contact_name: invitee.name,
        email: invitee.email,
        phone_whatsapp: "", // Calendly doesn't always provide this unless asked
        business_name: businessNameQuestion?.answer || "Pendiente (Calendly)",
        source: "calendly",
        pipeline_stage: "nuevo",
        description: `Cita agendada via Calendly. Evento: ${eventData.event_type.name}`,
        demo_scheduled_at: eventData.start_time
      };

      const { error: leadError } = await supabase.from("leads").insert(newLead);
      
      if (leadError) {
        await supabase.from("webhook_logs").update({ 
          status: "failed", 
          error_message: leadError.message 
        }).eq("id", log.id);
        throw leadError;
      }

      // Mark as processed
      await supabase.from("webhook_logs").update({ 
        status: "processed", 
        processed_at: new Date().toISOString() 
      }).eq("id", log.id);
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    console.error("[CalendlyWebhook] Error processing webhook:", err);
    return NextResponse.json({ error: "No se pudo procesar el webhook" }, { status: 500 });
  }
}
