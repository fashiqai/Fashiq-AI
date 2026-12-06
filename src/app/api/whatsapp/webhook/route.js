import crypto from "node:crypto";
import { NextResponse, after } from "next/server";
import DodoPayments from "dodopayments";
import { PLANS } from "@/utils/subscriptionUtils";
import {
  getServiceSupabase,
  verifyMetaSignature,
  downloadWhatsAppMedia,
  sendWhatsAppText,
  sendWhatsAppFlowMessage,
  checkWhatsAppAccess,
} from "@/lib/whatsapp";

export const maxDuration = 60;

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode === "subscribe" && token && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    return new Response(challenge ?? "", { status: 200 });
  }
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

async function createCheckoutLink(waId, plan = "starter") {
  if (!process.env.DODO_API_KEY || !PLANS[plan]?.productId) {
    return null;
  }
  const client = new DodoPayments({
    bearerToken: process.env.DODO_API_KEY,
    environment: process.env.DODO_ENVIRONMENT === "live_mode" ? "live_mode" : "test_mode",
  });
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://fashiqai.com";
  const session = await client.checkoutSessions.create({
    product_cart: [{ product_id: PLANS[plan].productId, quantity: 1 }],
    return_url: `${appUrl}/studio/clothing?payment=success`,
    cancel_url: `${appUrl}/studio/clothing`,
    metadata: { wa_id: waId, plan },
  });
  return session.checkout_url;
}

async function handleIncomingMessage(message) {
  const waId = message.from;
  if (!waId) return;

  const supabase = getServiceSupabase();

  if (message.type === "image" && message.image?.id) {
    const access = await checkWhatsAppAccess(supabase, waId);
    if (!access.allowed) {
      let upgradeMsg =
        "You've used your 1 free Fashiq AI photoshoot! Upgrade to Starter (150 credits) or Pro (500 credits) to continue generating.";
      try {
        const checkoutUrl = await createCheckoutLink(waId, "starter");
        if (checkoutUrl) {
          upgradeMsg += `\n\nUpgrade here: ${checkoutUrl}`;
        }
      } catch (err) {
        console.error("[whatsapp/webhook] checkout link error:", err);
      }
      await sendWhatsAppText(waId, upgradeMsg);
      return;
    }

    // Download media from Meta and persist to Supabase Storage
    const { buffer, mimeType } = await downloadWhatsAppMedia(message.image.id);
    const ext = mimeType.includes("png") ? "png" : "jpg";
    const filePath = `whatsapp-inputs/${waId}-${Date.now()}.${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from("photoshoots")
      .upload(filePath, buffer, { contentType: mimeType, upsert: true });

    if (uploadErr) {
      console.error("[whatsapp/webhook] storage upload error:", uploadErr);
      await sendWhatsAppText(waId, "Sorry, we couldn't process your image. Please try sending it again.");
      return;
    }

    const { data: { publicUrl } } = supabase.storage.from("photoshoots").getPublicUrl(filePath);
    const flowToken = `fashiq_${crypto.randomUUID()}`;

    const { error: sessionErr } = await supabase.from("whatsapp_sessions").insert({
      flow_token: flowToken,
      wa_id: waId,
      input_image_url: publicUrl,
      status: "awaiting_flow",
    });

    if (sessionErr) {
      console.error("[whatsapp/webhook] session insert error:", sessionErr);
      await sendWhatsAppText(waId, "Sorry, something went wrong. Please try sending your product photo again.");
      return;
    }

    await sendWhatsAppFlowMessage({
      to: waId,
      flowToken,
    });
    return;
  }

  // Ignore status-only or flow-completion messages (handled by /api/whatsapp/flow)
  if (message.type === "interactive") {
    return;
  }

  // Default welcome prompt for text / other message types
  await sendWhatsAppText(
    waId,
    "Welcome to *Fashiq AI*! 📸\n\nSend a raw photo of your *garment or jewelry* here, and I'll let you customize the model, pose, and background to generate a studio photoshoot."
  );
}

export async function POST(req) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-hub-signature-256");

  if (!verifyMetaSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const messages = [];
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const incoming = change.value?.messages ?? [];
      for (const msg of incoming) {
        messages.push(msg);
      }
    }
  }

  if (messages.length > 0) {
    after(async () => {
      for (const msg of messages) {
        try {
          await handleIncomingMessage(msg);
        } catch (err) {
          console.error("[whatsapp/webhook] processing error:", err);
        }
      }
    });
  }

  // Always return 200 immediately so Meta does not retry
  return NextResponse.json({ status: "ok" });
}
