(function () {
  'use strict';

  var G = window.KalimaGame;
  var GUESS_SET = new Set(GUESSES.map(function (w) { return G.normWord(w); }));
  var TURN_SECONDS = 45;
  var BOARDS = 4;
  var TRIES = 6;

  var KB_ROWS = [
    ['ض', 'ص', 'ث', 'ق', 'ف', 'غ', 'ع', 'ه', 'خ', 'ح', 'ج'],
    ['ش', 'س', 'ي', 'ب', 'ل', 'ا', 'ت', 'ن', 'م', 'ك'],
    ['ظ', 'ط', 'ذ', 'د', 'ز', 'ر', 'و', 'ة', 'ء', 'ى'],
    ['أ', 'إ', 'آ', 'ئ', 'ؤ', '⌫', '✓'],
  ];

  var S = {
    mode: null,
    names: ['لاعب 1', 'لاعب 2'],
    myName: '',
    game: null,
    active: 0,
    drafts: [[], [], [], []],
    room: null,
    timerId: null,
    botBusy: false,
    fresh: {},
    shownScores: [0, 0],
    clockOffset: 0,
    lastView: null,
  };

  var $ = function (id) { return document.getElementById(id); };
  var el = {
    boards: $('boards'),
    keyboard: $('keyboard'),
    lastmove: $('lmBody'),
    players: $('players'),
    turnChip: $('turnChip'),
    timerFill: $('timerFill'),
    timerText: $('timerText'),
    toast: $('toast'),
  };

  /* ---------------- helpers ---------------- */

  function toast(text) {
    el.toast.textContent = text;
    el.toast.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.toast.hidden = true; }, 1800);
  }

  function show(id) {
    ['screenStart', 'screenRules', 'screenWait', 'screenEnd'].forEach(function (s) {
      $(s).hidden = s !== id;
    });
  }
  function hideScreens() {
    ['screenStart', 'screenRules', 'screenWait', 'screenEnd'].forEach(function (s) { $(s).hidden = true; });
  }

  /* ---------------- model ---------------- */

  function roomModel() {
    var v = S.lastView;
    if (!v) return null;
    return {
      boards: v.boards,
      players: v.players,
      turn: v.turn,
      deadline: v.deadline ? v.deadline + S.clockOffset : null,
      status: v.status,
      you: v.you,
      lastMove: v.lastMove,
      chat: v.chat,
    };
  }

  function localModel() {
    var g = S.game;
    if (!g) return null;
    var scores = [0, 0];
    g.boards.forEach(function (b) {
      b.rows.forEach(function (r) { scores[r.p] += r.pts; });
    });
    return {
      boards: g.boards.map(function (b) {
        return {
          rows: b.rows,
          solved: b.solved,
          solvedBy: b.solvedBy,
          tries: b.tries,
          pts: b.pts,
          display: b.solved || b.rows.length >= b.tries ? b.display : null,
        };
      }),
      players: [
        { name: S.names[0], score: scores[0] },
        { name: S.names[1], score: scores[1] },
      ],
      turn: g.turn,
      deadline: g.deadline,
      status: g.status,
      you: null,
      lastMove: g.lastMove,
      chat: null,
    };
  }

  function model() { return S.mode === 'room' ? roomModel() : localModel(); }

  function myTurn(m) {
    if (!m || m.status !== 'playing') return false;
    if (S.mode === 'room') return m.you >= 0 && m.turn === m.you;
    if (S.mode === 'bot') return m.turn === 0;
    return true;
  }

  function openBoard(b) { return !b.solved && b.rows.length < b.tries; }

  /* ---------------- render ---------------- */

  function render() {
    var m = model();
    if (!m) return;
    renderPlayers(m);
    renderBoards(m);
    renderKeyboard(m);
    renderLastMove(m);
    renderChat(m);
    updateTimerUI(m);
  }

  function initial(ch) {
    var t = G.stripDiacritics(ch || '?');
    return t ? Array.from(t)[0] : '?';
  }

  function renderPlayers(m) {
    var names = [m.players[0] ? m.players[0].name : 'لاعب 1', m.players[1] ? m.players[1].name : 'لاعب 2'];
    for (var i = 0; i < 2; i++) {
      $('name' + i).textContent = names[i] || ('لاعب ' + (i + 1));
      $('av' + i).textContent = initial(names[i] || 'لاعب');
      var card = document.querySelector('.player[data-p="' + i + '"]');
      if (card) card.classList.toggle('active', m.status === 'playing' && m.turn === i);
      animateScore($('score' + i), i, m.players[i] ? m.players[i].score : 0);
    }
    var chip = el.turnChip;
    if (m.status !== 'playing') {
      chip.textContent = 'انتهت';
      chip.classList.remove('mine');
    } else if (S.mode === 'bot') {
      chip.textContent = m.turn === 0 ? 'دورك' : 'الحاسوب يلعب';
      chip.classList.toggle('mine', m.turn === 0);
    } else if (S.mode === 'room') {
      var mine = myTurn(m);
      chip.textContent = mine ? 'دورك' : 'دور الخصم';
      chip.classList.toggle('mine', mine);
    } else {
      chip.textContent = 'دور ' + (m.players[m.turn] ? m.players[m.turn].name : '');
      chip.classList.remove('mine');
    }
  }

  function animateScore(node, idx, to) {
    var from = S.shownScores[idx] || 0;
    if (from === to) { node.textContent = to; return; }
    if (node._raf) cancelAnimationFrame(node._raf);
    var start = performance.now();
    var dur = 420;
    function step(now) {
      var p = Math.min(1, (now - start) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      node.textContent = Math.round(from + (to - from) * eased);
      if (p < 1) node._raf = requestAnimationFrame(step);
      else { node.textContent = to; S.shownScores[idx] = to; }
    }
    S.shownScores[idx] = to;
    node._raf = requestAnimationFrame(step);
  }

  function renderBoards(m) {
    var canPlay = myTurn(m);
    el.boards.innerHTML = '';
    m.boards.forEach(function (b, bi) {
      var card = document.createElement('div');
      card.className = 'board';
      card.dataset.b = bi;
      if (!openBoard(b)) card.classList.add('locked');
      if (b.solved) card.classList.add('solved');
      if (!openBoard(b) && !b.solved) card.classList.add('dead');
      if (bi === S.active && openBoard(b) && canPlay) card.classList.add('active');

      var head = document.createElement('div');
      head.className = 'board-head';
      var title = document.createElement('span');
      title.className = 'board-title';
      title.textContent = 'لوحة ' + (bi + 1);
      var right = document.createElement('span');
      right.className = 'board-pts';
      right.innerHTML = '<b>' + b.pts + '</b> نقطة';
      head.appendChild(title);
      head.appendChild(right);
      card.appendChild(head);

      if (b.display) {
        var tiles = document.createElement('div');
        tiles.className = 'tiles fixed';
        b.display.forEach(function (ch) {
          var t = document.createElement('div');
          t.className = 'tile ' + (b.solved ? 'green' : 'answer');
          t.textContent = ch;
          tiles.appendChild(t);
        });
        card.appendChild(tiles);
        var body = document.createElement('div');
        body.className = 'board-solved-body';
        if (b.solved) {
          body.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v2a3 3 0 0 0 3 3"/><path d="M17 6h3v2a3 3 0 0 1-3 3"/><path d="M12 14v4"/><path d="M8 21h8"/></svg><span>حل اللوحة</span>';
        } else {
          body.classList.add('spent');
          body.innerHTML = '<span>انتهت المحاولات</span>';
        }
        card.appendChild(body);
        var tag = document.createElement('div');
        tag.className = 'board-solved-tag' + (b.solved ? '' : ' spent');
        var who = m.players[b.solvedBy] ? m.players[b.solvedBy].name : '';
        tag.textContent = b.solved ? ('تم الحل' + (who ? ' · ' + who : '')) : 'الكلمة كانت';
        card.appendChild(tag);
      } else {
        var grid = document.createElement('div');
        grid.className = 'tiles';
        for (var r = 0; r < b.tries; r++) {
          var row = b.rows[r];
          var draft = bi === S.active ? S.drafts[bi] : [];
          for (var c = 0; c < 5; c++) {
            var tile = document.createElement('div');
            tile.className = 'tile';
            var letter = '';
            if (row) {
              letter = row.l[c] || '';
              tile.classList.add(row.m[c] || 'grey');
              if (S.fresh[bi + ':' + r]) {
                tile.classList.add('reveal');
                tile.style.animationDelay = c * 90 + 'ms';
              }
            } else if (r === b.rows.length) {
              letter = draft[c] || '';
              if (letter) tile.classList.add('filled');
              else if (c === draft.length && bi === S.active && canPlay) tile.classList.add('cursor');
            }
            tile.textContent = letter;
            grid.appendChild(tile);
          }
        }
        card.appendChild(grid);
      }

      var dots = document.createElement('div');
      dots.className = 'board-tries';
      for (var d = 0; d < b.tries; d++) {
        var i2 = document.createElement('i');
        if (d < b.rows.length) i2.className = 'used';
        dots.appendChild(i2);
      }
      card.appendChild(dots);

      card.addEventListener('click', function () { selectBoard(bi); });
      el.boards.appendChild(card);
    });
  }

  function renderLastMove(m) {
    var lm = m.lastMove;
    if (!lm) { el.lastmove.textContent = '—'; return; }
    var wrap = document.createElement('span');
    wrap.className = 'lm-body';
    lm.l.forEach(function (ch, i) {
      var s = document.createElement('span');
      s.className = 'mini ' + (lm.m[i] || 'grey');
      s.textContent = ch;
      wrap.appendChild(s);
    });
    var who = document.createElement('span');
    who.className = 'who';
    var nm = m.players[lm.p] ? m.players[lm.p].name : '';
    who.textContent = nm ? ' · ' + nm : '';
    wrap.appendChild(who);
    if (lm.pts !== undefined && lm.pts !== null) {
      var plus = document.createElement('span');
      plus.className = 'plus' + (lm.pts === 0 ? ' zero' : '');
      plus.textContent = '+' + lm.pts;
      wrap.appendChild(plus);
    }
    el.lastmove.innerHTML = '';
    el.lastmove.appendChild(wrap);
  }

  function keyStates(m, bi) {
    var states = {};
    var order = { green: 3, yellow: 2, grey: 1 };
    var board = m.boards[bi];
    if (!board) return states;
    board.rows.forEach(function (row) {
      row.l.forEach(function (ch, i) {
        var k = G.normWord(ch);
        var st = row.m[i];
        if (!states[k] || order[st] > order[states[k]]) states[k] = st;
      });
    });
    return states;
  }

  function renderKeyboard(m) {
    var states = keyStates(m, S.active);
    var canPlay = myTurn(m) && m.boards[S.active] && openBoard(m.boards[S.active]);
    el.keyboard.innerHTML = '';
    KB_ROWS.forEach(function (row) {
      var r = document.createElement('div');
      r.className = 'krow';
      row.forEach(function (key) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'key';
        b.textContent = key;
        if (key === '⌫' || key === '✓') {
          b.classList.add('wide');
          if (key === '✓') b.classList.add('enter');
        } else {
          var st = states[G.normWord(key)];
          if (st) b.classList.add(st);
        }
        if (!canPlay) b.disabled = true;
        b.addEventListener('click', function () { press(key); });
        r.appendChild(b);
      });
      el.keyboard.appendChild(r);
    });
  }

  function renderChat(m) {
    var chat = $('chat');
    if (S.mode !== 'room' || !m.chat) { chat.hidden = true; return; }
    chat.hidden = false;
    var log = $('chatLog');
    log.innerHTML = '';
    m.chat.forEach(function (msg) {
      var d = document.createElement('div');
      if (msg.p === 'sys') {
        d.className = 'msg sys';
        d.textContent = msg.text;
      } else {
        var mine = m.you === msg.p;
        d.className = 'msg ' + (mine ? 'me' : 'them');
        var b = document.createElement('b');
        b.textContent = (m.players[msg.p] ? m.players[msg.p].name : '') + ':';
        d.appendChild(b);
        d.appendChild(document.createTextNode(msg.text));
      }
      log.appendChild(d);
    });
    log.scrollTop = log.scrollHeight;
  }

  function updateTimerUI(m) {
    if (!m || m.status !== 'playing' || !m.deadline) {
      el.timerFill.style.width = '100%';
      el.timerText.textContent = '—';
      return;
    }
    var left = Math.max(0, m.deadline - Date.now());
    var pct = Math.max(0, Math.min(1, left / (TURN_SECONDS * 1000)));
    el.timerFill.style.width = (pct * 100).toFixed(1) + '%';
    el.timerText.textContent = Math.ceil(left / 1000);
    el.timerText.parentElement.classList.toggle('low', left < 10000);
  }

  /* ---------------- interaction ---------------- */

  function selectBoard(bi) {
    var m = model();
    if (!m || m.status !== 'playing') return;
    if (!openBoard(m.boards[bi])) return;
    if (!myTurn(m) && S.mode === 'room') return;
    S.active = bi;
    render();
  }

  function press(key) {
    var m = model();
    if (!m || m.status !== 'playing') return;
    if (!myTurn(m)) return;
    var b = m.boards[S.active];
    if (!b || !openBoard(b)) return;
    if (key === '⌫') {
      S.drafts[S.active].pop();
      render();
      return;
    }
    if (key === '✓') { submit(); return; }
    if (S.drafts[S.active].length < 5) {
      S.drafts[S.active].push(key);
      render();
    }
  }

  function shakeBoard(bi, msg) {
    var card = document.querySelector('.board[data-b="' + bi + '"]');
    if (card) {
      card.classList.remove('shake');
      void card.offsetWidth;
      card.classList.add('shake');
    }
    if (msg) toast(msg);
  }

  function errText(code) {
    switch (code) {
      case 'length': return 'خمسة حروف بالضبط';
      case 'unknown': return 'الكلمة مش في القاموس';
      case 'closed': return 'اللوحة مقفولة';
      case 'turn': return 'ليس دورك';
      case 'over': return 'انتهت المباراة';
      default: return 'حاول تاني';
    }
  }

  function submit() {
    var m = model();
    if (!m || m.status !== 'playing') return;
    var bi = S.active;
    var word = S.drafts[bi].join('');
    if (word.length < 5) { shakeBoard(bi, 'اكمل خمسة حروف'); return; }
    if (S.mode === 'room') { submitRoom(bi, word); return; }
    doGuess(bi, word);
  }

  function doGuess(bi, word, player) {
    var m = model();
    var who = typeof player === 'number' ? player : m.turn;
    var res = G.applyGuess(S.game, bi, who, word, GUESS_SET);
    if (!res.ok) {
      if (who === 0 || S.mode === 'pass') shakeBoard(bi, errText(res.error));
      return false;
    }
    S.drafts[bi] = [];
    var rowIdx = S.game.boards[bi].rows.length - 1;
    S.fresh[bi + ':' + rowIdx] = true;
    setTimeout(function () { delete S.fresh[bi + ':' + rowIdx]; }, 1000);
    render();
    if (res.solved) celebrate(bi);
    if (S.game.status === 'over') {
      setTimeout(endGame, 900);
    } else {
      S.game.turn = S.game.turn === 0 ? 1 : 0;
      S.game.deadline = Date.now() + TURN_SECONDS * 1000;
      render();
      if (S.mode === 'bot' && S.game.turn === 1) scheduleBot();
    }
    return true;
  }

  function celebrate(bi) {
    var card = document.querySelector('.board[data-b="' + bi + '"]');
    if (!card) return;
    var colors = ['#e9c46a', '#45e0d2', '#5ce0a4', '#f4d58d'];
    for (var i = 0; i < 14; i++) {
      var p = document.createElement('span');
      p.className = 'confetti';
      p.style.background = colors[i % colors.length];
      p.style.left = 20 + Math.random() * 60 + '%';
      p.style.top = '30%';
      p.style.setProperty('--dx', (Math.random() * 120 - 60).toFixed(0) + 'px');
      p.style.setProperty('--dy', (Math.random() * 90 + 30).toFixed(0) + 'px');
      p.style.animationDelay = (i * 30) + 'ms';
      card.appendChild(p);
    }
    setTimeout(function () {
      Array.prototype.slice.call(card.querySelectorAll('.confetti')).forEach(function (n) { n.remove(); });
    }, 1400);
  }

  /* ---------------- bot ---------------- */

  function consistent(word, board) {
    var letters = G.toLetters(word);
    for (var i = 0; i < board.rows.length; i++) {
      var row = board.rows[i];
      var res = G.scoreGuess(row.l, letters);
      if (res.marks.join('') !== row.m.join('')) return false;
    }
    return true;
  }

  function botGuess(board) {
    var cands = [];
    for (var i = 0; i < ANSWERS.length; i++) {
      if (consistent(ANSWERS[i], board)) cands.push(ANSWERS[i]);
    }
    if (cands.length && Math.random() < 0.8) {
      return cands[Math.floor(Math.random() * cands.length)];
    }
    return GUESSES[Math.floor(Math.random() * GUESSES.length)];
  }

  function scheduleBot() {
    if (S.mode !== 'bot' || S.botBusy) return;
    var g = S.game;
    if (!g || g.status !== 'playing' || g.turn !== 1) return;
    S.botBusy = true;
    el.turnChip.textContent = 'الحاسوب يفكر…';
    setTimeout(function () {
      if (!S.game || S.game.status !== 'playing' || S.game.turn !== 1) { S.botBusy = false; return; }
      var open = [];
      S.game.boards.forEach(function (b, i) { if (G.boardOpen(b)) open.push(i); });
      if (!open.length) { S.botBusy = false; return; }
      var best = open[0];
      open.forEach(function (i) {
        if (S.game.boards[i].tries - S.game.boards[i].rows.length >
            S.game.boards[best].tries - S.game.boards[best].rows.length) best = i;
      });
      if (Math.random() < 0.4) best = open[Math.floor(Math.random() * open.length)];
      var word = botGuess(S.game.boards[best]);
      S.active = best;
      render();
      typeOut(best, G.toLetters(word), function () {
        S.botBusy = false;
        doGuess(best, word, 1);
      });
    }, 900 + Math.random() * 900);
  }

  function typeOut(bi, letters, done) {
    var i = 0;
    (function step() {
      if (i >= letters.length) { setTimeout(done, 260); return; }
      S.drafts[bi].push(letters[i++]);
      render();
      setTimeout(step, 110);
    })();
  }

  /* ---------------- room mode ---------------- */

  function api(path, body) {
    return fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw Object.assign(new Error(j.error || 'http'), { code: j.error, status: r.status });
        return j;
      });
    });
  }

  function applyView(v) {
    if (!v || typeof v.rev !== 'number') return;
    if (S.lastView && v.rev < S.lastView.rev) return;
    var changed = !S.lastView || v.rev !== S.lastView.rev;
    S.lastView = v;
    if (v.serverNow) S.clockOffset = Date.now() - v.serverNow;
    if (!changed) return;
    if (v.status === 'over' && S.mode === 'room') {
      render();
      setTimeout(endGame, 700);
      return;
    }
    render();
  }

  function pollRoom() {
    if (S.mode !== 'room' || !S.room) return;
    api('/api/room/' + S.room.code + '?p=' + encodeURIComponent(S.room.playerId))
      .then(function (v) {
        if (v.status === 'waiting') {
          $('waitStatus').textContent = 'بانتظار اللاعب الثاني…';
          return;
        }
        if ($('screenWait').hidden === false) hideScreens();
        applyView(v);
      })
      .catch(function () {});
  }

  function startPolling() {
    clearInterval(S.timerId);
    S.timerId = setInterval(function () {
      if (S.mode === 'room') pollRoom();
      var m = model();
      if (!m) return;
      updateTimerUI(m);
      if (m.status === 'playing' && m.deadline && Date.now() > m.deadline + 400) {
        onTimeout();
      }
    }, 1000);
  }

  function onTimeout() {
    var m = model();
    if (!m || m.status !== 'playing') return;
    if (S.mode === 'room') {
      if (myTurn(m)) {
        api('/api/room/' + S.room.code + '/pass', { playerId: S.room.playerId })
          .then(applyView)
          .catch(function () {});
      }
      return;
    }
    S.drafts = [[], [], [], []];
    S.game.turn = S.game.turn === 0 ? 1 : 0;
    S.game.deadline = Date.now() + TURN_SECONDS * 1000;
    toast('انتهى الوقت — الدور انتقل');
    render();
    if (S.mode === 'bot' && S.game.turn === 1) scheduleBot();
  }

  function submitRoom(bi, word) {
    api('/api/room/' + S.room.code + '/guess', {
      playerId: S.room.playerId,
      board: bi,
      word: word,
    })
      .then(function (v) {
        S.drafts[bi] = [];
        var rowIdx = (S.lastView && S.lastView.boards[bi] ? S.lastView.boards[bi].rows.length : 0);
        var prevSolved = S.lastView && S.lastView.boards[bi] ? S.lastView.boards[bi].solved : false;
        S.lastView = null;
        applyView(v);
        S.fresh[bi + ':' + rowIdx] = true;
        setTimeout(function () { delete S.fresh[bi + ':' + rowIdx]; render(); }, 1000);
        if (!prevSolved && v.boards[bi] && v.boards[bi].solved) celebrate(bi);
        render();
      })
      .catch(function (e) {
        shakeBoard(bi, errText(e.code));
      });
  }

  /* ---------------- flow ---------------- */

  function startLocal(mode) {
    S.mode = mode;
    S.names = mode === 'bot' ? [S.myName || 'أنت', 'الحاسوب'] : [S.myName || 'لاعب 1', 'لاعب 2'];
    S.shownScores = [0, 0];
    S.fresh = {};
    S.drafts = [[], [], [], []];
    S.active = 0;
    S.game = G.newGame(G.pickWords(BOARDS, ANSWERS), TRIES);
    S.game.deadline = Date.now() + TURN_SECONDS * 1000;
    hideScreens();
    render();
    startPolling();
  }

  function endGame() {
    var m = model();
    if (!m) return;
    var a = m.players[0] ? m.players[0].score : 0;
    var b = m.players[1] ? m.players[1].score : 0;
    var title = $('endTitle');
    if (a === b) title.textContent = 'تعادل!';
    else if (S.mode === 'bot') title.textContent = a > b ? 'كسبت! 🏆' : 'الحاسوب كسب';
    else {
      var winner = a > b ? m.players[0] : m.players[1];
      title.textContent = 'الفائز: ' + (winner ? winner.name : '');
    }
    var box = $('endScores');
    box.innerHTML = '';
    [0, 1].forEach(function (i) {
      var row = document.createElement('div');
      var score = m.players[i] ? m.players[i].score : 0;
      row.className = 'end-row' + ((i === 0 && a > b) || (i === 1 && b > a) ? ' win' : '');
      var name = document.createElement('span');
      name.textContent = m.players[i] ? m.players[i].name : 'لاعب ' + (i + 1);
      var n = document.createElement('span');
      n.className = 'n';
      n.textContent = score;
      row.appendChild(name);
      row.appendChild(n);
      box.appendChild(row);
    });
    show('screenEnd');
  }

  function createRoom() {
    api('/api/room', { name: S.myName || 'لاعب 1' })
      .then(function (r) {
        S.mode = 'room';
        S.room = { code: r.code, playerId: r.playerId };
        S.lastView = null;
        S.drafts = [[], [], [], []];
        S.fresh = {};
        S.active = 0;
        $('waitCode').textContent = r.code;
        $('waitStatus').textContent = 'بانتظار اللاعب الثاني…';
        show('screenWait');
        startPolling();
      })
      .catch(function () { toast('مش قادر أعمل غرفة دلوقتي'); });
  }

  function joinRoom(code) {
    var c = String(code || '').trim().toUpperCase();
    if (c.length !== 4) { toast('الكود ٤ حروف'); return; }
    api('/api/room/' + c + '/join', { name: S.myName || 'لاعب 2' })
      .then(function (r) {
        S.mode = 'room';
        S.room = { code: r.code, playerId: r.playerId };
        S.lastView = null;
        S.drafts = [[], [], [], []];
        S.fresh = {};
        S.active = 0;
        hideScreens();
        startPolling();
        pollRoom();
      })
      .catch(function (e) {
        toast(e.code === 'full' ? 'الغرفة مليانة' : 'مفيش غرفة بالكود ده');
      });
  }

  function leaveRoom() {
    clearInterval(S.timerId);
    S.mode = null;
    S.room = null;
    S.lastView = null;
    show('screenStart');
  }

  /* ---------------- wiring ---------------- */

  $('btnPass').addEventListener('click', function () {
    S.myName = $('myName').value.trim() || 'لاعب 1';
    startLocal('pass');
  });
  $('btnBot').addEventListener('click', function () {
    S.myName = $('myName').value.trim() || 'أنت';
    startLocal('bot');
  });
  $('btnCreate').addEventListener('click', function () {
    S.myName = $('myName').value.trim() || 'لاعب 1';
    createRoom();
  });
  $('btnJoin').addEventListener('click', function () {
    S.myName = $('myName').value.trim() || 'لاعب 2';
    joinRoom($('joinCode').value);
  });
  $('joinCode').addEventListener('input', function (e) {
    e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  });
  $('btnRules').addEventListener('click', function () { show('screenRules'); });
  $('btnRulesBack').addEventListener('click', function () {
    if (S.mode) hideScreens(); else show('screenStart');
  });
  $('btnLeaveWait').addEventListener('click', leaveRoom);
  $('btnHome').addEventListener('click', function () {
    clearInterval(S.timerId);
    S.mode = null; S.game = null; S.room = null; S.lastView = null;
    show('screenStart');
  });
  $('btnAgain').addEventListener('click', function () {
    if (S.mode === 'room') {
      api('/api/room/' + S.room.code + '/rematch', { playerId: S.room.playerId })
        .then(function (v) { S.lastView = null; S.shownScores = [0, 0]; applyView(v); hideScreens(); })
        .catch(function () { toast('مش قادر أبدأ من جديد'); });
    } else if (S.mode) {
      startLocal(S.mode);
    } else {
      show('screenStart');
    }
  });
  $('chatToggle').addEventListener('click', function () {
    var p = $('chatPanel');
    p.hidden = !p.hidden;
  });
  $('chatForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('chatInput');
    var text = input.value.trim();
    if (!text || S.mode !== 'room' || !S.room) return;
    input.value = '';
    api('/api/room/' + S.room.code + '/chat', { playerId: S.room.playerId, text: text })
      .then(applyView)
      .catch(function () {});
  });

  document.addEventListener('keydown', function (e) {
    if (!S.mode) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.key === 'Enter') { e.preventDefault(); submit(); return; }
    if (e.key === 'Backspace') { e.preventDefault(); press('⌫'); return; }
    if (e.key.length === 1) {
      var ch = e.key;
      if (/[\u0621-\u064A]/.test(ch)) { press(ch); }
    }
  });

  // debug handle for local testing (room answers never reach the client)
  window.__kalima = S;

  // boot
  show('screenStart');
})();
