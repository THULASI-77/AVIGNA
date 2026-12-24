/**
 * AVIGNA Shared Cloudflare Worker AI Proxy (Zero-Key Friend Access)
 * Deploy free on Cloudflare Workers (100,000 requests/day):
 * 1. Create a Worker at https://dash.cloudflare.com and paste this code.
 * 2. Add Secret `GEMINI_API_KEY` in Worker Settings -> Variables and Secrets.
 * 3. Paste the Worker URL into AVIGNA -> Settings -> Shared Worker Proxy URL.
 */
export default {
  async fetch(request, env) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: cors });
    }
    if (request.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { ...cors, 'Content-Type': 'application/json' } });
    }
    const apiKey = (env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      return new Response(JSON.stringify({ error: 'Server GEMINI_API_KEY secret not set' }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } });
    }
    const body = await request.json().catch(() => ({}));
    if (body.action === 'image') {
      const prompt = String(body.prompt || '').trim();
      if (!prompt) {
        return new Response(JSON.stringify({ error: 'Prompt required' }), { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } });
      }
      if (env.AI && typeof env.AI.run === 'function') {
        try {
          const cfRes = await env.AI.run('@cf/black-forest-labs/flux-1-schnell', { prompt });
          if (cfRes?.image) {
            return new Response(
              JSON.stringify({
                imageDataUrl: `data:image/png;base64,${cfRes.image}`,
                mimeType: 'image/png',
                caption: prompt,
                modelUsed: 'flux-1-schnell',
                provider: 'Cloudflare Workers AI',
              }),
              { headers: { ...cors, 'Content-Type': 'application/json' } }
            );
          }
        } catch {}
      }
      for (const imgModel of ['gemini-3.1-flash-image', 'gemini-3.1-flash-lite-image', 'gemini-2.5-flash-image']) {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${imgModel}:generateContent?key=${encodeURIComponent(apiKey)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
          }),
        });
        const parsed = await res.json().catch(() => ({}));
        const imgPart = (parsed?.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data);
        if (res.ok && imgPart) {
          const mime = imgPart.inlineData.mimeType || 'image/png';
          return new Response(
            JSON.stringify({
              imageDataUrl: `data:${mime};base64,${imgPart.inlineData.data}`,
              mimeType: mime,
              caption: prompt,
              modelUsed: imgModel,
              provider: 'AVIGNA Proxy (Gemini)',
            }),
            { headers: { ...cors, 'Content-Type': 'application/json' } }
          );
        }
      }
      return new Response(JSON.stringify({ error: 'Proxy image model unavailable' }), { status: 503, headers: { ...cors, 'Content-Type': 'application/json' } });
    }
    const model = String(body.model || 'gemini-3.5-flash-lite').replace(/[^a-zA-Z0-9.-]/g, '');
    const payload = { contents: body.contents || [] };
    if (body.systemInstruction) {
      payload.systemInstruction = { parts: [{ text: String(body.systemInstruction) }] };
    }
    if (body.generationConfig) payload.generationConfig = body.generationConfig;
    if (body.tools) payload.tools = body.tools;

    const callUpstream = async (targetModel, includeTools) => {
      const p = { ...payload };
      if (!includeTools) delete p.tools;
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(p),
      });
      const json = await res.json().catch(() => ({}));
      return { res, json };
    };

    let { res, json } = await callUpstream(model, Boolean(payload.tools));
    if (!res.ok && payload.tools) {
      ({ res, json } = await callUpstream('gemini-3.5-flash-lite', false));
    }
    if (!res.ok) {
      return new Response(JSON.stringify({ error: json?.error?.message || `Upstream error (${res.status})` }), { status: res.status, headers: { ...cors, 'Content-Type': 'application/json' } });
    }
    const parts = json?.candidates?.[0]?.content?.parts || [];
    const text = parts.map((p) => p.text || '').join('');
    const chunks = json?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const sources = chunks.map((c) => c?.web).filter((w) => w?.uri);
    return new Response(JSON.stringify({ text, sources }), { headers: { ...cors, 'Content-Type': 'application/json' } });
  },
};
