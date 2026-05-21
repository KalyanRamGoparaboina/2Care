import React, { useState, useEffect, useRef } from 'react';

interface Patient {
  id: number;
  name: string;
  phone: string;
  language_preference: string;
}

interface VoiceAgentProps {
  isConnected: boolean;
  callActive: boolean;
  callState: 'idle' | 'listening' | 'thinking' | 'speaking';
  transcript: Array<{ sender: 'user' | 'agent'; text: string; lang?: string }>;
  onStartCall: () => void;
  onHangUp: () => void;
  onSendTextInput: (text: string) => void;
  selectedPhone: string;
  onPhoneChange: (phone: string) => void;
  language: string;
  onLanguageChange: (lang: string) => void;
  patients: Patient[];
  vadMuted: boolean;
  onToggleVadMute: () => void;
}

export const VoiceAgent: React.FC<VoiceAgentProps> = ({
  isConnected,
  callActive,
  callState,
  transcript,
  onStartCall,
  onHangUp,
  onSendTextInput,
  selectedPhone,
  onPhoneChange,
  language,
  onLanguageChange,
  patients,
  vadMuted,
  onToggleVadMute,
}) => {
  const [textVal, setTextVal] = useState('');
  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number>(0);

  // Auto-scroll chat transcripts
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcript]);

  // Synchronous Canvas soundwave oscillator loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let phase = 0;
    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.lineWidth = 2.5;

      const gradient = ctx.createLinearGradient(0, 0, canvas.width, 0);
      gradient.addColorStop(0, '#00f2fe');
      gradient.addColorStop(0.5, '#4facfe');
      gradient.addColorStop(1, '#05c46b');
      ctx.strokeStyle = gradient;

      ctx.beginPath();
      
      let amp = 5;
      if (callState === 'listening') amp = 20;
      if (callState === 'speaking') amp = 15;
      if (callState === 'thinking') amp = 10;
      if (!callActive) amp = 2;

      for (let i = 0; i < canvas.width; i++) {
        const y = canvas.height / 2 + Math.sin(i * 0.05 + phase) * amp;
        if (i === 0) ctx.moveTo(i, y);
        else ctx.lineTo(i, y);
      }
      ctx.stroke();
      phase += 0.15;
      animationRef.current = requestAnimationFrame(render);
    };
    render();
    return () => cancelAnimationFrame(animationRef.current);
  }, [callState, callActive]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (textVal.trim()) {
      onSendTextInput(textVal);
      setTextVal('');
    }
  };

  const currentPatient = patients.find(p => p.phone === selectedPhone);

  return (
    <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="card-header">
        <h2>🎙️ Voice Agent Interface</h2>
        <div className={`status-badge ${callState}`}>
          {callActive ? callState.toUpperCase() : 'OFFLINE'}
        </div>
      </div>

      <div style={{ padding: '15px', display: 'flex', gap: '15px', borderBottom: '1px solid var(--border-color)' }}>
        <div style={{ flex: 1 }}>
          <label style={{ fontSize: '12px', color: 'var(--color-muted)', marginBottom: '5px', display: 'block' }}>Caller Profile</label>
          <select 
            value={selectedPhone} 
            onChange={e => onPhoneChange(e.target.value)}
            disabled={callActive}
            style={{ width: '100%', padding: '8px', borderRadius: 'var(--radius-sm)', background: 'var(--bg-main)', color: 'white', border: '1px solid var(--border-color)' }}
          >
            {patients.map(p => (
              <option key={p.id} value={p.phone}>{p.name} ({p.phone})</option>
            ))}
          </select>
        </div>
        <div style={{ flex: 1 }}>
          <label style={{ fontSize: '12px', color: 'var(--color-muted)', marginBottom: '5px', display: 'block' }}>Spoken Language</label>
          <select 
            value={language} 
            onChange={e => onLanguageChange(e.target.value)}
            disabled={callActive}
            style={{ width: '100%', padding: '8px', borderRadius: 'var(--radius-sm)', background: 'var(--bg-main)', color: 'white', border: '1px solid var(--border-color)' }}
          >
            <option value="en">English (en)</option>
            <option value="hi">Hindi (hi)</option>
            <option value="ta">Tamil (ta)</option>
          </select>
        </div>
      </div>

      <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px' }}>
        <div className={`avatar-ring ${callActive ? callState : ''}`}>
          <div style={{ fontSize: '40px' }}>
            {callActive ? (callState === 'speaking' ? '🤖' : callState === 'listening' ? '👂' : '🧠') : '📞'}
          </div>
        </div>
        
        <div style={{ textAlign: 'center' }}>
          <h3 style={{ margin: 0, color: 'var(--color-primary)' }}>{currentPatient?.name || 'Unknown Caller'}</h3>
          <p style={{ margin: 0, fontSize: '12px', color: 'var(--color-muted)' }}>{selectedPhone}</p>
        </div>

        <canvas ref={canvasRef} width={300} height={50} style={{ width: '100%', background: 'rgba(0,0,0,0.3)', borderRadius: 'var(--radius-sm)' }} />
      </div>

      <div style={{ padding: '0 20px', display: 'flex', gap: '10px' }}>
        {!callActive ? (
          <button className="btn-primary" onClick={onStartCall} style={{ flex: 1, padding: '12px' }}>
            🟢 Connect Call
          </button>
        ) : (
          <>
            <button onClick={onToggleVadMute} style={{ padding: '12px', background: vadMuted ? 'var(--color-danger)' : 'var(--bg-main)', color: 'white', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)' }}>
              {vadMuted ? '🔇 Muted' : '🎙️ Mic On'}
            </button>
            <button className="btn-danger" onClick={onHangUp} style={{ flex: 1, padding: '12px' }}>
              🔴 Disconnect
            </button>
          </>
        )}
      </div>

      <div className="chat-transcript" style={{ flex: 1, margin: '20px', padding: '15px', background: 'rgba(0,0,0,0.3)', borderRadius: 'var(--radius-md)', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px', height: '200px' }}>
        {transcript.length === 0 ? (
          <div style={{ color: 'var(--color-muted)', textAlign: 'center', marginTop: '50px', fontSize: '13px' }}>Start call to see live transcript.</div>
        ) : (
          transcript.map((msg, idx) => (
            <div key={idx} className={`chat-bubble ${msg.sender}`}>
              {msg.text}
            </div>
          ))
        )}
        <div ref={transcriptEndRef} />
      </div>

      <form onSubmit={handleSubmit} style={{ padding: '0 20px 20px', display: 'flex', gap: '10px' }}>
        <input 
          type="text" 
          value={textVal}
          onChange={e => setTextVal(e.target.value)}
          disabled={!callActive}
          placeholder="Simulate user speech text override..."
          style={{ flex: 1, padding: '10px', borderRadius: 'var(--radius-sm)', background: 'var(--bg-main)', border: '1px solid var(--border-color)', color: 'white' }}
        />
        <button type="submit" disabled={!callActive || !textVal.trim()} style={{ padding: '10px 20px', background: 'var(--color-primary)', border: 'none', borderRadius: 'var(--radius-sm)', color: '#000', fontWeight: 'bold', cursor: 'pointer' }}>
          Send
        </button>
      </form>
    </div>
  );
};
