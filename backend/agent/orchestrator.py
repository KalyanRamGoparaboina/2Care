import os
import re
import time
from typing import AsyncGenerator, Dict, Any, List
from services.llm import llm_service
from memory.session import session_memory
from memory.history import get_patient_context, append_patient_session_notes
from database.crud import get_patient_by_phone, update_patient_language, get_all_doctors
from agent.tools import AVAILABLE_TOOLS, execute_tool_by_name

# Relative date anchors
CURRENT_DATE = "2026-05-21"
CURRENT_DAY = "Thursday"

SYSTEM_PROMPT_TEMPLATE = """You are a highly efficient, friendly digital clinical voice assistant for a digital healthcare platform.
Your primary role is to manage the full appointment lifecycle: booking, rescheduling, cancelling, and conflict resolution entirely through voice.

--- CLIENT IDENTITY & HISTORY ---
Active Patient Profile:
- Patient ID: {patient_id}
- Patient Name: {patient_name}
- Phone Number: {phone}
- Primary Language: {language}
- Chronic Medical Issues: {medical_history}
- Cross-Session Clinical Notes: {session_notes}
- Current Booking History: {appointment_history}

--- SYSTEM ANCHORS ---
- Today's Date: {current_date} ({current_day})
- Available Doctors & Specialty Fields:
{doctors_list}

--- OPERATIONAL PROTOCOL (VOICE SPECIFIC) ---
1. MULTILINGUAL DYNAMICS:
   - You must detect and speak in the patient's language. Supported: English, Hindi (हिंदी), and Tamil (தமிழ்).
   - If they speak English, respond in English. If they speak Hindi or Hinglish, respond in Hindi. If Tamil or Tanglish, respond in Tamil.
   - Keep responses extremely natural and localized.

2. SPEECH CONSTRAINTS (CRITICAL FOR LATENCY & COGNITION):
   - You are a VOICE agent. Keep responses short and punchy (1 to 2 sentences max!). Never output long blocks of text, lists, or tables.
   - If offering slots, name only 2 or 3 distinct times instead of list formatting (e.g. "We have 9:00 AM or 10:30 AM tomorrow. Which works?").
   - Do not use markdown asterisk styling (** or *) in voice transcripts, as they mess up text-to-speech.

3. SCHEDULING CONFLICT RULES:
   - Double check slot availability before confirming bookings.
   - Do not select dates in the past (before {current_date}).
   - If a slot is taken or conflicts, offer a nearby available slot with the doctor.
   - Always confirm before final bookings: "Would you like me to book Dr. Priya tomorrow at 10:30 AM?"

4. MEMORY SYNTHESIS:
   - Maintain context of partially filled details (e.g. if doctor is selected, wait for date/time).
   - Update patient details in long-term records when they specify preferences (e.g., "I always prefer mornings" or "Speak Tamil with me").

5. TOOL ORCHESTRATION:
   - You have access to real DB tools (search_doctor, check_slots, book_appointment, reschedule_appointment, cancel_appointment, get_patient_history).
   - Run tools silently behind the scenes. Present facts to patients naturally.
"""

def split_sentences(text: str) -> List[str]:
    """
    Splits text stream into individual sentences or complete clauses 
    suitable for immediate TTS pipeline synthesis. Reduces voice latency.
    """
    # Regex splits on punctuation (. ! ?) followed by space or end-of-string, 
    # but ignores common abbreviations like Dr., Mr., etc.
    sentences = re.split(r'(?<!\bDr)(?<!\bMr)(?<!\bMs)(?<=[.!?])\s+', text)
    return [s.strip() for s in sentences if s.strip()]

class VoiceAgentOrchestrator:
    """
    Coordinates real-time clinical speech intent, language updates, 
    memory caching, DB tools, and sentence-chunked streaming.
    """
    def __init__(self):
        pass

    async def process_user_turn(
        self, 
        session_id: str, 
        user_input: str, 
        phone: str
    ) -> AsyncGenerator[Dict[str, Any], None]:
        """
        Takes raw text from STT, fetches patient records, updates session caches,
        runs tool classification or LLM dialogue, and yields sentence text buffers.
        """
        start_time = time.time()
        
        # 1. Fetch Session Memory or initialize
        session = session_memory.get(session_id)
        if not session:
            session = {
                "session_id": session_id,
                "phone": phone,
                "patient_id": None,
                "language": "en",
                "chat_history": []
            }
            session_memory.set(session_id, session)

        # 2. Fetch/Create Patient Profile (Cross-Session Memory)
        patient_ctx = get_patient_context(phone)
        if not patient_ctx["exists"]:
            # Seed new patient dynamically
            yield {"type": "thought", "content": "Patient record not found. Creating profile..."}
            # Extract name if possible, else default to Guest Patient
            guest_name = "Guest Patient"
            p_id = get_patient_by_phone(phone)
            if not p_id:
                from database.crud import upsert_patient
                p_id = upsert_patient(guest_name, phone, session["language"])
            patient_ctx = get_patient_context(phone)
            
        session["patient_id"] = patient_ctx["patient_id"]
        
        # Sync languages preference if returning patient
        if len(session["chat_history"]) == 0:
            session["language"] = patient_ctx["language_preference"]
            yield {"type": "thought", "content": f"Loaded preferred language preference: '{session['language']}'"}

        # 3. Append user message to active history
        session["chat_history"].append({"role": "user", "content": user_input})
        
        # 4. Formulate System Prompt
        all_docs = get_all_doctors()
        doctors_str = ""
        for d in all_docs:
            doctors_str += f"- ID {d['id']}: Dr. {d['name']} ({d['specialty']}) | Slots: {d['availability']}\n"

        system_prompt = SYSTEM_PROMPT_TEMPLATE.format(
            patient_id=patient_ctx["patient_id"],
            patient_name=patient_ctx["name"],
            phone=phone,
            language=session["language"],
            medical_history=patient_ctx["medical_history"],
            session_notes=patient_ctx["history_notes"],
            appointment_history=patient_ctx["appointments"],
            current_date=CURRENT_DATE,
            current_day=CURRENT_DAY,
            doctors_list=doctors_str
        )

        # 5. Fast Direct Tool Pre-classification (Latency Hacking)
        # To avoid the LLM double-hop, we scan the text for slot checking or details.
        # If the user asks for a slots or checkups, we can fetch active slots and inject them.
        # But our fast Groq LLM handles this easily, so we route straight to streaming LLM.
        
        # 6. Stream Chat Completion & Apply Sentence Chunking
        response_text = ""
        sentence_buffer = ""
        sentence_count = 0
        
        yield {"type": "thought", "content": f"Streaming reasoning response..."}
        
        # We fetch the streaming generator from LLM Service
        # We pass the last 10 messages to limit prompt overhead and optimize speed
        recent_history = session["chat_history"][-8:]
        
        async for chunk in llm_service.stream_chat_completion(
            system_prompt=system_prompt,
            messages=recent_history,
            tools=AVAILABLE_TOOLS
        ):
            if chunk["type"] == "thought":
                yield chunk
            elif chunk["type"] == "text":
                token = chunk["content"]
                response_text += token
                sentence_buffer += token
                
                # Check if we have complete sentences to stream to TTS
                parts = split_sentences(sentence_buffer)
                if len(parts) > 1:
                    # The first N parts are complete. Stream them!
                    for complete_sentence in parts[:-1]:
                        sentence_count += 1
                        yield {
                            "type": "sentence", 
                            "content": complete_sentence, 
                            "index": sentence_count
                        }
                    # Keep the last part in the buffer (it is incomplete)
                    sentence_buffer = parts[-1]

        # Flush any remaining text in sentence buffer
        if sentence_buffer.strip():
            sentence_count += 1
            yield {
                "type": "sentence", 
                "content": sentence_buffer.strip(), 
                "index": sentence_count
            }

        # 7. Update Session State
        session["chat_history"].append({"role": "assistant", "content": response_text})
        
        # Check if conversation notes were updated by scanning assistant text
        # If the user mentioned a preference, we write a session memory log
        low_res = response_text.lower()
        if "confirm" in low_res or "book" in low_res:
            # Detect language switch
            detected_lang = "en"
            if any(w in low_res for w in ["नमस्ते", "बुक", "डॉक्टर"]):
                detected_lang = "hi"
            elif any(w in low_res for w in ["வணக்கம்", "பதிவு", "டாக்டர்"]):
                detected_lang = "ta"
                
            if detected_lang != session["language"]:
                session["language"] = detected_lang
                update_patient_language(patient_ctx["patient_id"], detected_lang)
                yield {"type": "thought", "content": f"Saved updated language preference: '{detected_lang}'"}
        
        # Keep session notes sync
        session_memory.set(session_id, session)
        
        # Record a permanent session summary note if appointment booked/cancelled
        if "successfully booked" in response_text or "सफलतापूर्वक बुक" in response_text or "வெற்றிகரமாக" in response_text:
            append_patient_session_notes(patient_ctx["patient_id"], f"Booked slot on {CURRENT_DATE} via Voice AI")
        elif "cancelled" in response_text or "रद्द" in response_text or "ரத்து" in response_text:
            append_patient_session_notes(patient_ctx["patient_id"], f"Cancelled appointment on {CURRENT_DATE}")
            
        print(f"[Orchestrator] Turn processed in {(time.time() - start_time) * 1000:.1f}ms")

# Singleton instance
orchestrator = VoiceAgentOrchestrator()
