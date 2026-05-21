import json
from datetime import datetime, date
from database.db import get_db_connection

# --- PATIENT CRUD ---

def get_patient_by_phone(phone: str):
    """Retrieves a patient profile by phone number (sanitized to remove whitespace)."""
    clean_phone = phone.replace(" ", "").strip()
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM patients WHERE phone = ? OR phone LIKE ?;", (clean_phone, f"%{clean_phone[-10:]}"))
    row = cursor.fetchone()
    conn.close()
    return dict(row) if row else None

def get_patient_by_id(patient_id: int):
    """Retrieves a patient profile by ID."""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM patients WHERE id = ?;", (patient_id,))
    row = cursor.fetchone()
    conn.close()
    return dict(row) if row else None

def upsert_patient(name: str, phone: str, language_preference: str = 'en'):
    """Inserts a new patient or updates existing patient name/language."""
    clean_phone = phone.replace(" ", "").strip()
    conn = get_db_connection()
    cursor = conn.cursor()
    existing = get_patient_by_phone(clean_phone)
    if existing:
        cursor.execute("""
            UPDATE patients 
            SET name = ?, language_preference = ? 
            WHERE id = ?;
        """, (name, language_preference, existing['id']))
        patient_id = existing['id']
    else:
        cursor.execute("""
            INSERT INTO patients (name, phone, language_preference, medical_history, session_notes) 
            VALUES (?, ?, ?, 'None', 'Newly created via Voice AI Agent');
        """, (name, clean_phone, language_preference))
        patient_id = cursor.lastrowid
    conn.commit()
    conn.close()
    return patient_id

def update_patient_language(patient_id: int, language: str):
    """Saves preferred conversation language to database across sessions."""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("UPDATE patients SET language_preference = ? WHERE id = ?;", (language, patient_id))
    conn.commit()
    conn.close()

# --- DOCTOR CRUD ---

def get_all_doctors():
    """Retrieves list of all doctors and their base settings."""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM doctors;")
    rows = cursor.fetchall()
    conn.close()
    result = []
    for r in rows:
        d = dict(r)
        d['availability'] = json.loads(d['availability'])
        result.append(d)
    return result

def get_doctor_by_name(name: str):
    """Search for doctor by loose name matching (e.g. 'Priya' matches 'Dr. Priya Nair')."""
    conn = get_db_connection()
    cursor = conn.cursor()
    search_term = f"%{name.lower().replace('dr.', '').strip()}%"
    cursor.execute("SELECT * FROM doctors WHERE LOWER(name) LIKE ?;", (search_term,))
    row = cursor.fetchone()
    conn.close()
    if row:
        d = dict(row)
        d['availability'] = json.loads(d['availability'])
        return d
    return None

def get_doctor_by_id(doctor_id: int):
    """Retrieve doctor details by ID."""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM doctors WHERE id = ?;", (doctor_id,))
    row = cursor.fetchone()
    conn.close()
    if row:
        d = dict(row)
        d['availability'] = json.loads(d['availability'])
        return d
    return None

def get_doctor_slots(doctor_id: int, target_date_str: str):
    """
    Returns available slots for a doctor on a specific date YYYY-MM-DD.
    Subtracts already booked slots and filters out past times if target_date is today.
    """
    doctor = get_doctor_by_id(doctor_id)
    if not doctor:
        return []

    base_slots = doctor['availability']

    # Fetch currently active appointments for this doctor on target_date
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT appointment_time 
        FROM appointments 
        WHERE doctor_id = ? AND appointment_date = ? AND status IN ('Booked', 'Rescheduled');
    """, (doctor_id, target_date_str))
    booked_rows = cursor.fetchall()
    conn.close()

    booked_slots = [r['appointment_time'] for r in booked_rows]

    # Filter out slots that are already booked
    available_slots = [slot for slot in base_slots if slot not in booked_slots]

    # If the date is today, filter out past time slots
    today_str = date.today().isoformat()
    if target_date_str == today_str:
        now = datetime.now()
        current_time_str = now.strftime("%I:%M %p")
        filtered_slots = []
        for slot in available_slots:
            try:
                slot_time = datetime.strptime(slot, "%I:%M %p").time()
                current_time = now.time()
                if slot_time > current_time:
                    filtered_slots.append(slot)
            except ValueError:
                filtered_slots.append(slot) # Fallback if time format is odd
        available_slots = filtered_slots

    return available_slots

# --- APPOINTMENT SCHEDULE & CONFLICT ENGINE ---

def book_appointment(patient_id: int, doctor_id: int, appointment_date: str, appointment_time: str):
    """
    Validates availability, resolves conflicts, and creates a booking.
    Returns (success, message_or_appointment_details).
    """
    # 1. Validation: date format and past date prevention
    try:
        booking_date = datetime.strptime(appointment_date, "%Y-%m-%d").date()
        if booking_date < date.today():
            return False, "Cannot book appointments in the past."
    except ValueError:
        return False, f"Invalid date format '{appointment_date}'. Use YYYY-MM-DD."

    # 2. Check if doctor exists
    doctor = get_doctor_by_id(doctor_id)
    if not doctor:
        return False, "Doctor not found."

    # 3. Check patient exists
    patient = get_patient_by_id(patient_id)
    if not patient:
        return False, "Patient not found."

    # 4. Check slot availability
    available_slots = get_doctor_slots(doctor_id, appointment_date)
    # Standardize time string (trim and uppercase)
    clean_time = appointment_time.strip().upper()
    if clean_time not in [s.upper() for s in available_slots]:
        return False, f"Time slot '{appointment_time}' is not available for Dr. {doctor['name']} on {appointment_date}."

    # 5. Prevent double booking for the SAME patient on the same day/time
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT id FROM appointments 
        WHERE patient_id = ? AND appointment_date = ? AND appointment_time = ? AND status IN ('Booked', 'Rescheduled');
    """, (patient_id, appointment_date, clean_time))
    if cursor.fetchone():
        conn.close()
        return False, "You already have another appointment booked at this exact time."

    # 6. Execute booking
    cursor.execute("""
        INSERT INTO appointments (patient_id, doctor_id, appointment_date, appointment_time, status)
        VALUES (?, ?, ?, ?, 'Booked');
    """, (patient_id, doctor_id, appointment_date, clean_time))
    appointment_id = cursor.lastrowid
    conn.commit()
    conn.close()

    return True, {
        "appointment_id": appointment_id,
        "patient_name": patient['name'],
        "doctor_name": doctor['name'],
        "specialty": doctor['specialty'],
        "date": appointment_date,
        "time": clean_time,
        "status": "Booked"
    }

def reschedule_appointment(appointment_id: int, new_date: str, new_time: str):
    """
    Moves an appointment to a new date and time after checking conflicts.
    Returns (success, message).
    """
    # 1. Fetch current appointment details
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM appointments WHERE id = ?;", (appointment_id,))
    appt = cursor.fetchone()
    if not appt:
        conn.close()
        return False, "Appointment not found."
    appt = dict(appt)

    if appt['status'] == 'Cancelled':
        conn.close()
        return False, "Cannot reschedule a cancelled appointment. Please book a new one."

    # 2. Check slots availability for the doctor
    available_slots = get_doctor_slots(appt['doctor_id'], new_date)
    clean_time = new_time.strip().upper()
    if clean_time not in [s.upper() for s in available_slots]:
        conn.close()
        return False, f"Slot '{new_time}' is not available on {new_date}."

    # 3. Update appointment
    cursor.execute("""
        UPDATE appointments 
        SET appointment_date = ?, appointment_time = ?, status = 'Rescheduled' 
        WHERE id = ?;
    """, (new_date, clean_time, appointment_id))
    conn.commit()
    conn.close()

    doctor = get_doctor_by_id(appt['doctor_id'])
    patient = get_patient_by_id(appt['patient_id'])

    return True, {
        "appointment_id": appointment_id,
        "patient_name": patient['name'],
        "doctor_name": doctor['name'],
        "specialty": doctor['specialty'],
        "date": new_date,
        "time": clean_time,
        "status": "Rescheduled"
    }

def cancel_appointment(appointment_id: int):
    """Marks an appointment as Cancelled. Returns (success, message)."""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM appointments WHERE id = ?;", (appointment_id,))
    appt = cursor.fetchone()
    if not appt:
        conn.close()
        return False, "Appointment not found."
    
    cursor.execute("UPDATE appointments SET status = 'Cancelled' WHERE id = ?;", (appointment_id,))
    conn.commit()
    conn.close()

    appt_dict = dict(appt)
    doctor = get_doctor_by_id(appt_dict['doctor_id'])
    return True, f"Appointment on {appt_dict['appointment_date']} with Dr. {doctor['name']} has been successfully cancelled."

def get_patient_appointments(patient_id: int):
    """Retrieves all historical and upcoming bookings for a patient."""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT a.id as appointment_id, d.name as doctor_name, d.specialty, a.appointment_date, a.appointment_time, a.status 
        FROM appointments a
        JOIN doctors d ON a.doctor_id = d.id
        WHERE a.patient_id = ?
        ORDER BY a.appointment_date DESC, a.appointment_time DESC;
    """, (patient_id,))
    rows = cursor.fetchall()
    conn.close()
    return [dict(r) for r in rows]

def get_all_appointments():
    """Gets list of all appointments for visual dashboard rendering."""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT a.id as appointment_id, p.name as patient_name, p.phone as patient_phone, 
               d.name as doctor_name, d.specialty, a.appointment_date, a.appointment_time, a.status
        FROM appointments a
        JOIN patients p ON a.patient_id = p.id
        JOIN doctors d ON a.doctor_id = d.id
        ORDER BY a.appointment_date ASC, a.appointment_time ASC;
    """)
    rows = cursor.fetchall()
    conn.close()
    return [dict(r) for r in rows]

def get_all_patients():
    """Gets list of all patients for memory inspector panel."""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM patients;")
    rows = cursor.fetchall()
    conn.close()
    return [dict(r) for r in rows]
