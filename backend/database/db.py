import os
import sqlite3
import json

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "clinic.db")

def get_db_connection():
    """Returns a connection to the SQLite database with row factory enabled."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def initialize_database():
    """Creates tables and seeds realistic clinical data if the database is uninitialized."""
    conn = get_db_connection()
    cursor = conn.cursor()

    # Enable foreign keys
    cursor.execute("PRAGMA foreign_keys = ON;")

    # 1. Create Patients Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS patients (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        phone TEXT UNIQUE NOT NULL,
        language_preference TEXT DEFAULT 'en',
        medical_history TEXT,
        session_notes TEXT
    );
    """)

    # 2. Create Doctors Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS doctors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        specialty TEXT NOT NULL,
        availability TEXT NOT NULL -- JSON string of time slots
    );
    """)

    # 3. Create Appointments Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS appointments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        doctor_id INTEGER NOT NULL,
        appointment_date TEXT NOT NULL, -- YYYY-MM-DD
        appointment_time TEXT NOT NULL, -- HH:MM AM/PM
        status TEXT DEFAULT 'Booked',  -- 'Booked', 'Rescheduled', 'Cancelled'
        FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
        FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE
    );
    """)

    # 4. Create Campaigns Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS campaigns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL,             -- 'reminder', 'followup'
        scheduled_time TEXT NOT NULL,   -- YYYY-MM-DD HH:MM
        status TEXT DEFAULT 'Pending'   -- 'Pending', 'Active', 'Completed'
    );
    """)

    # Check if database is empty to seed initial files
    cursor.execute("SELECT COUNT(*) FROM doctors;")
    if cursor.fetchone()[0] == 0:
        print("Seeding initial database data...")

        # Seed Doctors
        doctors_data = [
            ("Dr. Ananya Pillai", "Pediatrics", json.dumps(["09:00 AM", "10:30 AM", "11:30 AM", "02:00 PM", "03:30 PM", "04:30 PM"])),
            ("Dr. Rohan Sharma", "Cardiology", json.dumps(["10:00 AM", "11:00 AM", "01:30 PM", "03:00 PM", "04:00 PM", "05:00 PM"])),
            ("Dr. Priya Nair", "General Physician", json.dumps(["09:30 AM", "10:30 AM", "11:30 AM", "02:30 PM", "03:30 PM", "04:30 PM"]))
        ]
        cursor.executemany("INSERT INTO doctors (name, specialty, availability) VALUES (?, ?, ?);", doctors_data)

        # Seed Patients
        patients_data = [
            ("Rajesh Kumar", "+919876543210", "hi", "Hypertension", "Prefers Hindi. Always double-checks doctor details. Prefers afternoon slots."),
            ("Subramanian Iyer", "+919876543211", "ta", "Type 2 Diabetes", "Prefers Tamil. Requests detailed confirmations. Prefers morning slots."),
            ("Emily Watson", "+919876543212", "en", "Seasonal Allergies", "Prefers English. Has a fast conversational pace. Prefers morning slots.")
        ]
        cursor.executemany("INSERT INTO patients (name, phone, language_preference, medical_history, session_notes) VALUES (?, ?, ?, ?, ?);", patients_data)

        # Commit seeding changes
        conn.commit()

        # Retrieve seeded ids to schedule initial appointments
        cursor.execute("SELECT id FROM patients WHERE phone = '+919876543210'")
        p_rajesh = cursor.fetchone()[0]
        cursor.execute("SELECT id FROM patients WHERE phone = '+919876543211'")
        p_subbu = cursor.fetchone()[0]
        cursor.execute("SELECT id FROM doctors WHERE name = 'Dr. Rohan Sharma'")
        d_rohan = cursor.fetchone()[0]
        cursor.execute("SELECT id FROM doctors WHERE name = 'Dr. Ananya Pillai'")
        d_ananya = cursor.fetchone()[0]

        # Seed Appointments
        # To make it realistic, some appointments are active
        appointments_data = [
            (p_rajesh, d_rohan, "2026-05-22", "10:00 AM", "Booked"),
            (p_subbu, d_ananya, "2026-05-23", "09:00 AM", "Booked")
        ]
        cursor.executemany("INSERT INTO appointments (patient_id, doctor_id, appointment_date, appointment_time, status) VALUES (?, ?, ?, ?, ?);", appointments_data)

        # Seed Campaigns
        campaigns_data = [
            ("Rajesh Cardiology Scan Reminder", "reminder", "2026-05-21 15:00", "Pending"),
            ("Subramanian Pediatric Follow-up", "followup", "2026-05-21 16:30", "Pending")
        ]
        cursor.executemany("INSERT INTO campaigns (name, type, scheduled_time, status) VALUES (?, ?, ?, ?);", campaigns_data)

        conn.commit()
        print("Database seeded successfully!")

    conn.close()

if __name__ == "__main__":
    initialize_database()
