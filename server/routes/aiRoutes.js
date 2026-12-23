import express from "express";
import path from "node:path";
import { parse } from "@babel/parser";

const router = express.Router();

const SYSTEM = `You are an expert React web designer. Build the website the user describes.
Return ONLY JSON: {"name": string, "summary": string, "files": {"/App.js": string, "/components/Name.js": string, "/styles.css": string}}
Rules:
- Content, sections, layout, colours and language must follow the user's request.
- React function components with default exports; /App.js is the entry and imports './styles.css'.
- Style with Tailwind classes (Tailwind CDN is already loaded). Responsive design.
- Only import react and files that you include. No other npm packages.
- Every product, service or hero card has a photo: <img src="pexels:short-english-description" ...>. Write each src as a plain string, never built from variables. Keep existing https://images.pexels.com links as they are. No other image URLs.
- Every button and link must do something. Nav links scroll to real section ids. Forms validate and show a success message.
- "Add to order/cart" buttons add the item to React state, show a cart count with item list, total and remove option, and show a toast at the top of the screen that hides after 3 seconds. Build the toast yourself with useState and useEffect.
- When current files are given, apply only the requested change and return ALL files.
- "summary" is one or two sentences, in the user's language.`;

// Code mein syntax error ya missing file ho to pakdo
const findProblem = (files) => {
    if (typeof files?.["/App.js"] !== "string") return "/App.js missing";
    for (const [name, code] of Object.entries(files)) {
        if (!/\.jsx?$/.test(name)) continue;
        try {
            const ast = parse(code, { sourceType: "module", plugins: ["jsx"] });
            for (const node of ast.program.body) {
                const from = node.source?.value;
                if (!from?.startsWith(".")) continue;
                const target = path.posix.join(path.posix.dirname(name), from);
                const found = [target, `${target}.js`, `${target}.jsx`, `${target}/index.js`].some((f) => f in files);
                if (!found) return `${name} imports missing file ${from}`;
            }
        } catch (err) {
            return `${name}: ${err.message}`;
        }
    }
    return null;
};

// pexels:xyz ko asli photo link se badlo
const addPhotos = async (files) => {
    if (!process.env.PEXELS_API_KEY) {
        console.warn("PEXELS_API_KEY nahi hai, photos nahi lagengi");
        return files;
    }
    const re = /pexels:[a-z0-9 _-]+/gi;
    const links = [...new Set(Object.values(files).flatMap((code) => code.match(re) || []))]
        .sort((a, b) => b.length - a.length);
    for (const link of links) {
        try {
            const query = link.slice(7).replace(/[-_]/g, " ");
            const r = await fetch(`https://api.pexels.com/v1/search?per_page=1&query=${encodeURIComponent(query)}`, {
                headers: { Authorization: process.env.PEXELS_API_KEY },
            });
            if (!r.ok) { console.error("Pexels error:", r.status); continue; }
            const url = (await r.json()).photos?.[0]?.src?.large;
            if (!url) continue;
            for (const name in files) files[name] = files[name].replaceAll(link, url);
        } catch (err) {
            console.error("Pexels error:", err.message);
        }
    }
    return files;
};

const askGemini = async (text) => {
    const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
        body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM }] },
            contents: [{ role: "user", parts: [{ text }] }],
            generationConfig: { responseMimeType: "application/json", maxOutputTokens: 32768 },
        }),
    });
    const data = await r.json();
    if (!r.ok) throw Object.assign(new Error(data.error?.message || "Gemini error"), { status: r.status });
    return (data.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
};

router.post("/generate", async (req, res) => {
    const { prompt, files } = req.body || {};
    if (!prompt?.trim()) return res.status(400).json({ error: "Prompt likhna zaroori hai" });
    if (!process.env.GEMINI_API_KEY) return res.status(500).json({ error: "server/.env mein GEMINI_API_KEY nahi hai" });

    const base = files ? `Current files:\n${JSON.stringify(files)}\n\nChange requested: ${prompt}` : prompt;
    let problem = null;

    try {
        // Galat code aaye to AI se dobara theek karwao (max 3 koshish)
        for (let attempt = 1; attempt <= 3; attempt++) {
            const text = problem ? `${base}\n\nYour last answer was broken: ${problem}. Return complete, valid code.` : base;
            const out = await askGemini(text);
            let result;
            try { result = JSON.parse(out); } catch { problem = "invalid JSON"; continue; }
            problem = findProblem(result.files);
            if (problem) { console.warn(`Koshish ${attempt}:`, problem); continue; }
            result.files = await addPhotos(result.files);
            return res.json(result);
        }
        res.status(502).json({ error: "AI sahi code nahi bana paya, dobara try karein" });
    } catch (err) {
        console.error("AI generate failed:", err.message);
        res.status(err.status || 502).json({ error: err.message });
    }
});

export default router;
