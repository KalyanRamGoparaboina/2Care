# MedSpeak AI: Multilingual Clinical Voice Receptionist

MedSpeak AI is an agentic, real-time voice receptionist designed for digital healthcare platforms to book, reschedule, cancel, and manage clinical appointments entirely without human intervention. 

The system operates across three languages (**English, Hindi, Tamil**), maintains contextual memory within and across sessions, and features an **Outbound Campaign Dialer Simulator** to review outbound wellness and reminder calls live in the browser.

---

## 💻 Technical Architecture Highlights

- **FastAPI WebSocket Core**: Single TCP WebSocket pipeline handling 16kHz raw mono PCM streams.
- **Client-Side VAD (Voice Activity Detection)**: Energy thresholding processed on the client browser thread to save bandwidth and reduce VAD latency.
- **Sentence Chunking & Parallel TTS**: The LLM streams tokens on-the-fly; as soon as a complete sentence resolves, it is dispatched to TTS. The client starts speaking Sentence 1 *while the LLM is still generating Sentence 2*.
- **Gapless Audio Queue Player**: A customized sequential AudioContext queue player ensuring fluid assistant speech with zero pauses.
- **Barge-in / Interruption Handling**: Instantly halts queue playback, cuts audio outputs, and sends an `interrupt` flag to stop backend LLM/TTS generation the millisecond user speech energy exceeds threshold.
- **Dual Memory Layer**: Redis-backed short-term session state with an automatic in-memory dict fallback + long-term SQLite cross-session logs.

---

## 🛠️ Folder Structure

```
voice-clinical-agent/
├── backend/
│   ├── agent/             # Conversational Orchestration & prompts
│   ├── database/          # SQLite seed data, slots calculation, conflicts
│   ├── memory/            # Short-term Redis cache & long-term SQL logs
│   ├── services/          # STT, TTS, and LLM integrations
│   ├── main.py            # FastAPI WebSocket & HTTP entry point
│   ├── clinic.db          # SQLite Database file
│   ├── requirements.txt   # Backend dependencies
│   └── .env               # Local configuration keys
├── frontend/
│   ├── src/
│   │   ├── components/    # Cellphone dialer, latency waterfall, DB viewer
│   │   ├── hooks/         # Downsamplers, VAD sensors, gapless queues
│   │   ├── App.tsx        # Dashboard assembler
│   │   ├── main.tsx       # React entry
│   │   └── index.css      # Custom premium styles & glows
│   ├── vite.config.ts     # Proxy routing configs
│   └── package.json       # Node dependencies
├── architecture.md        # Technical specs & Mermaid flows
└── README.md              # Setup & documentation (This file)
```

---

## 🚀 Local Setup & Quickstart Guide

### Prerequisite Checklist
- **Python 3.11** installed.
- **Node.js v20+** installed.
- Modern browser with microphone access (Chrome, Edge, Firefox).

---

### Step 1: Run the Backend Server
Open your terminal in `backend/` and complete the following steps:

1. **Install Python Packages**:
   ```bash
   pip install -r requirements.txt
   ```
2. **Set Environment Keys (Optional)**:
   Create a `.env` file from the template:
   ```bash
   cp .env.example .env
   ```
   *Note: If no API keys are provided in `.env`, the system automatically deploys our **Clinical NLP Mock Engine** combined with a high-speed free local synthesizer (`edge-tts`). You can test the entire pipeline, book clinical slots, and change languages without registering for Groq or Deepgram!*
   
3. **Launch the FastAPI Server**:
   ```bash
   python main.py
   ```
   The backend will boot on `http://127.0.0.1:8000`. It automatically seeds the SQLite clinical database `clinic.db` on startup!

---

### Step 2: Run the React Frontend Dashboard
Open a second terminal inside `frontend/` and run:

1. **Install Node Packages**:
   ```bash
   npm install
   ```
2. **Start the Development Server**:
   ```bash
   npm run dev
   ```
3. Open your browser to `http://127.0.0.1:3000` to access the interactive dashboard.

---

## 🎯 Evaluator Walkthrough & Scenarios

### Scenario A: Booking an Appointment (Inbound Call)
1. In the **Simulated Patient** selector, select **Rajesh Kumar** (Preferred language: Hindi, Medical history: Hypertension).
2. Click **Start Clinical Inbound Call**. The simulated phone screen will light up, and the AI agent will greet you.
3. Speak into your microphone (e.g. *"I want to book an appointment with Dr. Rohan tomorrow morning."*) or type this in the **Simulate user speech** console input.
4. The **Agent Reasoner Logs** console will print traces as it searches slots.
5. The agent will respond in Hindi: *"ठीक है, हमारे पास कल सुबह 10:00 बजे का स्लॉट खाली है..."*
6. Say or type *"हाँ, बुक कर दीजिये"* (Yes, confirm booking).
7. The **Clinic DB Board**'s Bookings list will flash in real-time and display your newly booked appointment!

---

### Scenario B: Campaign Response (Outbound Call)
1. On the **Outbound Campaign Center** panel (bottom right), select **Subramanian Iyer** (Preferred language: Tamil).
2. Select **Appointment Reminder** and click **Queue Outbound Call Task**.
3. Locate the new campaign in the list below and click **Trigger Call**.
4. A virtual phone overlay rings on the screen representing the patient's device!
5. Click the green **ACCEPT** button.
6. The AI Agent connects and plays the customized reminder script: *"வணக்கம் சப்ராமணியன்... Dr. Rohan Sharma, Cardiology appointment reminder..."* in fluent Tamil!
7. Respond to confirm, reschedule, or log notes.

---

## ⚖️ Tradeoffs & Known Limitations

- **Browser Audio Resampling**: ScriptProcessorNode is simple and portable across all operating systems. In highly intensive web tasks, it runs on the main browser thread. For multi-thousand user environments, it can be transitioned to an **AudioWorklet** to run on a separate background audio thread.
- **SQLite Database**: We used SQLite for a clean zero-configuration evaluation. In a horizontally scaled production environment, SQLite should be replaced by a clustered **PostgreSQL** or **CockroachDB**.
- **edge-tts Falling Chunks**: edge-tts is incredibly high-quality and free, but it synthesizes whole sentences before streaming chunks. For true multi-second speech segments, **Deepgram Aura** or **Cartesia** delivers continuous streaming.
