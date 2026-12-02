// Local demo server for the "Mis casos" mockup.
// Serves index.html and proxies two OpenAI calls so the API key never reaches the browser.
// No dependencies: Node 18+ (uses global fetch, FormData, Blob).
//
//   node server.js            → http://localhost:3000
//
// .env (not committed):
//   AI_KEY=sk-...                      OpenAI API key (required for AI and audio)
//   OPENAI_MODEL=gpt-5.4-mini          chat model with function calling
//   OPENAI_TRANSCRIBE_MODEL=gpt-4o-transcribe
//   PORT=3000  HOST=127.0.0.1
//   OPENAI_BASE_URL=…                 optional, for testing against a mock
//   DEMO_PIN=1234                      optional: required by the page if you expose the server (tunnel, LAN)

"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

/* ---------- config ---------- */
function loadEnv(file) {
  try {
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m || line.trim().startsWith("#")) continue;
      const v = m[2].replace(/^(['"])(.*)\1$/, "$2");
      if (process.env[m[1]] === undefined) process.env[m[1]] = v;
    }
  } catch { /* no .env: fine */ }
}
loadEnv(path.join(__dirname, ".env"));

const KEY = process.env.AI_KEY || process.env.OPENAI_API_KEY || "";
const CHAT_MODEL = process.env.OPENAI_MODEL || "gpt-5.4-mini";
const STT_MODEL = process.env.OPENAI_TRANSCRIBE_MODEL || "gpt-4o-transcribe";
const PORT = Number(process.env.PORT) || 3000;
// On Render (or any host that sets RENDER) listen on all interfaces so the platform can reach the port.
const HOST = process.env.HOST || (process.env.RENDER ? "0.0.0.0" : "127.0.0.1");
const PIN = process.env.DEMO_PIN || "";
const INDEX = path.join(__dirname, "index.html");
const BASE = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");

const MAX_CHAT_BYTES = 30 * 1024 * 1024; // conversation JSON, may include one photo or PDF
const MAX_AUDIO_BYTES = 24 * 1024 * 1024; // OpenAI limit is 25 MB

const STT_PROMPT = "Mensaje de voz en español de Chile sobre gestión de salud municipal. " +
  "Palabras frecuentes: CESFAM, RUT, interconsulta, Hospital San Felipe, Hospital Los Andes, " +
  "Red Salud, Estación Central, Colina, Chicureo, Calle Larga, Fonasa, ecografía, resonancia, " +
  "neurología, traumatología, don Mauricio. Escribe los RUT y fechas con números.";

/* ---------- helpers ---------- */
function send(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, {
    "content-type": type,
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
  });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error("too_large"), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}
async function openaiError(r) {
  let msg = `HTTP ${r.status}`;
  try { const j = await r.json(); if (j && j.error && j.error.message) msg = j.error.message; } catch {}
  return { status: r.status, msg };
}
const AUDIO_EXT = [
  [/ogg|opus/, "ogg"], [/webm/, "webm"], [/mp4|m4a|aac|x-m4a/, "m4a"],
  [/mpeg|mp3/, "mp3"], [/wav/, "wav"], [/flac/, "flac"],
];
function audioName(type, hint) {
  const t = String(type || "").toLowerCase();
  for (const [re, ext] of AUDIO_EXT) if (re.test(t)) return `audio.${ext}`;
  const h = String(hint || "").toLowerCase().match(/\.(ogg|opus|webm|m4a|mp4|mp3|wav|flac|aac)$/);
  if (h) return `audio.${h[1] === "opus" ? "ogg" : h[1] === "aac" ? "m4a" : h[1]}`;
  return "audio.webm";
}

/* ---------- handlers ---------- */
async function chat(req, res) {
  const raw = await readBody(req, MAX_CHAT_BYTES);
  let input;
  try { input = JSON.parse(raw.toString("utf8")); } catch { return send(res, 400, { error: "JSON inválido" }); }
  if (!Array.isArray(input.messages) || !Array.isArray(input.tools)) return send(res, 400, { error: "Faltan messages o tools" });

  // Only messages and tools pass through: model and limits are fixed here.
  const body = {
    model: CHAT_MODEL,
    messages: input.messages,
    tools: input.tools,
    tool_choice: "auto",
    max_completion_tokens: 4000,
    reasoning_effort: "low",
  };
  const call = (b) => fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${KEY}` },
    body: JSON.stringify(b),
  });
  let r = await call(body);
  if (r.status === 400) {
    const e = await openaiError(r);
    // Some models don't accept reasoning_effort: retry once without it.
    if (/reasoning/i.test(e.msg)) { delete body.reasoning_effort; r = await call(body); }
    else return send(res, 400, { error: e.msg });
  }
  if (!r.ok) { const e = await openaiError(r); return send(res, r.status, { error: e.msg }); }
  const j = await r.json();
  const choice = j.choices && j.choices[0];
  if (!choice) return send(res, 502, { error: "Respuesta vacía del modelo" });
  return send(res, 200, { message: choice.message, finish_reason: choice.finish_reason });
}

async function transcribe(req, res, url) {
  const audio = await readBody(req, MAX_AUDIO_BYTES);
  if (audio.length < 200) return send(res, 400, { error: "El audio está vacío o es muy corto" });
  const name = audioName(req.headers["content-type"], url.searchParams.get("name"));
  const form = new FormData();
  form.append("file", new Blob([audio], { type: req.headers["content-type"] || "application/octet-stream" }), name);
  form.append("model", STT_MODEL);
  form.append("language", "es");
  form.append("prompt", STT_PROMPT);
  form.append("response_format", "json");
  const r = await fetch(`${BASE}/audio/transcriptions`, {
    method: "POST",
    headers: { authorization: `Bearer ${KEY}` },
    body: form,
  });
  if (!r.ok) { const e = await openaiError(r); return send(res, r.status, { error: e.msg }); }
  const j = await r.json();
  return send(res, 200, { text: String(j.text || "").trim() });
}

/* ---------- server ---------- */
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      return send(res, 200, fs.readFileSync(INDEX), "text/html; charset=utf-8");
    }
    if (req.method === "GET" && url.pathname === "/api/status") {
      return send(res, 200, { ai: !!KEY, audio: !!KEY, model: CHAT_MODEL, transcribe_model: STT_MODEL, pin: !!PIN });
    }
    if (url.pathname.startsWith("/api/")) {
      if (req.method !== "POST") return send(res, 405, { error: "Método no permitido" });
      if (PIN && req.headers["x-demo-pin"] !== PIN) return send(res, 401, { error: "PIN incorrecto" });
      if (!KEY) return send(res, 503, { error: "Falta AI_KEY en .env" });
      if (url.pathname === "/api/chat") return await chat(req, res);
      if (url.pathname === "/api/transcribe") return await transcribe(req, res, url);
    }
    return send(res, 404, { error: "No encontrado" });
  } catch (e) {
    if (e.status === 413) return send(res, 413, { error: "Archivo demasiado grande" });
    console.error("[error]", e.message);
    if (!res.headersSent) send(res, 502, { error: "No se pudo contactar a OpenAI" });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Mis casos → http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}`);
  console.log(KEY ? `IA: ${CHAT_MODEL} · audio: ${STT_MODEL}` : "Sin AI_KEY en .env: solo modo guion, sin audio.");
  if (HOST !== "127.0.0.1" && HOST !== "localhost" && !PIN) console.warn("Ojo: el servidor es accesible desde la red y no tiene DEMO_PIN.");
});
