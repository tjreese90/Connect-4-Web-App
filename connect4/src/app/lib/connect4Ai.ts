// Game logic for the AI opponent. The player is 'R' and the AI is always 'Y'.

export type Cell = string | null;
export type Grid = Cell[][];

const ROWS = 6;
const COLS = 7;

// The middle columns are part of more lines of four, so try them first.
const COLUMN_ORDER = [3, 2, 4, 1, 5, 0, 6];

const DIRECTIONS = [
	{ dx: 0, dy: 1 }, // Vertical
	{ dx: 1, dy: 0 }, // Horizontal
	{ dx: 1, dy: 1 }, // Diagonal right
	{ dx: -1, dy: 1 }, // Diagonal left
];

export const isGrid = (value: unknown): value is Grid =>
	Array.isArray(value) &&
	value.length === ROWS &&
	value.every(
		(row) =>
			Array.isArray(row) &&
			row.length === COLS &&
			row.every((cell) => cell === null || cell === 'R' || cell === 'Y')
	);

export const getAvailableColumns = (board: Grid): number[] =>
	COLUMN_ORDER.filter((col) => !board[0][col]);

export const dropPiece = (board: Grid, col: number, piece: 'R' | 'Y'): Grid => {
	const next = board.map((row) => row.slice());
	for (let row = ROWS - 1; row >= 0; row--) {
		if (!next[row][col]) {
			next[row][col] = piece;
			break;
		}
	}
	return next;
};

export const findWinner = (board: Grid): Cell => {
	for (let row = 0; row < ROWS; row++) {
		for (let col = 0; col < COLS; col++) {
			const piece = board[row][col];
			if (!piece) continue;
			for (const { dx, dy } of DIRECTIONS) {
				if (
					[1, 2, 3].every((i) => board[row + dy * i]?.[col + dx * i] === piece)
				) {
					return piece;
				}
			}
		}
	}
	return null;
};

// A column that wins right now, or else one that stops the player winning next.
export const findWinOrBlock = (board: Grid): number | null => {
	const columns = getAvailableColumns(board);
	for (const piece of ['Y', 'R'] as const) {
		for (const col of columns) {
			if (findWinner(dropPiece(board, col, piece))) return col;
		}
	}
	return null;
};

const minimax = (
	board: Grid,
	depth: number,
	isMaximizing: boolean,
	alpha: number,
	beta: number
): { col: number; score: number } => {
	const winner = findWinner(board);
	// depth counts down, so a quicker win keeps more depth and scores higher.
	if (winner === 'Y') return { col: -1, score: 100 + depth };
	if (winner === 'R') return { col: -1, score: -100 - depth };

	const columns = getAvailableColumns(board);
	if (columns.length === 0 || depth === 0) return { col: -1, score: 0 };

	let best = { col: -1, score: isMaximizing ? -Infinity : Infinity };
	for (const col of columns) {
		const { score } = minimax(
			dropPiece(board, col, isMaximizing ? 'Y' : 'R'),
			depth - 1,
			!isMaximizing,
			alpha,
			beta
		);
		if (isMaximizing ? score > best.score : score < best.score) {
			best = { col, score };
		}
		if (isMaximizing) alpha = Math.max(alpha, score);
		else beta = Math.min(beta, score);
		if (beta <= alpha) break;
	}
	return best;
};

export const getMinimaxMove = (board: Grid, depth = 5): number =>
	minimax(board, depth, true, -Infinity, Infinity).col;

export const buildPrompt = (board: Grid): string => {
	const columns = getAvailableColumns(board).sort((a, b) => a - b);
	const rows = board
		.map((row) => row.map((cell) => cell ?? '.').join(' '))
		.join('\n');

	return `You are playing Connect Four. Your pieces are Y and your opponent's pieces are R. It is your turn.

The board has 6 rows, listed from top to bottom, and 7 columns, numbered 0 to 6 from left to right. A dot is an empty cell. A piece falls to the lowest empty cell in its column. The first player with four in a row, horizontally, vertically or diagonally, wins.

0 1 2 3 4 5 6
${rows}

Open columns: ${columns.join(', ')}

If you can win now, do it. If your opponent could win on their next turn, block them. Reply with only the number of the column you choose.`;
};

// The column in the model's reply, or null if it isn't a move the board allows.
export const parseMove = (
	text: string | undefined,
	board: Grid
): number | null => {
	const match = text?.match(/\b\d\b/);
	if (!match) return null;
	const col = Number(match[0]);
	return getAvailableColumns(board).includes(col) ? col : null;
};
