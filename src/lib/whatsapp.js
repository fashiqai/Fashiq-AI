import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const GRAPH_VERSION = "v25.0";

export function getServiceSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

/**
 * Verify Meta X-Hub-Signature-256 header against raw request body.
 */
export function verifyMetaSignature(rawBody, signatureHeader) {
  const appSecret = process.env.META_APP_SECRET;
  if (!appSecret) {
    // Allow local dev if META_APP_SECRET is not set yet, but log a warning
    console.warn("[whatsapp] META_APP_SECRET not set; skipping signature check");
    return true;
  }
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", appSecret)
    .update(rawBody, "utf8")
    .digest("hex");
  const actual = signatureHeader.slice("sha256=".length);
  const a = Buffer.from(actual, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function graphRequest(path, options = {}) {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token) throw new Error("WHATSAPP_ACCESS_TOKEN is not configured");

  const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Meta Graph API error (${res.status}): ${errText}`);
  }
  return res;
}

/**
 * Download media binary from Meta Graph API using media_id.
 */
export async function downloadWhatsAppMedia(mediaId) {
  const metaRes = await graphRequest(mediaId);
  const metaJson = await metaRes.json();
  if (!metaJson?.url) {
    throw new Error("Media URL missing in Meta response");
  }

  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const fileRes = await fetch(metaJson.url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!fileRes.ok) {
    throw new Error(`Failed to download WhatsApp media (${fileRes.status})`);
  }

  const arrayBuffer = await fileRes.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuffer),
    mimeType: metaJson.mime_type || "image/jpeg",
  };
}

/**
 * Send a plain text message via WhatsApp Cloud API.
 */
export async function sendWhatsAppText(to, body) {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!phoneNumberId) throw new Error("WHATSAPP_PHONE_NUMBER_ID is not configured");

  const res = await graphRequest(`${phoneNumberId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "text",
      text: { body },
    }),
  });
  return res.json();
}

/**
 * Send an image message via WhatsApp Cloud API.
 */
export async function sendWhatsAppImage(to, imageUrl, caption = "") {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!phoneNumberId) throw new Error("WHATSAPP_PHONE_NUMBER_ID is not configured");

  const res = await graphRequest(`${phoneNumberId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "image",
      image: {
        link: imageUrl,
        ...(caption ? { caption } : {}),
      },
    }),
  });
  return res.json();
}

/**
 * Send an Interactive WhatsApp Flow message.
 */
export async function sendWhatsAppFlowMessage({
  to,
  flowToken,
  headerText = "Fashiq AI Studio",
  bodyText = "Got your product photo! Tap below to choose your model, pose, and background.",
  footerText = "Powered by Fashiq AI",
  ctaText = "Customize Photoshoot",
}) {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const flowId = process.env.WHATSAPP_FLOW_ID;
  if (!phoneNumberId) throw new Error("WHATSAPP_PHONE_NUMBER_ID is not configured");
  if (!flowId) throw new Error("WHATSAPP_FLOW_ID is not configured");

  const mode = process.env.WHATSAPP_FLOW_MODE === "published" ? undefined : "draft";

  const parameters = {
    flow_message_version: "3",
    flow_token: flowToken,
    flow_id: flowId,
    flow_cta: ctaText,
    flow_action: "data_exchange",
    ...(mode ? { mode } : {}),
  };

  const res = await graphRequest(`${phoneNumberId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "interactive",
      interactive: {
        type: "flow",
        header: { type: "text", text: headerText },
        body: { text: bodyText },
        footer: { text: footerText },
        action: {
          name: "flow",
          parameters,
        },
      },
    }),
  });
  return res.json();
}

/**
 * Decrypt incoming WhatsApp Flow Data Exchange payload.
 */
export function decryptFlowRequest(body) {
  const privateKeyPem = process.env.WHATSAPP_FLOW_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!privateKeyPem) {
    throw new Error("WHATSAPP_FLOW_PRIVATE_KEY is not configured");
  }

  const { encrypted_aes_key, encrypted_flow_data, initial_vector } = body;

  const aesKeyBuffer = crypto.privateDecrypt(
    {
      key: privateKeyPem,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    },
    Buffer.from(encrypted_aes_key, "base64")
  );

  const ivBuffer = Buffer.from(initial_vector, "base64");
  const encryptedDataBuffer = Buffer.from(encrypted_flow_data, "base64");

  const TAG_LENGTH = 16;
  const encryptedBody = encryptedDataBuffer.subarray(0, -TAG_LENGTH);
  const authTag = encryptedDataBuffer.subarray(-TAG_LENGTH);

  const decipher = crypto.createDecipheriv("aes-128-gcm", aesKeyBuffer, ivBuffer);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(encryptedBody), decipher.final()]);
  return {
    decryptedBody: JSON.parse(decrypted.toString("utf8")),
    aesKeyBuffer,
    initialVectorBuffer: ivBuffer,
  };
}

/**
 * Encrypt outgoing WhatsApp Flow Data Exchange response.
 */
export function encryptFlowResponse(responseObj, aesKeyBuffer, initialVectorBuffer) {
  const flippedIv = Buffer.from(initialVectorBuffer.map((b) => ~b));
  const cipher = crypto.createCipheriv("aes-128-gcm", aesKeyBuffer, flippedIv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(responseObj), "utf8"),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  return encrypted.toString("base64");
}

/**
 * Ensure a whatsapp_users row exists and check if the user can generate.
 * Free users get 1 free generation; paid users consume 1 credit.
 */
export async function checkWhatsAppAccess(supabase, waId) {
  await supabase
    .from("whatsapp_users")
    .upsert({ wa_id: waId }, { onConflict: "wa_id", ignoreDuplicates: true });

  const { data: user, error } = await supabase
    .from("whatsapp_users")
    .select("*")
    .eq("wa_id", waId)
    .single();

  if (error || !user) {
    return { allowed: false, reason: "user_lookup_failed" };
  }

  if (user.plan === "free") {
    if ((user.free_generations_used ?? 0) >= 1) {
      return { allowed: false, reason: "upgrade_required", user };
    }
    return { allowed: true, reason: null, user };
  }

  if ((user.credits_remaining ?? 0) <= 0) {
    return { allowed: false, reason: "no_credits", user };
  }

  return { allowed: true, reason: null, user };
}

/**
 * Consume 1 free generation or 1 paid credit after a FASHN job is submitted.
 */
export async function consumeWhatsAppCredit(supabase, user) {
  if (user.plan === "free") {
    await supabase
      .from("whatsapp_users")
      .update({
        free_generations_used: (user.free_generations_used ?? 0) + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("wa_id", user.wa_id);
  } else {
    await supabase
      .from("whatsapp_users")
      .update({
        credits_remaining: Math.max(0, (user.credits_remaining ?? 1) - 1),
        updated_at: new Date().toISOString(),
      })
      .eq("wa_id", user.wa_id);
  }
}
