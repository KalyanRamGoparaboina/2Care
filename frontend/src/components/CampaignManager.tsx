import React, { useState } from 'react';

interface Campaign {
  id: number;
  name: string;
  type: string;
  scheduled_time: string;
  status: string;
}

interface Patient {
  id: number;
  name: string;
  phone: string;
  language_preference: string;
}

interface CampaignManagerProps {
  campaigns: Campaign[];
  patients: Patient[];
  onCreateCampaign: (name: string, type: string, patientId: number) => void;
  onTriggerSimulatedCall: (patientPhone: string, initialGreeting: string, patientLang: string) => void;
}

export const CampaignManager: React.FC<CampaignManagerProps> = ({
  campaigns,
  patients,
  onCreateCampaign,
  onTriggerSimulatedCall,
}) => {
  const [selectedPatientId, setSelectedPatientId] = useState<number>(patients[0]?.id || 1);
  const [campaignType, setCampaignType] = useState<string>('reminder');
  const [customName, setCustomName] = useState<string>('Follow-up Check-in');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatientId) return;
    onCreateCampaign(customName, campaignType, selectedPatientId);
  };

  const handleTriggerCall = (camp: Campaign) => {
    // Find the patient name from campaign name
    // Campaign names look like: "Rajesh Kumar - Follow-up Check-in"
    const patientName = camp.name.split(' - ')[0];
    const patient = patients.find(p => p.name === patientName);
    
    if (patient) {
      // Formulate custom campaign greeting
      let greeting = '';
      if (camp.type === 'reminder') {
        greeting = `Hello Mr. ${patient.name}, this is Dr. Rohan's cardiac clinic calling to remind you of your clinical slot scan scheduled for tomorrow at 10:00 AM. Would you like to confirm, reschedule, or cancel this booking?`;
      } else {
        greeting = `Hello Mr. ${patient.name}, this is Dr. Ananya's pediatrics clinic calling to check in on how your child is recovering. We have slots available tomorrow for a routine review. Would you like to book one?`;
      }
      
      onTriggerSimulatedCall(patient.phone, greeting, patient.language_preference);
    } else {
      // Fallback
      onTriggerSimulatedCall('+919876543210', 'Hello! This is a clinical wellness check-in call from the medical center.', 'en');
    }
  };

  return (
    <div className="glass-card" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div className="card-header">
        <h2>📞 Outbound Campaign Center</h2>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        
        {/* Launch campaign form */}
        <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: '10px', background: 'rgba(255,255,255,0.02)', padding: '15px', borderRadius: '10px', border: '1px solid var(--border-color)' }}>
          <h3 style={{ fontSize: '14px', color: 'var(--color-primary)' }}>🚀 Initiate Outbound Call</h3>
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>
              <label style={{ fontSize: '11px', color: 'var(--color-muted)', display: 'block', marginBottom: '4px' }}>Target Patient</label>
              <select 
                value={selectedPatientId} 
                onChange={(e) => setSelectedPatientId(Number(e.target.value))}
                style={{ width: '100%', background: 'rgba(0,0,0,0.3)', border: '1px solid var(--border-color)', color: 'white', padding: '8px', borderRadius: '6px' }}
              >
                {patients.map(p => (
                  <option key={p.id} value={p.id} style={{ background: '#0d1426' }}>{p.name} ({p.phone})</option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ fontSize: '11px', color: 'var(--color-muted)', display: 'block', marginBottom: '4px' }}>Campaign Goal</label>
              <select 
                value={campaignType} 
                onChange={(e) => setCampaignType(e.target.value)}
                style={{ width: '100%', background: 'rgba(0,0,0,0.3)', border: '1px solid var(--border-color)', color: 'white', padding: '8px', borderRadius: '6px' }}
              >
                <option value="reminder" style={{ background: '#0d1426' }}>Appointment Reminder</option>
                <option value="followup" style={{ background: '#0d1426' }}>Follow-up Check-in</option>
              </select>
            </div>
          </div>

          <div>
            <label style={{ fontSize: '11px', color: 'var(--color-muted)', display: 'block', marginBottom: '4px' }}>Campaign Title</label>
            <input 
              type="text" 
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              style={{ width: '100%', background: 'rgba(0,0,0,0.3)', border: '1px solid var(--border-color)', color: 'white', padding: '8px', borderRadius: '6px', fontSize: '13px' }}
            />
          </div>

          <button 
            type="submit" 
            className="btn-dial" 
            style={{ width: '100%', marginTop: '5px', padding: '10px' }}
          >
            ➕ Queue Outbound Call Task
          </button>
        </form>

        {/* Active campaign list */}
        <div>
          <h3 style={{ fontSize: '14px', color: 'var(--color-secondary)', marginBottom: '10px' }}>📋 Scheduled Campaign Pipeline</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {campaigns.length === 0 ? (
              <div style={{ color: 'var(--color-muted)', textAlign: 'center', padding: '15px' }}>
                No active campaigns. Create one above to test.
              </div>
            ) : (
              campaigns.map((camp) => (
                <div key={camp.id} className="campaign-card" style={{ animation: 'slide-in 0.3s ease' }}>
                  <div>
                    <div style={{ fontWeight: '600', fontSize: '13px' }}>{camp.name}</div>
                    <div style={{ fontSize: '11px', color: 'var(--color-muted)', marginTop: '2px' }}>
                      📋 Type: {camp.type === 'reminder' ? 'Reminder Scan' : 'Wellness Followup'}
                    </div>
                  </div>
                  <button 
                    onClick={() => handleTriggerCall(camp)}
                    style={{ 
                      background: 'linear-gradient(135deg, var(--color-primary), var(--color-secondary))',
                      border: 'none', 
                      color: 'black', 
                      padding: '6px 12px', 
                      borderRadius: '6px', 
                      fontSize: '11px', 
                      fontWeight: '700', 
                      cursor: 'pointer',
                      boxShadow: '0 2px 8px rgba(0, 242, 254, 0.2)'
                    }}
                  >
                    📞 Trigger Call
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

      </div>
    </div>
  );
};
