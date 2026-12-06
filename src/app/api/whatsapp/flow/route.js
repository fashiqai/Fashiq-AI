import { after } from "next/server";
import {
  buildFashnPrompt,
  startFashnGeneration,
  pollFashnUntilDone,
  mirrorImageToSupabase,
} from "@/lib/fashn";
import {
  getServiceSupabase,
  decryptFlowRequest,
  encryptFlowResponse,
  checkWhatsAppAccess,
  consumeWhatsAppCredit,
  sendWhatsAppText,
  sendWhatsAppImage,
} from "@/lib/whatsapp";

export const maxDuration = 60;

const JEWELRY_STYLES_BY_TYPE = {
  "Auto": [{ id: "Auto", title: "Auto (Best Match)" }],
  "Necklace": [
    { id: "Auto", title: "Auto (Best Match)" },
    { id: "Editorial High-Fashion", title: "Editorial (Full face & portrait)" },
    { id: "Cinematic Half-Cut", title: "Cinematic (Half-face close-up)" },
    { id: "Luminous Detail", title: "Luminous (Macro product focus)" },
  ],
  "Earrings": [
    { id: "Auto", title: "Auto (Best Match)" },
    { id: "Editorial Earring", title: "Editorial (Full face & portrait)" },
    { id: "Macro Ear", title: "Macro Detail (Close-up focus)" },
  ],
  "Ring on finger": [
    { id: "Auto", title: "Auto (Best Match)" },
    { id: "Classic Editorial Ring", title: "Classic Editorial" },
    { id: "Cinematic Glow Ring", title: "Cinematic Glow" },
    { id: "Minimalist Product Ring", title: "Minimalist Product" },
    { id: "Graceful Portrait Ring", title: "Graceful Portrait" },
    { id: "Soft Macro Ring", title: "Soft Macro" },
    { id: "Artistic Stance Ring", title: "Artistic Stance" },
  ],
};

function completeFlow(flowToken, extraParams = {}) {
  return {
    screen: "SUCCESS",
    data: {
      extension_message_response: {
        params: {
          flow_token: flowToken,
          ...extraParams,
        },
      },
    },
  };
}

export async function POST(req) {
  let rawJson;
  try {
    rawJson = await req.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  let decrypted;
  try {
    decrypted = decryptFlowRequest(rawJson);
  } catch (err) {
    console.error("[whatsapp/flow] decryption failed:", err.message);
    return new Response("Decryption failed", { status: 421 });
  }

  const { decryptedBody, aesKeyBuffer, initialVectorBuffer } = decrypted;
  const { action, screen, data, flow_token: flowToken } = decryptedBody;

  const respond = (payload) => {
    const encryptedBase64 = encryptFlowResponse(payload, aesKeyBuffer, initialVectorBuffer);
    return new Response(encryptedBase64, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  };

  // 1. Meta Health Check
  if (action === "ping") {
    return respond({ data: { status: "active" } });
  }

  // 2. Flow Opened (INIT)
  if (action === "INIT") {
    return respond({
      screen: "CATEGORY_SCREEN",
      data: {
        product_types: [
          { id: "clothing", title: "Clothing / Apparel" },
          { id: "jewelry", title: "Jewelry / Accessories" },
        ],
        genders: [
          { id: "Female", title: "Female" },
          { id: "Male", title: "Male" },
        ],
        identities: [
          { id: "Western", title: "Western" },
          { id: "Indian", title: "Indian" },
          { id: "East Asian", title: "East Asian" },
          { id: "African", title: "African" },
          { id: "Latino", title: "Latino" },
        ],
      },
    });
  }

  // 3. Screen Transitions & Generation Submission (data_exchange)
  if (action === "data_exchange") {
    if (screen === "CATEGORY_SCREEN") {
      const businessType = data?.business_type || "clothing";
      const gender = data?.gender || "Female";
      const identity = data?.identity || "Western";

      if (businessType === "jewelry") {
        return respond({
          screen: "JEWELRY_OPTIONS_SCREEN",
          data: {
            gender,
            jewelry_types: [
              { id: "Auto", title: "Auto (Detect Jewelry)" },
              { id: "Necklace", title: "Necklace" },
              { id: "Earrings", title: "Earrings" },
              { id: "Ring on finger", title: "Ring on finger" },
            ],
            styles: JEWELRY_STYLES_BY_TYPE["Auto"],
          },
        });
      }

      return respond({
        screen: "CLOTHING_OPTIONS_SCREEN",
        data: {
          gender,
          identity,
          poses: [
            { id: "Best Match", title: "Best Match (AI Picks)" },
            { id: "Front", title: "Front" },
            { id: "Side View", title: "Side View" },
            { id: "Back", title: "Back" },
            { id: "Walking", title: "Walking" },
            { id: "Sitting", title: "Sitting" },
            { id: "Leaning", title: "Leaning" },
            { id: "Hands on Hips", title: "Hands on Hips" },
            { id: "Close up (Full)", title: "Close up (Full)" },
            { id: "Close up (Half Face)", title: "Close up (Half Face)" },
          ],
          backgrounds: [
            { id: "Studio", title: "Minimalist Studio" },
            { id: "Indoor", title: "Luxury Indoor" },
            { id: "Outdoor", title: "Natural Outdoor" },
            { id: "Urban Street", title: "Urban Street" },
          ],
          studio_colors: [
            { id: "White", title: "White" },
            { id: "Light Grey", title: "Light Grey" },
            { id: "Warm Beige", title: "Warm Beige" },
            { id: "Soft Pink", title: "Soft Pink" },
            { id: "Black", title: "Black" },
          ],
        },
      });
    }

    // Dynamic style refresh when user picks a jewelryType inside JEWELRY_OPTIONS_SCREEN
    if (screen === "JEWELRY_OPTIONS_SCREEN" && data?.trigger === "jewelry_type_changed") {
      const selectedType = data?.jewelryType || "Auto";
      return respond({
        screen: "JEWELRY_OPTIONS_SCREEN",
        data: {
          styles: JEWELRY_STYLES_BY_TYPE[selectedType] || JEWELRY_STYLES_BY_TYPE["Auto"],
        },
      });
    }

    // Final Submit from either CLOTHING_OPTIONS_SCREEN or JEWELRY_OPTIONS_SCREEN
    if (screen === "CLOTHING_OPTIONS_SCREEN" || screen === "JEWELRY_OPTIONS_SCREEN") {
      const supabase = getServiceSupabase();

      const { data: session, error: sessionErr } = await supabase
        .from("whatsapp_sessions")
        .select("*")
        .eq("flow_token", flowToken)
        .single();

      if (sessionErr || !session) {
        return respond({
          screen,
          data: { error_message: "Session expired. Please send your product photo again." },
        });
      }

      const access = await checkWhatsAppAccess(supabase, session.wa_id);
      if (!access.allowed) {
        after(async () => {
          await sendWhatsAppText(
            session.wa_id,
            "You've used your 1 free Fashiq AI photoshoot! Please upgrade your plan to generate more."
          );
        });
        return respond(completeFlow(flowToken, { status: "upgrade_required" }));
      }

      const config = {
        business_type: screen === "JEWELRY_OPTIONS_SCREEN" ? "jewelry" : "clothing",
        gender: data?.gender || "Female",
        identity: data?.identity || "Western",
        pose: data?.pose || "Best Match",
        background: data?.background || "Studio",
        studioColor: data?.studioColor || "White",
        jewelryType: data?.jewelryType || "Auto",
        style: data?.style || "Auto",
      };

      const { finalPrompt, generationMode } = buildFashnPrompt(config);
      const prediction = await startFashnGeneration({
        productImage: session.input_image_url,
        prompt: finalPrompt,
        generationMode,
      });

      await consumeWhatsAppCredit(supabase, access.user);

      await supabase
        .from("whatsapp_sessions")
        .update({
          status: "processing",
          prediction_id: prediction.id,
          config,
          updated_at: new Date().toISOString(),
        })
        .eq("flow_token", flowToken);

      // Run polling + Supabase Storage mirror + WhatsApp image reply in background
      after(async () => {
        try {
          await sendWhatsAppText(
            session.wa_id,
            "✨ Generating your Fashiq AI photoshoot... You'll receive your image here in about 15–30 seconds!"
          );

          const result = await pollFashnUntilDone(prediction.id, {
            maxAttempts: 25,
            intervalMs: 2000,
          });

          if (result.status === "completed" && result.outputUrl) {
            let finalUrl = result.outputUrl;
            try {
              finalUrl = await mirrorImageToSupabase(
                supabase,
                result.outputUrl,
                `wa-${prediction.id}.png`
              );
            } catch (mirrorErr) {
              console.error("[whatsapp/flow] mirror error:", mirrorErr.message);
            }

            await supabase
              .from("whatsapp_sessions")
              .update({
                status: "completed",
                output_image_url: finalUrl,
                updated_at: new Date().toISOString(),
              })
              .eq("flow_token", flowToken);

            await sendWhatsAppImage(
              session.wa_id,
              finalUrl,
              "Here is your Fashiq AI photoshoot! ✨"
            );
          } else {
            await supabase
              .from("whatsapp_sessions")
              .update({
                status: "failed",
                updated_at: new Date().toISOString(),
              })
              .eq("flow_token", flowToken);

            await sendWhatsAppText(
              session.wa_id,
              "Sorry, the photoshoot generation failed or timed out. Please send your photo again to retry."
            );
          }
        } catch (bgErr) {
          console.error("[whatsapp/flow] background delivery error:", bgErr);
        }
      });

      return respond(completeFlow(flowToken, { status: "processing" }));
    }
  }

  return respond({
    screen: "CATEGORY_SCREEN",
    data: { error_message: "Unsupported action" },
  });
}
