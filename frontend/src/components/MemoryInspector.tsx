import React from 'react';

interface MemoryInspectorProps {
  selectedPhone: string;
  language: string;
  callActive: boolean;
  patients: any[];
}

export const MemoryInspector: React.FC<MemoryInspectorProps> = ({
  selectedPhone,
  language,
  callActive,
  patients,
}) => {
  // Find currently active patient profile based on selected phone
  const activePatient = patients.find(
    p => p.phone.replace(/\s+/g, '') === selectedPhone.replace(/\s+/g, '')
  );

  const getLanguageLabel = (code: string) => {
    switch (code) {
      case 'hi': return 'Hindi (हिंदी)';
      case 'ta': return 'Tamil (தமிழ்)';
      default: return 'English (🇬🇧)';
    }
  };

  return (
    <div className="glass-card" style={{ height: '100%' }}>
      <div className="card-header">
        <h2>🧠 Contextual Memory Engine</h2>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', height: 'calc(100% - 40px)', overflowY: 'auto' }}>
        
        {/* --- SHORT TERM SESSION MEMORY --- */}
        <div>
          <h4 style={{ color: 'var(--color-primary)', fontSize: '13px', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>
            ⚡ Short-Term Session Cache
          </h4>
          <div style={{ background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '12px', fontSize: '12px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', rowGap: '6px' }}>
              <div style={{ color: 'var(--color-muted)' }}>Session ID:</div>
              <div style={{ fontFamily: 'monospace' }}>{callActive ? 'voice_active_session_883' : 'Inactive'}</div>
              
              <div style={{ color: 'var(--color-muted)' }}>Active Caller:</div>
              <div>{activePatient ? activePatient.name : 'Unknown Guest'} ({selectedPhone})</div>
              
              <div style={{ color: 'var(--color-muted)' }}>Session Language:</div>
              <div>{getLanguageLabel(language)}</div>
              
              <div style={{ color: 'var(--color-muted)' }}>VAD State:</div>
              <div style={{ color: callActive ? 'var(--color-success)' : 'var(--color-muted)' }}>
                {callActive ? 'Active Gate Listening' : 'Offline'}
              </div>
            </div>
          </div>
        </div>

        {/* --- LONG TERM CROSS SESSION MEMORY --- */}
        <div>
          <h4 style={{ color: 'var(--color-secondary)', fontSize: '13px', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>
            📂 Long-Term Patient Profile
          </h4>
          <div style={{ background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '12px', fontSize: '12px' }}>
            {activePatient ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', rowGap: '6px' }}>
                  <div style={{ color: 'var(--color-muted)' }}>Name:</div>
                  <div style={{ fontWeight: '600' }}>{activePatient.name}</div>
                  
                  <div style={{ color: 'var(--color-muted)' }}>Stored Lang Preference:</div>
                  <div>{getLanguageLabel(activePatient.language_preference)}</div>
                  
                  <div style={{ color: 'var(--color-muted)' }}>Chronic Conditions:</div>
                  <div style={{ color: 'var(--color-danger)', fontWeight: '500' }}>{activePatient.medical_history}</div>
                </div>
                
                <div style={{ borderTop: '1px solid var(--border-color)', marginTop: '8px', paddingTop: '8px' }}>
                  <div style={{ color: 'var(--color-secondary)', fontWeight: '600', marginBottom: '4px' }}>Persistent Notes:</div>
                  <div style={{ color: 'var(--color-text)', fontStyle: 'italic', lineHeight: '1.4' }}>
                    "{activePatient.session_notes || 'No historical logs recorded.'}"
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ color: 'var(--color-muted)', textAlign: 'center', padding: '10px' }}>
                Select an active patient to inspect their cross-session clinical memory context.
              </div>
            )}
          </div>
        </div>

        {/* --- MEMORY SCALE BONUS --- */}
        <div style={{ 
          fontSize: '11px', 
          color: 'var(--color-muted)', 
          background: 'rgba(255,255,255,0.01)', 
          padding: '8px 12px', 
          borderRadius: '6px',
          border: '1px solid rgba(255,255,255,0.03)' 
        }}>
          🛡️ <strong>Scalability:</strong> Redis caching is fully integrated for short-term sessions. If Redis falls offline, the server seamlessly implements local dictionary fallbacks without breaking active clinical services.
        </div>

      </div>
    </div>
  );
};
