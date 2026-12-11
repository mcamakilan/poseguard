let model = null;
let webcam = null;
let ctx = null;
let exercisesConfig = {};
let modelURL = "https://teachablemachine.withgoogle.com/models/J9wZZlNCV/";

let selectedExerciseKey = "Squats";
let facingMode = "user"; // "user" (front) or "environment" (rear mobile camera)

let isRunning = false;
let isSafeStopPaused = false;
let animationFrameId = null;

// Voice Coach state
let voiceEnabled = true;
let selectedVoice = null;
let lastSpokenKey = "";
let lastSpokenTime = 0;

// 5-frame rolling smoothing buffer
const SMOOTHING_WINDOW = 5;
let predictionHistory = [];

// Timing, Rep & Safe-Stop state
let lastFrameTimestamp = null;
let continuousBadSeconds = 0;
let continuousGoodSeconds = 0;
let continuousIdleSeconds = 0;
let inActiveGoodRep = false;

const SAFESTOP_THRESHOLD_SECONDS = 3.0;
const IDLE_AUTO_RESUME_SECONDS = 1.5;
const MIN_GOOD_REP_HOLD_SECONDS = 0.6;

// Per-exercise session stats
let sessionStats = {
  "Squats": { reps: 0, goodSeconds: 0, badSeconds: 0, restSeconds: 0, safeStops: 0 },
  "Lunges": { reps: 0, goodSeconds: 0, badSeconds: 0, restSeconds: 0, safeStops: 0 },
  "Chair Dips": { reps: 0, goodSeconds: 0, badSeconds: 0, restSeconds: 0, safeStops: 0 }
};

// DOM References — Views & Navigation
const viewSelection = document.getElementById("view-selection");
const viewWorkout = document.getElementById("view-workout");
const viewSummary = document.getElementById("view-summary");

const navSelectBtn = document.getElementById("nav-select-btn");
const navWorkoutBtn = document.getElementById("nav-workout-btn");
const navSummaryBtn = document.getElementById("nav-summary-btn");
const navRepsBadge = document.getElementById("nav-reps-badge");
const homeLogoBtn = document.getElementById("home-logo-btn");
const backToExercisesBtn = document.getElementById("back-to-exercises-btn");
const quickSummaryLink = document.getElementById("quick-summary-link");
const headerSubtitle = document.getElementById("header-subtitle");

// DOM References — Controls & Voice
const voiceToggleBtn = document.getElementById("voice-toggle-btn");
const voiceTestBtn = document.getElementById("voice-test-btn");
const voiceLabel = document.getElementById("voice-label");

const confidenceSlider = document.getElementById("confidence-slider");
const confidenceValue = document.getElementById("confidence-value");
const thresholdTipBtn = document.getElementById("threshold-tip-btn");
const thresholdTipPopover = document.getElementById("threshold-tip-popover");

const flipCameraBtn = document.getElementById("flip-camera-btn");
const cameraFacingLabel = document.getElementById("camera-facing-label");
const startBtn = document.getElementById("start-btn");
const stopBtn = document.getElementById("stop-btn");
const resumeBtn = document.getElementById("resume-btn");

// DOM References — Workout Screens
const workoutExerciseTitle = document.getElementById("workout-exercise-title");
const activeExercisePill = document.getElementById("active-exercise-pill");
const placeholderTitle = document.getElementById("placeholder-title");
const placeholderCue = document.getElementById("placeholder-cue");

const canvas = document.getElementById("webcam-canvas");
const cameraPlaceholder = document.getElementById("camera-placeholder");
const modelLoading = document.getElementById("model-loading");
const liveDot = document.getElementById("live-dot");
const cameraHud = document.getElementById("camera-hud");
const hudStatusPill = document.getElementById("hud-status-pill");
const hudRepsPill = document.getElementById("hud-reps-pill");

const rawClassLabel = document.getElementById("raw-class-label");
const confidencePercent = document.getElementById("confidence-percent");
const confidenceBar = document.getElementById("confidence-bar");
const probGood = document.getElementById("prob-good");
const probBad = document.getElementById("prob-bad");
const probIdle = document.getElementById("prob-idle");

const resultCard = document.getElementById("result-card");
const resultBadge = document.getElementById("result-badge");
const resultIconBox = document.getElementById("result-icon-box");
const resultHeadline = document.getElementById("result-headline");
const resultSubtext = document.getElementById("result-subtext");

const safeStopTimerText = document.getElementById("safestop-timer-text");
const safeStopBar = document.getElementById("safestop-bar");
const safeStopModal = document.getElementById("safestop-modal");
const safeStopReason = document.getElementById("safestop-reason");
const safeStopFixTip = document.getElementById("safestop-fix-tip");

const metricReps = document.getElementById("metric-reps");
const metricRest = document.getElementById("metric-rest");
const metricAccuracy = document.getElementById("metric-accuracy");
const metricSafeStops = document.getElementById("metric-safestops");

const tipExerciseTag = document.getElementById("tip-exercise-tag");
const tipMain = document.getElementById("tip-main");
const tipCue = document.getElementById("tip-cue");

// DOM References — Summary Tab
const saveSummaryBtn = document.getElementById("save-summary-btn");
const resetSummaryBtn = document.getElementById("reset-summary-btn");
const saveToast = document.getElementById("save-toast");
const sumTotalReps = document.getElementById("sum-total-reps");
const sumTotalRest = document.getElementById("sum-total-rest");
const sumOverallAcc = document.getElementById("sum-overall-acc");
const sumTotalSafeStops = document.getElementById("sum-total-safestops");
const summaryCardsContainer = document.getElementById("summary-cards-container");

// =========================================================================
// 1. VOICE COACH ENGINE (Browser SpeechSynthesis Unlock & Voice Loader)
// =========================================================================
function initSpeechVoices() {
  if (!("speechSynthesis" in window)) return;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length > 0) {
    selectedVoice =
      voices.find((v) => v.lang.startsWith("en") && v.name.includes("Google")) ||
      voices.find((v) => v.lang.startsWith("en")) ||
      voices[0];
  }
}

if ("speechSynthesis" in window) {
  initSpeechVoices();
  window.speechSynthesis.onvoiceschanged = initSpeechVoices;
}

function speakText(key, text, forceImmediate = false) {
  if (!voiceEnabled || !("speechSynthesis" in window)) return;
  const now = Date.now();
  if (!forceImmediate && key === lastSpokenKey && now - lastSpokenTime < 4500) {
    return;
  }

  lastSpokenKey = key;
  lastSpokenTime = now;

  try {
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    }
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    if (selectedVoice) utterance.voice = selectedVoice;
    utterance.lang = "en-US";
    utterance.rate = 1.02;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;
    window.speechSynthesis.speak(utterance);
  } catch (err) {
    console.warn("SpeechSynthesis error:", err);
  }
}

voiceToggleBtn.addEventListener("click", () => {
  voiceEnabled = !voiceEnabled;
  voiceLabel.textContent = voiceEnabled ? "Voice: ON" : "Voice: OFF";
  if (voiceEnabled) {
    speakText("voice_on", "Voice coach enabled.", true);
  } else if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
});

voiceTestBtn.addEventListener("click", () => {
  voiceEnabled = true;
  voiceLabel.textContent = "Voice: ON";
  speakText("voice_test", "PoseGuard voice coach is ready.", true);
});

// =========================================================================
// 2. NAVIGATION & EXERCISE SELECTION
// =========================================================================
function switchView(target) {
  viewSelection.classList.add("hidden");
  viewWorkout.classList.add("hidden");
  viewSummary.classList.add("hidden");

  [navSelectBtn, navWorkoutBtn, navSummaryBtn].forEach((btn) => {
    btn.className = "px-3 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 cursor-pointer transition";
  });

  if (target === "selection") {
    viewSelection.classList.remove("hidden");
    navSelectBtn.className = "px-3 py-1.5 rounded-lg bg-white text-teal-700 shadow-xs cursor-pointer transition";
    headerSubtitle.textContent = "Select an exercise to begin real-time form coaching";
  } else if (target === "workout") {
    viewWorkout.classList.remove("hidden");
    navWorkoutBtn.className = "px-3 py-1.5 rounded-lg bg-white text-teal-700 shadow-xs cursor-pointer transition";
    headerSubtitle.textContent = `Active Module: ${selectedExerciseKey} · 3-Screen Form Coach`;
    refreshWorkoutMetricsUI();
  } else if (target === "summary") {
    viewSummary.classList.remove("hidden");
    navSummaryBtn.className = "px-3 py-1.5 rounded-lg bg-white text-teal-700 shadow-xs cursor-pointer transition flex items-center gap-1.5";
    headerSubtitle.textContent = "Post-Workout Summary · Reps, Rests & Form Accuracy";
    renderSummaryView();
  }
}

function selectExercise(exerciseKey) {
  selectedExerciseKey = exerciseKey;
  const cfg = exercisesConfig[exerciseKey];

  // Reset per-cycle counters when switching exercises
  continuousBadSeconds = 0;
  continuousGoodSeconds = 0;
  continuousIdleSeconds = 0;
  inActiveGoodRep = false;
  predictionHistory = [];
  lastSpokenKey = "";

  workoutExerciseTitle.textContent = exerciseKey;
  activeExercisePill.textContent = `Locked: ${exerciseKey}`;
  tipExerciseTag.textContent = `${exerciseKey} Cue`;

  if (cfg) {
    placeholderTitle.textContent = `Ready for ${cfg.title}`;
    placeholderCue.textContent = cfg.setup_cue;
    tipMain.textContent = cfg.setup_cue;
    tipCue.textContent = cfg.good_cue;
  }

  resultHeadline.textContent = `Ready for ${exerciseKey}`;
  resultSubtext.textContent = isRunning
    ? "Position full body in camera frame to begin."
    : "Click Start Camera to activate live posture tracking.";

  switchView("workout");
}

document.querySelectorAll(".exercise-select-card").forEach((card) => {
  card.addEventListener("click", () => {
    const ex = card.getAttribute("data-select-exercise");
    selectExercise(ex);
  });
});

navSelectBtn.addEventListener("click", () => switchView("selection"));
homeLogoBtn.addEventListener("click", () => switchView("selection"));
backToExercisesBtn.addEventListener("click", () => switchView("selection"));
navWorkoutBtn.addEventListener("click", () => switchView("workout"));
navSummaryBtn.addEventListener("click", () => switchView("summary"));
quickSummaryLink.addEventListener("click", () => switchView("summary"));

// Threshold slider & tooltip popover
confidenceSlider.addEventListener("input", () => {
  confidenceValue.textContent = `${confidenceSlider.value}%`;
});

thresholdTipBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  thresholdTipPopover.classList.toggle("hidden");
});

document.addEventListener("click", (e) => {
  if (!thresholdTipPopover.contains(e.target) && e.target !== thresholdTipBtn) {
    thresholdTipPopover.classList.add("hidden");
  }
});

// Mobile Front/Back Camera Flip
flipCameraBtn.addEventListener("click", async () => {
  facingMode = facingMode === "user" ? "environment" : "user";
  cameraFacingLabel.textContent = facingMode === "user" ? "Front Cam" : "Rear Cam";

  if (facingMode === "user") {
    canvas.classList.add("mirror-canvas");
  } else {
    canvas.classList.remove("mirror-canvas");
  }

  if (isRunning) {
    await stopCameraOnly();
    await initPoseGuard();
  }
});

// =========================================================================
// 3. AUDIO ALERT & BACKEND CONFIG
// =========================================================================
function playAlertBeep() {
  try {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    oscillator.type = "triangle";
    oscillator.frequency.setValueAtTime(520, audioCtx.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(260, audioCtx.currentTime + 0.35);
    gainNode.gain.setValueAtTime(0.25, audioCtx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.35);
    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    oscillator.start();
    oscillator.stop(audioCtx.currentTime + 0.35);
  } catch (e) {
    // Ignore if blocked
  }
}

async function loadBackendConfig() {
  const response = await fetch("/api/config");
  const data = await response.json();
  modelURL = data.model_url;
  exercisesConfig = data.exercises;
}

// =========================================================================
// 4. WEBCAM & EXERCISE-LOCKED POSE ENGINE
// =========================================================================
async function initPoseGuard() {
  try {
    // Unlock SpeechSynthesis directly inside user click gesture
    speakText("session_start", `Starting ${selectedExerciseKey} coach.`, true);

    startBtn.disabled = true;
    cameraPlaceholder.classList.add("hidden");
    modelLoading.classList.remove("hidden");
    saveToast.classList.add("hidden");

    if (Object.keys(exercisesConfig).length === 0) {
      await loadBackendConfig();
    }

    if (!model) {
      model = await tmPose.load(modelURL + "model.json", modelURL + "metadata.json");
    }

    const size = 480;
    webcam = new tmPose.Webcam(size, size, false);
    await webcam.setup({ facingMode: facingMode });
    await webcam.play();

    canvas.width = size;
    canvas.height = size;
    ctx = canvas.getContext("2d");

    modelLoading.classList.add("hidden");
    canvas.classList.remove("hidden");
    cameraHud.classList.remove("hidden");

    continuousBadSeconds = 0;
    continuousGoodSeconds = 0;
    continuousIdleSeconds = 0;
    inActiveGoodRep = false;
    predictionHistory = [];
    isSafeStopPaused = false;
    isRunning = true;
    lastFrameTimestamp = performance.now();

    liveDot.className = "h-2.5 w-2.5 rounded-full bg-teal-500 animate-pulse";
    stopBtn.disabled = false;

    animationFrameId = window.requestAnimationFrame(loop);
  } catch (err) {
    console.error("PoseGuard startup error:", err);
    modelLoading.classList.add("hidden");
    cameraPlaceholder.classList.remove("hidden");
    startBtn.disabled = false;
    alert("Could not start webcam or load model. Ensure camera permissions are allowed.");
  }
}

async function loop(timestamp) {
  if (!isRunning) return;

  const deltaSeconds = Math.min((timestamp - lastFrameTimestamp) / 1000, 0.25);
  lastFrameTimestamp = timestamp;

  webcam.update();
  await predictPose(deltaSeconds);

  animationFrameId = window.requestAnimationFrame(loop);
}

// Filter raw 7-class output strictly to [Active Good, Active Bad, idle]
function getFilteredSmoothedState(rawPredictions) {
  const cfg = exercisesConfig[selectedExerciseKey];
  if (!cfg) return { state: "idle", confidence: 0, probs: { good: 0, bad: 0, idle: 0 } };

  const allowedNames = [cfg.good_class, cfg.bad_class, cfg.idle_class];
  const filtered = rawPredictions.filter((p) => allowedNames.includes(p.className));

  // Normalize probabilities across just these 3 states
  const sum = filtered.reduce((acc, item) => acc + item.probability, 0) || 1;
  const normalizedFrame = {};
  for (const item of filtered) {
    normalizedFrame[item.className] = item.probability / sum;
  }

  predictionHistory.push(normalizedFrame);
  if (predictionHistory.length > SMOOTHING_WINDOW) {
    predictionHistory.shift();
  }

  const count = predictionHistory.length;
  let avgGood = 0;
  let avgBad = 0;
  let avgIdle = 0;

  for (const frame of predictionHistory) {
    avgGood += (frame[cfg.good_class] || 0) / count;
    avgBad += (frame[cfg.bad_class] || 0) / count;
    avgIdle += (frame[cfg.idle_class] || 0) / count;
  }

  let bestState = "idle";
  let bestConf = avgIdle;

  if (avgGood >= bestConf) {
    bestState = "good";
    bestConf = avgGood;
  }
  if (avgBad >= bestConf) {
    bestState = "bad";
    bestConf = avgBad;
  }

  return {
    state: bestState,
    confidence: bestConf,
    probs: { good: avgGood, bad: avgBad, idle: avgIdle }
  };
}

async function predictPose(deltaSeconds) {
  const { pose, posenetOutput } = await model.estimatePose(webcam.canvas);
  const predictions = await model.predict(posenetOutput);

  drawCanvas(pose);

  const result = getFilteredSmoothedState(predictions);
  const threshold = Number(confidenceSlider.value) / 100;
  const confPct = Math.round(result.confidence * 100);

  probGood.textContent = `${Math.round(result.probs.good * 100)}%`;
  probBad.textContent = `${Math.round(result.probs.bad * 100)}%`;
  probIdle.textContent = `${Math.round(result.probs.idle * 100)}%`;

  confidencePercent.textContent = `${confPct}%`;
  confidenceBar.style.width = `${confPct}%`;

  const isConfident = result.confidence >= threshold;
  const effectiveState = isConfident ? result.state : "idle";

  updateWorkoutState(effectiveState, isConfident, confPct, deltaSeconds);
}

function updateWorkoutState(state, isConfident, confPct, deltaSeconds) {
  const cfg = exercisesConfig[selectedExerciseKey];
  const stats = sessionStats[selectedExerciseKey];

  // If Safe-Stop modal is open, allow hands-free auto-resume if user returns to Idle
  if (isSafeStopPaused) {
    if (state === "idle" && isConfident) {
      continuousIdleSeconds += deltaSeconds;
      if (continuousIdleSeconds >= IDLE_AUTO_RESUME_SECONDS) {
        resumeFromSafeStop();
      }
    } else {
      continuousIdleSeconds = 0;
    }
    return;
  }

  if (state === "good") {
    stats.goodSeconds += deltaSeconds;
    continuousGoodSeconds += deltaSeconds;
    continuousIdleSeconds = 0;
    continuousBadSeconds = Math.max(0, continuousBadSeconds - deltaSeconds * 1.5);

    if (continuousGoodSeconds >= MIN_GOOD_REP_HOLD_SECONDS) {
      inActiveGoodRep = true;
    }

    rawClassLabel.textContent = cfg.good_class;
    resultCard.className = "bg-white border-2 border-teal-500 rounded-2xl p-5 transition-all duration-200 shadow-md glow-good";
    resultBadge.className = "text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-teal-50 text-teal-700 border border-teal-300";
    resultBadge.textContent = "GOOD FORM";
    resultIconBox.className = "h-12 w-12 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-600 shrink-0";
    confidenceBar.className = "h-full bg-teal-500 transition-all duration-150";
    hudStatusPill.className = "px-3.5 py-1.5 rounded-full text-xs font-extrabold uppercase tracking-wider bg-teal-600 text-white shadow-md";
    hudStatusPill.textContent = `${selectedExerciseKey.toUpperCase()} · GOOD FORM`;

    resultHeadline.textContent = cfg.good_headline;
    resultSubtext.textContent = `Verified at ${confPct}% confidence. Return to upright stance to complete rep.`;
    tipMain.textContent = cfg.good_tip;
    tipCue.textContent = cfg.good_cue;
  } else if (state === "bad") {
    stats.badSeconds += deltaSeconds;
    continuousBadSeconds += deltaSeconds;
    continuousGoodSeconds = 0;
    continuousIdleSeconds = 0;

    rawClassLabel.textContent = cfg.bad_class;
    resultCard.className = "bg-white border-2 border-rose-500 rounded-2xl p-5 transition-all duration-200 shadow-md glow-danger";
    resultBadge.className = "text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-rose-50 text-rose-600 border border-rose-300";
    resultBadge.textContent = "FIX THIS";
    resultIconBox.className = "h-12 w-12 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0";
    confidenceBar.className = "h-full bg-rose-500 transition-all duration-150";
    hudStatusPill.className = "px-3.5 py-1.5 rounded-full text-xs font-extrabold uppercase tracking-wider bg-rose-600 text-white shadow-md";
    hudStatusPill.textContent = `${selectedExerciseKey.toUpperCase()} · FIX THIS`;

    resultHeadline.textContent = cfg.bad_headline;
    resultSubtext.textContent = `Fault sustained for ${continuousBadSeconds.toFixed(1)}s (Safe-Stop at 3.0s).`;
    tipMain.textContent = cfg.bad_tip;
    tipCue.textContent = cfg.bad_cue;

    speakText(`${selectedExerciseKey}_bad`, `Fix this. ${cfg.bad_cue}`);
  } else {
    // Idle / Standing / Rest state
    if (inActiveGoodRep) {
      stats.reps += 1;
      inActiveGoodRep = false;
      speakText(`${selectedExerciseKey}_rep_${stats.reps}`, `Rep ${stats.reps} complete.`, true);
    }

    continuousGoodSeconds = 0;
    continuousIdleSeconds += deltaSeconds;
    continuousBadSeconds = Math.max(0, continuousBadSeconds - deltaSeconds);

    // Count rest seconds once standing idle for more than 1.5s
    if (continuousIdleSeconds > 1.5) {
      stats.restSeconds += deltaSeconds;
    }

    rawClassLabel.textContent = "idle (Standby / Rest)";
    resultCard.className = "bg-white border-2 border-teal-100 rounded-2xl p-5 transition-all duration-200 shadow-sm";
    resultBadge.className = "text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200";
    resultBadge.textContent = "STANDBY";
    resultIconBox.className = "h-12 w-12 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-600 shrink-0";
    confidenceBar.className = "h-full bg-teal-400 transition-all duration-150";
    hudStatusPill.className = "px-3.5 py-1.5 rounded-full text-xs font-extrabold uppercase tracking-wider bg-white/95 text-slate-800 shadow-md";
    hudStatusPill.textContent = `${selectedExerciseKey.toUpperCase()} · STANDBY`;

    resultHeadline.textContent = `Ready for ${selectedExerciseKey}`;
    resultSubtext.textContent = isConfident
      ? "Neutral stance detected. Perform your next rep."
      : `Low confidence (${confPct}%) — step clearly into camera view.`;
    tipMain.textContent = cfg.setup_cue;
    tipCue.textContent = cfg.good_cue;
  }

  // Update Safe-Stop progress meter
  const clampedBad = Math.min(continuousBadSeconds, SAFESTOP_THRESHOLD_SECONDS);
  const dangerPct = Math.min((clampedBad / SAFESTOP_THRESHOLD_SECONDS) * 100, 100);
  safeStopTimerText.textContent = `${clampedBad.toFixed(1)}s / ${SAFESTOP_THRESHOLD_SECONDS.toFixed(1)}s`;
  safeStopBar.style.width = `${dangerPct}%`;

  refreshWorkoutMetricsUI();

  if (continuousBadSeconds >= SAFESTOP_THRESHOLD_SECONDS) {
    triggerSafeStop(cfg);
  }
}

function refreshWorkoutMetricsUI() {
  const stats = sessionStats[selectedExerciseKey];
  const activeTotal = stats.goodSeconds + stats.badSeconds;
  const accuracy = activeTotal > 0 ? Math.round((stats.goodSeconds / activeTotal) * 100) : 100;

  metricReps.textContent = `${stats.reps}`;
  metricRest.textContent = `${Math.round(stats.restSeconds)}s`;
  metricAccuracy.textContent = `${accuracy}%`;
  metricSafeStops.textContent = `${stats.safeStops}`;
  hudRepsPill.textContent = `Reps: ${stats.reps}`;

  const totalAllReps = Object.values(sessionStats).reduce((sum, s) => sum + s.reps, 0);
  navRepsBadge.textContent = `${totalAllReps}`;
}

function triggerSafeStop(cfg) {
  isSafeStopPaused = true;
  continuousIdleSeconds = 0;
  inActiveGoodRep = false;
  sessionStats[selectedExerciseKey].safeStops += 1;
  refreshWorkoutMetricsUI();

  safeStopReason.textContent = `${cfg.bad_headline} stayed flagged for 3.0 seconds. Pause your set now to prevent injury.`;
  safeStopFixTip.textContent = cfg.bad_tip;

  safeStopModal.classList.remove("hidden");
  playAlertBeep();
  speakText("safestop_alert", "Safe stop triggered. Please pause and reset your stance.", true);
}

function resumeFromSafeStop() {
  isSafeStopPaused = false;
  continuousBadSeconds = 0;
  continuousIdleSeconds = 0;
  lastSpokenKey = "";
  safeStopTimerText.textContent = "0.0s / 3.0s";
  safeStopBar.style.width = "0%";
  safeStopModal.classList.add("hidden");
}

function drawCanvas(pose) {
  if (!webcam || !ctx) return;
  ctx.drawImage(webcam.canvas, 0, 0);

  if (pose) {
    const minPartConfidence = 0.5;
    tmPose.drawKeypoints(pose.keypoints, minPartConfidence, ctx, 4.5, "#2dd4bf", "#ffffff");
    tmPose.drawSkeleton(pose.keypoints, minPartConfidence, ctx, 3, "#14b8a6");
  }
}

async function stopCameraOnly() {
  isRunning = false;
  isSafeStopPaused = false;
  safeStopModal.classList.add("hidden");
  cameraHud.classList.add("hidden");

  if (animationFrameId) {
    window.cancelAnimationFrame(animationFrameId);
  }
  if (webcam) {
    await webcam.stop();
  }

  canvas.classList.add("hidden");
  cameraPlaceholder.classList.remove("hidden");
  liveDot.className = "h-2.5 w-2.5 rounded-full bg-slate-300";
  startBtn.disabled = false;
  stopBtn.disabled = true;
}

async function finishSetAndOpenSummary() {
  await stopCameraOnly();
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  switchView("summary");
}

// =========================================================================
// 5. SUMMARY TAB RENDERING & FLASK LOGGING
// =========================================================================
function renderSummaryView() {
  let totalReps = 0;
  let totalRest = 0;
  let totalGood = 0;
  let totalBad = 0;
  let totalSafeStops = 0;

  summaryCardsContainer.innerHTML = "";

  for (const [exerciseName, stats] of Object.entries(sessionStats)) {
    const activeTime = stats.goodSeconds + stats.badSeconds;
    const acc = activeTime > 0 ? Math.round((stats.goodSeconds / activeTime) * 100) : 100;

    totalReps += stats.reps;
    totalRest += stats.restSeconds;
    totalGood += stats.goodSeconds;
    totalBad += stats.badSeconds;
    totalSafeStops += stats.safeStops;

    const card = document.createElement("div");
    card.className = "bg-white border border-teal-100 rounded-2xl p-5 shadow-xs flex flex-col justify-between";
    card.innerHTML = `
      <div>
        <div class="flex items-center justify-between mb-3">
          <h3 class="text-lg font-extrabold text-slate-900">${exerciseName}</h3>
          <span class="text-xs font-bold px-2.5 py-1 rounded-full ${acc >= 80 ? "bg-teal-50 text-teal-700 border border-teal-200" : "bg-rose-50 text-rose-600 border border-rose-200"}">
            ${acc}% Accuracy
          </span>
        </div>

        <div class="w-full h-2 bg-slate-100 rounded-full overflow-hidden mb-4">
          <div class="h-full ${acc >= 80 ? "bg-teal-500" : "bg-rose-500"}" style="width: ${acc}%"></div>
        </div>

        <div class="space-y-2 text-xs">
          <div class="flex justify-between py-1.5 border-b border-slate-100">
            <span class="text-slate-500">Completed Reps</span>
            <strong class="font-mono text-slate-900">${stats.reps}</strong>
          </div>
          <div class="flex justify-between py-1.5 border-b border-slate-100">
            <span class="text-slate-500">Rest Duration</span>
            <strong class="font-mono text-slate-900">${Math.round(stats.restSeconds)}s</strong>
          </div>
          <div class="flex justify-between py-1.5 border-b border-slate-100">
            <span class="text-slate-500">Good vs. Fix Time</span>
            <strong class="font-mono text-slate-900">${stats.goodSeconds.toFixed(1)}s / ${stats.badSeconds.toFixed(1)}s</strong>
          </div>
          <div class="flex justify-between py-1.5">
            <span class="text-slate-500">Safe-Stop Alerts</span>
            <strong class="font-mono text-rose-600">${stats.safeStops}</strong>
          </div>
        </div>
      </div>

      <button type="button" data-train-again="${exerciseName}" class="mt-4 w-full py-2 px-3 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 font-bold text-xs border border-teal-200 transition cursor-pointer">
        Train ${exerciseName} Again
      </button>
    `;
    summaryCardsContainer.appendChild(card);
  }

  document.querySelectorAll("[data-train-again]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectExercise(btn.getAttribute("data-train-again"));
    });
  });

  const overallActive = totalGood + totalBad;
  const overallAcc = overallActive > 0 ? Math.round((totalGood / overallActive) * 100) : 100;

  sumTotalReps.textContent = `${totalReps}`;
  sumTotalRest.textContent = `${Math.round(totalRest)}s`;
  sumOverallAcc.textContent = `${overallAcc}%`;
  sumTotalSafeStops.textContent = `${totalSafeStops}`;
}

saveSummaryBtn.addEventListener("click", async () => {
  const totalReps = Object.values(sessionStats).reduce((s, x) => s + x.reps, 0);
  const totalRest = Object.values(sessionStats).reduce((s, x) => s + x.restSeconds, 0);
  const totalGood = Object.values(sessionStats).reduce((s, x) => s + x.goodSeconds, 0);
  const totalBad = Object.values(sessionStats).reduce((s, x) => s + x.badSeconds, 0);
  const totalSafeStops = Object.values(sessionStats).reduce((s, x) => s + x.safeStops, 0);
  const overallAcc = totalGood + totalBad > 0 ? (totalGood / (totalGood + totalBad)) * 100 : 100;

  try {
    await fetch("/api/log-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        breakdown: sessionStats,
        total_reps: totalReps,
        total_rest_seconds: totalRest,
        overall_accuracy: overallAcc,
        total_safe_stops: totalSafeStops
      })
    });
    saveToast.classList.remove("hidden");
  } catch (err) {
    console.error("Error saving workout summary:", err);
  }
});

resetSummaryBtn.addEventListener("click", () => {
  sessionStats = {
    "Squats": { reps: 0, goodSeconds: 0, badSeconds: 0, restSeconds: 0, safeStops: 0 },
    "Lunges": { reps: 0, goodSeconds: 0, badSeconds: 0, restSeconds: 0, safeStops: 0 },
    "Chair Dips": { reps: 0, goodSeconds: 0, badSeconds: 0, restSeconds: 0, safeStops: 0 }
  };
  saveToast.classList.add("hidden");
  refreshWorkoutMetricsUI();
  renderSummaryView();
});

// Event Listeners
startBtn.addEventListener("click", initPoseGuard);
stopBtn.addEventListener("click", finishSetAndOpenSummary);
resumeBtn.addEventListener("click", resumeFromSafeStop);

// Load initial config on page load
loadBackendConfig().catch((err) => console.error("Initial config load failed:", err));