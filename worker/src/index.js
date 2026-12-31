
const cors = {
  'Access-Control-Allow-Origin': 'https://segan-ix.github.io',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Vary': 'Origin'
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      ...cors,
      'Content-Type': 'application/json; charset=utf-8'
    }
  });

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: cors });
    }

    const origin = request.headers.get('Origin');

    if (origin !== 'https://segan-ix.github.io') {
      return json({ error: 'Origin not allowed' }, 403);
    }

    if (request.method !== 'POST') {
      return json({ error: 'Method not allowed' }, 405);
    }

    if (!env.GEMINI_API_KEY) {
      return json({ error: 'AI service is not configured' }, 503);
    }

    try {
      const body = await request.json();

      const message = String(body.message || '').trim();
      const records = Array.isArray(body.records)
        ? body.records.slice(0, 12)
        : [];

      if (!message || message.length > 1200) {
        return json({
          error: 'Message must be 1–1200 characters'
        }, 400);
      }

      if (JSON.stringify(records).length > 180000) {
        return json({
          error: 'Catalogue context is too large'
        }, 413);
      }

      const instructions = `
You are EDC's fragrance database assistant.

Answer ONLY using the supplied EDC catalogue records.
Do not use general fragrance knowledge in this first release.

Never invent perfumes, brands, notes, perfumers, concentrations,
families, release years or accords.

A missing field means "not recorded in EDC", not that the
attribute is absent.

If the supplied records do not answer the question, say so
and suggest a narrower catalogue search.

Recommend only perfumes in the supplied records.
Explain recommendations by citing the actual recorded attributes.

Similarity scores, if present, are algorithmic estimates,
not measures of smell.

Keep answers concise.
Link each perfume using its supplied page_url if present.
`;

      const model = env.GEMINI_MODEL || 'gemini-3.8-flash-lite';

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': env.GEMINI_API_KEY
          },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: instructions }]
            },
            contents: [
              {
                role: 'user',
                parts: [{
                  text: `User question: ${message}

EDC catalogue records (the only permitted factual source):
${JSON.stringify(records)}`
                }]
              }
            ],
            generationConfig: {
              maxOutputTokens: 650,
              temperature: 0.3
            }
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        console.error('Gemini API error:', JSON.stringify(data));

        return json({
          error: 'The AI provider returned an error',
          detail: data.error?.message || 'Request failed'
        }, 502);
      }

      const answer = (
        data.candidates?.[0]?.content?.parts || []
      )
        .filter(part => typeof part.text === 'string')
        .map(part => part.text)
        .join('\n')
        .trim();

      return json({
        answer: answer ||
          'I could not produce an answer from the supplied EDC records.'
      });

    } catch (error) {
      console.error('Worker error:', error);

      return json({
        error: 'Unable to process the request'
      }, 500);
    }
  }
};
