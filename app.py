import json
import os
from datetime import datetime
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

SESSION_LOG_FILE = os.path.join(os.path.dirname(__file__), "session_log.json")

# Swap this URL anytime after retraining your Teachable Machine Pose model
MODEL_URL = "https://teachablemachine.withgoogle.com/models/J9wZZlNCV/"

EXERCISES_CONFIG = {
    "Squats": {
        "id": "Squats",
        "title": "Squats",
        "target_muscles": "Quadriceps · Glutes · Core",
        "good_class": "Squat good posture",
        "bad_class": "Squat bad posture",
        "idle_class": "idle",
        "setup_cue": "Stand with feet shoulder-width apart, toes slightly out, and chest upright.",
        "good_headline": "Aligned Squat Posture",
        "good_tip": "Solid form! Keep your chest proud, spine neutral, and knees tracking cleanly over your toes.",
        "good_cue": "Drive upward through your mid-foot and heels.",
        "bad_headline": "Squat Alignment Fault",
        "bad_tip": "Avoid rounding your lower back or letting your knees cave inward as you descend.",
        "bad_cue": "Chest up, brace your core, and push your knees outward."
    },
    "Lunges": {
        "id": "Lunges",
        "title": "Lunges",
        "target_muscles": "Quadriceps · Hamstrings · Balance",
        "good_class": "Lunge good posture",
        "bad_class": "Lunge bad posture",
        "idle_class": "idle",
        "setup_cue": "Step one foot forward with torso tall and hips squared.",
        "good_headline": "Aligned Lunge Posture",
        "good_tip": "Great alignment! Your torso is upright and your front knee is stacked directly above your ankle.",
        "good_cue": "Drop your back knee smoothly and push off your front heel.",
        "bad_headline": "Lunge Alignment Fault",
        "bad_tip": "Stop leaning your torso forward or letting your front knee collapse past your toes.",
        "bad_cue": "Lift your torso upright and widen your stance slightly."
    },
    "Chair Dips": {
        "id": "Chair Dips",
        "title": "Chair Dips",
        "target_muscles": "Triceps · Anterior Deltoids · Core",
        "good_class": "Chair Dips good posture",
        "bad_class": "Chair Dips bad posture",
        "idle_class": "idle",
        "setup_cue": "Grip the chair edge firmly with hips close to the seat and shoulders pressed down.",
        "good_headline": "Aligned Chair Dip Posture",
        "good_tip": "Strong shoulder position! Keep elbows tucked straight back and shoulders away from your ears.",
        "good_cue": "Lower to a 90-degree elbow bend, then press smoothly up.",
        "bad_headline": "Chair Dip Alignment Fault",
        "bad_tip": "Do not shrug your shoulders upward or flare your elbows wide, which strains the shoulder joint.",
        "bad_cue": "Roll shoulders back and down, and keep hips close to the chair."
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
    sessions = sessions[:30]
    with open(SESSION_LOG_FILE, "w", encoding="utf-8") as f:
        json.dump(sessions, f, indent=2)


@app.route("/")
def index():
    return render_template("index.html", exercises=EXERCISES_CONFIG)


@app.route("/api/config", methods=["GET"])
def get_config():
    return jsonify({
        "model_url": MODEL_URL,
        "exercises": EXERCISES_CONFIG
    })


@app.route("/api/log-session", methods=["POST"])
def log_session():
    data = request.get_json(silent=True) or {}
    entry = {
        "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "breakdown": data.get("breakdown", {}),
        "total_reps": int(data.get("total_reps", 0)),
        "total_rest_seconds": round(float(data.get("total_rest_seconds", 0)), 1),
        "overall_accuracy": round(float(data.get("overall_accuracy", 0)), 1),
        "total_safe_stops": int(data.get("total_safe_stops", 0))
    }
    save_session(entry)
    return jsonify({"status": "saved", "entry": entry})


@app.route("/api/sessions", methods=["GET"])
def get_sessions():
    return jsonify({"sessions": load_sessions()})


if __name__ == "__main__":
    # 0.0.0.0 allows mobile devices on the same Wi-Fi to access the app
    app.run(host="0.0.0.0", port=5000, debug=True)