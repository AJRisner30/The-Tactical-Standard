import { GoogleGenAI } from '@google/genai';

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

function jsonResponse(statusCode, payload) {
  return new Response(JSON.stringify(payload), {
    status: statusCode,
    headers: JSON_HEADERS,
  });
}

function callWithTimeout(promise, ms = 20000) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`Model request timed out after ${ms}ms`)), ms)
    ),
  ]);
}

export default async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Accept',
      },
    });
  }

  if (req.method !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed. Use POST.' });
  }

  try {
    let body = {};
    try {
      const rawBody = await req.text();
      body = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      return jsonResponse(400, { error: 'Invalid JSON request body.' });
    }

    const original = body?.originalExercise;
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    const optionalNote =
      typeof body?.optionalNote === 'string' ? body.optionalNote.trim().slice(0, 300) : '';
    const track = typeof body?.track === 'string' ? body.track : 'general';
    const level = typeof body?.level === 'string' ? body.level : 'intermediate';
    const militaryBranch =
      typeof body?.militaryBranch === 'string' ? body.militaryBranch : undefined;

    if (!original || typeof original.name !== 'string' || !original.name.trim()) {
      return jsonResponse(400, { error: 'originalExercise.name is required.' });
    }
    if (!reason) {
      return jsonResponse(400, { error: 'Swap reason is required.' });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || !apiKey.trim()) {
      return jsonResponse(503, {
        error: 'GEMINI_API_KEY is not configured in Netlify Environment Variables.',
      });
    }

    const ai = new GoogleGenAI({
      apiKey: apiKey.trim(),
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const origName = String(original.name).trim().slice(0, 140);
    const origPattern =
      typeof original.movementPattern === 'string' && original.movementPattern.trim()
        ? original.movementPattern.trim().slice(0, 40)
        : 'compound';
    const origTargetType = original.targetType === 'time' ? 'time' : 'reps';
    const origTargetValue =
      typeof original.targetValue === 'string' && original.targetValue.trim()
        ? original.targetValue.trim().slice(0, 40)
        : origTargetType === 'time'
        ? '45s'
        : '8-10';
    const origRestSeconds =
      typeof original.restSeconds === 'number' && Number.isFinite(original.restSeconds)
        ? Math.max(15, Math.min(300, Math.round(original.restSeconds)))
        : 60;

    const systemInstruction = [
      'You are an expert tactical and general strength & conditioning coach.',
      'Your task is to recommend ONE practical, safe, immediately actionable replacement exercise for an athlete mid-workout.',
      'Rules:',
      '1. Match the training intent and movementPattern whenever safe, UNLESS the reason is discomfort/injury (then choose a joint-friendly variation that avoids aggravating the area).',
      '2. If original targetType is "time" (e.g., carries, sleds, planks, timed holds), prefer preserving targetType: "time" and an appropriate timed targetValue (e.g., "45s", "60s").',
      '3. If reason is "Shorter on time", pick a faster-setup or slightly tighter-rest alternative that maintains stimulus.',
      '4. If reason is "Equipment unavailable", pick a minimal-equipment or bodyweight/dumbbell alternative that delivers the same stimulus.',
      '5. Tailor difficulty to the athlete level (beginner, intermediate, advanced) and context (track & militaryBranch if military).',
      '6. Never recommend the exact same exercise name.',
    ].join('\n');

    const prompt = [
      'Athlete Profile:',
      `- Track: ${track}`,
      `- Experience Level: ${level}`,
      track === 'military' && militaryBranch ? `- Military Branch: ${militaryBranch}` : null,
      '',
      'Original Exercise:',
      `- Name: ${origName}`,
      `- Movement Pattern: ${origPattern}`,
      `- Target Type: ${origTargetType}`,
      `- Target Value: ${origTargetValue}`,
      `- Current Rest: ${origRestSeconds}s`,
      '',
      `Swap Reason: ${reason}`,
      optionalNote ? `Additional Athlete Note: ${optionalNote}` : null,
      '',
      'Return ONE optimal replacement exercise in JSON format.',
    ]
      .filter(Boolean)
      .join('\n');

    const swapSchema = {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Replacement exercise name' },
        movementPattern: {
          type: 'string',
          description:
            'Primary movement pattern such as hinge, squat, push, pull, carry, core, lunge, conditioning',
        },
        targetType: {
          type: 'string',
          enum: ['reps', 'time'],
          description: 'Whether the exercise is measured in reps or time',
        },
        targetValue: {
          type: 'string',
          description:
            'Rep range (e.g. "8-10" or "10/leg") or timed duration (e.g. "45s" or "60s")',
        },
        restSeconds: {
          type: 'integer',
          description: 'Recommended rest in seconds between sets (30 to 180)',
        },
        rationale: {
          type: 'string',
          description:
            '1-2 concise sentences explaining why this swap fits the reason and athlete profile',
        },
        coachingCue: {
          type: 'string',
          description: 'One short actionable form or pacing cue',
        },
      },
      required: [
        'name',
        'movementPattern',
        'targetType',
        'targetValue',
        'restSeconds',
        'rationale',
        'coachingCue',
      ],
    };

    const modelsToTry = [
      { model: 'gemini-3.5-flash-lite', timeoutMs: 20000 },
      { model: 'gemini-helium', thinkingLevel: 'minimal', timeoutMs: 18000 },
    ];

    let lastError = null;
    for (const candidate of modelsToTry) {
      try {
        const interaction = await callWithTimeout(
          ai.interactions.create({
            model: candidate.model,
            input: prompt,
            system_instruction: systemInstruction,
            ...(candidate.thinkingLevel
              ? { generation_config: { thinking_level: candidate.thinkingLevel } }
              : {}),
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: swapSchema,
            },
            store: false,
          }),
          candidate.timeoutMs
        );

        const rawText = (interaction.output_text ?? '')
          .trim()
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        if (!rawText) {
          throw new Error(`Empty response from ${candidate.model}`);
        }
        const parsed = JSON.parse(rawText);
        if (!parsed || typeof parsed.name !== 'string' || !parsed.name.trim()) {
          throw new Error('Malformed replacement exercise payload');
        }

        return jsonResponse(200, {
          success: true,
          source: candidate.model,
          replacement: {
            name: parsed.name.trim(),
            movementPattern:
              typeof parsed.movementPattern === 'string' && parsed.movementPattern.trim()
                ? parsed.movementPattern.trim().toLowerCase()
                : origPattern,
            targetType: parsed.targetType === 'time' ? 'time' : 'reps',
            targetValue:
              typeof parsed.targetValue === 'string' && parsed.targetValue.trim()
                ? parsed.targetValue.trim()
                : origTargetValue,
            restSeconds:
              typeof parsed.restSeconds === 'number' && Number.isFinite(parsed.restSeconds)
                ? Math.max(20, Math.min(240, Math.round(parsed.restSeconds)))
                : origRestSeconds,
            rationale:
              typeof parsed.rationale === 'string' ? parsed.rationale.trim() : '',
            coachingCue:
              typeof parsed.coachingCue === 'string' ? parsed.coachingCue.trim() : '',
          },
        });
      } catch (err) {
        lastError = err;
        const status = err?.status || err?.statusCode || err?.code;
        if (status === 401 || status === 403) break;
      }
    }

    const status = lastError?.status || lastError?.statusCode;
    if (status === 429) {
      return jsonResponse(429, {
        error: 'Swap service is temporarily busy. Wait a few seconds and try again.',
      });
    }
    if (status === 401 || status === 403) {
      return jsonResponse(status, {
        error: 'Gemini API key was rejected. Verify GEMINI_API_KEY in Netlify Environment Variables.',
      });
    }

    return jsonResponse(502, {
      error: 'Unable to generate an AI exercise swap right now. Please try again shortly.',
      details: lastError?.message || 'Upstream request failed',
    });
  } catch (err) {
    return jsonResponse(500, {
      error: 'Unexpected error while processing exercise swap.',
      details: err?.message || 'Unknown error',
    });
  }
};
