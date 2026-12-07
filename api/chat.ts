/**
 * api/chat.ts — Vercel Serverless Function
 *
 * Proxy seguro hacia la API de Gemini. La clave GEMINI_API_KEY
 * vive únicamente en el servidor y nunca se expone al navegador.
 *
 * Método: POST
 * Body:   { message: string, history: {role, text}[], model?: string }
 * Stream: Server-Sent Events (SSE)
 */

import { GoogleGenAI } from '@google/genai';
import { GEMINI_SYSTEM_INSTRUCTION } from '../services/geminiPrompt.js';

interface HistoryItem {
  role: 'user' | 'model';
  text: string;
}

export default async function handler(req: any, res: any) {
  // ── CORS (necesario para vercel dev en puerto diferente al de Vite) ──
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // ── Validar body ────────────────────────────────────────────────────
  const { message, history = [], model } = req.body || {};

  if (!message || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'Missing or invalid message' });
  }

  // ── Verificar clave servidor (nunca expuesta al browser) ────────────
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('[api/chat] GEMINI_API_KEY no configurada en el servidor.');
    return res.status(500).json({ error: 'API key not configured on server' });
  }

  // ── Modelo: usa el enviado por el cliente o gemini-2.0-flash por defecto ──
  const allowedModels = [
    'gemini-3-flash-preview',
    'gemini-flash-lite-latest',
  ];

  const modelName = allowedModels.includes(model)
    ? model
    : 'gemini-3-flash-preview';

  const ai = new GoogleGenAI({ apiKey });

  // ── Convertir historial al formato de Gemini ────────────────────────
  const chatHistory = (history as HistoryItem[])
    .filter((h) => h.text && h.text.trim())
    .map((h) => ({
      role: h.role,
      parts: [{ text: h.text }],
    }));

  // ── Iniciar SSE ─────────────────────────────────────────────────────
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // deshabilita buffering en nginx/Vercel

  // Flush headers
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  try {
    const chat = ai.chats.create({
      model: modelName,
      config: {
        systemInstruction: GEMINI_SYSTEM_INSTRUCTION,
      },
      history: chatHistory,
    });

    const stream = await chat.sendMessageStream({ message });

    for await (const chunk of stream) {
      const text = chunk.text ?? '';
      if (text) {
        res.write(`data: ${JSON.stringify({ text })}\n\n`);
      }
    }

    res.write('data: [DONE]\n\n');
  } catch (error: any) {
    const status = error?.status ?? error?.code ?? null;
    console.error('[api/chat] Error de Gemini:', error?.message ?? error);
    res.write(`data: ${JSON.stringify({ error: true, status })}\n\n`);
  } finally {
    res.end();
  }
}
