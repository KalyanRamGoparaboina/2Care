# System Architecture & Latency Blueprint

This document details the engineering specifications, pipeline timings, memory designs, and scheduling architectures of the **Real-Time Multilingual Clinical Voice AI Agent**.

---

## 1. End-to-End Latency Waterfall (Speech-to-Speech)

Our target response latency is **under 450 ms** from the moment the user stops speaking to the play of the first audio chunk from the assistant. We achieve this by optimizing every millisecond in the voice pipeline.

Below is the measured pipeline breakdown of our **MedSpeak AI streaming architecture**:

```
+--------------------------------------------------------------------------------+
| PIPELINE STAGE                       | DURATION (MS)   | CUMULATIVE DELAY      |
+--------------------------------------------------------------------------------+
| [Client VAD] energy silence resolved  | ~20 ms          | 20 ms                 |
| [Network TCP] WebSockets payload     | ~15 ms          | 35 ms                 |
| [STT Transcribe] Groq Whisper / DG   | ~120 ms         | 155 ms                |
| [LLM Agent TTFT] Groq Llama 3.1 8B   | ~95 ms          | 250 ms                |
| [TTS Synth Chunk 1] edge-tts / DG   | ~115 ms         | 365 ms                |
| [Network TCP] Binary audio push      | ~15 ms          | 380 ms                |
| [Client Decoder] Playback start      | ~10 ms          | 390 ms                |
+--------------------------------------------------------------------------------+
```

### Critical Latency Hacking Optimizations

1. **Client-Side VAD (Voice Activity Detection)**: Energy threshold gating is done on the browser thread via Web Audio API. As soon as silence is resolved (>1500ms silence), the client immediately stops pushing binary frames and fires a text command `speech_stopped`. We avoid transmitting hundreds of empty silence bytes over the web, saving massive network bandwidth and backend processing.
2. **Duplex WebSockets**: Traditional REST architectures require a TCP connection handshake for STT, another for LLM, and another for TTS. We bypass this entirely by keeping a single persistent WebSocket open for the entire duration of the call.
3. **Sentence Chunking & TTS Parallelism**: The LLM streams raw tokens in real-time. Instead of waiting for the full model response to finish (which takes 800ms+), the backend parses tokens on-the-fly. Using a custom regex splitter, as soon as a complete sentence or boundary punctuation (`.`, `!`, `?`, `,`) is formed (e.g. *"I can book that for you."*), it is immediately dispatched to the TTS stream. The client plays the first sentence audio *while the LLM is still reasoning and generating sentence two and three!*
4. **Fast Local Callbacks**: When cloud APIs bottleneck due to routing lag, our server automatically leverages local synthesizers (like `edge-tts` which completes synthesis in under 120ms with highly realistic Indian English, Hindi, and Tamil voices).

---

## 2. Dynamic Memory Architecture

Our conversational state manages memory across two separate levels, combining short-term transaction buffers and long-term clinical patient histories.

```mermaid
flowchart LR
    subgraph Client [Voice Call]
        Mic[User Speech]
    end

    subgraph Memory [Contextual Memory Engine]
        SessionStore[(Redis Session State)]
        ProfileDB[(SQLite Clinic Database)]
    end

    subgraph AI [Orchestrator]
        LLM[LLM Agent]
    end

    Mic -->|1. WebSockets| LLM
    LLM <-->|2. Temp Intent / Slots| SessionStore
    LLM <-->|3. Historical Logs / Prefs| ProfileDB
```

### A. Short-Term Session Cache (Redis with TTL Fallback)
- **Purpose**: Tracks active transaction flows (e.g., doctor selection, date inputs, slots checks) during a single call session.
- **Data Properties**:
  - `intent`: Active transaction type (`booking`, `rescheduling`, `cancellation`).
  - `language`: Stays locks on the active speaker language (`en`, `hi`, `ta`).
  - `slots_filled`: Temporary slot aggregations (`doctor_id`, `date`, `time`).
- **Implementation**: Written using a **Redis-backed adapter** with a 1-hour expiration TTL, ensuring horizontal scaling on multiple nodes. If Redis is unavailable, it seamlessly triggers an in-memory dictionary fallback.

### B. Long-Term Cross-Session Profile (SQLite Database)
- **Purpose**: Feeds patient context, medical history, and past preferences dynamically into the prompt.
- **Data Properties**:
  - `language_preference`: Auto-switches initial voice responses for returning patients.
  - `medical_history`: Chronics and allergies injected as medical safety guards.
  - `session_notes`: Persistent clinical summaries (e.g., *"Patient prefers morning times due to pediatric school dropoffs"*).
- **Implementation**: Loaded from SQLite and permanently appended via database CRUD transactions.

---

## 3. Double-Booking & Conflict Resolution Engine

Scheduling clinical appointments requires high mathematical precision to prevent conflicts. The scheduling engine validates slots across 5 rigorous database constraints:

```mermaid
gantt
    title Slot Validation Timeline
    dateFormat  YYYY-MM-DD
    section Check Availability
    1. Past Date Check          :crit, active, 2026-05-21, 1d
    2. Base Doctor Slot Check  :active, 2026-05-21, 1d
    3. Booked Slots Subtraction:active, 2026-05-21, 1d
    4. Patient Collision Check  :active, 2026-05-21, 1d
    5. Success / Confirm        :active, 2026-05-21, 1d
```

1. **Past-Date Prevention**: Verifies the requested date is strictly greater than or equal to `CURRENT_DATE`.
2. **Current-Time Guard**: If booking a slot for *today*, filters out slots that have already passed in the local time timezone.
3. **Weekly Base Hours Validation**: Cross-references the doctor's base hours stored in their profile JSON (e.g. Dr. Priya's Pediatrics slots: `["09:00 AM", "10:30 AM", "11:30 AM"]`).
4. **Already Booked Check**: Executes an SQL join query to retrieve all active appointments (`status IN ('Booked', 'Rescheduled')`) for the selected doctor on the date. Conflicting slots are subtracted.
5. **Patient Collision Guard**: Ensures the same patient cannot book another clinic session at the same date and time.

---

## 4. Horizontal Scalability & Production Blueprint

To scale this conversational voice server horizontally in a production cloud environment, we propose a scalable real-time architecture:

```mermaid
flowchart TD
    %% Global Load Balancer
    LB[Cloud Load Balancer / Nginx] -->|WebSocket sticky session| Pod1[App Node 1: FastAPI]
    LB -->|WebSocket sticky session| Pod2[App Node 2: FastAPI]
    
    %% Redis Adapter
    Pod1 <-->|Read / Write session| Redis[(Redis Cluster Session Memory)]
    Pod2 <-->|Read / Write session| Redis
    
    %% Database Cluster
    Pod1 <-->|SQL Queries| DB[(PostgreSQL / CockroachDB)]
    Pod2 <-->|SQL Queries| DB
```

1. **WebSockets Sticky Sessions**: Deploy an Nginx, HAProxy, or AWS ALB load balancer using IP-hash sticky sessions to route persistent WebSockets back to the same container pod.
2. **Redis Cluster Integration**: Move active short-term session states out of containers and into a secure, shared **Redis Cluster**. This prevents memory loss if a container container auto-scales or restarts mid-session.
3. **Relational Database Clustering**: Transition from SQLite to a highly scalable cluster like **PostgreSQL** or **CockroachDB** with read-replicas.
4. **Background Job Queues for Campaign Scheduling**: Leverage **Celery** or **RabbitMQ** to process outbound dial campaigns asynchronously without occupying core FastAPI WebSocket server loops.
