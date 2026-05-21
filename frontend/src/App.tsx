import React, { useState, useEffect } from 'react';
import { useAudioStreamer } from './hooks/useAudioStreamer';
import { VoiceAgent } from './components/VoiceAgent';
import { DatabaseViewer } from './components/DatabaseViewer';
import { MemoryInspector } from './components/MemoryInspector';
import { CampaignManager } from './components/CampaignManager';
import { LatencyDashboard } from './components/LatencyDashboard';

interface Doctor {
  id: number;
  name: string;
  specialty: string;
  availability: string[];
}

interface Appointment {
  appointment_id: number;
  patient_name: string;
  patient_phone: string;
  doctor_name: string;
  specialty: string;
  appointment_date: string;
  appointment_time: string;
  status: string;
}

interface Patient {
  id: number;
  name: string;
  phone: string;
  language_preference: string;
  medical_history: string;
  session_notes: string;
}

interface Campaign {
  id: number;
  name: string;
  type: string;
  scheduled_time: string;
  status: string;
}

interface TraceLine {
  timestamp: string;
  type: 'stt' | 'thought' | 'tool' | 'tts' | 'text';
  content: string;
}

function App() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);

  // Phone Call Configuration State
  const [selectedPhone, setSelectedPhone] = useState('+919876543210');
  const [language, setLanguage] = useState('en');
  const [callState, setCallState] = useState<'idle' | 'listening' | 'thinking' | 'speaking'>('idle');
  const [chatTranscript, setChatTranscript] = useState<Array<{ sender: 'user' | 'agent'; text: string }>>([]);
  const [reasonerTraces, setReasonerTraces] = useState<TraceLine[]>([]);

  // Latency Metrics State
  const [latencyMetrics, setLatencyMetrics] = useState({
    stt: 0,
    llm: 0,
    tts: 0,
    total: 0
  });

  // Outbound Dialing Simulator Overlay State
  const [ringingModal, setRingingModal] = useState<{
    active: boolean;
    phone: string;
    greeting: string;
    lang: string;
  }>({
    active: false,
    phone: '',
    greeting: '',
    lang: 'en'
  });

  // Initialize and poll data from API
  const fetchData = async () => {
    try {
      const resDocs = await fetch('/api/doctors');
      const docs = await resDocs.json();
      setDoctors(docs);

      const resAppts = await fetch('/api/appointments');
      const appts = await resAppts.json();
      setAppointments(appts);

      const resPats = await fetch('/api/patients');
      const pats = await resPats.json();
      setPatients(pats);

      const resCamps = await fetch('/api/campaigns');
      const camps = await resCamps.json();
      setCampaigns(camps);
    } catch (err) {
      console.error("[Fetch API Error]", err);
    }
  };

  useEffect(() => {
    fetchData();
    // Poll DB every 3 seconds to sync slots booked by voice agent in real-time
    const interval = setInterval(fetchData, 3000);
    return () => clearInterval(interval);
  }, []);

  // Update selected language if active patient preference loads
  useEffect(() => {
    const activePat = patients.find(p => p.phone === selectedPhone);
    if (activePat && activePat.language_preference) {
      setLanguage(activePat.language_preference);
    }
  }, [selectedPhone, patients]);

  const addTrace = (type: TraceLine['type'], content: string) => {
    const now = new Date();
    const timeStr = now.toTimeString().split(' ')[0];
    setReasonerTraces(prev => [...prev, { timestamp: timeStr, type, content }]);
  };

  // Instantiates Bidirectional Audio Streamer Hook
  const {
    isConnected,
    callActive,
    startCall,
    hangUp,
    sendTextInput,
    vadMuted,
    setVadMuted,
    triggerBargeIn
  } = useAudioStreamer({
    socketUrl: `ws://127.0.0.1:8000/ws/voice`,
    phoneNumber: selectedPhone,
    language: language,
    onTranscript: (text, latencyMs) => {
      setChatTranscript(prev => [...prev, { sender: 'user', text }]);
      addTrace('stt', `User [STT]: "${text}" (in ${latencyMs.toFixed(0)}ms)`);
      // Update latency
      setLatencyMetrics(prev => ({ ...prev, stt: latencyMs }));
    },
    onAgentTrace: (type, content) => {
      addTrace(type as any, content);
      if (type === 'text') {
        const sentenceText = content.replace('Agent: "', '').replace('"', '');
        setChatTranscript(prev => [...prev, { sender: 'agent', text: sentenceText }]);
      }
    },
    onCallStateChange: (state) => {
      setCallState(state);
    },
    onLatencyUpdate: (component, ms) => {
      setLatencyMetrics(prev => {
        const updated = { ...prev, [component]: ms };
        // Compute total E2E latency
        const total = updated.stt + updated.llm + updated.tts;
        return { ...updated, total };
      });
    },
    onAgentGreeting: (text) => {
      setChatTranscript([{ sender: 'agent', text }]);
    }
  });

  const handleStartCall = () => {
    setChatTranscript([]);
    setReasonerTraces([]);
    setLatencyMetrics({ stt: 0, llm: 0, tts: 0, total: 0 });
    startCall();
    addTrace('thought', "Connecting live call stream...");
  };

  const handleHangUp = () => {
    hangUp();
    addTrace('thought', "Call disconnected.");
  };

  // Reset database back to default seed data
  const handleResetDb = async () => {
    if (confirm("Are you sure you want to reset the SQLite database back to original seeded clinics details?")) {
      try {
        const res = await fetch('/api/reset', { method: 'POST' });
        const data = await res.json();
        if (data.success) {
          fetchData();
          addTrace('thought', "Database re-seeded successfully.");
        }
      } catch (err) {
        console.error(err);
      }
    }
  };

  // Trigger Outbound simulated dialing ring
  const handleTriggerSimulatedCall = (patientPhone: string, greeting: string, patientLang: string) => {
    // Open simulated ringing screen overlay
    setSelectedPhone(patientPhone);
    setLanguage(patientLang);
    setRingingModal({
      active: true,
      phone: patientPhone,
      greeting,
      lang: patientLang
    });
  };

  const handleAcceptIncomingCall = () => {
    const { greeting } = ringingModal;
    setRingingModal(prev => ({ ...prev, active: false }));
    
    // Start standard call
    setChatTranscript([]);
    setReasonerTraces([]);
    setLatencyMetrics({ stt: 0, llm: 0, tts: 0, total: 0 });
    startCall();
    
    // Inject campaign starting template greeting text
    setTimeout(() => {
      sendTextInput(greeting);
      addTrace('thought', "Initiating Campaign Script...");
    }, 1500);
  };

  const handleRejectIncomingCall = () => {
    setRingingModal({ active: false, phone: '', greeting: '', lang: 'en' });
  };

  // Create campaign
  const handleCreateCampaign = async (name: string, type: string, patientId: number) => {
    try {
      const res = await fetch('/api/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, type, patient_id: patientId })
      });
      const data = await res.json();
      if (data.success) {
        fetchData();
        addTrace('thought', `Created Campaign: "${data.name}"`);
      }
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="app-container">
      {/* HEADER BAR */}
      <header>
        <div className="logo-section">
          <span className="logo-icon">🎙️</span>
          <div className="logo-text">
            <h1>MedSpeak AI</h1>
            <p>Clinical Multilingual Voice Receptionist</p>
          </div>
        </div>
        
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <div className="header-status">
            <div className="pulse-dot"></div>
            <span>AI Voice Broker: {isConnected ? 'Streaming Connected' : 'Ready'}</span>
          </div>
        </div>
      </header>

      {/* OUTBOUND CAMPAIGN DIALER RING OVERLAY */}
      {ringingModal.active && (
        <div className="call-overlay">
          <div className="call-modal">
            <div className="call-modal-avatar">📞</div>
            <h3 style={{ color: 'white', marginBottom: '8px' }}>Incoming Clinical Call</h3>
            <p style={{ color: 'var(--color-muted)', fontSize: '13px', marginBottom: '15px' }}>
              Dialing Simulated Device: <br />
              <strong style={{ color: 'var(--color-primary)' }}>{ringingModal.phone}</strong>
            </p>
            <div style={{ 
              fontSize: '11px', 
              color: 'var(--color-warning)', 
              background: 'rgba(255,255,255,0.03)', 
              padding: '10px', 
              borderRadius: '8px', 
              textAlign: 'left',
              maxHeight: '100px',
              overflowY: 'auto'
            }}>
              💬 <strong>Campaign Script:</strong> <br />
              "{ringingModal.greeting}"
            </div>
            
            <div className="call-modal-actions">
              <button className="btn-modal-action accept" onClick={handleAcceptIncomingCall} title="Accept call and simulate voice response">
                🟢
              </button>
              <button className="btn-modal-action reject" onClick={handleRejectIncomingCall} title="Decline call">
                🔴
              </button>
            </div>
            <p style={{ fontSize: '10px', color: 'var(--color-muted)', marginTop: '15px' }}>
              Click Green to accept and start the AI session.
            </p>
          </div>
        </div>
      )}

      {/* DASHBOARD LAYOUT GRID */}
      <div className="dashboard-grid">
        
        {/* LEFT COLUMN: VOICE INTERFACE */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <VoiceAgent 
            isConnected={isConnected}
            callActive={callActive}
            callState={callState}
            transcript={chatTranscript}
            onStartCall={handleStartCall}
            onHangUp={handleHangUp}
            onSendTextInput={sendTextInput}
            selectedPhone={selectedPhone}
            onPhoneChange={setSelectedPhone}
            language={language}
            onLanguageChange={setLanguage}
            patients={patients}
            vadMuted={vadMuted}
            onToggleVadMute={() => setVadMuted(p => !p)}
          />

          {/* LATENCY WATERFALL */}
          <LatencyDashboard latencyData={latencyMetrics} />
        </div>

        {/* RIGHT COLUMN: DATABASE VIEWER + TRACES + MEMORIES */}
        <div className="right-panel">
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
            {/* AGENT REASONER LIVE TRACING CONSOLE */}
            <div className="glass-card" style={{ height: '350px', display: 'flex', flexDirection: 'column' }}>
              <div className="card-header">
                <h2>🔎 Agent Reasoner Logs</h2>
              </div>
              <div className="reasoning-console" style={{ flex: 1 }}>
                {reasonerTraces.length === 0 ? (
                  <div style={{ color: 'var(--color-muted)', fontSize: '12px', margin: 'auto', textAlign: 'center' }}>
                    Reasoner traces will print live during conversational turns.
                  </div>
                ) : (
                  reasonerTraces.map((trace, i) => (
                    <div key={i} className={`trace-line ${trace.type}`}>
                      [{trace.timestamp}] [{trace.type.toUpperCase()}] {trace.content}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* CONTEXTUAL MEMORIES */}
            <MemoryInspector 
              selectedPhone={selectedPhone}
              language={language}
              callActive={callActive}
              patients={patients}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '20px', minHeight: '350px' }}>
            {/* DATABASE VIEWER */}
            <DatabaseViewer 
              doctors={doctors}
              appointments={appointments}
              patients={patients}
              onResetDb={handleResetDb}
            />

            {/* OUTBOUND CAMPAIGNS MANAGER */}
            <CampaignManager 
              campaigns={campaigns}
              patients={patients}
              onCreateCampaign={handleCreateCampaign}
              onTriggerSimulatedCall={handleTriggerSimulatedCall}
            />
          </div>

        </div>

      </div>
    </div>
  );
}

export default App;
