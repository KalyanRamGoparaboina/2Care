import React, { useState } from 'react';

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

interface DatabaseViewerProps {
  doctors: Doctor[];
  appointments: Appointment[];
  patients: Patient[];
  onResetDb: () => void;
}

export const DatabaseViewer: React.FC<DatabaseViewerProps> = ({
  doctors,
  appointments,
  patients,
  onResetDb,
}) => {
  const [activeTab, setActiveTab] = useState<'appointments' | 'doctors' | 'patients'>('appointments');

  const getLanguageLabel = (code: string) => {
    switch (code) {
      case 'hi': return '🇮🇳 Hindi';
      case 'ta': return '🇮🇳 Tamil';
      default: return '🇬🇧 English';
    }
  };

  return (
    <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="card-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
          <h2>🏥 Clinic DB Board</h2>
          <div className="tabs-container">
            <button 
              className={`tab-btn ${activeTab === 'appointments' ? 'active' : ''}`}
              onClick={() => setActiveTab('appointments')}
            >
              Bookings ({appointments.length})
            </button>
            <button 
              className={`tab-btn ${activeTab === 'doctors' ? 'active' : ''}`}
              onClick={() => setActiveTab('doctors')}
            >
              Doctors
            </button>
            <button 
              className={`tab-btn ${activeTab === 'patients' ? 'active' : ''}`}
              onClick={() => setActiveTab('patients')}
            >
              Patients
            </button>
          </div>
        </div>
        <button className="btn-reset-db" onClick={onResetDb}>
          🔄 Reset Database
        </button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto' }}>
        {/* --- APPOINTMENTS TAB --- */}
        {activeTab === 'appointments' && (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Doctor</th>
                  <th>Date & Time</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {appointments.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', color: 'var(--color-muted)', padding: '20px' }}>
                      No appointments booked yet. Speak to the agent to schedule!
                    </td>
                  </tr>
                ) : (
                  appointments.map((appt) => (
                    <tr key={appt.appointment_id} style={{ animation: 'slide-in 0.3s ease' }}>
                      <td>
                        <div style={{ fontWeight: '600' }}>{appt.patient_name}</div>
                        <div style={{ fontSize: '11px', color: 'var(--color-muted)' }}>{appt.patient_phone}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: '500' }}>{appt.doctor_name}</div>
                        <div style={{ fontSize: '11px', color: 'var(--color-primary)' }}>{appt.specialty}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: '600' }}>{appt.appointment_date}</div>
                        <div style={{ fontSize: '11px', color: 'var(--color-muted)' }}>{appt.appointment_time}</div>
                      </td>
                      <td>
                        <span className={`badge ${appt.status.toLowerCase()}`}>
                          {appt.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* --- DOCTORS TAB --- */}
        {activeTab === 'doctors' && (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Doctor Details</th>
                  <th>Specialty</th>
                  <th>Weekly Base Schedule Slots</th>
                </tr>
              </thead>
              <tbody>
                {doctors.map((doc) => (
                  <tr key={doc.id}>
                    <td style={{ fontWeight: '600' }}>{doc.name}</td>
                    <td style={{ color: 'var(--color-primary)', fontWeight: '600' }}>{doc.specialty}</td>
                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                        {doc.availability.map((slot, i) => (
                          <span 
                            key={i} 
                            style={{ 
                              fontSize: '10px', 
                              background: 'rgba(255,255,255,0.05)', 
                              padding: '2px 6px', 
                              borderRadius: '4px',
                              border: '1px solid var(--border-color)' 
                            }}
                          >
                            {slot}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* --- PATIENTS TAB --- */}
        {activeTab === 'patients' && (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Patient Name</th>
                  <th>Preference</th>
                  <th>Medical History</th>
                  <th>Persistent Logs</th>
                </tr>
              </thead>
              <tbody>
                {patients.map((pat) => (
                  <tr key={pat.id}>
                    <td>
                      <div style={{ fontWeight: '600' }}>{pat.name}</div>
                      <div style={{ fontSize: '11px', color: 'var(--color-muted)' }}>{pat.phone}</div>
                    </td>
                    <td style={{ fontWeight: '500' }}>
                      {getLanguageLabel(pat.language_preference)}
                    </td>
                    <td style={{ color: 'var(--color-danger)', fontWeight: '500' }}>
                      {pat.medical_history}
                    </td>
                    <td style={{ fontSize: '11px', color: 'var(--color-muted)', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={pat.session_notes}>
                      {pat.session_notes || 'None'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
