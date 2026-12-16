import json
import os
from datetime import datetime
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

SESSION_LOG_FILE = os.path.join(os.path.dirname(__file__), "session_log.json")

# Synced with your updated Teachable Machine Pose Model
MODEL_URL = "https://teachablemachine.withgoogle.com/models/RNJa1JTZm/"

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
        "good_description": "Model detects Squat Good Posture: hips are hinging cleanly, knees track over toes, and spine remains neutral.",
        "good_tip": "Solid form! Keep your chest proud, spine neutral, and knees tracking cleanly over your toes.",
        "good_cue": "Drive upward through your mid-foot and heels.",
        "bad_headline": "Squat Alignment Fault",
        "bad_description": "Model detects Squat Bad Posture: forward torso collapse, rounded lower back, or inward knee valgus detected.",
        "bad_tip": "Avoid rounding your lower back or letting your knees cave inward as you descend.",
        "bad_cue": "Chest up, brace your core, and push your knees outward.",
        "idle_description": "Model detects Idle / Top Stance: standing upright between repetitions. Prepare your breath and core brace.",
        "next_exercises": ["Chair Dips", "Lunges"]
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
        "good_description": "Model detects Lunge Good Posture: torso is vertical, hips are level, and front knee stays stacked above the ankle.",
        "good_tip": "Great alignment! Your torso is upright and your front knee is stacked directly above your ankle.",
        "good_cue": "Drop your back knee smoothly and push off your front heel.",
        "bad_headline": "Lunge Alignment Fault",
        "bad_description": "Model detects Lunge Bad Posture: excessive forward trunk lean or front knee drifting past toes.",
        "bad_tip": "Stop leaning your torso forward or letting your front knee collapse past your toes.",
        "bad_cue": "Lift your torso upright and widen your stance slightly.",
        "idle_description": "Model detects Idle / Neutral Stance: standing tall between repetitions. Reset balance before stepping forward.",
        "next_exercises": ["Chair Dips", "Squats"]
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
        "good_description": "Model detects Chair Dips Good Posture: shoulders are depressed away from ears and elbows track straight back.",
        "good_tip": "Strong shoulder position! Keep elbows tucked straight back and shoulders away from your ears.",
        "good_cue": "Lower to a 90-degree elbow bend, then press smoothly up.",
        "bad_headline": "Chair Dip Alignment Fault",
        "bad_description": "Model detects Chair Dips Bad Posture: shoulder elevation (shrugging), flared elbows, or hips drifting too far forward.",
        "bad_tip": "Do not shrug your shoulders upward or flare your elbows wide, which strains the shoulder joint.",
        "bad_cue": "Roll shoulders back and down, and keep hips close to the chair.",
        "idle_description": "Model detects Idle / Top Lockout: arms extended cleanly at the top of the chair support.",
        "next_exercises": ["Squats", "Lunges"]
    }
}

# Category + Age Recommendation Matrix
RECOMMENDATION_RULES = {
    "Beginner": {
        "sets": 2,
        "reps": 8,
        "rest_seconds": 60,
        "hydration_note": "Drink 150–200 ml of water during your 60-second rest and focus on slow, controlled form over speed.",
        "category_note": "Beginner focus: build neuromuscular control and joint stability with moderate volume and full rest."
    },
    "Intermediate": {
        "sets": 3,
        "reps": 12,
        "rest_seconds": 45,
        "hydration_note": "Take a few sips of water (150–250 ml) during your 45-second rest to sustain muscular endurance.",
        "category_note": "Intermediate focus: balanced hypertrophy and endurance volume with steady tempo."
    },
    "Advanced": {
        "sets": 4,
        "reps": 15,
        "rest_seconds": 30,
        "hydration_note": "Hydrate with 200–300 ml of water between sets and maintain strict posture under fatigue.",
        "category_note": "Advanced focus: higher volume and shorter rest intervals while guarding against late-set form breakdown."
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
        "exercises": EXERCISES_CONFIG,
        "recommendations": RECOMMENDATION_RULES
    })


@app.route("/api/log-session", methods=["POST"])
def log_session():
    data = request.get_json(silent=True) or {}
    entry = {
        "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "user": data.get("user", {}),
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
    app.run(host="0.0.0.0", port=5000, debug=True)