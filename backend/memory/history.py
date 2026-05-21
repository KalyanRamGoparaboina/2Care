from database.crud import get_patient_by_phone, get_patient_appointments, get_db_connection

def get_patient_context(phone: str) -> dict:
    """
    Assembles a complete patient profile history to feed as context 
    into the agentic LLM prompt template, ensuring long-term memory access.
    """
    patient = get_patient_by_phone(phone)
    if not patient:
        return {
            "exists": False,
            "name": "Unknown Patient",
            "language_preference": "en",
            "medical_history": "None",
            "history_notes": "",
            "appointments": []
        }

    # Fetch appointments history
    appointments = get_patient_appointments(patient['id'])

    return {
        "exists": True,
        "patient_id": patient['id'],
        "name": patient['name'],
        "language_preference": patient['language_preference'],
        "medical_history": patient['medical_history'] or "None",
        "history_notes": patient['session_notes'] or "",
        "appointments": appointments
    }

def append_patient_session_notes(patient_id: int, new_note: str):
    """
    Saves context updates to the SQLite database permanently, 
    carrying notes across sessions (e.g. 'Prefers mornings', 'Allergic to Aspirin').
    """
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # Get current notes
    cursor.execute("SELECT session_notes FROM patients WHERE id = ?;", (patient_id,))
    row = cursor.fetchone()
    
    current_notes = row[0] if row and row[0] else ""
    if current_notes:
        updated_notes = f"{current_notes} | {new_note}"
    else:
        updated_notes = new_note

    cursor.execute("UPDATE patients SET session_notes = ? WHERE id = ?;", (updated_notes, patient_id))
    conn.commit()
    conn.close()
    return updated_notes
