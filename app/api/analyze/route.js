// Server-side route: receives a photo (+ optional description), asks Gemini,
// returns clean nutrition JSON. The API key never reaches the browser.

// Vercel: allow this function to run up to 60 s (default can be shorter).
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const NUTRIENT_KEYS = [
  "calories", "protein_g", "carbs_g", "fat_g", "fiber_g",
  "iron_mg", "calcium_mg", "vitamin_c_mg", "vitamin_a_mcg",
  "vitamin_b12_mcg", "sodium_mg", "potassium_mg",
];

const responseSchema = {
  type: "OBJECT",
  properties: {
    is_food: { type: "BOOLEAN" },
    dishes: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          confidence: { type: "STRING", enum: ["high", "medium", "low"] },
          estimated_grams: { type: "NUMBER" },
          main_ingredients: { type: "ARRAY", items: { type: "STRING" } },
          ...Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, { type: "NUMBER" }])),
        },
        required: ["name", "confidence", "estimated_grams", ...NUTRIENT_KEYS],
      },
    },
  },
  required: ["is_food", "dishes"],
};

// Order matters: lite models first (faster, less busy on free tier).
const MODELS = [
  process.env.GEMINI_MODEL,
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-flash-latest",
  "gemini-3.7-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
].filter(Boolean);

const PER_REQUEST_MS = Number(process.env.GEMINI_TIMEOUT_MS) || 25000; // per model
const TOTAL_MS = Number(process.env.GEMINI_TOTAL_MS) || 50000;          // whole request

function buildPrompt(description) {
  return `You are a nutrition assistant specialised in Indian food (North, South, East, West Indian, street food, home-style cooking).

Look at the photo and identify every separate dish or item on the plate (e.g. rice, dal, roti count, sabzi, curd, pickle, papad, salad).
${description ? `The user described the meal as: "${description}". Trust this description over your visual guess if they conflict (dish name, oil/ghee amount, portion, count).` : "The user gave no description."}

Respond ONLY with JSON in this shape:
{"is_food": true, "dishes": [{"name": "...", "confidence": "high|medium|low", "estimated_grams": 0, "main_ingredients": ["..."], ${NUTRIENT_KEYS.map((k) => `"${k}": 0`).join(", ")}}]}

For EACH item:
- name: common Indian name (e.g. "Dal Tadka", "Phulka Roti (2)", "Masala Dosa")
- confidence: how sure you are of the identification
- estimated_grams: portion visible, in grams (a roti is ~35-40 g, a katori of dal ~150 g, a plate of rice ~150-200 g)
- main_ingredients: 3-6 key ingredients
- nutrient values for THAT portion (not per 100 g), assuming typical home-style preparation unless told otherwise. Use 0 only if truly negligible.

If the image is not food, return {"is_food": false, "dishes": []}.`;
}

// ---------- helpers ----------

const errorJson = (message, status) => Response.json({ error: message }, { status });

const toNum = (v) => {
  const n = typeof v === "string" ? parseFloat(v) : Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

// Pull JSON out of the model's reply even if it added ```json fences or extra text
function extractJson(text) {
  if (!text) return null;
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  try { return JSON.parse(cleaned); } catch {}
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try { return JSON.parse(cleaned.slice(start, end + 1)); } catch {}
  }
  return null;
}

// Make sure every dish has sane values so the UI never shows NaN or breaks the slider
function sanitize(parsed) {
  const rawDishes = Array.isArray(parsed?.dishes) ? parsed.dishes : [];
  const dishes = rawDishes
    .filter((d) => d && typeof d === "object")
    .slice(0, 15)
    .map((d) => {
      const out = {
        name: String(d.name || "Unknown dish").slice(0, 80),
        confidence: ["high", "medium", "low"].includes(d.confidence) ? d.confidence : "medium",
        estimated_grams: Math.min(2000, Math.max(5, toNum(d.estimated_grams) || 100)),
        main_ingredients: Array.isArray(d.main_ingredients)
          ? d.main_ingredients.map(String).slice(0, 8)
          : [],
      };
      for (const k of NUTRIENT_KEYS) out[k] = toNum(d[k]);
      return out;
    });
  const isFood = parsed?.is_food === false ? false : dishes.length > 0;
  return { is_food: isFood, dishes: isFood ? dishes : [] };
}

async function callGemini(model, apiKey, body, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      }
    );
    const raw = await res.text();
    return { ok: res.ok, status: res.status, raw };
  } catch (e) {
    return { ok: false, status: e.name === "AbortError" ? 504 : 502, raw: String(e.message || e) };
  } finally {
    clearTimeout(timer);
  }
}

function errorMessage(raw) {
  try { return JSON.parse(raw)?.error?.message || ""; } catch { return ""; }
}

// ---------- route ----------

export async function POST(req) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return errorJson("Server is missing GEMINI_API_KEY. Add it to .env.local (or Vercel env vars) and restart.", 500);

  let payload;
  try { payload = await req.json(); } catch { return errorJson("Bad request.", 400); }
  const { image, mimeType, description } = payload || {};
  if (!image || typeof image !== "string") return errorJson("No image received.", 400);
  if (image.length > 6_000_000) return errorJson("Image is too large. Try a smaller photo.", 413);

  const mime = /^image\/(jpeg|png|webp|heic|heif)$/.test(mimeType) ? mimeType : "image/jpeg";
  const desc = typeof description === "string" ? description.trim().slice(0, 300) : "";

  const makeBody = (withSchema) => ({
    contents: [{
      parts: [
        { text: buildPrompt(desc) },
        { inline_data: { mime_type: mime, data: image } },
      ],
    }],
    generationConfig: withSchema
      ? { responseMimeType: "application/json", responseSchema }
      : { responseMimeType: "application/json" },
  });

  const started = Date.now();
  let lastStatus = 503, lastMsg = "";

  for (const model of MODELS) {
    const remaining = TOTAL_MS - (Date.now() - started);
    if (remaining < 3000) break;

    let useSchema = true;
    for (let attempt = 0; attempt < 2; attempt++) {
      console.log(`Trying ${model}${useSchema ? "" : " (no schema)"}...`);
      const r = await callGemini(model, apiKey, makeBody(useSchema), Math.min(PER_REQUEST_MS, TOTAL_MS - (Date.now() - started)));

      if (r.ok) {
        let data;
        try { data = JSON.parse(r.raw); } catch { data = null; }
        const cand = data?.candidates?.[0];
        const text = (cand?.content?.parts || [])
          .filter((p) => typeof p.text === "string" && !p.thought)
          .map((p) => p.text)
          .join("");
        const parsed = extractJson(text);

        if (parsed) {
          console.log(`Used model: ${model}`);
          return Response.json(sanitize(parsed));
        }

        const reason = cand?.finishReason || data?.promptFeedback?.blockReason || "empty";
        console.error(`Model ${model} gave unusable output (${reason}).`);
        lastStatus = 502;
        lastMsg = "The AI couldn't read this photo. Try another photo or add a short description.";
        break; // try next model
      }

      lastStatus = r.status;
      lastMsg = errorMessage(r.raw);
      console.error(`Model ${model} failed (${r.status}): ${lastMsg || r.raw.slice(0, 200)}`);

      // Bad / missing API key: no other model will work either
      if (r.status === 401 || /API key not valid|API_KEY_INVALID/i.test(lastMsg)) {
        return errorJson("Your Gemini API key is invalid. Check GEMINI_API_KEY in .env.local.", 401);
      }
      // Some models reject the response schema: retry the same model once without it
      if (r.status === 400 && useSchema && /schema|response_schema|responseSchema|generation_config/i.test(lastMsg)) {
        useSchema = false;
        continue;
      }
      break; // anything else (404 retired, 429 quota, 503 busy, timeout): next model
    }
  }

  const friendly = {
    429: "Free-tier limit reached. Wait a minute and try again.",
    503: "Gemini servers are busy right now. Please try again in a few seconds.",
    504: "The AI took too long to respond. Please try again.",
    502: lastMsg || "Couldn't reach the AI service. Check your internet and try again.",
  }[lastStatus] || `AI error ${lastStatus}${lastMsg ? `: ${lastMsg}` : ""}`;

  return errorJson(friendly, lastStatus >= 400 && lastStatus < 600 ? lastStatus : 503);
}
