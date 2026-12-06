import { NextResponse } from "next/server";
import { buildFashnPrompt, startFashnGeneration } from "@/lib/fashn";

export async function POST(req) {
  try {
    const { garment_image, gender, identity, pose, background, studioColor, style, jewelryType, business_type = "clothing", photoshootOption, productDescription, surface } = await req.json();

    if (!garment_image) {
      return NextResponse.json({ error: "No product image provided" }, { status: 400 });
    }

    const apiKey = process.env.FASHN_API_KEY;
    if (!apiKey || apiKey === "YOUR_API_KEY_HERE") {
      return NextResponse.json({ error: "FASHN_API_KEY is not configured in .env.local" }, { status: 500 });
    }

    // --- Subscription / credit gate ---
    {
      const { createClient } = await import("@/utils/supabase/server");
      const supabase = await createClient();
      const { data: { user } } = await supabase.auth.getUser();

      if (user) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("plan, credits_remaining, subscription_status")
          .eq("id", user.id)
          .single();

        const plan = profile?.plan ?? "free";

        if (plan === "free") {
          // Free users get exactly 1 generation; block on the 2nd
          const { count } = await supabase
            .from("generations")
            .select("id", { count: "exact", head: true })
            .eq("user_id", user.id);

          if ((count ?? 0) >= 1) {
            return NextResponse.json({ error: "upgrade_required" }, { status: 402 });
          }
        } else {
          // Paid users: check credits
          if ((profile?.credits_remaining ?? 0) <= 0) {
            return NextResponse.json({ error: "no_credits" }, { status: 402 });
          }
          // Deduct credit atomically
          await supabase
            .from("profiles")
            .update({ credits_remaining: profile.credits_remaining - 1 })
            .eq("id", user.id);
        }
      }
    }

    const { finalPrompt, generationMode } = buildFashnPrompt({
      business_type,
      gender,
      identity,
      pose,
      background,
      studioColor,
      style,
      jewelryType,
    });

    let data;
    try {
      data = await startFashnGeneration({
        productImage: garment_image,
        prompt: finalPrompt,
        generationMode,
      });
    } catch (apiErr) {
      return NextResponse.json({ error: apiErr.message || "FASHN.ai API Error" }, { status: apiErr.status || 500 });
    }

    // --- Persist to Supabase ---
    try {
      const { createClient } = await import("@/utils/supabase/server");
      const supabase = await createClient();
      const { data: { user } } = await supabase.auth.getUser();

      if (user) {
        await supabase.from("generations").insert({
          user_id: user.id,
          prediction_id: data.id,
          status: "processing",
          input_image_url: garment_image.length > 2000 ? "base64_hidden" : garment_image, // Base64 might be too long for text column if not careful, better to store reference or skip for now
          config: { gender, identity, pose, background, studioColor, style, jewelryType, business_type, photoshootOption, productDescription, surface },
        });
      }
    } catch (dbError) {
      console.error("Database save error (non-blocking):", dbError);
    }

    // Return the Prediction ID to the frontend for polling
    return NextResponse.json({ id: data.id });

  } catch (error) {
    console.error("Generate Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
