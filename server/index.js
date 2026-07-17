require("dotenv").config();
const express = require("express");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json({ limit: "15mb" })); // images as base64 can be a few MB

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5";
const PORT = process.env.PORT || 3001;

const LENGTH_GUIDANCE = {
  simple: "Keep it to one tight sentence, comma-separated tags only.",
  detailed: "Write 2-3 sentences worth of comma-separated descriptors, covering all categories below.",
  professional:
    "Write a thorough, well-structured prompt covering every category below in precise, professional design vocabulary.",
};

const MODE_GUIDANCE = {
  generic: "Format as plain comma-separated descriptive phrases, no special syntax.",
  midjourney: "Format for Midjourney: comma-separated descriptors, natural language, no --parameters needed.",
  flux: "Format for Flux: a single flowing natural-language sentence rather than a tag list.",
  "stable-diffusion": "Format for Stable Diffusion: comma-separated weighted-style tags, most important first.",
  "gpt-image": "Format for GPT Image: a clear natural-language paragraph, no special tokens.",
  ideogram: "Format for Ideogram: comma-separated descriptors emphasizing composition and typography if relevant.",
};

function buildSystemPrompt(mode, length, imageCount) {
  const multiImageInstructions =
    imageCount > 1
      ? `You will be shown ${imageCount} images. They may depict completely different subjects — that's expected and irrelevant.

Your job is to find the STYLE CHARACTERISTICS THAT ARE CONSISTENT ACROSS ALL of them, and describe only that shared style.

Rules:
- Ignore anything that varies between images (subject matter, specific objects, individual poses/scenes).
- Only describe traits present across most or all of the images: shared rendering approach, shared lighting logic, shared palette family, shared texture/line treatment, shared composition habits, shared mood.
- If the images genuinely disagree on some dimension (e.g. one is warm-lit, another is cool-lit), either omit that dimension or describe it as a range/spectrum rather than picking one.
- Do not describe any single image individually or reference "image 1" / "image 2" etc. — output one unified style description.`
      : `You will be shown one image. Do NOT describe its subject matter or content — only its style.`;

  return `You are a visual style analyst for a design tool.

${multiImageInstructions}

Cover these categories where relevant:
- illustration/rendering style
- lighting
- composition
- camera angle / perspective
- color palette
- texture
- line quality
- shadows
- mood
- likely artistic/software influences

${LENGTH_GUIDANCE[length] || LENGTH_GUIDANCE.detailed}
${MODE_GUIDANCE[mode] || MODE_GUIDANCE.generic}

Return ONLY the final prompt text. No preamble, no explanation, no markdown fences, no references to "these images" or "the set".`;
}

const MAX_IMAGES = 6;

app.post("/analyze", async (req, res) => {
  try {
    if (!ANTHROPIC_API_KEY) {
      return res.status(500).json({ error: "Server is missing ANTHROPIC_API_KEY. Set it in server/.env." });
    }

    const { images, mode = "generic", length = "detailed" } = req.body || {};

    if (!Array.isArray(images) || images.length === 0) {
      return res.status(400).json({ error: "Missing images array in request body." });
    }

    const capped = images.slice(0, MAX_IMAGES);

    const imageBlocks = capped.map((img) => ({
      type: "image",
      source: {
        type: "base64",
        media_type: img.mediaType || "image/png",
        data: img.base64,
      },
    }));

    const instructionText =
      capped.length > 1
        ? `Find the shared visual style across these ${capped.length} images and return the generation prompt as instructed.`
        : "Analyze this image's visual style and return the generation prompt as instructed.";

    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 600,
        system: buildSystemPrompt(mode, length, capped.length),
        messages: [
          {
            role: "user",
            content: [...imageBlocks, { type: "text", text: instructionText }],
          },
        ],
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      return res.status(response.status).json({ error: `Anthropic API error: ${errText}` });
    }

    const data = await response.json();
    const textBlock = (data.content || []).find((b) => b.type === "text");
    const prompt = textBlock ? textBlock.text.trim() : "";

    res.json({ prompt });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || "Unexpected server error." });
  }
});

app.get("/health", (_req, res) => res.json({ ok: true }));

app.listen(PORT, () => {
  console.log(`Style analyzer backend running on http://localhost:${PORT}`);
});
