document.addEventListener("DOMContentLoaded", () => {
  const ASCII_FACES = {
    neutral: "( o _ o )",
    right: "\\( ^ u ^ )/",
    streak: "\\( * o * )/",
    wrong: "/( x _ x )\\",
    wrongAlt: "( > _ < )"
  };

  const SIMPLE_WORDS = [
    "a", "an", "the", "to", "in", "on", "at", "by", "for", "of",
    "with", "from", "up", "out", "into", "over", "after", "under", "as", "if",
    "or", "and", "but", "so", "yet", "nor", "not", "no", "yes", "all",
    "any", "both", "each", "few", "more", "most", "other", "some", "such", "than",
    "too", "very", "just", "now", "then", "here", "there", "when", "where", "why",
    "how", "what", "who", "which", "whom", "whose", "this", "that", "these", "those",
    "i", "you", "he", "she", "it", "we", "they", "me", "him", "her",
    "us", "them", "my", "your", "his", "its", "our", "their", "is", "am",
    "are", "was", "were", "be", "been", "being", "have", "has", "had", "do",
    "does", "did", "will", "would", "shall", "should", "can", "could", "may", "might",
    "must", "go", "get", "make", "know", "think", "take", "see", "come", "want",
    "look", "use", "find", "give", "tell", "work", "call", "try", "ask", "need",
    "feel", "become", "leave", "put", "mean", "keep", "let", "begin", "seem", "help",
    "talk", "turn", "start", "show", "hear", "play", "run", "move", "like", "live",
    "time", "year", "way", "day", "man", "thing", "world", "life", "hand", "part",
    "eye", "place", "week", "case", "point", "end", "home", "read", "land", "side",
    "kind", "head", "far", "long", "own", "old", "right", "big", "high", "small",
    "next", "early", "young", "good", "new", "first", "last", "same", "able", "back"
  ];

  const HISTORY_KEY = "typing_coach_attempts_v6";
  const SETTINGS_KEY = "typing_coach_settings_v1";

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume();
      }
    }

    toggle() {
      this.muted = !this.muted;
      return this.muted;
    }

    play(isWrong, isSpace) {
      if (this.muted) return;
      this.init();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      const len = Math.floor(this.ctx.sampleRate * 0.022);
      const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);

      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(isSpace ? 960 : 1920 + Math.random() * 300, now);
      filter.Q.setValueAtTime(2.3, now);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(isSpace ? 0.3 : 0.22, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.ctx.destination);
      noise.start(now);

      const osc = this.ctx.createOscillator();
      const oGain = this.ctx.createGain();

      if (isWrong) {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.exponentialRampToValueAtTime(64, now + 0.095);
        oGain.gain.setValueAtTime(0.28, now);
        oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        osc.connect(oGain);
        oGain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.105);
      } else {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(isSpace ? 118 : 185 + Math.random() * 25, now);
        osc.frequency.exponentialRampToValueAtTime(55, now + 0.032);
        oGain.gain.setValueAtTime(0.16, now);
        oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.034);
        osc.connect(oGain);
        oGain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.036);
      }
    }
  }

  const audio = new SoundEngine();

  const savedSettings = loadSettings();
  audio.muted = Boolean(savedSettings.muted);

  const state = {
    mode: savedSettings.mode || "words",
    caseMode: savedSettings.caseMode || "lower",
    limitType: savedSettings.limitType || "time",
    timeLimit: Number.isFinite(savedSettings.timeLimit) ? savedSettings.timeLimit : 30,
    timeLeft: Number.isFinite(savedSettings.timeLimit) ? savedSettings.timeLimit : 30,
    wordCount: Number.isFinite(savedSettings.wordCount) ? savedSettings.wordCount : 25,
    customText: savedSettings.customText || "",
    pendingNumberTarget: null,
    passage: "",
    typed: [],
    startTime: null,
    timerId: null,
    streak: 0,
    longestStreak: 0,
    wrongCount: 0,
    totalKeys: 0,
    errorMap: {},
    finished: false,
    tabDown: false,
    history: loadHistory()
  };

  const el = {
    asciiFace: document.getElementById("asciiFace"),
    asciiStatus: document.getElementById("asciiStatus"),
    muteBtn: document.getElementById("muteBtn"),
    muteIcon: document.getElementById("muteIcon"),
    muteLabel: document.getElementById("muteLabel"),
    customRow: document.getElementById("customRow"),
    customInput: document.getElementById("customInput"),
    loadCustomBtn: document.getElementById("loadCustomBtn"),
    customNumberRow: document.getElementById("customNumberRow"),
    customNumberInput: document.getElementById("customNumberInput"),
    applyNumberBtn: document.getElementById("applyNumberBtn"),
    customTimeBtn: document.getElementById("customTimeBtn"),
    customCountBtn: document.getElementById("customCountBtn"),
    typingView: document.getElementById("typingView"),
    liveTimer: document.getElementById("liveTimer"),
    liveProgress: document.getElementById("liveProgress"),
    passageContainer: document.getElementById("passageContainer"),
    passageWords: document.getElementById("passageWords"),
    keyCatcher: document.getElementById("keyCatcher"),
    restartBtn: document.getElementById("restartBtn"),
    resultsView: document.getElementById("resultsView"),
    resWpm: document.getElementById("resWpm"),
    resAcc: document.getElementById("resAcc"),
    resStreak: document.getElementById("resStreak"),
    resWords: document.getElementById("resWords"),
    resErrors: document.getElementById("resErrors"),
    sessionMistakes: document.getElementById("sessionMistakes"),
    nextTestBtn: document.getElementById("nextTestBtn"),
    clearHistoryBtn: document.getElementById("clearHistoryBtn"),
    allTimeWeak: document.getElementById("allTimeWeak"),
    historyRows: document.getElementById("historyRows")
  };

  function loadSettings() {
    try {
      return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
    } catch {
      return {};
    }
  }

  function saveSettings() {
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({
        mode: state.mode,
        caseMode: state.caseMode,
        limitType: state.limitType,
        timeLimit: state.timeLimit,
        wordCount: state.wordCount,
        customText: el.customInput.value,
        muted: audio.muted
      })
    );
  }

  function applySavedSettingsToUI() {
    document.querySelectorAll(".mode-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.mode === state.mode);
    });
    el.customRow.classList.toggle("hidden", state.mode !== "custom");
    if (state.customText) {
      el.customInput.value = state.customText;
    }

    document.querySelectorAll(".case-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.case === state.caseMode);
    });

    document.querySelectorAll(".limit-btn").forEach((b) => b.classList.remove("active"));
    el.customTimeBtn.textContent = "#s";
    el.customCountBtn.textContent = "#w";

    if (state.limitType === "time") {
      const preset = document.querySelector(`.limit-btn[data-type="time"][data-val="${state.timeLimit}"]`);
      if (preset) {
        preset.classList.add("active");
      } else {
        el.customTimeBtn.classList.add("active");
        el.customTimeBtn.textContent = `${state.timeLimit}s`;
      }
    } else {
      const preset = document.querySelector(`.limit-btn[data-type="words"][data-val="${state.wordCount}"]`);
      if (preset) {
        preset.classList.add("active");
      } else {
        el.customCountBtn.classList.add("active");
        el.customCountBtn.textContent = `${state.wordCount}w`;
      }
    }

    el.muteBtn.classList.toggle("active", !audio.muted);
    el.muteIcon.textContent = audio.muted ? "🔇" : "🔊";
    el.muteLabel.textContent = audio.muted ? "muted" : "sound on";
  }

  function loadHistory() {
    try {
      return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
    } catch {
      return [];
    }
  }

  function saveHistory() {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history));
  }

  function setMascot(mood, label) {
    el.asciiFace.classList.remove("right-state", "wrong-state");
    void el.asciiFace.offsetWidth;

    if (mood === "right") {
      el.asciiFace.textContent = state.streak >= 15 ? ASCII_FACES.streak : ASCII_FACES.right;
      el.asciiFace.classList.add("right-state");
    } else if (mood === "wrong") {
      el.asciiFace.textContent = Math.random() > 0.5 ? ASCII_FACES.wrong : ASCII_FACES.wrongAlt;
      el.asciiFace.classList.add("wrong-state");
    } else {
      el.asciiFace.textContent = ASCII_FACES.neutral;
    }

    el.asciiStatus.textContent = label;
  }

  function formatCase(text) {
    if (state.caseMode === "lower") {
      return text.toLowerCase().replace(/[^a-z0-9\s'-]/g, "").replace(/\s+/g, " ").trim();
    }
    return text.replace(/\s+/g, " ").trim();
  }

  function getAllTimeErrors() {
    const totals = {};
    state.history.forEach((entry) => {
      Object.entries(entry.errorMap || {}).forEach(([ch, count]) => {
        totals[ch] = (totals[ch] || 0) + count;
      });
    });
    return totals;
  }

  function pickRandom(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  function applyMixedCase(word, index) {
    if (state.caseMode === "mixed" && (index === 0 || Math.random() > 0.72)) {
      return word.charAt(0).toUpperCase() + word.slice(1);
    }
    return word;
  }

  function buildFallbackPassage(count) {
    const list = [];
    for (let i = 0; i < count; i++) {
      const word = pickRandom(SIMPLE_WORDS);
      list.push(applyMixedCase(word, i));
    }
    return formatCase(list.join(" "));
  }

  async function fetchPassage() {
    if (state.mode === "custom") {
      const val = el.customInput.value.trim();
      const base = val.length >= 3 ? val : "type or paste custom text above and click load";
      return formatCase(base);
    }

    const targetCount = state.limitType === "time" ? 75 : state.wordCount;

    if (state.mode === "weak") {
      const totals = getAllTimeErrors();
      const weakLetters = Object.entries(totals)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([ch]) => ch.toLowerCase())
        .filter((ch) => /[a-z]/.test(ch));

      if (weakLetters.length === 0) {
        return formatCase("complete one practice run first to identify your weak letters");
      }

      const localMatches = SIMPLE_WORDS.filter((w) =>
        weakLetters.some((ch) => w.includes(ch))
      );

      try {
        const reqs = weakLetters.map((ch) =>
          fetch(`https://api.datamuse.com/words?sp=*${ch}*&max=25`).then((r) => r.json())
        );
        const res = await Promise.all(reqs);
        const apiPool = res
          .flat()
          .map((item) => item.word)
          .filter((w) => /^[a-zA-Z]{2,8}$/.test(w));

        const combinedPool = [...localMatches, ...localMatches, ...apiPool];

        if (combinedPool.length > 0) {
          const out = [];
          for (let i = 0; i < targetCount; i++) {
            const w = pickRandom(combinedPool);
            out.push(applyMixedCase(w, i));
          }
          return formatCase(out.join(" "));
        }
      } catch {
        return buildFallbackPassage(targetCount);
      }
    }

    if (state.mode === "quotes") {
      try {
        const res = await fetch("https://dummyjson.com/quotes/random/3");
        const data = await res.json();
        const words = data
          .map((q) => q.quote)
          .join(" ")
          .split(/\s+/)
          .slice(0, targetCount);
        return formatCase(words.join(" "));
      } catch {
        return buildFallbackPassage(targetCount);
      }
    }

    try {
      const topics = ["science", "nature", "technology", "music", "ocean", "space", "craft", "design"];
      const topic = pickRandom(topics);
      const res = await fetch(`https://api.datamuse.com/words?ml=${topic}&max=80`);
      const data = await res.json();
      const apiPool = data
        .map((item) => item.word)
        .filter((w) => /^[a-zA-Z]{2,8}$/.test(w));

      const out = [];
      for (let i = 0; i < targetCount; i++) {
        const useSimple = apiPool.length === 0 || Math.random() < 0.65;
        const w = useSimple ? pickRandom(SIMPLE_WORDS) : pickRandom(apiPool);
        out.push(applyMixedCase(w, i));
      }
      return formatCase(out.join(" "));
    } catch {
      return buildFallbackPassage(targetCount);
    }
  }

  function escapeHtml(ch) {
    return ch.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function isLineEndBoundary(spaceIdx) {
    const wordSpans = el.passageWords.querySelectorAll(".word");
    for (let i = 0; i < wordSpans.length - 1; i++) {
      const endAttr = Number(wordSpans[i].dataset.spaceIdx);
      if (endAttr === spaceIdx) {
        const currentTop = wordSpans[i].offsetTop;
        const nextTop = wordSpans[i + 1].offsetTop;
        return nextTop > currentTop;
      }
    }
    return false;
  }

  function renderPassage() {
    const words = state.passage.split(" ");
    let globalIdx = 0;

    el.passageWords.innerHTML = words
      .map((word, wIdx) => {
        const lettersHtml = word
          .split("")
          .map((char) => {
            const idx = globalIdx++;
            let cls = "char";
            if (idx < state.typed.length) {
              cls += state.typed[idx] === char ? " correct" : " incorrect";
            } else if (idx === state.typed.length && !state.finished) {
              cls += " current";
            }
            return `<span class="${cls}">${escapeHtml(char)}</span>`;
          })
          .join("");

        let spaceHtml = "";
        let spaceAttr = "";
        if (wIdx < words.length - 1) {
          const sIdx = globalIdx++;
          spaceAttr = ` data-space-idx="${sIdx}"`;
          let sCls = "char space-char";
          if (sIdx < state.typed.length) {
            sCls += state.typed[sIdx] === " " ? " correct" : " incorrect";
          } else if (sIdx === state.typed.length && !state.finished) {
            sCls += " current";
          }
          spaceHtml = `<span class="${sCls}">&nbsp;</span>`;
        }

        return `<span class="word"${spaceAttr}>${lettersHtml}${spaceHtml}</span>`;
      })
      .join("");

    if (!state.finished && state.passage[state.typed.length] === " ") {
      if (isLineEndBoundary(state.typed.length)) {
        state.typed.push(" ");
        renderPassage();
        return;
      }
    }

    const totalWords = words.length;
    const completedWords = getCompletedWords();
    el.liveProgress.textContent =
      state.limitType === "time"
        ? `${completedWords} words`
        : `${completedWords} / ${totalWords}`;
  }

  function getCompletedWords() {
    const str = state.typed.join("").trim();
    return str ? str.split(/\s+/).length : 0;
  }

  function startTimer() {
    state.startTime = Date.now();
    state.timerId = setInterval(() => {
      const elapsed = Math.floor((Date.now() - state.startTime) / 1000);
      if (state.limitType === "time") {
        state.timeLeft = Math.max(0, state.timeLimit - elapsed);
        el.liveTimer.textContent = state.timeLeft;
        if (state.timeLeft <= 0) {
          finishSession();
        }
      } else {
        el.liveTimer.textContent = `${elapsed}s`;
      }
    }, 250);
  }

  function handleKeyChar(ch) {
    if (state.finished || !state.passage) return;

    const idx = state.typed.length;
    const expected = state.passage[idx];

    if (expected === " " && ch !== " ") {
      setMascot("neutral", "press space for next word");
      return;
    }

    if (ch === " " && expected !== " ") {
      setMascot("neutral", "finish word before space");
      return;
    }

    if (!state.startTime) {
      startTimer();
    }

    const isRight = ch === expected;
    state.totalKeys++;
    state.typed.push(ch);

    audio.play(!isRight, ch === " ");

    if (isRight) {
      state.streak++;
      if (state.streak > state.longestStreak) {
        state.longestStreak = state.streak;
      }
      setMascot("right", state.streak >= 15 ? `streak ${state.streak}` : "good");
    } else {
      state.streak = 0;
      state.wrongCount++;
      state.errorMap[expected] = (state.errorMap[expected] || 0) + 1;
      setMascot("wrong", `expected "${expected}"`);
    }

    renderPassage();

    if (state.typed.length >= state.passage.length) {
      finishSession();
    }
  }

  function handleBackspace() {
    if (state.finished || state.typed.length === 0) return;
    audio.play(false, false);
    state.typed.pop();
    if (state.typed.length > 0 && state.passage[state.typed.length] === " " && isLineEndBoundary(state.typed.length)) {
      state.typed.pop();
    }
    renderPassage();
  }

  function finishSession() {
    if (state.finished) return;
    state.finished = true;
    clearInterval(state.timerId);

    const elapsedSec = state.startTime ? Math.max(1, (Date.now() - state.startTime) / 1000) : 1;
    const elapsedMin = elapsedSec / 60;
    const correctChars = state.typed.filter((c, i) => c === state.passage[i]).length;
    const wpm = Math.round((correctChars / 5) / elapsedMin);
    const acc =
      state.totalKeys > 0
        ? Math.max(0, Math.round(((state.totalKeys - state.wrongCount) / state.totalKeys) * 100))
        : 100;
    const completedWords = getCompletedWords();

    setMascot(
      state.wrongCount === 0 ? "right" : "neutral",
      state.wrongCount === 0 ? "flawless" : "finished"
    );

    el.resWpm.textContent = wpm;
    el.resAcc.textContent = `${acc}%`;
    el.resStreak.textContent = state.longestStreak;
    el.resWords.textContent = completedWords;
    el.resErrors.textContent = state.wrongCount;

    const sortedErrors = Object.entries(state.errorMap).sort((a, b) => b[1] - a[1]);
    el.sessionMistakes.innerHTML =
      sortedErrors.length === 0
        ? `<span class="block-title">none — zero wrong letters</span>`
        : sortedErrors
            .map(([ch, cnt]) => `<span class="mistake-pill">"${escapeHtml(ch)}" × ${cnt}</span>`)
            .join("");

    el.typingView.classList.add("hidden");
    el.resultsView.classList.remove("hidden");

    const topMistake = sortedErrors.length > 0 ? `"${sortedErrors[0][0]}" (${sortedErrors[0][1]}x)` : "none";
    const limitTag = state.limitType === "time" ? `${state.timeLimit}s` : `${state.wordCount}w`;
    state.history.unshift({
      mode: `${state.mode} / ${limitTag}`,
      wpm,
      acc,
      words: completedWords,
      longestStreak: state.longestStreak,
      wrongCount: state.wrongCount,
      errorMap: state.errorMap,
      topMistake
    });

    if (state.history.length > 30) state.history.pop();
    saveHistory();
    renderHistory();
  }

  function renderHistory() {
    const allErrors = Object.entries(getAllTimeErrors())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    el.allTimeWeak.innerHTML =
      allErrors.length === 0
        ? `<span class="block-title">no mistyped letters yet</span>`
        : allErrors
            .map(([ch, cnt]) => `<span class="weak-chip"><strong>"${escapeHtml(ch)}"</strong> × ${cnt}</span>`)
            .join("");

    el.historyRows.innerHTML =
      state.history.length === 0
        ? `<span class="block-title">no past attempts stored</span>`
        : state.history
            .map(
              (item, idx) => `
            <div class="history-row">
              <span>#${state.history.length - idx} (${escapeHtml(item.mode)})</span>
              <span style="color: var(--green-bright)">${item.wpm} wpm</span>
              <span>${item.acc}% acc</span>
              <span>${item.words} words</span>
              <span>run: ${item.longestStreak}</span>
              <span style="color: var(--error)">wrong: ${item.wrongCount}</span>
              <span>top: ${escapeHtml(item.topMistake)}</span>
            </div>`
            )
            .join("");
  }

  async function resetSession() {
    clearInterval(state.timerId);
    state.typed = [];
    state.startTime = null;
    state.timeLeft = state.timeLimit;
    state.streak = 0;
    state.longestStreak = 0;
    state.wrongCount = 0;
    state.totalKeys = 0;
    state.errorMap = {};
    state.finished = false;

    el.resultsView.classList.add("hidden");
    el.typingView.classList.remove("hidden");
    el.liveTimer.textContent = state.limitType === "time" ? state.timeLimit : "0s";
    el.passageWords.textContent = "";
    setMascot("neutral", "loading...");

    state.passage = await fetchPassage();
    setMascot("neutral", "start typing");
    renderPassage();
    el.keyCatcher.value = "";
    el.keyCatcher.focus();
  }

  function openNumberPrompt(targetType) {
    state.pendingNumberTarget = targetType;
    el.customNumberInput.value = "";
    el.customNumberInput.placeholder =
      targetType === "time" ? "enter custom seconds (e.g. 45)..." : "enter custom word count (e.g. 40)...";
    el.customNumberRow.classList.remove("hidden");
    el.customNumberInput.focus();
  }

  function applyCustomNumber() {
    const val = parseInt(el.customNumberInput.value, 10);
    if (!Number.isFinite(val) || val < 1) return;

    document.querySelectorAll(".limit-btn").forEach((b) => b.classList.remove("active"));

    if (state.pendingNumberTarget === "time") {
      state.limitType = "time";
      state.timeLimit = val;
      el.customTimeBtn.classList.add("active");
      el.customTimeBtn.textContent = `${val}s`;
      el.customCountBtn.textContent = "#w";
    } else if (state.pendingNumberTarget === "words") {
      state.limitType = "words";
      state.wordCount = val;
      el.customCountBtn.classList.add("active");
      el.customCountBtn.textContent = `${val}w`;
      el.customTimeBtn.textContent = "#s";
    }

    el.customNumberRow.classList.add("hidden");
    state.pendingNumberTarget = null;
    saveSettings();
    resetSession();
  }

  el.passageContainer.addEventListener("click", () => {
    el.keyCatcher.focus();
  });

  el.keyCatcher.addEventListener("input", () => {
    const val = el.keyCatcher.value;
    if (val.length > 0) {
      const ch = val.slice(-1);
      el.keyCatcher.value = "";
      handleKeyChar(ch);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (document.activeElement === el.customInput) {
      if (e.key === "Enter") {
        e.preventDefault();
        saveSettings();
        resetSession();
      }
      return;
    }

    if (document.activeElement === el.customNumberInput) {
      if (e.key === "Enter") {
        e.preventDefault();
        applyCustomNumber();
      }
      return;
    }

    if (e.key === "Tab") {
      e.preventDefault();
      state.tabDown = true;
      return;
    }

    if (e.key === "Enter" && state.tabDown) {
      e.preventDefault();
      state.tabDown = false;
      resetSession();
      return;
    }

    state.tabDown = false;

    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === "Backspace") {
      e.preventDefault();
      handleBackspace();
      return;
    }

    if (document.activeElement !== el.keyCatcher && e.key.length === 1) {
      e.preventDefault();
      el.keyCatcher.focus();
      handleKeyChar(e.key);
    }
  });

  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.mode = btn.dataset.mode;
      el.customRow.classList.toggle("hidden", state.mode !== "custom");
      saveSettings();
      resetSession();
    });
  });

  document.querySelectorAll(".case-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".case-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.caseMode = btn.dataset.case;
      saveSettings();
      resetSession();
    });
  });

  document.querySelectorAll(".limit-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.id === "customTimeBtn") {
        openNumberPrompt("time");
        return;
      }
      if (btn.id === "customCountBtn") {
        openNumberPrompt("words");
        return;
      }

      el.customNumberRow.classList.add("hidden");
      document.querySelectorAll(".limit-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      const type = btn.dataset.type;
      const val = Number(btn.dataset.val);

      if (type === "time") {
        state.limitType = "time";
        state.timeLimit = val;
        el.customTimeBtn.textContent = "#s";
        el.customCountBtn.textContent = "#w";
      } else {
        state.limitType = "words";
        state.wordCount = val;
        el.customTimeBtn.textContent = "#s";
        el.customCountBtn.textContent = "#w";
      }

      saveSettings();
      resetSession();
    });
  });

  el.applyNumberBtn.addEventListener("click", applyCustomNumber);
  el.loadCustomBtn.addEventListener("click", () => {
    saveSettings();
    resetSession();
  });
  el.restartBtn.addEventListener("click", () => resetSession());
  el.nextTestBtn.addEventListener("click", () => resetSession());

  el.muteBtn.addEventListener("click", () =>{
    const muted = audio.toggle();
    el.muteBtn.classList.toggle("active", !muted);
    el.muteIcon.textContent = muted ? "🔇" : "🔊";
    el.muteLabel.textContent = muted ? "muted" : "sound on";
    saveSettings();
    el.keyCatcher.focus();
  });

  el.clearHistoryBtn.addEventListener("click", () => {
    state.history = [];
    saveHistory();
    renderHistory();
  });

  applySavedSettingsToUI();
  renderHistory();
  resetSession();
});