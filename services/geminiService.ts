/**
 * geminiService.ts
 *
 * Servicio cliente de GAIA para comunicarse con Gemini a través
 * de la función de servidor segura /api/chat (SSE streaming).
 *
 * La clave de API vive únicamente en el servidor (api/chat.ts).
 * Este archivo NO importa ni lee ninguna API key.
 */

import { ModelType } from '../types';
import {
  SIMPLE_FAREWELL_PATTERNS,
  FAREWELL_RESPONSES,
} from './geminiPrompt';

export interface HistoryMessage {
  role: 'user' | 'model';
  text: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────

function isFarewellMessage(text: string): boolean {
  const normalized = text.toLowerCase().trim();
  return SIMPLE_FAREWELL_PATTERNS.some((p) => normalized.includes(p));
}

function getRandomFarewellResponse(): string {
  return FAREWELL_RESPONSES[Math.floor(Math.random() * FAREWELL_RESPONSES.length)];
}

function getUserFriendlyError(error: { status?: number | string | null; error?: boolean }): string {
  const status = Number(error?.status);
  if (status === 429) {
    return 'GAIA necesita un momento para recuperar energía. Intenta de nuevo en unos minutos. 💜';
  }
  if (status === 503 || status === 500) {
    return 'El servicio está temporalmente inestable. Intenta de nuevo en un momento.';
  }
  return 'Hubo un problema al conectar con GAIA. Intenta de nuevo en unos segundos.';
}

// ─── Service ──────────────────────────────────────────────────────────

export class GeminiService {
  private currentModel: ModelType = ModelType.PRO;

  /**
   * Actualiza el modelo activo. No hay sesión de chat que inicializar:
   * el historial se envía en cada request a /api/chat.
   */
  async startNewChat(model: ModelType = ModelType.PRO): Promise<void> {
    this.currentModel = model;
  }

  /** Compatibilidad: el estado de chat es stateless en el servidor. */
  resetChat(): void {
    // No-op: el historial lo gestiona ChatContext via messages state.
  }

  // ── sendMessage (no-streaming, por compatibilidad) ──────────────────

  async sendMessage(message: string, history: HistoryMessage[] = []): Promise<string> {
    const isActive = import.meta.env.VITE_GEMINI_SERVICE_ACTIVE !== 'false';
    if (!isActive) return 'El servicio de Gemini está desactivado en la configuración.';
    if (isFarewellMessage(message)) return getRandomFarewellResponse();

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, history, model: this.currentModel }),
      });
      if (!res.ok) {
        return getUserFriendlyError({ status: res.status });
      }
      // El servidor responde con SSE; para el modo no-streaming
      // acumulamos todo el texto y lo devolvemos al final.
      let fullText = '';
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const raw = line.slice(6).trim();
          if (raw === '[DONE]') break;
          try {
            const parsed = JSON.parse(raw);
            if (parsed.text) fullText += parsed.text;
          } catch { /* ignorar línea malformada */ }
        }
      }
      return fullText || 'Lo siento, tuve un problema procesando eso. ¿Podrías repetirlo?';
    } catch (error: any) {
      console.error('[geminiService] Error en sendMessage:', error);
      return getUserFriendlyError({});
    }
  }

  // ── sendMessageStream (streaming SSE → generator) ───────────────────

  async *sendMessageStream(
    message: string,
    history: HistoryMessage[] = [],
  ): AsyncGenerator<string> {
    const isActive = import.meta.env.VITE_GEMINI_SERVICE_ACTIVE !== 'false';
    if (!isActive) {
      yield 'El servicio de Gemini está desactivado en la configuración.';
      return;
    }

    // Despedidas simples: respuesta local sin llamada al servidor
    if (isFarewellMessage(message)) {
      yield getRandomFarewellResponse();
      return;
    }

    let res: Response;
    try {
      res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, history, model: this.currentModel }),
      });
    } catch (networkError: any) {
      console.error('[geminiService] Error de red al llamar /api/chat:', networkError);
      yield getUserFriendlyError({});
      return;
    }

    if (!res.ok || !res.body) {
      yield getUserFriendlyError({ status: res.status });
      return;
    }

    // ── Parsear SSE ──────────────────────────────────────────────────
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const raw = line.slice(6).trim();
          if (raw === '[DONE]') return;
          try {
            const parsed = JSON.parse(raw) as { text?: string; error?: boolean; status?: number };
            if (parsed.error) {
              yield getUserFriendlyError(parsed);
              return;
            }
            if (parsed.text) yield parsed.text;
          } catch {
            // ignorar línea SSE malformada
          }
        }
      }
    } catch (streamError: any) {
      console.error('[geminiService] Error leyendo stream SSE:', streamError);
      yield getUserFriendlyError({});
    }
  }
}

export const geminiService = new GeminiService();
