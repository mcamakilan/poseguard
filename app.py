import json
import os
from datetime import datetime
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

SESSION_LOG_FILE = os.path.join(os.path.dirname(__file__), "session_log.json")

# Exact class mapping aligned with Teachable Machine Pose Model (J9wZZlNCV)
EXERCISE_GUIDANCE = {
    "idle": {
        "exercise": "Idle",
        "status": "neutral",
        "badge": "STANDBY",
        "headline": "Ready when you are",
        "tip": "Step back so your full body is visible in the frame, then begin Squats, Lunges, or Chair Dips.",
        "cue": "Maintain neutral posture before starting your first rep."
    },
    "Lunge good posture": {
        "exercise": "Lunges",
        "status": "good",
        "badge": "GOOD FORM",
        "headline": "Aligned Lunge Posture",
        "tip": "Great alignment! Keep your torso upright, front knee stacked over your ankle, and core braced.",
        "cue": "Control your descent and push evenly through your front heel."
    },
    "Lunge bad posture": {
        "exercise": "Lunges",
        "status": "bad",
        "badge": "FIX THIS",
        "headline": "Lunge Alignment Fault Detected",
        "tip": "Stop leaning your torso forward or letting your front knee collapse inward past your toes.",
        "cue": "Lift your chest, widen your stance slightly, and drop straight down."
    },
    "Squat good posture": {
        "exercise": "Squats",
        "status": "good",
        "badge": "GOOD FORM",
        "headline": "Aligned Squat Posture",
        "tip": "Solid form! Your chest is proud, spine is neutral, and knees are tracking cleanly over your toes.",
        "cue": "Drive upward through mid-foot and heels while keeping your back flat."
    },
    "Squat bad posture": {
        "exercise": "Squats",
        "status": "bad",
        "badge": "FIX THIS",
        "headline": "Squat Alignment Fault Detected",
        "tip": "Avoid rounding your lower back or caving your knees inward as you descend.",
        "cue": "Brace your core, push your hips back first, and keep heels planted."
    },
    "Chair Dips good posture": {
        "exercise": "Chair Dips",
        "status": "good",
        "badge": "GOOD FORM",
        "headline": "Aligned Chair Dip Posture",
        "tip": "Strong shoulder position! Keep elbows tucked close behind you and shoulders pressed down away from ears.",
        "cue": "Lower until elbows reach ~90 degrees, then press smoothly back up."
    },
    "Chair Dips bad posture": {
        "exercise": "Chair Dips",
        "status": "bad",
        "badge": "FIX THIS",
        "headline": "Chair Dip Alignment Fault Detected",
        "tip": "Do not shrug your shoulders upward or flare your elbows wide, which strains the shoulder joint.",
        "cue": "Keep hips close to the chair edge and roll your shoulders back and down."
    }
}


def load_sessions():
    if not os.path.exists(SESSION_LOG_FILE):
        return []
    try:
        with open(SESSION_LOG_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except (json.JSONDecodeError, OSError):
        return []


def save_session(entry):
    sessions = load_sessions()
    sessions.insert(0, entry)
    # Keep only the 20 most recent sessions
    sessions = sessions[:20]
    with open(SESSION_LOG_FILE, "w", encoding="utf-8") as f:
        json.dump(sessions, f, indent=2)


@app.route("/")
def index():
    return render_template("index.html", guidance=EXERCISE_GUIDANCE)


@app.route("/api/guidance", methods=["GET"])
def get_guidance():
    return jsonify({
        "model_url": "https://teachablemachine.withgoogle.com/models/J9wZZlNCV/",
        "guidance": EXERCISE_GUIDANCE
    })


@app.route("/api/log-session", methods=["POST"])
def log_session():
    data = request.get_json(silent=True) or {}
    entry = {
        "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "good_seconds": round(float(data.get("good_seconds", 0)), 1),
        "bad_seconds": round(float(data.get("bad_seconds", 0)), 1),
        "safe_stops": int(data.get("safe_stops", 0)),
        "primary_exercise": str(data.get("primary_exercise", "Mixed"))
    }
    save_session(entry)
    return jsonify({"status": "saved", "entry": entry})


@app.route("/api/sessions", methods=["GET"])
def get_sessions():
    return jsonify({"sessions": load_sessions()})


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)