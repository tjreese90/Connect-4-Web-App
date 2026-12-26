import {
	buildPrompt,
	getAvailableColumns,
	isGrid,
	parseMove,
} from '../../lib/connect4Ai';

// Runs on the server, so the Google AI key never reaches the browser.
// Google retires models, so GEMINI_MODEL can swap this one without a code change.
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const TIMEOUT_MS = 8000;

const fail = (status: number, error: string) =>
	Response.json({ error }, { status });

export async function POST(request: Request) {
	const apiKey = process.env.GOOGLE_AI_API_KEY;
	if (!apiKey) return fail(503, 'GOOGLE_AI_API_KEY is not set');

	const body = await request.json().catch(() => null);
	const board = body?.board;
	if (!isGrid(board) || getAvailableColumns(board).length === 0) {
		return fail(400, 'Send a 6 by 7 board with at least one open column');
	}

	const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
	try {
		const response = await fetch(
			`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
			{
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'x-goog-api-key': apiKey,
				},
				body: JSON.stringify({
					contents: [{ role: 'user', parts: [{ text: buildPrompt(board) }] }],
				}),
				signal: AbortSignal.timeout(TIMEOUT_MS),
			}
		);
		if (!response.ok) {
			console.error(`Gemini (${model}) answered ${response.status}`);
			return fail(502, 'Gemini could not be reached');
		}

		const data = await response.json();
		const parts: { text?: string }[] =
			data?.candidates?.[0]?.content?.parts ?? [];
		const column = parseMove(parts.map((part) => part.text ?? '').join(''), board);
		if (column === null) return fail(502, 'Gemini did not return a legal move');

		return Response.json({ column });
	} catch (error) {
		console.error(`Gemini (${model}) request failed:`, error);
		return fail(502, 'Gemini could not be reached');
	}
}
