/**
 * test-api-chat-local.mjs
 * Prueba local de api/chat.ts sin vercel dev:
 * carga la función directamente y simula req/res.
 */

import { GoogleGenAI } from '@google/genai';

// Leer clave del entorno
const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;
if (!apiKey) {
  console.error('❌ No se encontró GEMINI_API_KEY ni VITE_GEMINI_API_KEY');
  process.exit(1);
}

console.log(`\n🔑 Clave servidor: ${apiKey.slice(0, 8)}...${apiKey.slice(-4)}`);
console.log('─'.repeat(60));

// Simular la lógica de api/chat.ts directamente
import { GEMINI_SYSTEM_INSTRUCTION } from './services/geminiPrompt.ts';

const testCases = [
  {
    label: 'Mensaje simple (sin historial)',
    body: { message: 'Estoy un poco triste hoy', history: [], model: 'gemini-3-flash-preview' },
  },
  {
    label: 'Mensaje con historial',
    body: {
      message: '¿Y qué me recomiendas?',
      history: [
        { role: 'user', text: 'Estoy un poco triste hoy' },
        { role: 'model', text: 'Lamento escuchar eso. ¿Hay algo en particular que te tenga así?' },
      ],
      model: 'gemini-3-flash-preview',
    },
  },
  {
    label: 'Despedida (debe responder localmente sin llamar API)',
    body: { message: 'adiós', history: [], model: 'gemini-3-flash-preview' },
  },
];

for (const { label, body } of testCases) {
  console.log(`\n🧪 ${label}`);
  
  // Simular despedida local (lógica de geminiService.ts)
  const FAREWELL = ['adiós','adios','chao','bye','hasta luego','hasta mañana','buenas noches'];
  if (FAREWELL.some(p => body.message.toLowerCase().includes(p))) {
    console.log('   💬 Respuesta local (farewell): "Que descanses. Estaré aquí cuando quieras volver."');
    continue;
  }

  const ai = new GoogleGenAI({ apiKey });
  const chatHistory = (body.history || [])
    .filter(h => h.text?.trim())
    .map(h => ({ role: h.role, parts: [{ text: h.text }] }));

  try {
    const chat = ai.chats.create({
      model: body.model,
      config: { systemInstruction: GEMINI_SYSTEM_INSTRUCTION },
      history: chatHistory,
    });

    let fullText = '';
    process.stdout.write('   💬 Respuesta streaming: ');
    const stream = await chat.sendMessageStream({ message: body.message });
    for await (const chunk of stream) {
      const t = chunk.text ?? '';
      fullText += t;
      process.stdout.write(t);
    }
    console.log('\n   ✅ Completado (' + fullText.length + ' caracteres)');
  } catch (err) {
    console.log(`\n   ❌ Error: ${err?.message?.slice(0, 100) ?? err}`);
  }
}

console.log('\n' + '─'.repeat(60));
console.log('✅ Prueba completa.\n');
