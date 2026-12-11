const STORAGE_KEY_USED = "cpns_2026_used_ids_v6_random_reuse";
    const STORAGE_KEY_SESSION_NUM = "cpns_2026_session_counter_v6_random_reuse";

    function loadUsedRegistry() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY_USED);
        if (raw) {
          const parsed = JSON.parse(raw);
          return {
            TWK: Array.isArray(parsed.TWK) ? parsed.TWK : [],
            TIU_VERBAL: Array.isArray(parsed.TIU_VERBAL) ? parsed.TIU_VERBAL : [],
            TKP: Array.isArray(parsed.TKP) ? parsed.TKP : []
          };
        }
      } catch (e) {}
      return { TWK: [], TIU_VERBAL: [], TKP: [] };
    }

    function saveUsedRegistry(reg) {
      try {
        localStorage.setItem(STORAGE_KEY_USED, JSON.stringify(reg));
      } catch (e) {}
    }

    let usedIdsBySubtest = loadUsedRegistry();
    let sessionCounter = (() => {
      try {
        const saved = parseInt(localStorage.getItem(STORAGE_KEY_SESSION_NUM), 10);
        return Number.isFinite(saved) && saved >= 1 ? saved : 1;
      } catch (e) {
        return 1;
      }
    })();

    function saveSessionCounter(num) {
      try {
        localStorage.setItem(STORAGE_KEY_SESSION_NUM, String(num));
      } catch (e) {}
    }

    const STORAGE_KEY_ACTIVE_SESSION = "cpns_2026_active_session_v1";

    function saveActiveSession() {
      if (!state.questions.length || state.isSubmitted) return;
      try {
        const snapshot = {
          version: 1,
          savedAt: Date.now(),
          packKey: state.packKey,
          mode: state.mode,
          participantName: state.participantName,
          questions: state.questions,
          currentIndex: state.currentIndex,
          answers: state.answers,
          flagged: state.flagged,
          revealedHints: state.revealedHints,
          remainingSeconds: state.remainingSeconds,
          elapsedSeconds: state.elapsedSeconds || 0,
          initialSeconds: state.initialSeconds,
          sessionCounter
        };
        localStorage.setItem(STORAGE_KEY_ACTIVE_SESSION, JSON.stringify(snapshot));
      } catch (e) {
        console.warn("Sesi belum dapat disimpan ke penyimpanan browser.", e);
      }
    }

    function clearActiveSession() {
      try { localStorage.removeItem(STORAGE_KEY_ACTIVE_SESSION); } catch (e) {}
    }

    function restoreActiveSession() {
      let snapshot;
      try { snapshot = JSON.parse(localStorage.getItem(STORAGE_KEY_ACTIVE_SESSION) || "null"); }
      catch (e) { clearActiveSession(); return false; }
      if (!snapshot || snapshot.version !== 1 || !Array.isArray(snapshot.questions) || !snapshot.questions.length || !PACK_CONFIGS[snapshot.packKey]) return false;
      const valid = snapshot.questions.every(q => q && q.id !== undefined && Array.isArray(q.options) && q.options.length === 5);
      if (!valid) { clearActiveSession(); return false; }
      const downtime = Math.max(0, Math.floor((Date.now() - Number(snapshot.savedAt || Date.now())) / 1000));
      state.packKey = snapshot.packKey;
      state.mode = snapshot.mode === "belajar" ? "belajar" : "simulasi";
      state.participantName = String(snapshot.participantName || "Peserta SKD 2026");
      state.questions = snapshot.questions;
      state.currentIndex = Math.min(Math.max(0, Number(snapshot.currentIndex) || 0), state.questions.length - 1);
      state.answers = snapshot.answers && typeof snapshot.answers === "object" ? snapshot.answers : {};
      state.flagged = snapshot.flagged && typeof snapshot.flagged === "object" ? snapshot.flagged : {};
      state.revealedHints = snapshot.revealedHints && typeof snapshot.revealedHints === "object" ? snapshot.revealedHints : {};
      state.initialSeconds = Number(snapshot.initialSeconds) || PACK_CONFIGS[state.packKey].durationSeconds;
      state.remainingSeconds = Math.max(0, (Number(snapshot.remainingSeconds) || 0) - (state.mode === "simulasi" ? downtime : 0));
      state.elapsedSeconds = Math.max(0, Number(snapshot.elapsedSeconds) || 0) + (state.mode === "belajar" ? downtime : 0);
      state.isSubmitted = false;
      if (Number.isFinite(snapshot.sessionCounter) && snapshot.sessionCounter >= 1) {
        sessionCounter = snapshot.sessionCounter;
        saveSessionCounter(sessionCounter);
      }
      return true;
    }

    function shuffleArray(arr) {
      const copy = [...arr];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    }

    function randInt(min, max) {
      return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    function pickRandom(arr) {
      return arr[Math.floor(Math.random() * arr.length)];
    }

    function round2(num) {
      return Math.round(num * 100) / 100;
    }

    function formatIdNumber(num) {
      return String(round2(num)).replace(".", ",");
    }

    function formatRupiah(num) {
      return "Rp" + Math.round(num).toLocaleString("id-ID") + ",00";
    }

    function buildUniqueOptions(correctVal, candidateDistractors) {
      const seen = new Set([String(correctVal)]);
      const result = [String(correctVal)];
      for (const d of candidateDistractors) {
        const str = String(d);
        if (!seen.has(str) && result.length < 5) {
          seen.add(str);
          result.push(str);
        }
      }
      let fallbackStep = 1;
      while (result.length < 5) {
        const alt = typeof correctVal === "number" ? String(round2(correctVal + fallbackStep * 3)) : `${correctVal} (${fallbackStep})`;
        if (!seen.has(alt)) {
          seen.add(alt);
          result.push(alt);
        }
        fallbackStep += 1;
      }
      return result;
    }

    function randomizeQuestionOptions(q) {
      const correctAnswerText = q.subtest === "TKP" ? null : q.options[q.correctIndex];
      const indices = [0, 1, 2, 3, 4];
      const shuffledIdx = shuffleArray(indices);
      const newOptions = shuffledIdx.map((i) => q.options[i]);

      if (q.subtest === "TKP") {
        const newScores = shuffledIdx.map((i) => q.optionScores[i]);
        return { ...q, options: newOptions, optionScores: newScores };
      } else {
        const newCorrectIndex = newOptions.indexOf(correctAnswerText);
        return { ...q, options: newOptions, correctIndex: newCorrectIndex };
      }
    }

    // ==================== STATIC QUESTION BANK ====================
    // Bank statis 330 soal bersama untuk seluruh sesi. Pemilihan soal dilakukan acak saat runtime.
    // Audit revisi: dua soal verbal analogi diganti menjadi penalaran induktif; rasionalisasi numerik yang keliru diperbaiki; opsi tetap diacak saat runtime.
    // ================================================================
    // BANK SOAL — EDIT BAGIAN INI UNTUK MENAMBAH / MENGUBAH SOAL
    // Struktur setiap soal:
    // uid, subtest, category, question, options, correctIndex,
    // optionScores (khusus TKP), dan explanation.
    // PG: correctIndex adalah indeks jawaban benar (dimulai dari 0).
    // TKP: optionScores berisi skor untuk setiap opsi (1 sampai 5).
    // Pastikan jumlah options dan optionScores tetap konsisten.
    const MASTER_TWK_POOL = QUESTION_BANK.TWK;
    const MASTER_TIU_POOL = QUESTION_BANK.TIU;
    const MASTER_TKP_POOL = QUESTION_BANK.TKP;
    const MASTER_BANK_COUNTS = {
      TWK: MASTER_TWK_POOL.length,
      TIU: MASTER_TIU_POOL.length,
      TKP: MASTER_TKP_POOL.length,
      TOTAL: MASTER_TWK_POOL.length + MASTER_TIU_POOL.length + MASTER_TKP_POOL.length
    };


    function validateQuestionBank(bank) {
      const errors = [];
      const seenUids = new Set();
      const expected = { TWK: 90, TIU: 105, TKP: 135 };
      for (const subtest of ["TWK", "TIU", "TKP"]) {
        const pool = bank?.[subtest];
        if (!Array.isArray(pool) || pool.length !== expected[subtest]) {
          errors.push(`${subtest}: jumlah butir tidak sesuai`);
          continue;
        }
        for (const [index, q] of pool.entries()) {
          const label = `${subtest} butir ${index + 1}`;
          if (!q || typeof q !== "object") { errors.push(`${label}: data tidak valid`); continue; }
          if (!q.uid || seenUids.has(q.uid)) errors.push(`${label}: UID kosong/duplikat`);
          else seenUids.add(q.uid);
          if (q.subtest !== subtest) errors.push(`${label}: subtes tidak konsisten`);
          if (typeof q.question !== "string" || !q.question.trim()) errors.push(`${label}: pertanyaan kosong`);
          if (!Array.isArray(q.options) || q.options.length !== 5 || q.options.some(v => typeof v !== "string" || !v.trim())) {
            errors.push(`${label}: opsi A–E tidak lengkap`);
          }
          if (typeof q.explanation !== "string" || !q.explanation.trim()) errors.push(`${label}: pembahasan kosong`);
          if (subtest === "TKP") {
            if (!Array.isArray(q.optionScores) || q.optionScores.length !== 5 ||
                q.optionScores.some(v => !Number.isInteger(v) || v < 1 || v > 5) ||
                [...q.optionScores].sort((a,b) => a-b).some((v,i) => v !== i + 1)) {
              errors.push(`${label}: skor TKP harus memuat 1–5 masing-masing satu kali`);
            }
          } else if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex > 4) {
            errors.push(`${label}: indeks kunci PG tidak valid`);
          }
        }
      }
      return { ok: errors.length === 0, errors, total: allQuestionCount(bank) };
    }
    function allQuestionCount(bank) {
      return ["TWK", "TIU", "TKP"].reduce((sum, key) => sum + (Array.isArray(bank?.[key]) ? bank[key].length : 0), 0);
    }

    const PACK_CONFIGS = {
      full: {
        name: "Simulasi Komposisi SKD 110 Soal",
        twkCount: 30,
        tiuCount: 35,
        tkpCount: 45,
        durationSeconds: 100 * 60,
        pgTwk: 65,
        pgTiu: 80,
        pgTkp: 166
      },
      hundred: {
        name: "Paket Tryout 100 Soal",
        twkCount: 30,
        tiuCount: 35,
        tkpCount: 35,
        durationSeconds: 90 * 60,
        pgTwk: 65,
        pgTiu: 80,
        pgTkp: 130
      },
      quick: {
        name: "Sesi Cepat 50 Soal",
        twkCount: 15,
        tiuCount: 15,
        tkpCount: 20,
        durationSeconds: 45 * 60,
        pgTwk: 35,
        pgTiu: 40,
        pgTkp: 75
      }
    };

    const state = {
      packKey: "full",
      mode: "simulasi",
      participantName: "",
      questions: [],
      currentIndex: 0,
      answers: {},
      flagged: {},
      revealedHints: {},
      navFilter: "all",
      reviewFilter: "all",
      remainingSeconds: 6000,
      initialSeconds: 6000,
      elapsedSeconds: 0,
      timerInterval: null,
      timerDeadline: null,
      isSubmitted: false
    };

    const screenHome = document.getElementById("screen-home");
    const screenExam = document.getElementById("screen-exam");
    const screenResult = document.getElementById("screen-result");

    const modalDialog = document.getElementById("modal-dialog");
    const modalTitle = document.getElementById("modal-title");
    const modalBody = document.getElementById("modal-body");
    const modalStatsBox = document.getElementById("modal-stats-box");
    const btnModalConfirm = document.getElementById("btn-modal-confirm");
    const btnModalCancel = document.getElementById("btn-modal-cancel");
    let modalConfirmCallback = null;

    function openConfirmModal({ title, body, showStats = true, confirmText = "Ya, Lanjutkan", confirmClass = "bg-rose-600 hover:bg-rose-700", onConfirm }) {
      modalTitle.textContent = title;
      modalBody.textContent = body;
      if (showStats) {
        const stats = computeAnswerStats();
        document.getElementById("modal-stat-answered").textContent = stats.answered;
        document.getElementById("modal-stat-flagged").textContent = stats.flagged;
        document.getElementById("modal-stat-unanswered").textContent = stats.unanswered;
        modalStatsBox.classList.remove("hidden");
      } else {
        modalStatsBox.classList.add("hidden");
      }
      btnModalConfirm.textContent = confirmText;
      btnModalConfirm.className = `px-4 py-2 rounded-xl text-white font-bold text-sm transition cursor-pointer ${confirmClass}`;
      modalConfirmCallback = onConfirm;
      modalDialog.classList.remove("hidden");
      modalDialog.classList.add("flex");
    }

    function closeConfirmModal() {
      modalDialog.classList.add("hidden");
      modalDialog.classList.remove("flex");
      modalConfirmCallback = null;
    }

    btnModalCancel.addEventListener("click", closeConfirmModal);
    btnModalConfirm.addEventListener("click", () => {
      const cb = modalConfirmCallback;
      closeConfirmModal();
      if (typeof cb === "function") cb();
    });

    function updatePoolStatusUI() {
      const totalStatic = MASTER_BANK_COUNTS.TOTAL;
      const totalUsed =
        (usedIdsBySubtest.TWK?.filter((id) => MASTER_TWK_POOL.some(q => q.uid === id)).length || 0) +
        (usedIdsBySubtest.TIU_VERBAL?.filter((id) => MASTER_TIU_POOL.some(q => q.uid === id)).length || 0) +
        (usedIdsBySubtest.TKP?.filter((id) => MASTER_TKP_POOL.some(q => q.uid === id)).length || 0);

      const poolPill = document.getElementById("home-pool-pill");
      const sessionPill = document.getElementById("home-session-pill");
      if (poolPill) {
        poolPill.innerHTML = `<span>Bank Soal: <strong>${totalStatic}</strong> butir • ${totalUsed} sudah pernah ditampilkan • pengulangan terkendali</span>`;
      }
      if (sessionPill) {
        sessionPill.innerHTML = `<span class="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span><span>Siap Sesi #${sessionCounter}</span>`;
      }
    }

    function pickUniqueBatch(pool, usedSet, targetCount) {
      const uniquePool = [];
      const poolIds = new Set();
      pool.forEach((q) => {
        if (!q || !q.uid || poolIds.has(q.uid)) return;
        poolIds.add(q.uid);
        uniquePool.push(q);
      });

      if (targetCount > uniquePool.length) return null;

      const fresh = shuffleArray(uniquePool.filter((q) => !usedSet.has(q.uid)));
      const chosen = fresh.slice(0, targetCount);
      if (chosen.length < targetCount) {
        const chosenIds = new Set(chosen.map((q) => q.uid));
        const refill = shuffleArray(uniquePool.filter((q) => !chosenIds.has(q.uid)));
        chosen.push(...refill.slice(0, targetCount - chosen.length));
      }

      chosen.forEach((q) => usedSet.add(q.uid));
      return shuffleArray(chosen);
    }

    function hashQuestionText(value) {
      let hash = 2166136261;
      const text = String(value || "").replace(/\s+/g, " ").trim();
      for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      return (hash >>> 0).toString(36);
    }

    function buildExamSessionQuestions(packKey, sessionNo = sessionCounter) {
      const cfg = PACK_CONFIGS[packKey] || PACK_CONFIGS.full;

      const usedTwk = new Set(usedIdsBySubtest.TWK || []);
      const usedTiu = new Set(usedIdsBySubtest.TIU_VERBAL || []);
      const usedTkp = new Set(usedIdsBySubtest.TKP || []);

      const twkPicked = pickUniqueBatch(MASTER_TWK_POOL, usedTwk, cfg.twkCount);
      const tiuPicked = pickUniqueBatch(MASTER_TIU_POOL, usedTiu, cfg.tiuCount);
      const tkpPicked = pickUniqueBatch(MASTER_TKP_POOL, usedTkp, cfg.tkpCount);

      const shortage = [];
      if (!twkPicked) shortage.push(`TWK: jumlah bank ${MASTER_TWK_POOL.length} tidak mencukupi untuk ${cfg.twkCount} soal`);
      if (!tiuPicked) shortage.push(`TIU: jumlah bank ${MASTER_TIU_POOL.length} tidak mencukupi untuk ${cfg.tiuCount} soal`);
      if (!tkpPicked) shortage.push(`TKP: jumlah bank ${MASTER_TKP_POOL.length} tidak mencukupi untuk ${cfg.tkpCount} soal`);
      if (shortage.length) {
        return { error: `Paket ini meminta jumlah soal melebihi jumlah butir yang tersedia pada salah satu subtes.\\n\\n${shortage.join("\\n")}`, shortage };
      }

      usedIdsBySubtest.TWK = Array.from(usedTwk);
      usedIdsBySubtest.TIU_VERBAL = Array.from(usedTiu);
      usedIdsBySubtest.TKP = Array.from(usedTkp);
      saveUsedRegistry(usedIdsBySubtest);

      return [...twkPicked, ...tiuPicked, ...tkpPicked].map((item, idx) => ({
        ...randomizeQuestionOptions(item),
        id: idx + 1
      }));
    }

    function updateHomePackCards() {
      const cfg = PACK_CONFIGS[state.packKey];
      ["full", "hundred", "quick"].forEach((key) => {
        const card = document.getElementById(`pack-card-${key}`);
        if (!card) return;
        if (state.packKey === key) {
          card.classList.add("border-[#2563EB]", "bg-blue-50/40");
          card.classList.remove("border-slate-200", "bg-white");
        } else {
          card.classList.remove("border-[#2563EB]", "bg-blue-50/40");
          card.classList.add("border-slate-200", "bg-white");
        }
      });

      const twkCountEl = document.getElementById("home-twk-count");
      if (twkCountEl) twkCountEl.textContent = `${cfg.twkCount} Soal (No. 1–${cfg.twkCount})`;
      const thresholdLabel = () => "Target latihan";
      const scoreLabel = thresholdLabel(state.packKey);
      const twkPgEl = document.getElementById("home-twk-pg");
      if (twkPgEl) twkPgEl.textContent = `${scoreLabel}: ${cfg.pgTwk} / ${cfg.twkCount * 5}`;

      const tiuStart = cfg.twkCount + 1;
      const tiuEnd = cfg.twkCount + cfg.tiuCount;
      const tiuCountEl = document.getElementById("home-tiu-count");
      if (tiuCountEl) tiuCountEl.textContent = `${cfg.tiuCount} Soal (No. ${tiuStart}–${tiuEnd})`;
      const tiuPgEl = document.getElementById("home-tiu-pg");
      if (tiuPgEl) tiuPgEl.textContent = `${scoreLabel}: ${cfg.pgTiu} / ${cfg.tiuCount * 5}`;

      const tkpStart = tiuEnd + 1;
      const tkpEnd = tiuEnd + cfg.tkpCount;
      const tkpCountEl = document.getElementById("home-tkp-count");
      if (tkpCountEl) tkpCountEl.textContent = `${cfg.tkpCount} Soal (No. ${tkpStart}–${tkpEnd})`;
      const tkpPgEl = document.getElementById("home-tkp-pg");
      if (tkpPgEl) tkpPgEl.textContent = `${scoreLabel}: ${cfg.pgTkp} / ${cfg.tkpCount * 5}`;
    }

    function updateHomeModeCards() {
      const cardSim = document.getElementById("mode-card-simulasi");
      const cardBel = document.getElementById("mode-card-belajar");
      if (state.mode === "simulasi") {
        cardSim.classList.add("border-[#2563EB]", "bg-blue-50/40");
        cardSim.classList.remove("border-slate-200", "bg-white");
        cardBel.classList.remove("border-[#2563EB]", "bg-blue-50/40");
        cardBel.classList.add("border-slate-200", "bg-white");
      } else {
        cardBel.classList.add("border-[#2563EB]", "bg-blue-50/40");
        cardBel.classList.remove("border-slate-200", "bg-white");
        cardSim.classList.remove("border-[#2563EB]", "bg-blue-50/40");
        cardSim.classList.add("border-slate-200", "bg-white");
      }
    }

    document.querySelectorAll('input[name="packSize"]').forEach((radio) => {
      radio.addEventListener("change", (e) => {
        state.packKey = e.target.value;
        updateHomePackCards();
      });
    });

    document.querySelectorAll('input[name="examMode"]').forEach((radio) => {
      radio.addEventListener("change", (e) => {
        state.mode = e.target.value;
        updateHomeModeCards();
      });
    });

    document.getElementById("btn-reset-history-home").addEventListener("click", () => {
      openConfirmModal({
        title: "Reset Riwayat Bank Soal?",
        body: "Seluruh riwayat soal yang pernah ditampilkan akan dihapus. Soal akan muncul kembali dalam sesi berikutnya.",
        showStats: false,
        confirmText: "Ya, Bersihkan Riwayat",
        confirmClass: "bg-[#2563EB] hover:bg-blue-700",
        onConfirm: () => {
          usedIdsBySubtest = { TWK: [], TIU_VERBAL: [], TKP: [] };
          saveUsedRegistry(usedIdsBySubtest);
          sessionCounter = 1;
          saveSessionCounter(sessionCounter);
          updatePoolStatusUI();
        }
      });
    });

    function formatSecondsToHMS(sec) {
      const s = Math.max(0, sec);
      const hrs = Math.floor(s / 3600);
      const mins = Math.floor((s % 3600) / 60);
      const secs = s % 60;
      return [hrs, mins, secs].map((v) => String(v).padStart(2, "0")).join(":");
    }

    function startExamTimer() {
      if (state.timerInterval) clearInterval(state.timerInterval);
      const timerLabel = document.getElementById("timer-label");
      const timerDisplay = document.getElementById("timer-display");
      const timerBox = document.getElementById("timer-box");

      timerBox.classList.remove("border-rose-500", "bg-rose-950/80");
      timerBox.classList.add("border-white/15", "bg-slate-900/75");
      timerDisplay.classList.remove("text-rose-300", "animate-pulse");
      timerDisplay.classList.add("text-white");

      if (state.mode === "belajar") {
        timerLabel.textContent = "Mode Belajar";
        const startedAt = Date.now() - (Math.max(0, state.elapsedSeconds || 0) * 1000);
        timerDisplay.textContent = formatSecondsToHMS(state.elapsedSeconds || 0);
        state.timerInterval = setInterval(() => {
          if (state.isSubmitted) return;
          const elapsed = Math.floor((Date.now() - startedAt) / 1000);
          state.elapsedSeconds = elapsed;
          timerDisplay.textContent = formatSecondsToHMS(elapsed);
        }, 250);
      } else {
        timerLabel.textContent = "Sisa Waktu";
        const deadline = Date.now() + Math.max(0, state.remainingSeconds) * 1000;
        state.timerDeadline = deadline;
        const updateCountdown = () => {
          if (state.isSubmitted) return;
          state.remainingSeconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
          timerDisplay.textContent = formatSecondsToHMS(state.remainingSeconds);
          if (state.remainingSeconds <= 300 && state.remainingSeconds > 0) {
            timerBox.classList.remove("border-white/15", "bg-slate-900/75");
            timerBox.classList.add("border-rose-500", "bg-rose-950/80");
            timerDisplay.classList.remove("text-white");
            timerDisplay.classList.add("text-rose-300", "animate-pulse");
          }
          if (state.remainingSeconds <= 0) {
            clearInterval(state.timerInterval);
            submitExam(true);
          }
        };
        updateCountdown();
        state.timerInterval = setInterval(updateCountdown, 250);
      }
    }

    function computeAnswerStats() {
      const total = state.questions.length;
      const answered = Object.keys(state.answers).length;
      const flagged = Object.keys(state.flagged).filter((id) => state.flagged[id]).length;
      const unanswered = total - answered;
      return { total, answered, flagged, unanswered };
    }

    function updateTopCounters() {
      const { answered, flagged, unanswered } = computeAnswerStats();
      document.getElementById("stat-answered").textContent = answered;
      document.getElementById("stat-flagged").textContent = flagged;
      document.getElementById("stat-unanswered").textContent = unanswered;

      document.getElementById("stat-answered-mob").textContent = answered;
      document.getElementById("stat-flagged-mob").textContent = flagged;
      document.getElementById("stat-unanswered-mob").textContent = unanswered;
    }

    function renderRichText(container, rawText) {
      if (!container) return;
      const lines = String(rawText ?? "").replace(/\r\n?/g, "\n").split("\n");
      const fragment = document.createDocumentFragment();
      const isTableSeparator = (line) =>
        /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
      const splitCells = (line) => {
        let value = line.trim();
        if (value.startsWith("|")) value = value.slice(1);
        if (value.endsWith("|")) value = value.slice(0, -1);
        return value.split("|").map((cell) => cell.trim());
      };

      const appendSafeHtml = (target, html) => {
        const template = document.createElement("template");
        template.innerHTML = html;
        const allowedTags = new Set([
          "A", "B", "BR", "DIV", "EM", "G", "I", "LINE", "P", "PATH",
          "POLYGON", "POLYLINE", "RECT", "CIRCLE", "ELLIPSE", "SPAN", "STRONG",
          "SVG", "TEXT", "TSPAN", "U"
        ]);
        const allowedAttributes = new Set([
          "class", "style", "viewBox", "width", "height", "xmlns", "x", "y",
          "x1", "x2", "y1", "y2", "cx", "cy", "r", "rx", "ry", "d",
          "points", "fill", "stroke", "stroke-width", "stroke-linecap",
          "stroke-linejoin", "transform", "text-anchor", "font-size", "font-weight",
          "dominant-baseline", "preserveAspectRatio"
        ]);
        const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_ELEMENT);
        const elements = [];
        while (walker.nextNode()) elements.push(walker.currentNode);
        elements.forEach((el) => {
          if (!allowedTags.has(el.tagName.toUpperCase())) {
            el.replaceWith(document.createTextNode(el.textContent || ""));
            return;
          }
          [...el.attributes].forEach((attr) => {
            const name = attr.name;
            const value = attr.value;
            if (!allowedAttributes.has(name) || /^on/i.test(name) || /javascript:|data:text\/html|expression\s*\(|url\s*\(/i.test(value)) {
              el.removeAttribute(name);
            }
          });
        });
        target.appendChild(template.content.cloneNode(true));
      };

      const appendParagraph = (paragraphLines) => {
        if (!paragraphLines.length) return;
        const content = paragraphLines.join("\n");
        const hasHtmlMarkup = /<\/?(?:div|span|p|br|b|strong|i|em|u|svg|g|rect|circle|path|polygon|polyline|line|text|tspan)\b/i.test(content);
        if (hasHtmlMarkup) {
          const block = document.createElement("div");
          block.className = "my-2 whitespace-pre-line";
          appendSafeHtml(block, content);
          fragment.appendChild(block);
        } else {
          const p = document.createElement("p");
          p.className = "my-2 whitespace-pre-line";
          p.textContent = content;
          fragment.appendChild(p);
        }
      };

      let paragraph = [];
      for (let i = 0; i < lines.length;) {
        const isTable = lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]);
        if (isTable) {
          appendParagraph(paragraph);
          paragraph = [];

          const headers = splitCells(lines[i]);
          const separators = splitCells(lines[i + 1]);
          const wrapper = document.createElement("div");
          wrapper.className = "my-4 w-full overflow-x-auto rounded-xl border border-slate-200 bg-white";
          const table = document.createElement("table");
          table.className = "min-w-full border-collapse text-sm sm:text-base";
          const thead = document.createElement("thead");
          thead.className = "bg-slate-100 text-slate-800";
          const headerRow = document.createElement("tr");

          headers.forEach((header, index) => {
            const th = document.createElement("th");
            th.className = "border-b border-slate-200 px-4 py-3 font-bold whitespace-nowrap";
            th.scope = "col";
            th.textContent = header;
            const alignment = (separators[index] || "").startsWith(":")
              ? ((separators[index] || "").endsWith(":") ? "center" : "left")
              : ((separators[index] || "").endsWith(":") ? "right" : "center");
            th.style.textAlign = alignment;
            headerRow.appendChild(th);
          });
          thead.appendChild(headerRow);
          table.appendChild(thead);

          const tbody = document.createElement("tbody");
          i += 2;
          while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
            const cells = splitCells(lines[i]);
            const row = document.createElement("tr");
            row.className = "odd:bg-white even:bg-slate-50";
            headers.forEach((_, index) => {
              const td = document.createElement("td");
              td.className = "border-b border-slate-100 px-4 py-3 text-slate-700 whitespace-nowrap";
              td.textContent = cells[index] ?? "";
              const separator = separators[index] || "";
              td.style.textAlign = separator.startsWith(":")
                ? (separator.endsWith(":") ? "center" : "left")
                : (separator.endsWith(":") ? "right" : "center");
              row.appendChild(td);
            });
            tbody.appendChild(row);
            i += 1;
          }
          table.appendChild(tbody);
          wrapper.appendChild(table);
          fragment.appendChild(wrapper);
          continue;
        }

        if (lines[i].trim() === "") {
          appendParagraph(paragraph);
          paragraph = [];
        } else {
          paragraph.push(lines[i]);
        }
        i += 1;
      }
      appendParagraph(paragraph);
      container.replaceChildren(fragment);
    }

    function renderCurrentQuestion() {
      const q = state.questions[state.currentIndex];
      if (!q) return;

      document.getElementById("header-session-title").textContent = `SESI #${sessionCounter} • SKD CPNS 2026`;
      document.getElementById("header-subtest-badge").textContent = q.subtest;
      document.getElementById("header-submaterial-label").textContent = `Submateri: ${q.category}`;
      document.getElementById("question-number-pill").textContent = `Soal No. ${q.id} dari ${state.questions.length}`;
      document.getElementById("question-category-pill").textContent = `${q.subtest} • ${q.category}`;

      const selectedOpt = state.answers[q.id];
      const isFlagged = !!state.flagged[q.id];
      const statusBadge = document.getElementById("question-status-badge");

      if (isFlagged) {
        statusBadge.textContent = "Ditandai Ragu-ragu";
        statusBadge.className = "text-xs sm:text-sm font-bold px-3.5 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-300";
      } else if (selectedOpt !== undefined) {
        statusBadge.textContent = `Terjawab (${String.fromCharCode(65 + selectedOpt)})`;
        statusBadge.className = "text-xs sm:text-sm font-bold px-3.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300";
      } else {
        statusBadge.textContent = "Belum Dijawab";
        statusBadge.className = "text-xs sm:text-sm font-semibold px-3.5 py-1 rounded-full bg-slate-200 text-slate-700";
      }

        renderRichText(document.getElementById("question-text"), q.question);
        
      const figWrapper = document.getElementById("question-figure-wrapper");
      const figEl = document.getElementById("question-figure");
      const figCap = document.getElementById("question-figure-caption");
      if (q.customSvg) {
        figWrapper.classList.remove("hidden");
        figEl.innerHTML = q.customSvg;
        figCap.textContent = q.figureCaption || "";
      } else {
        figWrapper.classList.add("hidden");
        figEl.innerHTML = "";
      }

      const optContainer = document.getElementById("options-container");
      optContainer.innerHTML = "";

      const letters = ["A", "B", "C", "D", "E"];
      q.options.forEach((optText, idx) => {
        const isSelected = selectedOpt === idx;
        const showLearnState = state.mode === "belajar" && (selectedOpt !== undefined || state.revealedHints[q.id]);

        let cardClass = "border-slate-200 bg-white hover:border-[#2563EB] hover:bg-blue-50/30";
        let badgeClass = "bg-slate-100 text-slate-700 border border-slate-300";
        let extraTag = "";

        if (isSelected) {
          cardClass = "border-[#2563EB] bg-blue-50/75 ring-2 ring-[#2563EB]/20";
          badgeClass = "bg-[#2563EB] text-white border border-[#2563EB]";
        }

        if (showLearnState) {
          if (q.subtest === "TKP") {
            const pts = q.optionScores[idx];
            if (pts === 5) {
              cardClass = "border-emerald-500 bg-emerald-50/75";
              badgeClass = "bg-emerald-600 text-white";
            }
            extraTag = `<span class="ml-auto text-xs font-bold px-2.5 py-0.5 rounded-md ${
              pts === 5 ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-700"
            }">+${pts} Poin</span>`;
          } else {
            if (idx === q.correctIndex) {
              cardClass = "border-emerald-500 bg-emerald-50/75";
              badgeClass = "bg-emerald-600 text-white";
              extraTag = `<span class="ml-auto text-xs font-bold px-2.5 py-0.5 rounded-md bg-emerald-600 text-white">Kunci Jawaban</span>`;
            } else if (isSelected && idx !== q.correctIndex) {
              cardClass = "border-rose-400 bg-rose-50/75";
              badgeClass = "bg-rose-600 text-white";
              extraTag = `<span class="ml-auto text-xs font-bold px-2.5 py-0.5 rounded-md bg-rose-600 text-white">Kurang Tepat</span>`;
            }
          }
        }

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `option-card w-full text-left p-4 sm:p-5 rounded-xl border-2 flex items-start gap-4 cursor-pointer ${cardClass}`;
        btn.innerHTML = `
          <span class="w-9 h-9 rounded-lg flex items-center justify-center font-extrabold text-sm shrink-0 mt-0.5 ${badgeClass}">
            ${letters[idx]}
          </span>
          ${/<svg\b/i.test(optText) ? `<span class="option-visual">${optText}</span>` : `<span class="text-sm sm:text-base text-slate-800 leading-relaxed flex-1">${optText}</span>`}
          ${extraTag}
        `;
        btn.addEventListener("click", () => handleSelectOption(idx));
        optContainer.appendChild(btn);
      });

      const btnHint = document.getElementById("btn-toggle-hint");
      const hintBox = document.getElementById("instant-explanation-box");
      if (state.mode === "belajar") {
        btnHint.classList.remove("hidden");
        const isShown = selectedOpt !== undefined || !!state.revealedHints[q.id];
        document.getElementById("btn-hint-label").textContent = isShown ? "Sembunyikan Pembahasan" : "Lihat Pembahasan";

        if (isShown) {
          hintBox.classList.remove("hidden");
          if (q.subtest === "TKP") {
            const bestIdx = q.optionScores.indexOf(5);
            document.getElementById("instant-explanation-title").textContent = `Opsi Terbaik (+5 Poin): ${letters[bestIdx]}`;
          } else {
            document.getElementById("instant-explanation-title").textContent = `Kunci Jawaban: ${letters[q.correctIndex]}`;
          }
          document.getElementById("instant-explanation-text").textContent = q.explanation;
        } else {
          hintBox.classList.add("hidden");
        }
      } else {
        btnHint.classList.add("hidden");
        hintBox.classList.add("hidden");
      }

      document.getElementById("btn-flag-label").textContent = isFlagged ? "Hapus Tanda Ragu" : "Ragu-ragu / Lewati";
      document.getElementById("btn-prev").disabled = state.currentIndex === 0;

      const btnSaveNext = document.getElementById("btn-save-next");
      if (state.currentIndex === state.questions.length - 1) {
        btnSaveNext.innerHTML = `<span>Selesai &amp; Kumpulkan</span>`;
      } else {
        btnSaveNext.innerHTML = `
          <span>Simpan &amp; Lanjutkan</span>
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        `;
      }

      renderQuestionGrid();
      updateTopCounters();
    }

    function handleSelectOption(optIndex) {
      const q = state.questions[state.currentIndex];
      state.answers[q.id] = optIndex;
      renderCurrentQuestion();
      saveActiveSession();
    }

    function renderQuestionGrid() {
      const grid = document.getElementById("question-grid");
      grid.innerHTML = "";

      const filteredQuestions = state.questions.filter((q) => {
        if (state.navFilter === "all") return true;
        return q.subtest === state.navFilter;
      });

      if (filteredQuestions.length > 0) {
        const firstId = filteredQuestions[0].id;
        const lastId = filteredQuestions[filteredQuestions.length - 1].id;
        document.getElementById("nav-range-label").textContent = `${firstId} – ${lastId} (${filteredQuestions.length})`;
      }

      filteredQuestions.forEach((q) => {
        const idxInAll = q.id - 1;
        const isCurrent = idxInAll === state.currentIndex;
        const isAnswered = state.answers[q.id] !== undefined;
        const isFlagged = !!state.flagged[q.id];

        let styleClass = "bg-white border-slate-300 text-slate-700 hover:border-[#2563EB]";
        if (isFlagged) {
          styleClass = "bg-amber-400 border-amber-500 text-amber-950 font-extrabold";
        } else if (isAnswered) {
          styleClass = "bg-emerald-600 border-emerald-700 text-white font-bold";
        }

        if (isCurrent) {
          styleClass += " ring-2 ring-[#2563EB] ring-offset-2 ring-offset-slate-50 border-[#2563EB] z-10";
        }

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `nav-num-btn h-10 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center relative cursor-pointer ${styleClass}`;
        btn.textContent = q.id;
        btn.addEventListener("click", () => {
          state.currentIndex = idxInAll;
          renderCurrentQuestion();
          saveActiveSession();
        });
        grid.appendChild(btn);
      });
    }

    document.querySelectorAll(".nav-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.navFilter = btn.dataset.navFilter;
        document.querySelectorAll(".nav-filter-btn").forEach((b) => {
          if (b === btn) {
            b.className = "nav-filter-btn py-2 px-2 rounded-lg bg-white text-slate-900 shadow-xs transition cursor-pointer";
          } else {
            b.className = "nav-filter-btn py-2 px-2 rounded-lg text-slate-600 hover:text-slate-900 transition cursor-pointer";
          }
        });
        renderQuestionGrid();
      });
    });

    document.getElementById("btn-prev").addEventListener("click", () => {
      if (state.currentIndex > 0) {
        state.currentIndex -= 1;
        renderCurrentQuestion();
        saveActiveSession();
      }
    });

    document.getElementById("btn-save-next").addEventListener("click", () => {
      if (state.currentIndex < state.questions.length - 1) {
        state.currentIndex += 1;
        renderCurrentQuestion();
        saveActiveSession();
      } else {
        promptFinishExam();
      }
    });

    document.getElementById("btn-flag").addEventListener("click", () => {
      const q = state.questions[state.currentIndex];
      state.flagged[q.id] = !state.flagged[q.id];
      if (state.flagged[q.id] && state.currentIndex < state.questions.length - 1) {
        state.currentIndex += 1;
      }
      renderCurrentQuestion();
      saveActiveSession();
    });

    document.getElementById("btn-toggle-hint").addEventListener("click", () => {
      const q = state.questions[state.currentIndex];
      const currentlyShown = state.answers[q.id] !== undefined || !!state.revealedHints[q.id];
      state.revealedHints[q.id] = !currentlyShown;
      renderCurrentQuestion();
      saveActiveSession();
    });

    function startNewExamSession(incrementSession = true) {
      const nextSessionNumber = incrementSession ? sessionCounter + 1 : sessionCounter;
      const cfg = PACK_CONFIGS[state.packKey] || PACK_CONFIGS.full;
      const nextQuestions = buildExamSessionQuestions(state.packKey, nextSessionNumber);
      if (nextQuestions && nextQuestions.error) {
        window.alert(nextQuestions.error);
        updatePoolStatusUI();
        return;
      }
      if (incrementSession) {
        sessionCounter = nextSessionNumber;
        saveSessionCounter(sessionCounter);
      }

      state.participantName = document.getElementById("participant-name").value.trim() || "Peserta SKD 2026";
      state.questions = nextQuestions;
      state.currentIndex = 0;
      state.answers = {};
      state.flagged = {};
      state.revealedHints = {};
      state.navFilter = "all";
      state.reviewFilter = "all";
      state.initialSeconds = cfg.durationSeconds;
      state.remainingSeconds = cfg.durationSeconds;
      state.elapsedSeconds = 0;
      state.isSubmitted = false;

      document.querySelectorAll(".nav-filter-btn").forEach((b) => {
        if (b.dataset.navFilter === "all") {
          b.className = "nav-filter-btn py-2 px-2 rounded-lg bg-white text-slate-900 shadow-xs transition cursor-pointer";
        } else {
          b.className = "nav-filter-btn py-2 px-2 rounded-lg text-slate-600 hover:text-slate-900 transition cursor-pointer";
        }
      });

      screenHome.classList.add("hidden");
      screenResult.classList.add("hidden");
      screenResult.classList.remove("flex");
      screenExam.classList.remove("hidden");
      screenExam.classList.add("flex");

      document.getElementById("participant-name").value = state.participantName;
      startExamTimer();
      renderCurrentQuestion();
      saveActiveSession();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }

    document.getElementById("btn-start-exam").addEventListener("click", () => {
      startNewExamSession(false);
    });

    document.getElementById("btn-reshuffle-session").addEventListener("click", () => {
      openConfirmModal({
        title: `Mulai Sesi Baru #${sessionCounter + 1} (Soal Berganti)?`,
        body: "Sistem mengambil kombinasi soal secara acak dari seluruh bank 330 soal. Soal yang belum pernah muncul diprioritaskan; pengulangan diperbolehkan jika diperlukan agar sesi tetap lengkap dan bervariasi.",
        showStats: false,
        confirmText: "Ya, Muat Sesi Baru",
        confirmClass: "bg-[#2563EB] hover:bg-blue-700",
        onConfirm: () => startNewExamSession(true)
      });
    });

    function promptFinishExam() {
      const { unanswered, flagged } = computeAnswerStats();
      let warnMsg = "Pastikan Anda telah memeriksa jawaban Anda sebelum mengakhiri ujian dan melihat hasil evaluasi.";
      if (unanswered > 0 || flagged > 0) {
        warnMsg = `Masih terdapat ${unanswered} soal belum dijawab dan ${flagged} soal ditandai ragu-ragu. Tetap kumpulkan sekarang?`;
      }
      openConfirmModal({
        title: "Akhiri & Kumpulkan Ujian?",
        body: warnMsg,
        showStats: true,
        confirmText: "Ya, Kumpulkan Sekarang",
        confirmClass: "bg-rose-600 hover:bg-rose-700",
        onConfirm: () => submitExam(false)
      });
    }

    document.getElementById("btn-finish-top").addEventListener("click", promptFinishExam);
    document.getElementById("btn-finish-side").addEventListener("click", promptFinishExam);

    function submitExam(isTimeUp = false) {
      state.isSubmitted = true;
      clearActiveSession();
      if (state.timerInterval) clearInterval(state.timerInterval);

      const cfg = PACK_CONFIGS[state.packKey] || PACK_CONFIGS.full;
      let twkScore = 0;
      let twkCorrect = 0;
      let tiuScore = 0;
      let tiuCorrect = 0;
      let tkpScore = 0;

      const topicStats = {};

      state.questions.forEach((q) => {
        const userAns = state.answers[q.id];
        const topicKey = `${q.subtest}::${q.category}`;
        if (!topicStats[topicKey]) {
          topicStats[topicKey] = { name: q.category, earned: 0, max: 5, subtest: q.subtest };
        } else {
          topicStats[topicKey].max += 5;
        }

        if (q.subtest === "TWK") {
          if (userAns !== undefined && userAns === q.correctIndex) {
            twkScore += 5;
            twkCorrect += 1;
            topicStats[topicKey].earned += 5;
          }
        } else if (q.subtest === "TIU") {
          if (userAns !== undefined && userAns === q.correctIndex) {
            tiuScore += 5;
            tiuCorrect += 1;
            topicStats[topicKey].earned += 5;
          }
        } else if (q.subtest === "TKP") {
          if (userAns !== undefined) {
            const pts = q.optionScores[userAns] || 0;
            tkpScore += pts;
            topicStats[topicKey].earned += pts;
          }
        }
      });

      const totalScore = twkScore + tiuScore + tkpScore;
      const maxTotalScore = state.questions.length * 5;

      const passTwk = twkScore >= cfg.pgTwk;
      const passTiu = tiuScore >= cfg.pgTiu;
      const passTkp = tkpScore >= cfg.pgTkp;
      const passAll = passTwk && passTiu && passTkp;

      const overallBadge = document.getElementById("result-overall-badge");
      const overallDesc = document.getElementById("result-overall-desc");

      // Semua nilai ambang di aplikasi adalah target latihan; aplikasi tidak menetapkan kelulusan resmi.
      const thresholdName = "target latihan proporsional";
      if (passAll) {
        overallBadge.className = "inline-flex items-center gap-2 px-4 py-2 rounded-xl font-extrabold text-base sm:text-lg bg-emerald-100 text-emerald-900 border border-emerald-300";
        overallBadge.innerHTML = `<span>MENCAPAI TARGET LATIHAN</span>`;
        overallDesc.textContent = `Selamat ${state.participantName}! Pada Sesi #${sessionCounter}, seluruh subtes TWK, TIU, dan TKP telah mencapai ${thresholdName}. Hasil ini merupakan evaluasi latihan dan bukan penetapan kelulusan SKD resmi.`;
      } else {
        const failedList = [];
        if (!passTwk) failedList.push("TWK");
        if (!passTiu) failedList.push("TIU");
        if (!passTkp) failedList.push("TKP");

        overallBadge.className = "inline-flex items-center gap-2 px-4 py-2 rounded-xl font-extrabold text-base sm:text-lg bg-rose-100 text-rose-900 border border-rose-300";
        overallBadge.innerHTML = `<span>BELUM MENCAPAI TARGET LATIHAN (${failedList.join(", ")})</span>`;
        overallDesc.textContent = `${isTimeUp ? "Waktu ujian telah habis. " : ""}Subtes ${failedList.join(" & ")} pada Sesi #${sessionCounter} masih di bawah ${thresholdName}. Paket ini hanya untuk latihan dan tidak mewakili ambang batas resmi. Pelajari pembahasan rinci di bawah lalu mulai Sesi #${sessionCounter + 1} dengan paket soal baru.`;
      }

      document.getElementById("result-subtitle").textContent = `Sesi #${sessionCounter} • Peserta: ${state.participantName} • ${cfg.name}`;
      document.getElementById("result-total-score").textContent = totalScore;
      document.getElementById("result-max-score").textContent = `/ ${maxTotalScore}`;

      const timeUsed = state.mode === "belajar"
        ? document.getElementById("timer-display").textContent
        : formatSecondsToHMS(state.initialSeconds - state.remainingSeconds);
      document.getElementById("result-time-used").textContent = timeUsed;
      document.getElementById("result-answered-count").textContent = `${Object.keys(state.answers).length} / ${state.questions.length} dijawab`;

      const twkCountActual = state.questions.filter((q) => q.subtest === "TWK").length || 1;
      const maxTwk = twkCountActual * 5;
      document.getElementById("res-twk-score").textContent = twkScore;
      const resultThresholdLabel = "Target latihan";
      document.getElementById("res-twk-pg-label").textContent = `/ ${maxTwk} (${resultThresholdLabel}: ${cfg.pgTwk})`;
      document.getElementById("res-twk-detail").textContent = `${twkCorrect} dari ${twkCountActual} benar`;
      document.getElementById("res-twk-bar").style.width = `${Math.min(100, Math.round((twkScore / maxTwk) * 100))}%`;
      const stTwk = document.getElementById("res-twk-status");
      stTwk.textContent = passTwk ? "MEMENUHI PG" : "DI BAWAH PG";
      stTwk.className = `text-xs font-bold px-2.5 py-0.5 rounded-full ${passTwk ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`;

      const tiuCountActual = state.questions.filter((q) => q.subtest === "TIU").length || 1;
      const maxTiu = tiuCountActual * 5;
      document.getElementById("res-tiu-score").textContent = tiuScore;
      document.getElementById("res-tiu-pg-label").textContent = `/ ${maxTiu} (${resultThresholdLabel}: ${cfg.pgTiu})`;
      document.getElementById("res-tiu-detail").textContent = `${tiuCorrect} dari ${tiuCountActual} benar`;
      document.getElementById("res-tiu-bar").style.width = `${Math.min(100, Math.round((tiuScore / maxTiu) * 100))}%`;
      const stTiu = document.getElementById("res-tiu-status");
      stTiu.textContent = passTiu ? "MEMENUHI PG" : "DI BAWAH PG";
      stTiu.className = `text-xs font-bold px-2.5 py-0.5 rounded-full ${passTiu ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`;

      const tkpCountActual = state.questions.filter((q) => q.subtest === "TKP").length || 1;
      const maxTkp = tkpCountActual * 5;
      document.getElementById("res-tkp-score").textContent = tkpScore;
      document.getElementById("res-tkp-pg-label").textContent = `/ ${maxTkp} (${resultThresholdLabel}: ${cfg.pgTkp})`;
      document.getElementById("res-tkp-detail").textContent = `Rata-rata ${(tkpScore / tkpCountActual).toFixed(2).replace(".", ",")} / 5,00`;
      document.getElementById("res-tkp-bar").style.width = `${Math.min(100, Math.round((tkpScore / maxTkp) * 100))}%`;
      const stTkp = document.getElementById("res-tkp-status");
      stTkp.textContent = passTkp ? "MEMENUHI PG" : "DI BAWAH PG";
      stTkp.className = `text-xs font-bold px-2.5 py-0.5 rounded-full ${passTkp ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`;

      const topicArr = Object.entries(topicStats).map(([key, d]) => ({
        key,
        name: d.name,
        subtest: d.subtest,
        pct: Math.round((d.earned / d.max) * 100),
        earned: d.earned,
        max: d.max
      }));
      topicArr.sort((a, b) => b.pct - a.pct);

      const strengths = topicArr.slice(0, 3);
      const weaknesses = [...topicArr].reverse().slice(0, 3);

      document.getElementById("topic-strengths").innerHTML = strengths
        .map(
          (t) => `<div class="flex items-center justify-between bg-white px-3.5 py-2 rounded-lg border border-emerald-200">
            <span class="font-semibold text-slate-800">${t.subtest} • ${t.name}</span>
            <span class="font-extrabold text-emerald-700">${t.pct}% (${t.earned}/${t.max})</span>
          </div>`
        )
        .join("");

      document.getElementById("topic-weaknesses").innerHTML = weaknesses
        .map(
          (t) => `<div class="flex items-center justify-between bg-white px-3.5 py-2 rounded-lg border border-amber-200">
            <span class="font-semibold text-slate-800">${t.subtest} • ${t.name}</span>
            <span class="font-extrabold text-amber-700">${t.pct}% (${t.earned}/${t.max})</span>
          </div>`
        )
        .join("");

      screenExam.classList.add("hidden");
      screenExam.classList.remove("flex");
      screenResult.classList.remove("hidden");
      screenResult.classList.add("flex");

      renderReviewList();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }

    function renderReviewList() {
      const container = document.getElementById("review-list-container");
      container.innerHTML = "";
      const letters = ["A", "B", "C", "D", "E"];

      const filtered = state.questions.filter((q) => {
        const userAns = state.answers[q.id];
        if (state.reviewFilter === "all") return true;
        if (state.reviewFilter === "wrong") {
          if (q.subtest === "TKP") {
            const pts = userAns !== undefined ? q.optionScores[userAns] : 0;
            return pts < 5;
          }
          return userAns !== q.correctIndex;
        }
        return q.subtest === state.reviewFilter;
      });

      if (filtered.length === 0) {
        container.innerHTML = `<div class="text-center py-10 text-sm text-slate-500">Tidak ada butir soal pada kategori filter ini.</div>`;
        return;
      }

      filtered.forEach((q) => {
        const userAns = state.answers[q.id];
        let statusBadge = "";

        if (q.subtest === "TKP") {
          const pts = userAns !== undefined ? q.optionScores[userAns] : 0;
          if (pts === 5) {
            statusBadge = `<span class="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">Optimal (+${pts} Poin)</span>`;
          } else if (pts >= 3) {
            statusBadge = `<span class="px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800">Cukup Baik (+${pts} Poin)</span>`;
          } else {
            statusBadge = `<span class="px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800">Perlu Ditingkatkan (+${pts} Poin)</span>`;
          }
        } else {
          const isCorrect = userAns !== undefined && userAns === q.correctIndex;
          if (isCorrect) {
            statusBadge = `<span class="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">Benar (+5 Poin)</span>`;
          } else if (userAns === undefined) {
            statusBadge = `<span class="px-3 py-1 rounded-full text-xs font-bold bg-slate-200 text-slate-700">Tidak Dijawab (0 Poin)</span>`;
          } else {
            statusBadge = `<span class="px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800">Salah (0 Poin)</span>`;
          }
        }

        const optionsHtml = q.options
          .map((opt, idx) => {
            const isUserChoice = userAns === idx;
            let rowClass = "border-slate-200 bg-white text-slate-700";
            let badgeText = "";

            if (q.subtest === "TKP") {
              const pts = q.optionScores[idx];
              if (pts === 5) rowClass = "border-emerald-400 bg-emerald-50/70 text-emerald-950 font-semibold";
              else if (isUserChoice) rowClass = "border-blue-400 bg-blue-50/60 text-slate-900 font-semibold";
              badgeText = `<span class="text-xs font-bold px-2.5 py-0.5 rounded ${
                pts === 5 ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-700"
              }">Skor ${pts}</span>`;
            } else {
              if (idx === q.correctIndex) {
                rowClass = "border-emerald-400 bg-emerald-50/70 text-emerald-950 font-semibold";
                badgeText = `<span class="text-xs font-bold px-2.5 py-0.5 rounded bg-emerald-600 text-white">Kunci</span>`;
              } else if (isUserChoice) {
                rowClass = "border-rose-400 bg-rose-50/70 text-rose-950";
                badgeText = `<span class="text-xs font-bold px-2.5 py-0.5 rounded bg-rose-600 text-white">Jawaban Anda</span>`;
              }
            }

            const yourTag = isUserChoice && q.subtest === "TKP"
              ? `<span class="text-xs font-bold px-2.5 py-0.5 rounded bg-blue-600 text-white mr-1">Pilihan Anda</span>`
              : "";

            return `<div class="px-4 py-2.5 rounded-xl border text-xs sm:text-sm flex items-start gap-3 ${rowClass}">
              <span class="font-extrabold shrink-0">${letters[idx]}.</span>
              <span class="flex-1 leading-relaxed">${opt}</span>
              <div class="flex items-center gap-1.5 shrink-0">${yourTag}${badgeText}</div>
            </div>`;
          })
          .join("");

        const answerReference = q.subtest === "TKP"
          ? (() => {
              const bestIdx = q.optionScores.indexOf(5);
              return `<div class="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs sm:text-sm text-emerald-950">
                <strong>Respons dengan skor tertinggi:</strong> ${q.options[bestIdx]} <span class="font-semibold">(+5 poin)</span>
              </div>`;
            })()
          : `<div class="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs sm:text-sm text-emerald-950">
              <strong>Kalimat jawaban:</strong> ${q.options[q.correctIndex]}
            </div>`;

        const card = document.createElement("article");
        card.className = "rounded-2xl border border-slate-200 p-5 sm:p-6 bg-slate-50/40 space-y-4";
        card.innerHTML = `
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="px-3 py-1 rounded-lg bg-[#0F294A] text-white font-bold text-xs">No. ${q.id}</span>
              <span class="px-3 py-1 rounded-lg bg-blue-100 text-blue-800 font-semibold text-xs">${q.subtest} • ${q.category}</span>
            </div>
            ${statusBadge}
          </div>
          <div class="review-question-content text-sm sm:text-base text-slate-900 font-medium leading-relaxed"></div>
          ${q.customSvg ? `<div class="p-4 rounded-xl bg-white border border-slate-200 flex justify-center">${q.customSvg}</div>` : ""}
          <div class="space-y-2">${optionsHtml}</div>
          ${answerReference}
          <div class="rounded-xl bg-white border border-slate-200 p-4 text-xs sm:text-sm text-slate-700 leading-relaxed">
            <strong class="text-[#0F294A]">Pembahasan &amp; Rasionalisasi:</strong>
            <div class="review-explanation-content mt-2"></div>
          </div>
        `;
        container.appendChild(card);
        renderRichText(card.querySelector(".review-question-content"), q.question);
        renderRichText(card.querySelector(".review-explanation-content"), q.explanation);
      });
    }

    document.querySelectorAll(".review-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.reviewFilter = btn.dataset.reviewFilter;
        document.querySelectorAll(".review-filter-btn").forEach((b) => {
          if (b === btn) {
            b.className = "review-filter-btn px-3.5 py-2 rounded-lg bg-[#0F294A] text-white transition cursor-pointer";
          } else {
            b.className = "review-filter-btn px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 transition cursor-pointer";
          }
        });
        renderReviewList();
      });
    });

    document.getElementById("btn-new-session-top").addEventListener("click", () => startNewExamSession(true));
    document.getElementById("btn-new-session-bottom").addEventListener("click", () => startNewExamSession(true));

    document.getElementById("btn-home-from-result").addEventListener("click", () => {
      sessionCounter += 1;
      saveSessionCounter(sessionCounter);
      updatePoolStatusUI();
      screenResult.classList.add("hidden");
      screenResult.classList.remove("flex");
      screenHome.classList.remove("hidden");
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    updateHomePackCards();
    updateHomeModeCards();
    updatePoolStatusUI();

    window.addEventListener("pagehide", saveActiveSession);

    if (restoreActiveSession()) {
      const resume = window.confirm("Ditemukan sesi CAT yang belum selesai. Lanjutkan dari jawaban dan nomor terakhir yang tersimpan? Waktu simulasi tetap dihitung selama halaman tertutup.");
      if (resume) {
        document.querySelector(`input[name="packSize"][value="${state.packKey}"]`)?.click();
        document.querySelector(`input[name="examMode"][value="${state.mode}"]`)?.click();
        document.getElementById("participant-name").value = state.participantName;
        screenHome.classList.add("hidden");
        screenResult.classList.add("hidden");
        screenExam.classList.remove("hidden");
        screenExam.classList.add("flex");
        startExamTimer();
        renderCurrentQuestion();
        saveActiveSession();
      } else {
        clearActiveSession();
      }
    }
