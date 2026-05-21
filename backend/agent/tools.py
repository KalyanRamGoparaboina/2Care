import json
from database import crud

def search_doctor(name: str) -> str:
    """Finds a doctor's ID, specialty, and base availability slots by name search."""
    doc = crud.get_doctor_by_name(name)
    if not doc:
        return f"No doctor found matching the name '{name}'."
    return json.dumps({
        "doctor_id": doc["id"],
        "name": doc["name"],
        "specialty": doc["specialty"],
        "slots": doc["availability"]
    })

def check_slots(doctor_id: int, date_str: str) -> str:
    """Returns a list of open (unbooked) slots for a doctor on a specific date (YYYY-MM-DD)."""
    slots = crud.get_doctor_slots(doctor_id, date_str)
    if not slots:
        return f"Dr. {doctor_id} has no available slots on {date_str} (they might be fully booked or it's in the past)."
    return json.dumps({
        "doctor_id": doctor_id,
        "date": date_str,
        "available_slots": slots
    })

def book_appointment(patient_id: int, doctor_id: int, date_str: str, time_str: str) -> str:
    """Books a clinical appointment. Validates slot and double bookings."""
    success, res = crud.book_appointment(patient_id, doctor_id, date_str, time_str)
    if not success:
        return f"Booking Failed: {res}"
    return f"Booking Confirmed! Appointment details: {json.dumps(res)}"

def reschedule_appointment(appointment_id: int, new_date_str: str, new_time_str: str) -> str:
    """Reschedules an active appointment to a new date and time."""
    success, res = crud.reschedule_appointment(appointment_id, new_date_str, new_time_str)
    if not success:
        return f"Reschedule Failed: {res}"
    return f"Reschedule Confirmed! Updated details: {json.dumps(res)}"

def cancel_appointment(appointment_id: int) -> str:
    """Cancels an existing clinical appointment by ID."""
    success, message = crud.cancel_appointment(appointment_id)
    if not success:
        return f"Cancellation Failed: {message}"
    return f"Cancellation Confirmed! {message}"

def get_patient_history(phone: str) -> str:
    """Retrieves patient medical issues, notes, and past appointments."""
    patient = crud.get_patient_by_phone(phone)
    if not patient:
        return f"No patient profile found for phone number {phone}."
    
    appts = crud.get_patient_appointments(patient["id"])
    return json.dumps({
        "patient_id": patient["id"],
        "name": patient["name"],
        "phone": patient["phone"],
        "language_preference": patient["language_preference"],
        "medical_history": patient["medical_history"],
        "notes": patient["session_notes"],
        "appointment_history": appts
    })

# JSON Schemas for Tool Declarations (Groq/OpenAI compatible)
AVAILABLE_TOOLS = [
    {
        "name": "search_doctor",
        "description": "Finds doctor details by their name (e.g. 'Priya' or 'pediatrician'). Use this first to get the doctor_id.",
        "parameters": {
            "type": "object",
            "properties": {
                "name": {"type": "string", "description": "Doctor's name or department specialty"}
            },
            "required": ["name"]
        }
    },
    {
        "name": "check_slots",
        "description": "Checks available times for a doctor (by doctor_id) on a specific date (YYYY-MM-DD).",
        "parameters": {
            "type": "object",
            "properties": {
                "doctor_id": {"type": "integer", "description": "Unique ID of the doctor"},
                "date_str": {"type": "string", "description": "Date in YYYY-MM-DD format"}
            },
            "required": ["doctor_id", "date_str"]
        }
    },
    {
        "name": "book_appointment",
        "description": "Books a new clinical appointment.",
        "parameters": {
            "type": "object",
            "properties": {
                "patient_id": {"type": "integer", "description": "Unique ID of the patient"},
                "doctor_id": {"type": "integer", "description": "Unique ID of the doctor"},
                "date_str": {"type": "string", "description": "Date in YYYY-MM-DD format"},
                "time_str": {"type": "string", "description": "Time slot (e.g., '10:30 AM')"}
            },
            "required": ["patient_id", "doctor_id", "date_str", "time_str"]
        }
    },
    {
        "name": "reschedule_appointment",
        "description": "Reschedules an existing appointment to a new date and time.",
        "parameters": {
            "type": "object",
            "properties": {
                "appointment_id": {"type": "integer", "description": "Unique ID of the appointment to change"},
                "new_date_str": {"type": "string", "description": "New date in YYYY-MM-DD format"},
                "new_time_str": {"type": "string", "description": "New time slot (e.g., '11:00 AM')"}
            },
            "required": ["appointment_id", "new_date_str", "new_time_str"]
        }
    },
    {
        "name": "cancel_appointment",
        "description": "Cancels an existing clinical appointment.",
        "parameters": {
            "type": "object",
            "properties": {
                "appointment_id": {"type": "integer", "description": "Unique ID of the appointment"}
            },
            "required": ["appointment_id"]
        }
    },
    {
        "name": "get_patient_history",
        "description": "Fetches a patient's historical appointments and clinic notes by phone number.",
        "parameters": {
            "type": "object",
            "properties": {
                "phone": {"type": "string", "description": "Contact number"}
            },
            "required": ["phone"]
        }
    }
]

def execute_tool_by_name(name: str, args: dict) -> str:
    """Routes tool execution requests to the correct Python function."""
    print(f"[Tool Execution] Running '{name}' with args: {args}")
    try:
        if name == "search_doctor":
            return search_doctor(args["name"])
        elif name == "check_slots":
            return check_slots(args["doctor_id"], args["date_str"])
        elif name == "book_appointment":
            return book_appointment(args["patient_id"], args["doctor_id"], args["date_str"], args["time_str"])
        elif name == "reschedule_appointment":
            return reschedule_appointment(args["appointment_id"], args["new_date_str"], args["new_time_str"])
        elif name == "cancel_appointment":
            return cancel_appointment(args["appointment_id"])
        elif name == "get_patient_history":
            return get_patient_history(args["phone"])
        else:
            return f"Unknown tool name '{name}'."
    except Exception as e:
        return f"Error executing tool '{name}': {str(e)}"
