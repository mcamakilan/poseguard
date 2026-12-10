# PoseGuard · AI-Based Exercise Posture Detector
**Course:** ELECT IT-E1 – Applied Machine Learning  
**Section & Group:** BSIT 3-1 · Group 2  
**Members:** Alviso, Timothy Dain; Hernandez, Arvene James; Makilan, Miel Christopher; Martin, Andrea Kristah; Nuque, Earl Cedric  
**SDG Alignment:** SDG 3 (Good Health and Well-Being) · Target 3.4  

## Overview
PoseGuard is a real-time AI exercise form coach built with **Python (Flask)** and **HTML/Tailwind CSS/JavaScript**, powered by a custom **Google Teachable Machine Pose Model** (`https://teachablemachine.withgoogle.com/models/J9wZZlNCV/`). It evaluates posture across **Squats**, **Lunges**, **Chair Dips**, and **Idle** states (7 total classes), provides live corrective cues and voice feedback, and triggers a **Safe-Stop / Rep-Pause** alert if improper alignment persists for 3.0 seconds.

## Project Structure
```text
poseguard/
├── app.py                  # Flask backend server, exercise guidance rules, & session logging
├── requirements.txt        # Python dependencies (Flask)
├── README.md               # Setup and usage guide
├── static/
│   ├── css/
│   │   └── style.css       # Custom 60/30/10 white-turquoise-coral styling & animations
│   └── js/
│       └── app.js          # Teachable Machine Pose loader, 5-frame smoother, & Safe-Stop logic
└── templates/
    └── index.html          # Single-screen dashboard (Camera, Result, Tip, & Safe-Stop Modal)