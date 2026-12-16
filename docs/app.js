let model = null;
let webcam = null;
let ctx = null;
const modelURL = "https://teachablemachine.withgoogle.com/models/RNJa1JTZm/";

// Embedded Standalone Exercise & Recommendation Config (No Python Server Needed)
const exercisesConfig = {
  "Squats": {
    title: "Squats",
    target_muscles: "Quadriceps, Glutes, Core",
    good_class: "Good Squat",
    bad_class: "Bad Squat",
    idle_class: "idle",
    good_headline: "Good Squat Form",
    bad_headline: "Fix Squat Alignment",
    setup_cue: "Stand with feet shoulder-width apart, toes slightly out, and chest upright.",
    idle_description: "Model detects Idle / Top Stance: standing upright between repetitions. Prepare your breath and core brace.",
    good_description: "Model detects Good Squat: hips descending back and down, knees tracking over toes, neutral spine.",
    bad_description: "Model detects Bad Squat: knees caving inward, heels lifting, or excessive forward torso lean.",
    good_tip: "Great depth and knee tracking. Keep chest proud and drive through mid-foot.",
    bad_tip: "Push knees outward in line with toes, keep heels planted, and hinge hips back.",
    good_cue: "Good squat. Drive up through your heels.",
    bad_cue: "Knees out, chest up, keep heels flat.",
    next_exercises: ["Lunges", "Chair Dips"]
  },
  "Lunges": {
    title: "Lunges",
    target_muscles: "Quadriceps, Hamstrings, Glutes, Balance",
    good_class: "Good Lunges",
    bad_class: "Bad Lunges",
    idle_class: "idle",
    good_headline: "Good Lunge Form",
    bad_headline: "Fix Lunge Posture",
    setup_cue: "Step one foot forward into a split stance with torso upright and core braced.",
    idle_description: "Model detects Idle / Reset Stance: standing tall between lunge reps. Check hip balance before stepping.",
    good_description: "Model detects Good Lunge: upright torso, front knee stacked over ankle, controlled back-knee drop.",
    bad_description: "Model detects Bad Lunge: front knee drifting past toes, inward knee collapse, or torso leaning forward.",
    good_tip: "Solid split-stance balance. Front shin vertical and back knee dropping straight down.",
    bad_tip: "Keep your torso upright, widen your stance slightly, and prevent front knee from caving in.",
    good_cue: "Good lunge. Push back smoothly.",
    bad_cue: "Torso upright, keep front knee aligned.",
    next_exercises: ["Chair Dips", "Squats"]
  },
  "Chair Dips": {
    title: "Chair Dips",
    target_muscles: "Triceps, Anterior Deltoids, Core",
    good_class: "Good Chair Dips",
    bad_class: "Bad Chair Dips",
    idle_class: "idle",
    good_headline: "Good Chair Dip Form",
    bad_headline: "Fix Chair Dip Form",
    setup_cue: "Grip the chair edge shoulder-width apart, keep hips close to the seat, and roll shoulders back.",
    idle_description: "Model detects Idle / Lockout Stance: arms extended supporting torso at the top of the chair dip.",
    good_description: "Model detects Good Chair Dip: shoulders depressed away from ears, elbows tracking straight back, hips close.",
    bad_description: "Model detects Bad Chair Dip: shoulders shrugging toward ears, elbows flaring wide, or hips drifting forward.",
    good_tip: "Controlled elbow flexion with shoulders depressed away from your ears.",
    bad_tip: "Pull shoulders down away from ears, tuck elbows back, and keep hips close to the chair.",
    good_cue: "Good dip. Press straight through your palms.",
    bad_cue: "Shoulders down, elbows back, hips close.",
    next_exercises: ["Squats", "Lunges"]
  }
};

const recommendationRules = {
  "Beginner": {
    sets: 2,
    reps: 8,
    rest_seconds: 60,
    hydration_note: "Drink 150–200 ml of water during your 60s rest and focus on steady nasal breathing.",
    category_note: "Beginner focus: build neuromuscular control and joint stability with moderate volume and full rest."
  },
  "Intermediate": {
    sets: 3,
    reps: 12,
    rest_seconds: 45,
    hydration_note: "Sip 200 ml of water during your 45s rest to maintain muscle endurance without cooling down.",
    category_note: "Intermediate focus: sustained muscular endurance with crisp tempo and controlled eccentric lowering."
  },
  "Advanced": {
    sets: 4,
    reps: 15,
    rest_seconds: 30,
    hydration_note: "Take 2–3 quick sips of water (150 ml) during your 30s active rest and reset core bracing.",
    category_note: "Advanced focus: high-volume work capacity under shorter rest windows while preserving strict form."
  }
};

let selectedExerciseKey = "Squats";
let isRunning = false;
let isUserPaused = false;
let isSafeStopPaused = false;
let isPostSetPaused = false;
let animationFrameId = null;

// User Profile State (persisted in localStorage)
let userProfile = {
  name: "",
  age: "",
  category: "Beginner"
};

// Target & Active Set/Rep State
let targetSets = 2;
let targetRepsPerSet = 8;
let completedSetsForActive = 0;
let currentSetReps = 0;

// Voice Coach State
let voiceEnabled = true;
let selectedVoice = null;
let lastSpokenKey = "";
let lastSpokenTime = 0;

// 5-frame rolling smoothing buffer
const SMOOTHING_WINDOW = 5;
let predictionHistory = [];

// Timing & Safe-Stop State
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
  "Squats": { setsCompleted: 0, reps: 0, goodSeconds: 0, badSeconds: 0, restSeconds: 0, safeStops: 0 },
  "Lunges": { setsCompleted: 0, reps: 0, goodSeconds: 0, badSeconds: 0, restSeconds: 0, safeStops: 0 },
  "Chair Dips": { setsCompleted: 0, reps: 0, goodSeconds: 0, badSeconds: 0, restSeconds: 0, safeStops: 0 }
};

// DOM References — Navigation & Views
const viewSelection = document.getElementById("view-selection");
const viewWorkout = document.getElementById("view-workout");
const viewSummary = document.getElementById("view-summary");

const navSelectBtn = document.getElementById("nav-select-btn");
const navSummaryBtn = document.getElementById("nav-summary-btn");
const navRepsBadge = document.getElementById("nav-reps-badge");
const homeLogoBtn = document.getElementById("home-logo-btn");
const backToExercisesBtn = document.getElementById("back-to-exercises-btn");
const quickSummaryLink = document.getElementById("quick-summary-link");
const headerSubtitle = document.getElementById("header-subtitle");

// DOM References — User Profile Inputs
const userNameInput = document.getElementById("user-name-input");
const userAgeInput = document.getElementById("user-age-input");
const userCategoryInput = document.getElementById("user-category-input");
const profileSavedBadge = document.getElementById("profile-saved-badge");
const profileRecHeadline = document.getElementById("profile-rec-headline");
const profileRecDetail = document.getElementById("profile-rec-detail");
const profileErrorMsg = document.getElementById("profile-error-msg");

// DOM References — Workout Controls & Targets
const workoutExerciseTitle = document.getElementById("workout-exercise-title");
const workoutUserBadge = document.getElementById("workout-user-badge");
const workoutRecBanner = document.getElementById("workout-rec-banner");
const targetSetsInput = document.getElementById("target-sets-input");
const targetRepsInput = document.getElementById("target-reps-input");

const voiceToggleBtn = document.getElementById("voice-toggle-btn");
const voiceTestBtn = document.getElementById("voice-test-btn");
const voiceLabel = document.getElementById("voice-label");

const confidenceSlider = document.getElementById("confidence-slider");
const confidenceValue = document.getElementById("confidence-value");
const thresholdTipBtn = document.getElementById("threshold-tip-btn");
const thresholdTipPopover = document.getElementById("threshold-tip-popover");

const startBtn = document.getElementById("start-btn");
const pauseDetectBtn = document.getElementById("pause-detect-btn");
const pauseDetectLabel = document.getElementById("pause-detect-label");
const stopBtn = document.getElementById("stop-btn");
const resumeBtn = document.getElementById("resume-btn");

// DOM References — 3 Workout Screens
const activeSetProgressPill = document.getElementById("active-set-progress-pill");
const placeholderTitle = document.getElementById("placeholder-title");
const placeholderCue = document.getElementById("placeholder-cue");

const canvas = document.getElementById("webcam-canvas");
const cameraPlaceholder = document.getElementById("camera-placeholder");
const cameraPausedBanner = document.getElementById("camera-paused-banner");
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

const metricSets = document.getElementById("metric-sets");
const metricReps = document.getElementById("metric-reps");
const metricRest = document.getElementById("metric-rest");
const metricAccuracy = document.getElementById("metric-accuracy");
const metricSafeStops = document.getElementById("metric-safestops");

const tipModelStateTag = document.getElementById("tip-model-state-tag");
const tipModelDescription = document.getElementById("tip-model-description");
const tipMain = document.getElementById("tip-main");
const tipCue = document.getElementById("tip-cue");

// DOM References — Post-Set Hydration & Next-Exercise Modal
const postSetModal = document.getElementById("postset-modal");
const postSetProgressBadge = document.getElementById("postset-progress-badge");
const postSetHeadline = document.getElementById("postset-headline");
const postSetSubtext = document.getElementById("postset-subtext");
const postSetHydrationText = document.getElementById("postset-hydration-text");
const postSetNextExReason = document.getElementById("postset-next-ex-reason");
const postSetNextExButtons = document.getElementById("postset-next-ex-buttons");
const postSetNextSetBtn = document.getElementById("postset-next-set-btn");
const postSetSummaryBtn = document.getElementById("postset-summary-btn");

// DOM References — Summary View
const summaryHeading = document.getElementById("summary-heading");
const summarySubheading = document.getElementById("summary-subheading");
const saveSummaryBtn = document.getElementById("save-summary-btn");
const resetSummaryBtn = document.getElementById("reset-summary-btn");
const saveToast = document.getElementById("save-toast");
const sumTotalReps = document.getElementById("sum-total-reps");
const sumTotalRest = document.getElementById("sum-total-rest");
const sumOverallAcc = document.getElementById("sum-overall-acc");
const sumTotalSafeStops = document.getElementById("sum-total-safestops");
const summaryCardsContainer = document.getElementById("summary-cards-container");

// =========================================================================
// 1. VOICE COACH ENGINE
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
    window.speechSynthesis.cancel();
    setTimeout(() => {
      if (!voiceEnabled) return;
      const utterance = new SpeechSynthesisUtterance(text);
      if (selectedVoice) utterance.voice = selectedVoice;
      utterance.lang = "en-US";
      utterance.rate = 1.02;
      utterance.pitch = 1.0;
      utterance.volume = 1.0;
      window.speechSynthesis.speak(utterance);
    }, 60);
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
  speakText("voice_test", "PoseGuard voice coach is working.", true);
});

// =========================================================================
// 2. REQUIRED PROFILE VALIDATION + PERSONALIZED RECOMMENDATION LOGIC
// =========================================================================
function validateUserProfile(showFeedback = true) {
  const nameVal = userNameInput.value.trim();
  const ageRaw = userAgeInput.value.trim();
  const ageNum = Number(ageRaw);
  const isAgeValid = ageRaw !== "" && !Number.isNaN(ageNum) && ageNum >= 10 && ageNum <= 90;
  const isNameValid = nameVal.length > 0;

  if (showFeedback) {
    userNameInput.classList.toggle("border-rose-500", !isNameValid);
    userNameInput.classList.toggle("bg-rose-50/40", !isNameValid);
    userAgeInput.classList.toggle("border-rose-500", !isAgeValid);
    userAgeInput.classList.toggle("bg-rose-50/40", !isAgeValid);
    profileErrorMsg.classList.toggle("hidden", isNameValid && isAgeValid);

    if (!isNameValid) {
      userNameInput.focus();
    } else if (!isAgeValid) {
      userAgeInput.focus();
    }
  }

  return isNameValid && isAgeValid;
}

function getPersonalizedPrescription() {
  const base = recommendationRules[userProfile.category] || {
    sets: 2,
    reps: 8,
    rest_seconds: 60,
    hydration_note: "Drink 150–200 ml of water during your rest interval.",
    category_note: "Focus on steady, controlled movement and proper alignment."
  };

  let sets = base.sets;
  let reps = base.reps;
  let restSeconds = base.rest_seconds;
  let ageGuidance = "";

  const age = Number(userProfile.age) || 21;

  if (age < 18) {
    reps = Math.max(6, reps - 2);
    restSeconds += 10;
    ageGuidance = `Youth pacing (Age ${age}): slightly lower reps per set to prioritize clean joint mechanics.`;
  } else if (age >= 46) {
    sets = Math.max(2, sets - 1);
    reps = Math.max(6, reps - 2);
    restSeconds += 15;
    ageGuidance = `Joint-friendly pacing (Age ${age}): extended ${restSeconds}s rest and controlled depth to protect knees and shoulders.`;
  } else {
    ageGuidance = `Prime adult pacing (Age ${age}): full ${userProfile.category} volume with ${restSeconds}s active recovery.`;
  }

  return {
    sets,
    reps,
    restSeconds,
    hydrationNote: base.hydration_note,
    categoryNote: base.category_note,
    ageGuidance
  };
}

function loadSavedProfile() {
  try {
    const raw = localStorage.getItem("poseguard_user_profile");
    if (raw) {
      const parsed = JSON.parse(raw);
      userProfile.name = parsed.name || "";
      userProfile.age = parsed.age || "";
      userProfile.category = parsed.category || "Beginner";
    }
  } catch (e) {
    // Ignore storage errors
  }

  userNameInput.value = userProfile.name;
  userAgeInput.value = userProfile.age;
  userCategoryInput.value = userProfile.category;
  refreshProfileUI();
}

function handleProfileChange() {
  userProfile.name = userNameInput.value.trim();
  userProfile.age = userAgeInput.value.trim();
  userProfile.category = userCategoryInput.value || "Beginner";

  if (validateUserProfile(false)) {
    userNameInput.classList.remove("border-rose-500", "bg-rose-50/40");
    userAgeInput.classList.remove("border-rose-500", "bg-rose-50/40");
    profileErrorMsg.classList.add("hidden");
  }

  try {
    localStorage.setItem("poseguard_user_profile", JSON.stringify(userProfile));
  } catch (e) {
    // Ignore storage errors
  }

  refreshProfileUI();
}

function refreshProfileUI() {
  const rx = getPersonalizedPrescription();
  const hasValidProfile = validateUserProfile(false);
  const displayName = userProfile.name ? userProfile.name : "Trainee";
  const ageText = userProfile.age ? `Age ${userProfile.age}` : "Age required";

  profileSavedBadge.textContent = hasValidProfile
    ? `${displayName} · ${userProfile.category} (${userProfile.age} yrs)`
    : "Enter Name & Age to Start";
  profileSavedBadge.className = hasValidProfile
    ? "text-xs font-semibold text-teal-700 bg-teal-50 px-3 py-1 rounded-full border border-teal-200"
    : "text-xs font-semibold text-rose-600 bg-rose-50 px-3 py-1 rounded-full border border-rose-200";

  profileRecHeadline.textContent = `Recommendation for ${displayName} (${userProfile.category}, ${ageText}): ${rx.sets} Sets × ${rx.reps} Reps · ${rx.restSeconds}s Rest`;
  profileRecDetail.textContent = `${rx.categoryNote} ${rx.ageGuidance}`;

  document.querySelectorAll(".card-rec-tag").forEach((tag) => {
    tag.textContent = `Recommended: ${rx.sets} Sets × ${rx.reps} Reps`;
  });
}

userNameInput.addEventListener("input", handleProfileChange);
userAgeInput.addEventListener("input", handleProfileChange);
userCategoryInput.addEventListener("change", handleProfileChange);

// =========================================================================
// 3. NAVIGATION & EXERCISE SELECTION
// =========================================================================
function switchView(target) {
  viewSelection.classList.add("hidden");
  viewWorkout.classList.add("hidden");
  viewSummary.classList.add("hidden");

  [navSelectBtn, navSummaryBtn].forEach((btn) => {
    btn.className = "px-3.5 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 cursor-pointer transition";
  });

  if (target === "selection") {
    viewSelection.classList.remove("hidden");
    navSelectBtn.className = "px-3.5 py-1.5 rounded-lg bg-white text-teal-700 shadow-xs cursor-pointer transition";
    headerSubtitle.textContent = "Enter your profile and choose an exercise";
  } else if (target === "workout") {
    viewWorkout.classList.remove("hidden");
    headerSubtitle.textContent = `Active Exercise: ${selectedExerciseKey} · ${userProfile.category} Level`;
    refreshWorkoutMetricsUI();
  } else if (target === "summary") {
    viewSummary.classList.remove("hidden");
    navSummaryBtn.className = "px-3.5 py-1.5 rounded-lg bg-white text-teal-700 shadow-xs cursor-pointer transition flex items-center gap-1.5";
    headerSubtitle.textContent = "Post-Workout Summary · Sets, Reps, Rests & Accuracy";
    renderSummaryView();
  }
}

function selectExercise(exerciseKey) {
  if (!validateUserProfile(true)) {
    switchView("selection");
    return;
  }

  selectedExerciseKey = exerciseKey;
  const cfg = exercisesConfig[exerciseKey];
  const rx = getPersonalizedPrescription();

  targetSets = rx.sets;
  targetRepsPerSet = rx.reps;
  targetSetsInput.value = targetSets;
  targetRepsInput.value = targetRepsPerSet;

  completedSetsForActive = sessionStats[exerciseKey].setsCompleted;
  currentSetReps = 0;
  continuousBadSeconds = 0;
  continuousGoodSeconds = 0;
  continuousIdleSeconds = 0;
  inActiveGoodRep = false;
  predictionHistory = [];
  lastSpokenKey = "";
  isUserPaused = false;
  isPostSetPaused = false;
  postSetModal.classList.add("hidden");
  cameraPausedBanner.classList.add("hidden");
  pauseDetectLabel.textContent = "Pause Detection";

  const displayName = userProfile.name ? userProfile.name : "Trainee";
  workoutExerciseTitle.textContent = exerciseKey;
  workoutUserBadge.textContent = `${displayName} · ${userProfile.category} · Age ${userProfile.age}`;
  workoutRecBanner.innerHTML = `Recommended for your level: <strong class="text-teal-700">${rx.sets} Sets × ${rx.reps} Reps</strong> (${rx.restSeconds}s rest between sets)`;

  if (cfg) {
    placeholderTitle.textContent = `Ready for ${cfg.title}`;
    placeholderCue.textContent = cfg.setup_cue;
    tipModelDescription.textContent = cfg.idle_description;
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

targetSetsInput.addEventListener("change", () => {
  targetSets = Math.max(1, Math.min(20, Number(targetSetsInput.value) || 1));
  targetSetsInput.value = targetSets;
  refreshWorkoutMetricsUI();
});

targetRepsInput.addEventListener("change", () => {
  targetRepsPerSet = Math.max(1, Math.min(100, Number(targetRepsInput.value) || 1));
  targetRepsInput.value = targetRepsPerSet;
  refreshWorkoutMetricsUI();
});

navSelectBtn.addEventListener("click", async () => {
  if (isRunning) await stopCameraOnly();
  switchView("selection");
});

homeLogoBtn.addEventListener("click", async () => {
  if (isRunning) await stopCameraOnly();
  switchView("selection");
});

backToExercisesBtn.addEventListener("click", async () => {
  if (isRunning) await stopCameraOnly();
  switchView("selection");
});

navSummaryBtn.addEventListener("click", async () => {
  if (!validateUserProfile(true)) {
    switchView("selection");
    return;
  }
  if (isRunning) await stopCameraOnly();
  switchView("summary");
});

quickSummaryLink.addEventListener("click", async () => {
  if (isRunning) await stopCameraOnly();
  switchView("summary");
});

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

// =========================================================================
// 4. PAUSE / RESUME POSTURE DETECTION TOGGLE
// =========================================================================
function setUserDetectionPaused(paused) {
  isUserPaused = paused;
  continuousBadSeconds = 0;
  continuousGoodSeconds = 0;
  continuousIdleSeconds = 0;
  inActiveGoodRep = false;
  predictionHistory = [];

  if (paused) {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    pauseDetectLabel.textContent = "Resume Detection";
    pauseDetectBtn.className = "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs sm:text-sm transition cursor-pointer shadow-xs";
    cameraPausedBanner.classList.remove("hidden");
    liveDot.className = "h-2.5 w-2.5 rounded-full bg-amber-400";

    resultCard.className = "bg-white border-2 border-amber-300 rounded-2xl p-5 transition-all duration-200 shadow-sm";
    resultBadge.className = "text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-300";
    resultBadge.textContent = "PAUSED";
    resultIconBox.className = "h-12 w-12 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0";
    resultHeadline.textContent = "Posture Detection Paused";
    resultSubtext.textContent = "Camera stays live so you can adjust setup. Click Resume Detection when ready.";

    hudStatusPill.className = "px-3.5 py-1.5 rounded-full text-xs font-extrabold uppercase tracking-wider bg-amber-400 text-slate-950 shadow-md";
    hudStatusPill.textContent = `${selectedExerciseKey.toUpperCase()} · PAUSED`;

    rawClassLabel.textContent = "Paused by user";
    safeStopTimerText.textContent = "0.0s / 3.0s";
    safeStopBar.style.width = "0%";
  } else {
    pauseDetectLabel.textContent = "Pause Detection";
    pauseDetectBtn.className = "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 disabled:opacity-40 disabled:cursor-not-allowed text-amber-800 font-bold text-xs sm:text-sm border border-amber-300 transition cursor-pointer";
    cameraPausedBanner.classList.add("hidden");
    liveDot.className = "h-2.5 w-2.5 rounded-full bg-teal-500 animate-pulse";
    lastSpokenKey = "";
    speakText("resume_detect", "Detection resumed.", true);
  }
}

pauseDetectBtn.addEventListener("click", () => {
  if (!isRunning) return;
  setUserDetectionPaused(!isUserPaused);
});

// =========================================================================
// 5. AUDIO ALERT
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

// =========================================================================
// 6. STANDARD CAMERA & EXERCISE-LOCKED POSE ENGINE
// =========================================================================
async function initPoseGuard() {
  try {
    speakText("session_start", `Starting ${selectedExerciseKey}. Target ${targetRepsPerSet} reps.`, true);

    startBtn.disabled = true;
    cameraPlaceholder.classList.add("hidden");
    modelLoading.classList.remove("hidden");
    saveToast.classList.add("hidden");

    if (!model) {
      model = await tmPose.load(modelURL + "model.json", modelURL + "metadata.json");
    }

    const size = 480;
    webcam = new tmPose.Webcam(size, size, false);
    await webcam.setup({ facingMode: "user" });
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
    isUserPaused = false;
    isSafeStopPaused = false;
    isPostSetPaused = false;
    isRunning = true;
    lastFrameTimestamp = performance.now();

    liveDot.className = "h-2.5 w-2.5 rounded-full bg-teal-500 animate-pulse";
    pauseDetectBtn.disabled = false;
    pauseDetectLabel.textContent = "Pause Detection";
    stopBtn.disabled = false;

    animationFrameId = window.requestAnimationFrame(loop);
  } catch (err) {
    console.error("PoseGuard startup error:", err);
    modelLoading.classList.add("hidden");
    cameraPlaceholder.classList.remove("hidden");
    startBtn.disabled = false;
    alert("Could not start camera or load AI model. Please allow camera access and check your internet connection.");
  }
}

async function loop(timestamp) {
  if (!isRunning) return;

  const deltaSeconds = Math.min((timestamp - lastFrameTimestamp) / 1000, 0.25);
  lastFrameTimestamp = timestamp;

  webcam.update();

  if (isUserPaused) {
    ctx.drawImage(webcam.canvas, 0, 0);
  } else {
    await predictPose(deltaSeconds);
  }

  animationFrameId = window.requestAnimationFrame(loop);
}

function getFilteredSmoothedState(rawPredictions) {
  const cfg = exercisesConfig[selectedExerciseKey];
  if (!cfg) return { state: "idle", confidence: 0, probs: { good: 0, bad: 0, idle: 0 } };

  const allowedNames = [cfg.good_class, cfg.bad_class, cfg.idle_class];
  const filtered = rawPredictions.filter((p) => allowedNames.includes(p.className));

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

  if (isPostSetPaused) {
    stats.restSeconds += deltaSeconds;
    refreshWorkoutMetricsUI();
    return;
  }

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

    tipModelStateTag.className = "px-2.5 py-0.5 rounded-md bg-teal-50 text-teal-700 text-[11px] font-bold border border-teal-200";
    tipModelStateTag.textContent = `Model: ${cfg.good_class}`;
    tipModelDescription.textContent = cfg.good_description;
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

    tipModelStateTag.className = "px-2.5 py-0.5 rounded-md bg-rose-50 text-rose-600 text-[11px] font-bold border border-rose-200";
    tipModelStateTag.textContent = `Model: ${cfg.bad_class}`;
    tipModelDescription.textContent = cfg.bad_description;
    tipMain.textContent = cfg.bad_tip;
    tipCue.textContent = cfg.bad_cue;

    speakText(`${selectedExerciseKey}_bad`, `Fix this. ${cfg.bad_cue}`);
  } else {
    if (inActiveGoodRep) {
      stats.reps += 1;
      currentSetReps += 1;
      inActiveGoodRep = false;

      if (currentSetReps >= targetRepsPerSet) {
        refreshWorkoutMetricsUI();
        completeCurrentSet();
        return;
      } else {
        speakText(`${selectedExerciseKey}_rep_${stats.reps}`, `Rep ${currentSetReps} of ${targetRepsPerSet}.`, true);
      }
    }

    continuousGoodSeconds = 0;
    continuousIdleSeconds += deltaSeconds;
    continuousBadSeconds = Math.max(0, continuousBadSeconds - deltaSeconds);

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

    tipModelStateTag.className = "px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-bold border border-slate-200";
    tipModelStateTag.textContent = "Model: idle";
    tipModelDescription.textContent = cfg.idle_description;
    tipMain.textContent = cfg.setup_cue;
    tipCue.textContent = cfg.good_cue;
  }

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
  const currentSetNum = Math.min(completedSetsForActive + 1, targetSets);

  metricSets.textContent = `${completedSetsForActive}/${targetSets}`;
  metricReps.textContent = `${currentSetReps}/${targetRepsPerSet}`;
  metricRest.textContent = `${Math.round(stats.restSeconds)}s`;
  metricAccuracy.textContent = `${accuracy}%`;
  metricSafeStops.textContent = `${stats.safeStops}`;

  activeSetProgressPill.textContent = `Set ${currentSetNum} of ${targetSets} · Rep ${currentSetReps} of ${targetRepsPerSet}`;
  hudRepsPill.textContent = `Set ${currentSetNum}/${targetSets} · Rep ${currentSetReps}/${targetRepsPerSet}`;

  const totalAllReps = Object.values(sessionStats).reduce((sum, s) => sum + s.reps, 0);
  navRepsBadge.textContent = `${totalAllReps}`;
}

// =========================================================================
// 7. POST-SET HYDRATION & NEXT-EXERCISE RECOMMENDATION MODAL
// =========================================================================
function completeCurrentSet() {
  isPostSetPaused = true;
  completedSetsForActive += 1;
  sessionStats[selectedExerciseKey].setsCompleted = completedSetsForActive;
  currentSetReps = 0;
  continuousBadSeconds = 0;
  continuousGoodSeconds = 0;
  inActiveGoodRep = false;
  refreshWorkoutMetricsUI();

  const cfg = exercisesConfig[selectedExerciseKey];
  const rx = getPersonalizedPrescription();
  const displayName = userProfile.name ? userProfile.name : "Great job";
  const allTargetSetsDone = completedSetsForActive >= targetSets;

  postSetProgressBadge.textContent = `Set ${completedSetsForActive} of ${targetSets} Completed`;
  postSetHeadline.textContent = allTargetSetsDone
    ? `${displayName}, ${selectedExerciseKey} Target Complete!`
    : `${displayName}, Set ${completedSetsForActive} Complete! Time to Hydrate`;
  postSetSubtext.textContent = `Tailored recovery for ${userProfile.category} level (Age ${userProfile.age}).`;
  postSetHydrationText.textContent = rx.hydrationNote;

  const nextList = cfg ? cfg.next_exercises : ["Squats", "Lunges", "Chair Dips"].filter((x) => x !== selectedExerciseKey);
  postSetNextExReason.textContent =
    userProfile.age >= 46
      ? `For Age ${userProfile.age} (${userProfile.category}), transition smoothly after resting ${rx.restSeconds}s to one of these balanced movements:`
      : `For ${userProfile.category} (Age ${userProfile.age}), pair ${selectedExerciseKey} with one of these complementary exercises (${rx.sets} Sets × ${rx.reps} Reps):`;

  postSetNextExButtons.innerHTML = nextList
    .map(
      (exName) => `
      <button type="button" data-switch-next-ex="${exName}" class="py-2.5 px-3 rounded-xl bg-white hover:bg-teal-100 text-teal-800 border border-teal-300 font-bold text-xs transition cursor-pointer flex items-center justify-between">
        <span>Switch to ${exName}</span>
        <span>→</span>
      </button>
    `
    )
    .join("");

  document.querySelectorAll("[data-switch-next-ex]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextEx = btn.getAttribute("data-switch-next-ex");
      selectExercise(nextEx);
    });
  });

  postSetNextSetBtn.textContent = allTargetSetsDone
    ? `Do Bonus Set (${selectedExerciseKey})`
    : `Start Set ${completedSetsForActive + 1} of ${targetSets}`;

  postSetModal.classList.remove("hidden");
  speakText(
    "postset_hydrate",
    `Set complete. Take a rest, drink some water, and choose your next set or recommended exercise.`,
    true
  );
}

postSetNextSetBtn.addEventListener("click", () => {
  isPostSetPaused = false;
  continuousIdleSeconds = 0;
  lastSpokenKey = "";
  postSetModal.classList.add("hidden");
  speakText("next_set_start", `Starting next set of ${selectedExerciseKey}.`, true);
});

postSetSummaryBtn.addEventListener("click", async () => {
  isPostSetPaused = false;
  postSetModal.classList.add("hidden");
  if (isRunning) await stopCameraOnly();
  switchView("summary");
});

// =========================================================================
// 8. SAFE-STOP TRIGGER & CANVAS DRAWING
// =========================================================================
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
  isUserPaused = false;
  isSafeStopPaused = false;
  isPostSetPaused = false;
  safeStopModal.classList.add("hidden");
  postSetModal.classList.add("hidden");
  cameraPausedBanner.classList.add("hidden");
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
  pauseDetectBtn.disabled = true;
  pauseDetectLabel.textContent = "Pause Detection";
  pauseDetectBtn.className = "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 disabled:opacity-40 disabled:cursor-not-allowed text-amber-800 font-bold text-xs sm:text-sm border border-amber-300 transition cursor-pointer";
  stopBtn.disabled = true;
}

// =========================================================================
// 9. SUMMARY TAB RENDERING & LOCAL DEVICE STORAGE LOGGING
// =========================================================================
function renderSummaryView() {
  const displayName = userProfile.name ? `${userProfile.name}'s` : "Workout";
  summaryHeading.textContent = `${displayName} Posture Summary`;
  summarySubheading.textContent = `Category: ${userProfile.category} · Age: ${userProfile.age} · Sets, Reps, Rest Duration & Form Accuracy`;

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
            <span class="text-slate-500">Sets Completed</span>
            <strong class="font-mono text-slate-900">${stats.setsCompleted}</strong>
          </div>
          <div class="flex justify-between py-1.5 border-b border-slate-100">
            <span class="text-slate-500">Total Reps</span>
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

saveSummaryBtn.addEventListener("click", () => {
  const totalReps = Object.values(sessionStats).reduce((s, x) => s + x.reps, 0);
  const totalRest = Object.values(sessionStats).reduce((s, x) => s + x.restSeconds, 0);
  const totalGood = Object.values(sessionStats).reduce((s, x) => s + x.goodSeconds, 0);
  const totalBad = Object.values(sessionStats).reduce((s, x) => s + x.badSeconds, 0);
  const totalSafeStops = Object.values(sessionStats).reduce((s, x) => s + x.safeStops, 0);
  const overallAcc = totalGood + totalBad > 0 ? (totalGood / (totalGood + totalBad)) * 100 : 100;

  try {
    const existing = JSON.parse(localStorage.getItem("poseguard_session_logs") || "[]");
    existing.push({
      timestamp: new Date().toISOString(),
      user: userProfile,
      breakdown: sessionStats,
      total_reps: totalReps,
      total_rest_seconds: Math.round(totalRest * 10) / 10,
      overall_accuracy: Math.round(overallAcc * 10) / 10,
      total_safe_stops: totalSafeStops
    });
    localStorage.setItem("poseguard_session_logs", JSON.stringify(existing));
    saveToast.classList.remove("hidden");
  } catch (err) {
    console.error("Error saving workout summary:", err);
  }
});

resetSummaryBtn.addEventListener("click", () => {
  sessionStats = {
    "Squats": { setsCompleted: 0, reps: 0, goodSeconds: 0, badSeconds: 0, restSeconds: 0, safeStops: 0 },
    "Lunges": { setsCompleted: 0, reps: 0, goodSeconds: 0, badSeconds: 0, restSeconds: 0, safeStops: 0 },
    "Chair Dips": { setsCompleted: 0, reps: 0, goodSeconds: 0, badSeconds: 0, restSeconds: 0, safeStops: 0 }
  };
  completedSetsForActive = 0;
  currentSetReps = 0;
  saveToast.classList.add("hidden");
  refreshWorkoutMetricsUI();
  renderSummaryView();
});

// Event Listeners
startBtn.addEventListener("click", initPoseGuard);
stopBtn.addEventListener("click", completeCurrentSet);
resumeBtn.addEventListener("click", resumeFromSafeStop);

// Initialize Profile on Load
loadSavedProfile();