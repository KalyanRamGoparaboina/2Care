import { useState, useRef, useEffect } from 'react';

export interface UseAudioStreamerProps {
  socketUrl: string;
  onTranscript: (text: string, latencyMs: number) => void;
  onAgentTrace: (type: string, content: string) => void;
  onCallStateChange: (state: 'idle' | 'listening' | 'thinking' | 'speaking') => void;
  onLatencyUpdate: (component: string, ms: number) => void;
  onAgentGreeting: (text: string) => void;
  phoneNumber: string;
  language: string;
}

export const useAudioStreamer = ({
  socketUrl,
  onTranscript,
  onAgentTrace,
  onCallStateChange,
  onLatencyUpdate,
  onAgentGreeting,
  phoneNumber,
  language,
}: UseAudioStreamerProps) => {
  const [isConnected, setIsConnected] = useState(false);
  const [callActive, setCallActive] = useState(false);
  const [vadMuted, setVadMuted] = useState(false);

  const socketRef = useRef<WebSocket | null>(null);
  
  // Audio capture references
  const audioContextRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorNodeRef = useRef<ScriptProcessorNode | null>(null);
  
  // Audio playback references
  const playContextRef = useRef<AudioContext | null>(null);
  const audioQueueRef = useRef<AudioBuffer[]>([]);
  const currentSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const playbackStartTimeRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);
  
  // Silence / VAD configuration
  const silenceThreshold = 0.008; // Energy noise gate
  const silenceDurationMs = 1500; // Time in ms to resolve end of speech
  const lastActiveTimeRef = useRef<number>(0);
  const userSpeakingRef = useRef<boolean>(false);

  // Connect WebSocket
  const startCall = () => {
    if (callActive) return;
    
    console.log("[Audio Streamer] Starting clinical agent WebSocket call...");
    const ws = new WebSocket(socketUrl);
    socketRef.current = ws;

    ws.onopen = () => {
      console.log("[WS Opened] Connection established.");
      setIsConnected(true);
      setCallActive(true);
      onCallStateChange('idle');
      
      // Send caller metadata configurations
      ws.send(JSON.stringify({ type: 'set_phone', phone: phoneNumber }));
      ws.send(JSON.stringify({ type: 'set_language', language: language }));
      
      // Initialize browser audio capture & playback contexts
      initAudio();
    };

    ws.onmessage = async (event) => {
      // 1. Binary frames: Incoming MP3 audio stream chunks from TTS
      if (event.data instanceof Blob) {
        const arrayBuffer = await event.data.arrayBuffer();
        queueAudioChunk(arrayBuffer);
        return;
      }

      // 2. Text frames: Event commands and reasoning traces
      try {
        const data = json_parse(event.data);
        const type = data.type;

        if (type === 'agent_greeting') {
          onAgentGreeting(data.text);
          onAgentTrace('tts', `Agent Greeting: ${data.text}`);
        } else if (type === 'user_transcript') {
          onTranscript(data.text, data.stt_latency_ms || 0);
          onLatencyUpdate('stt', data.stt_latency_ms || 100);
        } else if (type === 'thought') {
          onAgentTrace('thought', data.content);
          onCallStateChange('thinking');
        } else if (type === 'sentence') {
          onAgentTrace('text', `Agent: "${data.content}"`);
        } else if (type === 'tts_started') {
          onCallStateChange('speaking');
        } else if (type === 'tts_completed') {
          // If queue is empty and playback is done, change state back to idle
          setTimeout(() => {
            if (audioQueueRef.current.length === 0 && !isPlayingRef.current) {
              onCallStateChange('idle');
            }
          }, 300);
        } else if (type === 'latency_log') {
          onLatencyUpdate(data.component, data.value_ms);
        } else if (type === 'interrupt_ok') {
          console.log("[WS Interrupted] Interrupt handshaked by server.");
        }
      } catch (err) {
        console.error("[WS Message Error]", err);
      }
    };

    ws.onclose = () => {
      console.log("[WS Closed] Disconnected.");
      cleanupCall();
    };

    ws.onerror = (err) => {
      console.error("[WS Error]", err);
    };
  };

  const json_parse = (str: string) => {
    return JSON.parse(str);
  }

  // End WebSocket Session
  const hangUp = () => {
    cleanupCall();
  };

  const cleanupCall = () => {
    setIsConnected(false);
    setCallActive(false);
    onCallStateChange('idle');

    // Close WebSocket
    if (socketRef.current) {
      if (socketRef.current.readyState === WebSocket.OPEN) {
        socketRef.current.close();
      }
      socketRef.current = null;
    }

    // Stop Microphone recording streams
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = null;
    }

    if (processorNodeRef.current) {
      processorNodeRef.current.disconnect();
      processorNodeRef.current = null;
    }

    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }

    // Stop playback
    stopPlayback();
    if (playContextRef.current) {
      playContextRef.current.close();
      playContextRef.current = null;
    }
  };

  // Sync state settings to backend when altered in caller UI
  useEffect(() => {
    if (isConnected && socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({ type: 'set_phone', phone: phoneNumber }));
    }
  }, [phoneNumber, isConnected]);

  useEffect(() => {
    if (isConnected && socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({ type: 'set_language', language: language }));
    }
  }, [language, isConnected]);

  // Audio Context Initialization
  const initAudio = async () => {
    try {
      // 1. Microphone Recording Context (16kHz)
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({
        sampleRate: 16000 // Force 16kHz
      });

      // 2. Queue Playback Context
      playContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const source = audioContextRef.current.createMediaStreamSource(stream);
      
      // Buffer size 4096 at 16kHz is ~250ms chunks, which is extremely snappy
      const processor = audioContextRef.current.createScriptProcessor(4096, 1, 1);
      processorNodeRef.current = processor;

      processor.onaudioprocess = (e) => {
        if (!userSpeakingRef.current && isPlayingRef.current) {
          // If the AI is talking, ignore mic to avoid looping feedback
          return;
        }

        const inputData = e.inputBuffer.getChannelData(0);
        
        // --- CLIENT-SIDE VAD ENERGY CALCULATION ---
        let sum = 0;
        for (let i = 0; i < inputData.length; i++) {
          sum += inputData[i] * inputData[i];
        }
        const rms = Math.sqrt(sum / inputData.length);
        
        const now = Date.now();
        if (rms > silenceThreshold) {
          // User is actively speaking
          lastActiveTimeRef.current = now;
          if (!userSpeakingRef.current) {
            userSpeakingRef.current = true;
            onCallStateChange('listening');
            
            // --- BARGE-IN FEATURE (TTS INTERRUPTION) ---
            if (isPlayingRef.current) {
              console.log("[Barge-In VAD] Speaking detected while AI speaking. Interruping...");
              triggerBargeIn();
            }
          }
        } else {
          // User is silent
          if (userSpeakingRef.current && (now - lastActiveTimeRef.current > silenceDurationMs)) {
            userSpeakingRef.current = false;
            console.log("[VAD Silence Resolved] Sending speech stop command...");
            onCallStateChange('thinking');
            
            if (socketRef.current?.readyState === WebSocket.OPEN) {
              socketRef.current.send(JSON.stringify({ type: 'speech_stopped' }));
            }
          }
        }

        // Convert Float32 numbers to Int16 PCM bytes for server STT efficiency
        const pcmBuffer = floatTo16BitPCM(inputData);
        if (socketRef.current?.readyState === WebSocket.OPEN && userSpeakingRef.current && !vadMuted) {
          socketRef.current.send(pcmBuffer);
        }
      };

      source.connect(processor);
      processor.connect(audioContextRef.current.destination);
      lastActiveTimeRef.current = Date.now();

    } catch (err) {
      console.error("[Init Audio Error] Mic permissions might be blocked:", err);
      cleanupCall();
    }
  };

  // Convert Float32 arrays to Int16 raw buffer
  const floatTo16BitPCM = (output: Float32Array): ArrayBuffer => {
    const buffer = new ArrayBuffer(output.length * 2);
    const view = new DataView(buffer);
    let offset = 0;
    for (let i = 0; i < output.length; i++, offset += 2) {
      let s = Math.max(-1, Math.min(1, output[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    }
    return buffer;
  };

  // Trigger immediate audio cutoff and clear backend synthetics
  const triggerBargeIn = () => {
    stopPlayback();
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({ type: 'interrupt' }));
    }
  };

  // Direct Text Override Input (Hacking console)
  const sendTextInput = (text: string) => {
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      triggerBargeIn();
      onCallStateChange('thinking');
      socketRef.current.send(JSON.stringify({ type: 'text_input', text }));
    }
  };

  // --- Sequential Gapless Audio Queue Playback ---
  const queueAudioChunk = async (arrayBuffer: ArrayBuffer) => {
    if (!playContextRef.current) return;
    try {
      // Decode compressed MP3 bytes to AudioBuffer
      const audioBuffer = await playContextRef.current.decodeAudioData(arrayBuffer);
      audioQueueRef.current.push(audioBuffer);
      
      // If player is not running, trigger sequential loop
      if (!isPlayingRef.current) {
        playNextQueueItem();
      }
    } catch (err) {
      // Small decoding warnings are ignored for fast synthesizers
    }
  };

  const playNextQueueItem = () => {
    if (!playContextRef.current || audioQueueRef.current.length === 0) {
      isPlayingRef.current = false;
      return;
    }

    isPlayingRef.current = true;
    const audioBuffer = audioQueueRef.current.shift()!;
    
    const ctx = playContextRef.current;
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);
    
    currentSourceRef.current = source;
    
    // Gapless scheduler: play item exactly when previous items are expected to conclude
    const now = ctx.currentTime;
    if (playbackStartTimeRef.current < now) {
      playbackStartTimeRef.current = now;
    }
    
    source.start(playbackStartTimeRef.current);
    playbackStartTimeRef.current += audioBuffer.duration;
    
    source.onended = () => {
      currentSourceRef.current = null;
      if (audioQueueRef.current.length > 0) {
        playNextQueueItem();
      } else {
        isPlayingRef.current = false;
        // Turn state back to idle after speaking finishes
        if (!userSpeakingRef.current) {
          onCallStateChange('idle');
        }
      }
    };
  };

  const stopPlayback = () => {
    audioQueueRef.current = [];
    isPlayingRef.current = false;
    playbackStartTimeRef.current = 0;
    
    if (currentSourceRef.current) {
      try {
        currentSourceRef.current.stop();
      } catch (err) {}
      currentSourceRef.current = null;
    }
  };

  return {
    isConnected,
    callActive,
    startCall,
    hangUp,
    sendTextInput,
    vadMuted,
    setVadMuted,
    triggerBargeIn
  };
};
