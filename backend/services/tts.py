import os
import time
from typing import AsyncGenerator
import edge_tts
import httpx

DEEPGRAM_API_KEY = os.environ.get("DEEPGRAM_API_KEY", "")

# Voice definitions
VOICES = {
    "en": {
        "local": "en-IN-NeerjaNeural", # Warm Indian English accent
        "cloud": "aura-asteria-en"      # Deepgram Aura English
    },
    "hi": {
        "local": "hi-IN-SwaraNeural",   # Standard Hindi Female
        "cloud": "aura-asteria-en"      # Deepgram fallback
    },
    "ta": {
        "local": "ta-IN-PallaviNeural", # Standard Tamil Female
        "cloud": "aura-asteria-en"      # Deepgram fallback
    }
}

async def text_to_speech_stream(text: str, language_code: str = 'en') -> AsyncGenerator[bytes, None]:
    """
    Synthesizes text into high-quality audio and streams audio chunks in real-time.
    Supports English, Hindi, and Tamil natively using edge-tts (free, low-latency) 
    or Deepgram Aura if configured.
    """
    lang = language_code.lower().strip()
    if lang not in VOICES:
        lang = "en"

    # Clean text to prevent synth crashes
    clean_text = text.replace("*", "").replace("_", "").strip()
    if not clean_text:
        return

    # Case A: DEEPGRAM AURA (If configured and language is English, since Aura is mostly English)
    if DEEPGRAM_API_KEY and lang == "en":
        try:
            print(f"[TTS] Synthesizing '{clean_text[:30]}...' via Deepgram Aura Cloud...")
            voice_name = VOICES[lang]["cloud"]
            url = f"https://api.deepgram.com/v1/speak?model={voice_name}&encoding=linear16&sample_rate=16000"
            
            headers = {
                "Authorization": f"Token {DEEPGRAM_API_KEY}",
                "Content-Type": "application/json"
            }
            
            async with httpx.AsyncClient() as client:
                # We request raw linear16 pcm audio
                async with client.stream("POST", url, headers=headers, json={"text": clean_text}, timeout=10.0) as response:
                    if response.status_code == 200:
                        async for chunk in response.iter_bytes(chunk_size=4096):
                            yield chunk
                        return
                    else:
                        print(f"[TTS] Deepgram Aura returned status {response.status_code}, falling back to edge-tts.")
        except Exception as e:
            print(f"[TTS] Deepgram Aura failed: {e}. Falling back to edge-tts.")

    # Case B: Local High-Speed edge-tts Synthesis (English, Hindi, Tamil)
    # Extremely fast and generates realistic high-quality speech.
    try:
        voice_name = VOICES[lang]["local"]
        print(f"[TTS] Synthesizing '{clean_text[:30]}...' via edge-tts (Voice: {voice_name})...")
        
        communicate = edge_tts.Communicate(clean_text, voice_name)
        
        # Stream chunks of MP3 audio in real-time
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                # edge-tts returns mp3 frames
                yield chunk["data"]
    except Exception as e:
        print(f"[TTS] edge-tts synthesis failed: {e}")
        # Final emergency silence block if everything failed
        yield b""
