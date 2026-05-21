import os
import sys

# Configure stdout and stderr to handle UTF-8 and ignore/replace encoding errors on Windows
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='backslashreplace')
if hasattr(sys.stderr, 'reconfigure'):
    sys.stderr.reconfigure(encoding='utf-8', errors='backslashreplace')

import json
import time
import asyncio
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# Ensure root folder is in Python path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from database.db import initialize_database
from database import crud
from services.stt import transcribe_audio
from services.tts import text_to_speech_stream
from agent.orchestrator import orchestrator
from memory.session import session_memory

# Create App
app = FastAPI(
    title="Clinical Voice AI Agent Server",
    description="Real-time clinical scheduler and multilingual booking voice assistant backend."
)

# Enable CORS for React local developer environment
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize clinic database
@app.on_event("startup")
def startup_db():
    print("[Startup] Initializing SQLite Clinical Database...")
    initialize_database()

# --- HTTP MODELS ---
class CampaignCreate(BaseModel):
    name: str
    type: str
    patient_id: int

# --- HTTP ENDPOINTS ---

@app.get("/api/status")
def get_status():
    return {"status": "online", "timestamp": time.time(), "database": "SQLite (clinic.db)"}

@app.get("/api/doctors")
def api_get_doctors():
    return crud.get_all_doctors()

@app.get("/api/appointments")
def api_get_appointments():
    return crud.get_all_appointments()

@app.get("/api/patients")
def api_get_patients():
    return crud.get_all_patients()

@app.post("/api/reset")
def api_reset_db():
    """Resets the clinic database back to default seed data for clean evaluations."""
    try:
        if os.path.exists(crud.get_db_connection().cursor().connection.filename):
            crud.get_db_connection().close()
            # Force re-initialization
            initialize_database()
            print("[Database] Database reset complete.")
            return {"success": True, "message": "Database reset to seeded records successfully."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Reset failed: {e}")

# --- OUTBOUND CAMPAIGNS ---

@app.get("/api/campaigns")
def api_get_campaigns():
    conn = crud.get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM campaigns ORDER BY id DESC;")
    rows = cursor.fetchall()
    conn.close()
    return [dict(r) for r in rows]

@app.post("/api/campaigns")
def api_create_campaign(campaign: CampaignCreate):
    conn = crud.get_db_connection()
    cursor = conn.cursor()
    
    patient = crud.get_patient_by_id(campaign.patient_id)
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found.")
        
    camp_name = f"{patient['name']} - {campaign.name}"
    scheduled_time = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(time.time() + 60)) # Scheduled 1m in future
    
    cursor.execute("""
        INSERT INTO campaigns (name, type, scheduled_time, status)
        VALUES (?, ?, ?, 'Pending');
    """, (camp_name, campaign.type, scheduled_time))
    
    conn.commit()
    campaign_id = cursor.lastrowid
    conn.close()
    
    return {"success": True, "campaign_id": campaign_id, "name": camp_name}

# --- REAL-TIME BIDIRECTIONAL WEBSOCKET VOICE SERVER ---

@app.websocket("/ws/voice")
async def websocket_voice_endpoint(websocket: WebSocket):
    """
    Manages live 16kHz PCM audio incoming streaming, VAD markers, 
    speech-to-text, sentence streaming, real-time TTS synthesis, 
    and instantaneous barge-in cancellations.
    """
    await websocket.accept()
    print("[WS Connection] Voice Agent Session Connected!")
    
    # Active connection state variables
    session_id = f"voice_session_{int(time.time() * 1000)}"
    phone_number = "+919876543210" # Default simulated caller (Rajesh Kumar)
    language = "en" # Default initial language
    
    # Audio buffer for accumulating chunks during speaking
    pcm_audio_buffer = bytearray()
    
    # Track current active speaker task to cancel immediately if barge-in occurs
    speak_task = None
    interrupt_flag = False

    async def speak_sentences_task(sentence_generator):
        """Asynchronously consumes sentence tokens, runs TTS stream, and pipes audio."""
        nonlocal interrupt_flag
        try:
            async for update in sentence_generator:
                if interrupt_flag:
                    print("[Voice Server] Speak Task interrupted. Stopping speech generator.")
                    break
                
                # Check for reasoning trace (send to client)
                if update["type"] in ["thought", "sentence"]:
                    await websocket.send_json(update)
                
                # If we have a sentence ready, stream the TTS audio chunks immediately!
                if update["type"] == "sentence":
                    sentence_text = update["content"]
                    sentence_idx = update["index"]
                    
                    tts_start = time.time()
                    chunk_count = 0
                    
                    # Notify client TTS has started for this sentence
                    await websocket.send_json({
                        "type": "tts_started",
                        "index": sentence_idx,
                        "text": sentence_text
                    })
                    
                    # Fetch TTS stream and pipe bytes
                    async for audio_chunk in text_to_speech_stream(sentence_text, language):
                        if interrupt_flag:
                            break
                        
                        chunk_count += 1
                        
                        # Send audio chunk as binary payload
                        await websocket.send_bytes(audio_chunk)
                        
                        # For the first chunk, report TTS latency component!
                        if chunk_count == 1:
                            tts_latency = (time.time() - tts_start) * 1000
                            await websocket.send_json({
                                "type": "latency_log",
                                "component": "tts_first_chunk",
                                "value_ms": tts_latency
                            })
                            
                    # Notify sentence audio stream completed
                    await websocket.send_json({
                        "type": "tts_completed",
                        "index": sentence_idx
                    })
                    
        except Exception as e:
            print(f"[Speak Task Error] {e}")

    try:
        # Load initial metadata
        session = session_memory.get(session_id)
        if not session:
            session = {
                "session_id": session_id,
                "phone": phone_number,
                "patient_id": None,
                "language": language,
                "chat_history": []
            }
            session_memory.set(session_id, session)

        # Send greeting
        greeting_msg = "Hello! Welcome to the healthcare clinic. How can I help you book or manage your appointments today?"
        await websocket.send_json({"type": "agent_greeting", "text": greeting_msg})
        
        # Audio greet synthesis
        async for audio_chunk in text_to_speech_stream(greeting_msg, language):
            await websocket.send_bytes(audio_chunk)

        # --- EVENT LISTENING LOOP ---
        while True:
            # We support both Text and Binary websocket frames
            message = await websocket.receive()
            
            # 1. Binary frames: Raw PCM chunks streamed from user's microphone
            if "bytes" in message:
                pcm_data = message["bytes"]
                if not interrupt_flag:
                    pcm_audio_buffer.extend(pcm_data)
                continue
                
            # 2. Text frames: Command markers (VAD endpoints, text overrides, barge-in)
            if "text" in message:
                data = json.loads(message["text"])
                msg_type = data.get("type")
                
                # A. INSTANT BARGE-IN / INTERRUPT TRIGGER
                if msg_type == "interrupt":
                    print("[Barge-in] User interrupted agent! Cancelling speech immediately...")
                    interrupt_flag = True
                    
                    # Stop active playback tasks
                    if speak_task and not speak_task.done():
                        speak_task.cancel()
                        
                    # Wipe audio buffers
                    pcm_audio_buffer.clear()
                    
                    # Reset flag
                    interrupt_flag = False
                    
                    # Notify client interruption acknowledged
                    await websocket.send_json({"type": "interrupt_ok"})
                    continue
                
                # B. UPDATE CONTEXT
                if msg_type == "set_phone":
                    phone_number = data.get("phone", phone_number)
                    session = session_memory.get(session_id)
                    session["phone"] = phone_number
                    session_memory.set(session_id, session)
                    print(f"[WS Voice] Active phone session updated to: {phone_number}")
                    continue

                if msg_type == "set_language":
                    language = data.get("language", language)
                    session = session_memory.get(session_id)
                    session["language"] = language
                    session_memory.set(session_id, session)
                    print(f"[WS Voice] Active language changed to: {language}")
                    continue

                # C. CLIENT-SIDE VAD SILENCE DETECTED (SPEECH STOPPED)
                if msg_type == "speech_stopped" or msg_type == "text_input":
                    print("[VAD Event] User finished speaking. Transcribing raw audio...")
                    
                    # Fetch input text
                    input_text = ""
                    stt_latency_ms = 0
                    
                    if msg_type == "speech_stopped":
                        if len(pcm_audio_buffer) == 0:
                            print("[VAD] Empty voice buffer. Skipping.")
                            continue
                            
                        # Transcribe compiled PCM buffer
                        stt_start = time.time()
                        trans_res = await transcribe_audio(bytes(pcm_audio_buffer), language)
                        input_text = trans_res["text"]
                        stt_latency_ms = trans_res["latency_ms"]
                        
                        # Clear buffer for next turn
                        pcm_audio_buffer.clear()
                    else:
                        # Direct text override input from UI
                        input_text = data.get("text", "")
                        stt_latency_ms = 5.0 # Instant transcript
                        
                    if not input_text.strip():
                        print("[Voice Agent] No speech detected in buffer. Silent.")
                        continue
                        
                    # Send transcript back to UI immediately
                    await websocket.send_json({
                        "type": "user_transcript", 
                        "text": input_text,
                        "stt_latency_ms": stt_latency_ms
                    })
                    
                    # Cancel any speaking task already running (double safety)
                    if speak_task and not speak_task.done():
                        speak_task.cancel()
                        
                    interrupt_flag = False
                    
                    # Retrieve prompt history and language configuration
                    session = session_memory.get(session_id)
                    language = session["language"] # Check if language was updated
                    
                    # 3. RUN AGENTIC REASONING TURN
                    llm_start_time = time.time()
                    
                    # Trigger streaming process
                    turn_generator = orchestrator.process_user_turn(session_id, input_text, phone_number)
                    
                    # Run speech synthetics and trace pipe
                    speak_task = asyncio.create_task(speak_sentences_task(turn_generator))
                    
    except WebSocketDisconnect:
        print(f"[WS Disconnection] Client logged out: {session_id}")
    except Exception as e:
        print(f"[WS Voice Server Error] {e}")
    finally:
        session_memory.delete(session_id)
        if speak_task and not speak_task.done():
            speak_task.cancel()

# --- TWILIO PROD-READY HOOK WEBHOOK STUBS (Bonus architecture) ---

@app.post("/api/twilio/voice")
async def twilio_voice():
    """Twilio entry point returning XML routing calls to WebSockets."""
    from fastapi.responses import Response
    xml_content = """<?xml version="1.0" encoding="UTF-8"?>
    <Response>
        <Say voice="Polly.Aditi" language="en-IN">Welcome to the clinic booking desk. Connecting you to our AI receptionist.</Say>
        <Connect>
            <Stream url="wss://{YOUR_PUBLIC_URL}/ws/voice" />
        </Connect>
    </Response>
    """
    return Response(content=xml_content, media_type="application/xml")

if __name__ == "__main__":
    import uvicorn
    # Boot server synchronously
    uvicorn.run(app, host="127.0.0.1", port=8000)
