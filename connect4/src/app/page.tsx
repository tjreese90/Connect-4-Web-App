'use client';
import React, { useState, useRef, useCallback, useEffect } from 'react';
import Head from 'next/head';
import 'bootstrap/dist/css/bootstrap.min.css';
import {
	findWinOrBlock,
	getAvailableColumns,
	getMinimaxMove,
} from './lib/connect4Ai';
import useSound from 'use-sound';
import './globals.css';

interface Board extends Array<Array<string | null>> {}

interface LeaderboardEntry {
	name: string;
	score: number;
}

interface PlayerNames {
	R: string;
	Y: string;
}

const askGemini = async (
	board: Board,
	signal: AbortSignal
): Promise<number | null> => {
	try {
		const response = await fetch('/api/ai-move', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ board }),
			signal,
		});
		if (!response.ok) {
			throw new Error('The AI move request answered ' + response.status);
		}
		const { column } = await response.json();
		return column;
	} catch (error) {
		if (!signal.aborted) console.error('Error fetching AI move:', error);
		return null;
	}
};

const ConnectFour: React.FC = () => {
	const [board, setBoard] = useState<Board>(
		Array(6)
			.fill(null)
			.map(() => Array(7).fill(null))
	);
	const [currentPlayer, setCurrentPlayer] = useState<'R' | 'Y'>('R');
	const [scores, setScores] = useState<{ [key: string]: number }>({});
	const [theme, setTheme] = useState('classic');
	const [aiEnabled, setAiEnabled] = useState(false);
	const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
	const [playerNames, setPlayerNames] = useState<PlayerNames>({
		R: 'Player',
		Y: 'AI',
	});
	const [aiDifficulty, setAiDifficulty] = useState('easy');
	const [isAiTurn, setIsAiTurn] = useState(false);
	const [history, setHistory] = useState<Board[]>([]);
	const [moveCount, setMoveCount] = useState(0);
	const [gameStarted, setGameStarted] = useState(false);
	const [isHydrated, setIsHydrated] = useState(false);

	const currentPlayerChipRef = useRef<HTMLDivElement | null>(null);

	const [playDropSound] = useSound('/sounds/drop.mp3');
	const [playWinSound] = useSound('/sounds/win.mp3');

	useEffect(() => {
		setIsHydrated(true);
		if (typeof window !== 'undefined') {
			const storedLeaderboard = localStorage.getItem('leaderboard');
			if (storedLeaderboard) {
				setLeaderboard(JSON.parse(storedLeaderboard));
			}
		}
	}, []);

	useEffect(() => {
		restart();
	}, []);

	const startGame = () => {
		setGameStarted(true);
		restart();
	};

	const restart = useCallback(() => {
		setBoard(
			Array(6)
				.fill(null)
				.map(() => Array(7).fill(null))
		);
		setCurrentPlayer('R');
		setIsAiTurn(false);
		setHistory([]);
		setMoveCount(0);
	}, []);

	const clearLeaderboard = useCallback(() => {
		setLeaderboard([]);
		if (typeof window !== 'undefined') {
			localStorage.removeItem('leaderboard');
		}
	}, []);

	const checkDirection = useCallback(
		(
			board: Board,
			startRow: number,
			startCol: number,
			dx: number,
			dy: number
		) => {
			const player = board[startRow][startCol];
			if (!player) return false;
			for (let i = 1; i < 4; i++) {
				const row = startRow + dy * i;
				const col = startCol + dx * i;
				if (
					row < 0 ||
					row >= 6 ||
					col < 0 ||
					col >= 7 ||
					board[row][col] !== player
				) {
					return false;
				}
			}
			return true;
		},
		[]
	);

	const checkWinner = useCallback(
		(board: Board) => {
			const directions = [
				{ dx: 0, dy: 1 }, // Vertical
				{ dx: 1, dy: 0 }, // Horizontal
				{ dx: 1, dy: 1 }, // Diagonal right
				{ dx: -1, dy: 1 }, // Diagonal left
			];
			for (let row = 0; row < 6; row++) {
				for (let col = 0; col < 7; col++) {
					for (const { dx, dy } of directions) {
						if (checkDirection(board, row, col, dx, dy)) {
							return board[row][col]; // Return 'R' or 'Y'
						}
					}
				}
			}
			return null; // No winner found
		},
		[checkDirection]
	);

	const updateScores = useCallback(
		(winner: 'R' | 'Y') => {
			const winnerName = playerNames[winner];
			setScores((prevScores) => ({
				...prevScores,
				[winnerName]: (prevScores[winnerName] || 0) + 1,
			}));
			const updatedLeaderboard = [
				...leaderboard.filter((entry) => entry.name !== winnerName),
				{ name: winnerName, score: (scores[winnerName] || 0) + 1 },
			].sort((a, b) => a.score - b.score);
			setLeaderboard(updatedLeaderboard);
			if (typeof window !== 'undefined') {
				localStorage.setItem('leaderboard', JSON.stringify(updatedLeaderboard));
			}
		},
		[leaderboard, playerNames, scores]
	);

	const highlightWinningSequence = useCallback(
		(newBoard: Board, winner: 'R' | 'Y') => {
			const directions = [
				{ dx: 0, dy: 1 },
				{ dx: 1, dy: 0 },
				{ dx: 1, dy: 1 },
				{ dx: -1, dy: 1 },
			];
			for (let row = 0; row < 6; row++) {
				for (let col = 0; col < 7; col++) {
					if (newBoard[row][col] === winner) {
						for (const { dx, dy } of directions) {
							if (checkDirection(newBoard, row, col, dx, dy)) {
								for (let i = 0; i < 4; i++) {
									const r = row + dy * i;
									const c = col + dx * i;
									newBoard[r][c] = `W${newBoard[r][c]}`;
								}
								setBoard([...newBoard]);
								return;
							}
						}
					}
				}
			}
		},
		[checkDirection]
	);

	const handleAIClick = useCallback(
		async (col: number) => {
			if (board[0][col]) return;
			const newBoard = board.map((row) => row.slice()) as Board;
			for (let row = 5; row >= 0; row--) {
				if (!newBoard[row][col]) {
					newBoard[row][col] = 'Y'; // AI is always 'Y'
					setBoard(newBoard);
					setHistory([...history, newBoard]);
					playDropSound();
					const winner = checkWinner(newBoard);
					if (winner) {
						playWinSound();
						alert(`${winner} wins!`);
						updateScores(winner as 'Y' | 'R');
						highlightWinningSequence(newBoard, winner as 'Y' | 'R');
						restart();
						return;
					}
					setCurrentPlayer('R');
					setMoveCount(moveCount + 1);
					setIsAiTurn(false);
					break;
				}
			}
		},
		[
			board,
			history,
			playDropSound,
			checkWinner,
			playWinSound,
			updateScores,
			highlightWinningSequence,
			restart,
			moveCount,
		]
	);

	const getBestMoveFromAI = useCallback(
		async (signal: AbortSignal) => {
			const columns = getAvailableColumns(board);
			if (columns.length === 0) return;

			let move: number | null = null;
			if (aiDifficulty === 'hard') move = getMinimaxMove(board);
			if (aiDifficulty === 'medium') move = findWinOrBlock(board);
			if (move === null) move = await askGemini(board, signal);
			// The board changed while Gemini was thinking, so this move is out of date.
			if (signal.aborted) return;

			// If Gemini can't be reached, play any open column so the game goes on.
			handleAIClick(move ?? columns[Math.floor(Math.random() * columns.length)]);
		},
		[board, aiDifficulty, handleAIClick]
	);

	useEffect(() => {
		if (aiEnabled && currentPlayer === 'Y' && isAiTurn) {
			const controller = new AbortController();
			getBestMoveFromAI(controller.signal);
			return () => controller.abort();
		}
	}, [aiEnabled, currentPlayer, isAiTurn, getBestMoveFromAI]);

	const handleClick = useCallback(
		(col: number) => {
			if (aiEnabled && isAiTurn && currentPlayer === 'Y') return;
			if (!gameStarted) {
				return;
			}
			if (board[0][col]) return;
			const newBoard = board.map((row) => row.slice()) as Board;
			for (let row = 5; row >= 0; row--) {
				if (!newBoard[row][col]) {
					newBoard[row][col] = currentPlayer;
					setBoard(newBoard);
					setHistory([...history, newBoard]);
					playDropSound();
					const winner = checkWinner(newBoard);
					if (winner) {
						playWinSound();
						alert(`${winner} wins!`);
						updateScores(winner as 'Y' | 'R');
						highlightWinningSequence(newBoard, winner as 'Y' | 'R');
						restart();
						return;
					}
					setCurrentPlayer((prevPlayer) => (prevPlayer === 'R' ? 'Y' : 'R'));
					setMoveCount(moveCount + 1);
					if (aiEnabled && currentPlayer === 'R') {
						setIsAiTurn(true);
					}
					break;
				}
			}
		},
		[
			board,
			currentPlayer,
			aiEnabled,
			isAiTurn,
			gameStarted,
			history,
			playDropSound,
			playWinSound,
			checkWinner,
			updateScores,
			highlightWinningSequence,
			restart,
			moveCount,
		]
	);

	const undoMove = useCallback(() => {
		if (history.length > 0) {
			const newHistory = history.slice(0, -1);
			setHistory(newHistory);
			setBoard(newHistory[newHistory.length - 1] || []);
			setCurrentPlayer((prevPlayer) => (prevPlayer === 'R' ? 'Y' : 'R'));
		}
	}, [history]);

	const handleThemeChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
		setTheme(event.target.value);
	};

	const handlePlayerNameChange = (
		event: React.ChangeEvent<HTMLInputElement>,
		player: 'R' | 'Y'
	) => {
		const newPlayerNames = { ...playerNames, [player]: event.target.value };
		setPlayerNames(newPlayerNames);
		setLeaderboard((prevLeaderboard) =>
			prevLeaderboard.map((entry) =>
				entry.name === playerNames[player]
					? { ...entry, name: event.target.value }
					: entry
			)
		);
	};

	const handleAiToggle = () => {
		const newAiEnabled = !aiEnabled;
		setAiEnabled(newAiEnabled);
	};

	if (!isHydrated) {
		return null; // Return null or a loading indicator until the component is hydrated
	}

	return (
		<div className={`theme-${theme}`}>
			<Head>
				<title>Connect-4 with Gemini AI</title>
				<link
					rel='stylesheet'
					href='https://kit.fontawesome.com/e33d5b9810.css'
					crossOrigin='anonymous'
				/>
			</Head>
			<div className='menu'></div>
			<div
				id='darkLayout'
				style={{
					backgroundColor: '#333',
					textAlign: 'center',
					padding: '1rem',
				}}
			>
				<h1
					style={{
						color: '#fff',
						fontFamily: 'Arial, sans-serif',
						fontSize: '3rem',
					}}
				>
					Connect <span style={{ color: '#dc3545' }}>Fo</span>
					<span style={{ color: '#007bff' }}>ur</span> with Gemini AI
				</h1>
			</div>
			<div className='container-fluid'>
				<div className='row'>
					<div className='col-lg-3 col-12'>
						<div id='scoreBoard' className='d-none d-lg-block'>
							<h2>Current player: {playerNames[currentPlayer]}</h2>
							<div
								className='playerRepresentation'
								ref={currentPlayerChipRef}
								style={{
									backgroundColor: currentPlayer === 'R' ? 'red' : 'yellow',
								}}
							>
								{currentPlayer}
							</div>
							<button className='btn btn-outline-light' onClick={restart}>
								Restart
							</button>
							<button className='btn btn-outline-light' onClick={undoMove}>
								Undo Move
							</button>
							<button
								className='btn btn-outline-light'
								onClick={clearLeaderboard}
							>
								Clear Leaderboard
							</button>
							<div className='shortInfo'>
								<p>
									Connect four is a game of two players, where each one has to
									drop a chip from the top of the game board. The winner will be
									determined by the first player to be able to arrange the chips
									in an order. The order may be horizontal, vertical, or even
									diagonal.
								</p>
							</div>
							<div className='score'>
								{Object.entries(scores).map(([name, score]) => (
									<p key={name}>
										{name}: {score}
									</p>
								))}
							</div>
							<div className='playerName'>
								<input
									type='text'
									value={playerNames.R}
									onChange={(e) => handlePlayerNameChange(e, 'R')}
									placeholder='Enter your name'
									className='form-control'
								/>
								<input
									type='text'
									value={playerNames.Y}
									onChange={(e) => handlePlayerNameChange(e, 'Y')}
									placeholder='Enter AI name'
									className='form-control mt-2'
								/>
							</div>
							<div className='themeSelector mt-3'>
								<select
									onChange={handleThemeChange}
									value={theme}
									className='form-select'
								>
									<option value='classic'>Classic</option>
									<option value='dark'>Dark</option>
									<option value='neon'>Neon</option>
								</select>
							</div>
							<div className='aiToggle mt-3'>
								<label className='form-check-label'>
									AI Opponent:
									<input
										type='checkbox'
										className='form-check-input'
										checked={aiEnabled}
										onChange={handleAiToggle}
									/>
								</label>
							</div>
							<div className='aiDifficulty mt-3'>
								<label className='form-check-label'>
									AI Difficulty:
									<select
										onChange={(e) => setAiDifficulty(e.target.value)}
										value={aiDifficulty}
										className='form-select'
									>
										<option value='easy'>Easy</option>
										<option value='medium'>Medium</option>
										<option value='hard'>Hard</option>
									</select>
								</label>
							</div>
							<div className='leaderboard mt-3'>
								<h3>Leaderboard</h3>
								<ul className='list-group'>
									{leaderboard.map((player, index) => (
										<li key={index} className='list-group-item'>
											{player.name}: {player.score}
										</li>
									))}
								</ul>
							</div>
						</div>
					</div>
					<div className='col-lg-6 col-12'>
						<div id='gridContainer'>
							<div className='chipHolder'>
								{board[0] &&
									board[0].map((_, colIndex) => (
										<div
											key={colIndex}
											className='space'
											onClick={() => handleClick(colIndex)}
										>
											<div
												className='chip'
												style={{
													backgroundColor:
														currentPlayer === 'R' ? 'red' : 'yellow',
												}}
											></div>
										</div>
									))}
							</div>
							<div className='gameBoard'>
								{board.map((row, rowIndex) =>
									row.map((cell, colIndex) => (
										<div
											key={`${rowIndex}-${colIndex}`}
											className={`space ${
												cell
													? cell === 'R' || cell === 'WR'
														? 'player-one'
														: 'player-two'
													: ''
											}`}
											style={{
												backgroundColor:
													cell === 'R' || cell === 'WR'
														? 'red'
														: cell === 'Y' || cell === 'WY'
														? 'yellow'
														: 'gray',
												border:
													cell && cell.startsWith('W')
														? '2px solid green'
														: 'none',
												transition: 'background-color 0.5s ease',
											}}
										></div>
									))
								)}
							</div>
						</div>
					</div>
					<div className='col-lg-2 col-12'></div>
				</div>
				{!gameStarted && (
					<div className='row'>
						<div className='col-12 text-center mt-3'>
							<button className='btn btn-primary' onClick={startGame}>
								Start Game
							</button>
						</div>
					</div>
				)}
			</div>
		</div>
	);
};

export default ConnectFour;
