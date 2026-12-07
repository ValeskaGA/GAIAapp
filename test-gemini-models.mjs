/**
 * test-gemini-models.mjs
 * Script de diagnóstico: verifica disponibilidad de modelos Gemini.
 * Uso: node test-gemini-models.mjs
 * Requiere: VITE_GEMINI_API_KEY en .env (se lee con --env-file)
 */

import { GoogleGenAI } from '@google/genai';

const apiKey = process.env.VITE_GEMINI_API_KEY;

if (!apiKey) {
  console.error('❌ VITE_GEMINI_API_KEY no encontrada en el entorno.');
  console.error('   Ejecuta con: node --env-file=.env test-gemini-models.mjs');
  process.exit(1);
}

console.log(`\n🔑 Clave cargada: ${apiKey.slice(0, 8)}...${apiKey.slice(-4)}`);
console.log('─'.repeat(60));

const ai = new GoogleGenAI({ apiKey });

const modelsToTest = [
  { name: 'gemini-3-flash-preview', label: 'PRO (actual en types.ts)' },
  { name: 'gemini-flash-lite-latest', label: 'FLASH (actual en types.ts)' },
  { name: 'gemini-2.0-flash', label: 'gemini-2.0-flash (candidato estable PRO)' },
  { name: 'gemini-2.5-flash-preview-05-20', label: 'gemini-2.5-flash-preview (candidato PRO)' },
];

for (const { name, label } of modelsToTest) {
  process.stdout.write(`\n🧪 ${label}\n   Modelo: ${name}\n   Estado: `);
  try {
    const chat = ai.chats.create({ model: name });
    const response = await chat.sendMessage({ message: 'Hola, responde solo "OK"' });
    const preview = (response.text ?? '').slice(0, 60).replace(/\n/g, ' ');
    console.log(`✅ Disponible — "${preview}"`);
  } catch (err) {
    const msg = err?.message ?? String(err);
    const isNotFound = msg.includes('404') || msg.toLowerCase().includes('not found') || msg.toLowerCase().includes('not supported');
    const isAuth = msg.includes('401') || msg.includes('403') || msg.toLowerCase().includes('api key');
    if (isAuth) {
      console.log(`🔐 Error de autenticación — clave inválida o sin permisos`);
    } else if (isNotFound) {
      console.log(`❌ Modelo no encontrado (404)`);
    } else {
      console.log(`⚠️  Error: ${msg.slice(0, 100)}`);
    }
  }
}

console.log('\n' + '─'.repeat(60));
console.log('✅ Diagnóstico completo.\n');
