/* Shared game logic: used by the browser (window.KalimaGame) and by the server (module.exports). */
(function (root) {
  const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

  function stripDiacritics(word) {
    return String(word == null ? '' : word).replace(DIACRITICS, '').trim();
  }

  // Matching is spelling-tolerant: hamza forms fold to alef, alef maqsura to yaa,
  // taa marbuta to haa, hamza on waw/yaa to waw/yaa. Tiles still show what was typed.
  function normLetter(ch) {
    return ch
      .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627') // أ إ آ ٱ -> ا
      .replace(/\u0649/g, '\u064A')                     // ى -> ي
      .replace(/\u0629/g, '\u0647')                     // ة -> ه
      .replace(/\u0624/g, '\u0648')                     // ؤ -> و
      .replace(/\u0626/g, '\u064A');                    // ئ -> ي
  }

  function normWord(word) {
    return Array.from(stripDiacritics(word)).map(normLetter).join('');
  }

  function toLetters(word) {
    return Array.from(stripDiacritics(word));
  }

  const POINTS = { green: 10, yellow: 5, solve: 20 };

  // Standard Wordle counting, greens first, then yellows from what is left.
  function scoreGuess(guessLetters, answerLetters) {
    const g = guessLetters.map(normLetter);
    const a = answerLetters.map(normLetter);
    const marks = new Array(g.length).fill('grey');
    const left = {};
    a.forEach((ch, i) => {
      if (g[i] === ch) marks[i] = 'green';
      else left[ch] = (left[ch] || 0) + 1;
    });
    g.forEach((ch, i) => {
      if (marks[i] !== 'green' && left[ch] > 0) {
        marks[i] = 'yellow';
        left[ch] -= 1;
      }
    });
    const greens = marks.filter((m) => m === 'green').length;
    const yellows = marks.filter((m) => m === 'yellow').length;
    const solved = greens === a.length;
    const points = greens * POINTS.green + yellows * POINTS.yellow + (solved ? POINTS.solve : 0);
    return { marks, greens, yellows, solved, points };
  }

  function shuffle(list, rand) {
    const r = rand || Math.random;
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function pickWords(count, pool, rand) {
    return shuffle(pool, rand).slice(0, count);
  }

  function newBoard(answer, tries) {
    return {
      answer,
      display: toLetters(answer),
      rows: [],
      solved: false,
      solvedBy: null,
      tries: tries || 6,
      pts: 0,
      draft: [],
      // what this board has already told the players: letters known to be in the
      // word, and positions already confirmed. Points are only for new information.
      known: { letters: {}, positions: {} },
    };
  }

  // Awards points only for what this guess newly reveals on this board.
  function scoreNovel(board, marks, guessLetters) {
    const known = board.known || (board.known = { letters: {}, positions: {} });
    let points = 0;
    const novel = [];
    marks.forEach((mark, i) => {
      const ch = normLetter(guessLetters[i]);
      if (mark === 'green') {
        if (!known.positions[i]) {
          points += POINTS.green;
          novel.push(i);
        }
        known.positions[i] = true;
        known.letters[ch] = true;
      } else if (mark === 'yellow') {
        if (!known.letters[ch]) {
          points += POINTS.yellow;
          novel.push(i);
          known.letters[ch] = true;
        }
      }
    });
    return { points, novel };
  }

  function newGame(answers, tries) {
    return {
      boards: answers.map((w) => newBoard(w, tries)),
      turn: 0,
      status: 'playing',
      lastMove: null,
      turnSeconds: 45,
      deadline: null,
    };
  }

  function boardOpen(board) {
    return !board.solved && board.rows.length < board.tries;
  }

  function gameOver(game) {
    return game.boards.every((b) => !boardOpen(b));
  }

  // Applies one guess. Returns { ok, error } or { ok, points, solved, marks }.
  function applyGuess(game, boardIndex, playerIndex, guessWord, guessList) {
    const board = game.boards[boardIndex];
    if (!board) return { ok: false, error: 'board' };
    if (game.status !== 'playing') return { ok: false, error: 'over' };
    if (!boardOpen(board)) return { ok: false, error: 'closed' };
    const letters = toLetters(guessWord);
    if (letters.length !== 5) return { ok: false, error: 'length' };
    const normalized = normWord(guessWord);
    if (guessList && !guessList.has(normalized)) return { ok: false, error: 'unknown' };

    const result = scoreGuess(letters, board.display);
    const novelty = scoreNovel(board, result.marks, letters);
    const points = novelty.points + (result.solved ? POINTS.solve : 0);
    board.rows.push({ l: letters, m: result.marks, p: playerIndex, pts: points });
    board.pts += points;
    board.draft = [];
    if (result.solved) {
      board.solved = true;
      board.solvedBy = playerIndex;
    }
    game.lastMove = { l: letters, m: result.marks, p: playerIndex, b: boardIndex, pts: points };
    if (gameOver(game)) game.status = 'over';
    return { ok: true, points, solved: result.solved, marks: result.marks, novel: novelty.novel };
  }

  const api = {
    stripDiacritics,
    normLetter,
    normWord,
    toLetters,
    scoreGuess,
    scoreNovel,
    newBoard,
    newGame,
    applyGuess,
    boardOpen,
    gameOver,
    pickWords,
    shuffle,
    POINTS,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KalimaGame = api;
})(typeof window !== 'undefined' ? window : globalThis);
