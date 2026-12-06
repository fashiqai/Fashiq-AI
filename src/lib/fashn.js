const POSE_VARIATIONS = {
  "Front": [
    "facing forward with a relaxed natural posture and subtle head tilt",
    "standing facing camera with weight shifted naturally to one side",
    "clean front-on editorial pose with hands naturally at sides",
    "facing the viewer with a gentle, candid forward-facing stance",
    "facing forward with a soft, engaging expression and relaxed shoulders",
  ],
  "Side View": [
    "elegant side profile captured naturally from a 45-degree angle",
    "captured in a candid 3/4 profile view looking slightly away",
    "side view with a natural editorial posture, torso slightly turned forward",
    "standing in a clean profile view with weight naturally distributed",
  ],
  "Back": [
    "viewed from behind, showcasing full back detail with natural fabric drapes",
    "standing with back to camera, head subtly turned to look over shoulder",
    "graceful back view in a relaxed, non-stiff fashion stance",
    "clean back profile focusing on garment silhouette and texture",
  ],
  "Walking": [
    "mid-stride in a candid street-style moment, walking naturally",
    "walking gracefully as if on a catwalk, subtle movement blur",
    "stepping forward with natural motion and an effortlessly chic gait",
    "caught in a confident forward movement, dynamic and alive",
  ],
  "Sitting": [
    "sitting elegantly on a minimalist chair, showcasing how the fabric drapes",
    "resting naturally in a seated pose, relaxed editorial posture",
    "sitting comfortably with a chic, candid lean toward the camera",
    "sophisticated seated position focusing on the garment's natural flow",
  ],
  "Leaning": [
    "leaning naturally against a texture-rich wall, relaxed shoulders",
    "leaning gracefully with a candid and approachable fashion vibe",
    "rested stance against a minimalist pillar, chic and natural posture",
    "relaxed leaning pose with subtle movement and natural micro-expressions",
  ],
  "Hands on Hips": [
    "powerful fashion silhouette with one hand naturally on a hip",
    "classic hands-on-hips xpose with relaxed fingers and a soft expression",
    "standing confidently with hands on hips, editorial weight distribution",
    "empowered fashion stance with subtle, natural body angles",
  ],
  "Close up (Full)": [
    "High-end close-up portrait, focusing on the model's upper body and face",
    "Editorial beauty shot, intimate framing, detailed skin textures",
    "Professional close-up photography, elegant head and shoulder framing",
    "Macro-style fashion portrait, soft depth of field, focused on accessories",
  ],
  "Close up (Half Face)": [
    "Close-up focus on the garment and accessory, model's face partially framed",
    "Intimate detail shot, cinematic cropping, focus on material and texture",
    "Artistic fashion crop, emphasizing the product with natural human interaction",
    "Detailed macro view of the fashion piece on model, soft focus on features",
  ],
};

const PHOTOGRAPHY_VIBE = [
  "shot on 35mm film, realistic skin textures, high-end editorial style",
  "natural window lighting, soft shadows, sharp focus on fabric weave",
  "cinematic lighting, professional boutique photography, 8k resolution, raw photo",
  "dramatic soft lighting, high-fashion aesthetic, intricate detail, photorealistic",
];

const JEWELRY_STYLE_MAP = {
  "Auto": "a high-end luxury jewelry catalog photoshoot, showcasing the ornament's brilliance and craftsmanship on a model",
  "Editorial High-Fashion": "a high-end high-fashion editorial photoshoot, full face portrait with elegant upper torso framing, showcasing the jewelry piece as a statement accessory, professional studio lighting",
  "Cinematic Half-Cut": "a cinematic close-up with an artistic half-face crop, extreme focus on the jewelry's intricate details, dramatic lighting with soft shadows, high-fashion aesthetic",
  "Luminous Detail": "an extreme macro shot focusing entirely on the craftsmanship and stones of the necklace, highlighting luminous gemstone brilliance and fine metal textures, glowing reflections, soft-focus skin background",
  "Editorial Earring": "a high-end beauty portrait focusing on a model wearing luxury earrings, full face framed elegantly, high-fashion lighting, sharp focus on jewelry sparkle",
  "Macro Ear": "an extreme macro close-up of the ear and earring, capturing every detail of the stones and metalwork, soft depth of field, cinematic lighting",
  "Classic Editorial Ring": "a high-end jewelry editorial photoshoot, a model's hand resting gracefully near her chin, soft-focus face in background, professional studio lighting, sharp focus on the gemstone ring",
  "Cinematic Glow Ring": "a cinematic beauty shot, hand placed near lips, dramatic lighting highlighting the ring's sparkle and metallic reflections, warm fashion aesthetic",
  "Minimalist Product Ring": "a clean, minimalist jewelry catalog shot, hand resting on a soft white fabric surface, neutral lighting, absolute focus on the ring's design and clarity",
  "Graceful Portrait Ring": "a sophisticated fashion portrait, model's fingers near her cheek, showing a luxury ring on the finger, elegant lighting, shallow depth of field",
  "Soft Macro Ring": "a soft-focus macro shot of a model's hand, focused entirely on a delicate ring, smooth skin textures, natural lighting, high-end catalog feel",
  "Artistic Stance Ring": "an artistic jewelry pose, hand held in a dynamic, graceful position, showcasing the ring against a clean minimalist background, sharp focus, 8k resolution",
};

const STUDIO_COLOR_PROMPTS = {
  "White": "pure white seamless studio backdrop",
  "Light Grey": "neutral light grey seamless studio backdrop",
  "Warm Beige": "warm beige seamless studio backdrop",
  "Soft Pink": "soft pastel pink seamless studio backdrop",
  "Black": "deep black seamless studio backdrop",
};

const IDENTITY_PROMPT_MAP = {
  "Western": "Western European features, high-fashion editorial look",
  "East Asian": "East Asian features, modern high-fashion editorial look",
  "African": "African features, radiant rich complexion, striking high-fashion editorial look",
  "Indian": "South Asian Indian features, elegant high-fashion editorial look",
  "Latino": "Latino Hispanic features, warm radiant complexion, high-fashion editorial look",
};

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/**
 * Build the FASHN.ai prompt and generationMode from studio/flow parameters.
 */
export function buildFashnPrompt({
  business_type = "clothing",
  gender = "Female",
  identity = "Western",
  pose = "Best Match",
  background = "Studio",
  studioColor = "White",
  style = "Auto",
  jewelryType = "Auto",
}) {
  let targetPose = pose || "standing elegantly";
  if (pose === "Best Match") {
    targetPose = pickRandom([
      "in the most flattering and commercially effective pose for this specific garment type, chosen to best showcase the cut, drape, and design details",
      `in an AI-selected optimal pose that maximises the visual appeal and product clarity of the garment for a ${gender} model in a ${background} setting`,
      "in the ideal editorial pose determined by the garment's silhouette and style, ensuring maximum product visibility and natural body language",
      `in a pose naturally suited to this type of clothing, selected to highlight fit, fabric movement, and overall style for ${gender} fashion`,
    ]);
  } else if (POSE_VARIATIONS[pose]) {
    targetPose = pickRandom(POSE_VARIATIONS[pose]);
  }

  const randomVibe = pickRandom(PHOTOGRAPHY_VIBE);
  const year = new Date().getFullYear();

  if (business_type === "jewelry") {
    const generationMode = "quality";
    let categoryKeywords = "luxury jewelry, gold and gemstone reflections, fine metal craftsmanship, sparkling ornaments, exquisite detail, high-end accessory brand";
    if (jewelryType && jewelryType !== "Auto") {
      categoryKeywords = `${jewelryType.toLowerCase()} ${categoryKeywords}`;
    }
    const compositionStyle = JEWELRY_STYLE_MAP[style || "Auto"] || JEWELRY_STYLE_MAP["Auto"];
    const finalPrompt = `A high-end ${year} luxury jewelry catalog photoshoot, ${compositionStyle}, wearing ${categoryKeywords}, shot on a ${gender} model. ${randomVibe}, sharp focus on product, high-end gemstone brilliance, realistic skin textures, 8k resolution, masterpiece.`;
    return { finalPrompt, generationMode };
  }

  const generationMode = "fast";
  const modelIdentityPrompt = IDENTITY_PROMPT_MAP[identity] || `${identity || "Western"} features, high-fashion editorial look`;
  const backgroundPrompt = background === "Studio"
    ? `a minimalist ${STUDIO_COLOR_PROMPTS[studioColor] || "white seamless studio backdrop"}, no props, no distractions, clean product-focused studio environment`
    : `a professional ${background} setting`;

  const finalPrompt = `A luxury ${year} fashion photoshoot, a ${gender} model with ${modelIdentityPrompt}, ${targetPose}, ${backgroundPrompt}. ${randomVibe}, natural skin pores, realistic micro-expressions, avoid plastic look, hyper-realistic, masterpiece.`;
  return { finalPrompt, generationMode };
}

/**
 * Submit a product-to-model job to FASHN.ai and return { id }.
 */
export async function startFashnGeneration({ productImage, prompt, generationMode = "fast" }) {
  const apiKey = process.env.FASHN_API_KEY;
  if (!apiKey || apiKey === "YOUR_API_KEY_HERE") {
    throw new Error("FASHN_API_KEY is not configured");
  }

  const response = await fetch("https://api.fashn.ai/v1/run", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model_name: "product-to-model",
      inputs: {
        product_image: productImage,
        prompt,
        output_format: "png",
        generation_mode: generationMode,
        return_base64: false,
      },
    }),
  });

  const data = await response.json();
  if (!response.ok) {
    const err = new Error(data.message || "FASHN.ai API Error");
    err.status = response.status;
    throw err;
  }
  return data;
}

/**
 * Fetch current FASHN.ai status for a prediction ID.
 */
export async function getFashnStatus(id) {
  const apiKey = process.env.FASHN_API_KEY;
  const response = await fetch(`https://api.fashn.ai/v1/status/${id}`, {
    headers: { "Authorization": `Bearer ${apiKey}` },
  });
  const data = await response.json();
  if (!response.ok) {
    const err = new Error(data.message || "FASHN.ai API Error");
    err.status = response.status;
    throw err;
  }
  return data;
}

/**
 * Download an image URL and mirror it into the Supabase Storage "photoshoots" bucket.
 */
export async function mirrorImageToSupabase(supabase, imageUrl, fileName) {
  const imgRes = await fetch(imageUrl);
  if (!imgRes.ok) {
    throw new Error(`Image fetch failed: ${imgRes.status}`);
  }
  const arrayBuffer = await imgRes.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const { error: uploadError } = await supabase.storage
    .from("photoshoots")
    .upload(fileName, buffer, { contentType: "image/png", upsert: true });

  if (uploadError) {
    throw new Error(uploadError.message);
  }

  const { data: { publicUrl } } = supabase.storage.from("photoshoots").getPublicUrl(fileName);
  return publicUrl;
}

/**
 * Poll FASHN.ai until completed or failed (used in async background jobs).
 */
export async function pollFashnUntilDone(id, { maxAttempts = 25, intervalMs = 2000 } = {}) {
  for (let i = 0; i < maxAttempts; i++) {
    await new Promise((r) => setTimeout(r, intervalMs));
    const data = await getFashnStatus(id);
    if (data.status === "completed" && data.output?.length > 0) {
      return { status: "completed", outputUrl: data.output[0] };
    }
    if (data.status === "failed" || data.status === "error") {
      return { status: "failed", error: data.error || "Generation failed" };
    }
  }
  return { status: "timeout", error: "Generation timed out" };
}
