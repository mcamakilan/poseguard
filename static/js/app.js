let model = null;
let webcam = null;
let ctx = null;
let guidanceMap = {};
let modelURL = "https://teachablemachine.withgoogle.com/models/J9wZZlNCV/";

let isRunning = false;
let isSafeStopPaused = false;
let animationFrameId = null;

// Voice Coach state (Web Speech API)
let voiceEnabled = true;
let lastSpokenKey = "";
let lastSpokenTime = 0;

// Rolling prediction buffer (5 frames) to prevent flickering
const SMOOTHING_WINDOW = 5;
let predictionHistory = [];

// Timing & Safe-Stop tracking
let lastFrameTimestamp = null;
let continuousBadSeconds = 0;
let continuousIdleSeconds = 0;
const SAFESTOP_THRESHOLD_SECONDS = 3.0;
const IDLE_AUTO_RESUME_SECONDS = 1.5;

// Session metrics
let totalGoodSeconds = 0;
let totalBadSeconds = 0;
let safeStopCount = 0;
let exerciseCounts = {};

// DOM Elements
const startBtn = document.getElementById("start-btn");
const stopBtn = document.getElementById("stop-btn");
const resumeBtn = document.getElementById("resume-btn");
const voiceToggleBtn = document.getElementById("voice-toggle-btn");
const voiceLabel = document.getElementById("voice-label");
const confidenceSlider = document.getElementById("confidence-slider");
const confidenceValue = document.getElementById("confidence-value");

const canvas = document.getElementById("webcam-canvas");
const cameraPlaceholder = document.getElementById("camera-placeholder");
const modelLoading = document.getElementById("model-loading");
const liveDot = document.getElementById("live-dot");
const cameraHud = document.getElementById("camera-hud");
const hudStatusPill = document.getElementById("hud-status-pill");
const hudConfidencePill = document.getElementById("hud-confidence-pill");

const activeExercisePill = document.getElementById("active-exercise-pill");
const rawClassLabel = document.getElementById("raw-class-label");
const confidencePercent = document.getElementById("confidence-percent");
const confidenceBar = document.getElementById("confidence-bar");
const allClassesList = document.getElementById("all-classes-list");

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

const metricGoodTime = document.getElementById("metric-good-time");
const metricBadTime = document.getElementById("metric-bad-time");
const metricSafeStops = document.getElementById("metric-safestops");

const tipMain = document.getElementById("tip-main");
const tipCue = document.getElementById("tip-cue");
const saveToast = document.getElementById("save-toast");

// Update threshold label
confidenceSlider.addEventListener("input", () => {
  confidenceValue.textContent = `${confidenceSlider.value}%`;
});

// Toggle Voice Coach
voiceToggleBtn.addEventListener("click", () => {
  voiceEnabled = !voiceEnabled;
  voiceLabel.textContent = voiceEnabled ? "Voice: ON" : "Voice: OFF";
  if (!voiceEnabled && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
});

function speakGuidance(key, text) {
  if (!voiceEnabled || !("speechSynthesis" in window)) return;
  const now = Date.now();
  // Cooldown of 5 seconds for same state so it does not spam
  if (key === lastSpokenKey && now - lastSpokenTime < 5000) return;

  lastSpokenKey = key;
  lastSpokenTime = now;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 1.05;
  window.speechSynthesis.speak(utterance);
}

// Alert chime when Safe-Stop triggers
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
    // Ignore if browser blocks audio
  }
}

async function loadBackendConfig() {
  const response = await fetch("/api/guidance");
  const data = await response.json();
  modelURL = data.model_url;
  guidanceMap = data.guidance;
}

async function initPoseGuard() {
  try {
    startBtn.disabled = true;
    cameraPlaceholder.classList.add("hidden");
    modelLoading.classList.remove("hidden");
    saveToast.classList.add("hidden");

    await loadBackendConfig();

    const modelJsonURL = modelURL + "model.json";
    const metadataURL = modelURL + "metadata.json";

    model = await tmPose.load(modelJsonURL, metadataURL);

    const size = 480;
    const flip = false;
    webcam = new tmPose.Webcam(size, size, flip);
    await webcam.setup();
    await webcam.play();

    canvas.width = size;
    canvas.height = size;
    ctx = canvas.getContext("2d");

    modelLoading.classList.add("hidden");
    canvas.classList.remove("hidden");
    cameraHud.classList.remove("hidden");

    totalGoodSeconds = 0;
    totalBadSeconds = 0;
    safeStopCount = 0;
    continuousBadSeconds = 0;
    continuousIdleSeconds = 0;
    predictionHistory = [];
    exerciseCounts = {};
    lastSpokenKey = "";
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
    alert("Could not start webcam or load model. Check camera permissions and internet connection.");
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

function getSmoothedPrediction(rawPredictions) {
  predictionHistory.push(rawPredictions);
  if (predictionHistory.length > SMOOTHING_WINDOW) {
    predictionHistory.shift();
  }

  const averages = {};
  for (const frame of predictionHistory) {
    for (const item of frame) {
      averages[item.className] = (averages[item.className] || 0) + item.probability;
    }
  }

  let bestClass = "idle";
  let bestProb = 0;
  const count = predictionHistory.length;
  const avgList = [];

  for (const [className, sum] of Object.entries(averages)) {
    const avg = sum / count;
    avgList.push({ className, probability: avg });
    if (avg > bestProb) {
      bestProb = avg;
      bestClass = className;
    }
  }

  return { className: bestClass, probability: bestProb, all: avgList };
}

function renderAllClassesBreakdown(allPredictions) {
  allClassesList.innerHTML = allPredictions
    .map((item) => {
      const pct = Math.round(item.probability * 100);
      const isBad = item.className.toLowerCase().includes("bad");
      const isGood = item.className.toLowerCase().includes("good");
      const barColor = isBad ? "bg-rose-500" : isGood ? "bg-teal-500" : "bg-slate-400";
      return `
        <div>
          <div class="flex justify-between text-[11px] text-slate-600 mb-0.5">
            <span class="truncate pr-2 font-medium">${item.className}</span>
            <span class="font-mono font-semibold">${pct}%</span>
          </div>
          <div class="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div class="h-full ${barColor} transition-all duration-100" style="width: ${pct}%"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

async function predictPose(deltaSeconds) {
  const { pose, posenetOutput } = await model.estimatePose(webcam.canvas);
  const predictions = await model.predict(posenetOutput);

  drawCanvas(pose);

  const smoothed = getSmoothedPrediction(predictions);
  renderAllClassesBreakdown(smoothed.all);

  const threshold = Number(confidenceSlider.value) / 100;
  const confPct = Math.round(smoothed.probability * 100);

  rawClassLabel.textContent = smoothed.className;
  confidencePercent.textContent = `${confPct}%`;
  hudConfidencePill.textContent = `${confPct}%`;
  confidenceBar.style.width = `${confPct}%`;

  const effectiveClass = smoothed.probability >= threshold ? smoothed.className : "idle";
  const info = guidanceMap[effectiveClass] || guidanceMap["idle"];

  updateDashboardUI(info, effectiveClass, smoothed.probability >= threshold, deltaSeconds);
}

function updateDashboardUI(info, className, isConfident, deltaSeconds) {
  activeExercisePill.textContent = `Exercise: ${info.exercise}`;

  if (info.exercise !== "Idle" && isConfident) {
    exerciseCounts[info.exercise] = (exerciseCounts[info.exercise] || 0) + 1;
  }

  if (isSafeStopPaused) {
    if (className === "idle" && isConfident) {
      continuousIdleSeconds += deltaSeconds;
      if (continuousIdleSeconds >= IDLE_AUTO_RESUME_SECONDS) {
        resumeFromSafeStop();
      }
    } else {
      continuousIdleSeconds = 0;
    }
    return;
  }

  if (info.status === "good") {
    totalGoodSeconds += deltaSeconds;
    continuousBadSeconds = Math.max(0, continuousBadSeconds - deltaSeconds * 1.5);

    resultCard.className = "bg-white border-2 border-teal-500 rounded-2xl p-5 transition-all duration-200 shadow-md glow-good";
    resultBadge.className = "text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-teal-50 text-teal-700 border border-teal-300";
    resultIconBox.className = "h-12 w-12 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-600 shrink-0";
    confidenceBar.className = "h-full bg-teal-500 transition-all duration-150";
    hudStatusPill.className = "px-3.5 py-1.5 rounded-full text-xs font-extrabold uppercase tracking-wider bg-teal-600 text-white shadow-md";
    resultSubtext.textContent = `Active ${info.exercise} form verified at ${confidencePercent.textContent} confidence.`;
  } else if (info.status === "bad") {
    totalBadSeconds += deltaSeconds;
    continuousBadSeconds += deltaSeconds;

    resultCard.className = "bg-white border-2 border-rose-500 rounded-2xl p-5 transition-all duration-200 shadow-md glow-danger";
    resultBadge.className = "text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-rose-50 text-rose-600 border border-rose-300";
    resultIconBox.className = "h-12 w-12 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0";
    confidenceBar.className = "h-full bg-rose-500 transition-all duration-150";
    hudStatusPill.className = "px-3.5 py-1.5 rounded-full text-xs font-extrabold uppercase tracking-wider bg-rose-600 text-white shadow-md";
    resultSubtext.textContent = `Posture correction needed (${continuousBadSeconds.toFixed(1)}s continuous fault).`;

    speakGuidance(className, `Fix this. ${info.cue}`);
  } else {
    continuousBadSeconds = Math.max(0, continuousBadSeconds - deltaSeconds);

    resultCard.className = "bg-white border-2 border-teal-100 rounded-2xl p-5 transition-all duration-200 shadow-sm";
    resultBadge.className = "text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200";
    resultIconBox.className = "h-12 w-12 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-600 shrink-0";
    confidenceBar.className = "h-full bg-teal-400 transition-all duration-150";
    hudStatusPill.className = "px-3.5 py-1.5 rounded-full text-xs font-extrabold uppercase tracking-wider bg-white/95 text-slate-800 shadow-md border border-slate-200";
    resultSubtext.textContent = isConfident
      ? "Standing by. Begin Squats, Lunges, or Chair Dips."
      : `Low confidence (${confidencePercent.textContent}) — adjust camera framing.`;
  }

  resultBadge.textContent = info.badge;
  hudStatusPill.textContent = `${info.exercise.toUpperCase()} · ${info.badge}`;
  resultHeadline.textContent = info.headline;
  tipMain.textContent = info.tip;
  tipCue.textContent = info.cue;

  const clampedBad = Math.min(continuousBadSeconds, SAFESTOP_THRESHOLD_SECONDS);
  const dangerPct = Math.min((clampedBad / SAFESTOP_THRESHOLD_SECONDS) * 100, 100);
  safeStopTimerText.textContent = `${clampedBad.toFixed(1)}s / ${SAFESTOP_THRESHOLD_SECONDS.toFixed(1)}s`;
  safeStopBar.style.width = `${dangerPct}%`;

  metricGoodTime.textContent = `${totalGoodSeconds.toFixed(1)}s`;
  metricBadTime.textContent = `${totalBadSeconds.toFixed(1)}s`;
  metricSafeStops.textContent = `${safeStopCount}`;

  if (continuousBadSeconds >= SAFESTOP_THRESHOLD_SECONDS) {
    triggerSafeStop(info);
  }
}

function triggerSafeStop(info) {
  isSafeStopPaused = true;
  continuousIdleSeconds = 0;
  safeStopCount += 1;
  metricSafeStops.textContent = `${safeStopCount}`;

  safeStopReason.textContent = `${info.headline} stayed flagged for 3.0 seconds. Pause your set now to prevent joint or lower-back strain.`;
  safeStopFixTip.textContent = info.tip;

  safeStopModal.classList.remove("hidden");
  playAlertBeep();
  speakGuidance("safestop", "Safe stop triggered. Please pause and reset your stance.");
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
    // Turquoise keypoints & bright teal skeleton lines
    tmPose.drawKeypoints(pose.keypoints, minPartConfidence, ctx, 4.5, "#2dd4bf", "#ffffff");
    tmPose.drawSkeleton(pose.keypoints, minPartConfidence, ctx, 3, "#14b8a6");
  }
}

async function stopAndSaveSession() {
  isRunning = false;
  isSafeStopPaused = false;
  safeStopModal.classList.add("hidden");
  cameraHud.classList.add("hidden");

  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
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

  let primaryExercise = "Mixed";
  let maxCount = 0;
  for (const [ex, count] of Object.entries(exerciseCounts)) {
    if (count > maxCount) {
      maxCount = count;
      primaryExercise = ex;
    }
  }

  try {
    await fetch("/api/log-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        good_seconds: totalGoodSeconds,
        bad_seconds: totalBadSeconds,
        safe_stops: safeStopCount,
        primary_exercise: primaryExercise
      })
    });
    saveToast.classList.remove("hidden");
  } catch (err) {
    console.error("Failed to save session:", err);
  }
}

startBtn.addEventListener("click", initPoseGuard);
stopBtn.addEventListener("click", stopAndSaveSession);
resumeBtn.addEventListener("click", resumeFromSafeStop);