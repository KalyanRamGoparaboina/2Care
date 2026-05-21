import os
import json
import redis
from typing import Dict, Any, Optional

REDIS_URL = os.environ.get("REDIS_URL", "")

class SessionMemory:
    """
    Manages active voice session states. Automatically falls back to in-memory 
    caching if Redis is unavailable or unconfigured, implementing the bonus.
    """
    def __init__(self):
        self.redis_client = None
        self.local_store: Dict[str, Dict[str, Any]] = {}
        
        if REDIS_URL:
            try:
                self.redis_client = redis.from_url(REDIS_URL, decode_responses=True)
                # Quick test connection
                self.redis_client.ping()
                print("[Memory] Redis session storage connected successfully!")
            except Exception as e:
                print(f"[Memory] Redis connection failed, using in-memory fallback. Error: {e}")
                self.redis_client = None
        else:
            print("[Memory] Redis unconfigured, using standard in-memory storage.")

    def _get_key(self, session_id: str) -> str:
        return f"clinical_session:{session_id}"

    def get(self, session_id: str) -> Dict[str, Any]:
        """Retrieves session state dictionary. Returns empty dict if not found."""
        if self.redis_client:
            try:
                data = self.redis_client.get(self._get_key(session_id))
                if data:
                    return json.loads(data)
            except Exception as e:
                print(f"[Memory] Redis read error: {e}. Reading local fallback.")
        
        return self.local_store.get(session_id, {})

    def set(self, session_id: str, state: Dict[str, Any], ttl: int = 3600) -> None:
        """Saves session state with a default Time-To-Live (TTL) of 1 hour."""
        # Clean state keys to verify json serializability
        serializable_state = {k: v for k, v in state.items()}
        
        if self.redis_client:
            try:
                self.redis_client.setex(
                    self._get_key(session_id),
                    ttl,
                    json.dumps(serializable_state)
                )
                return
            except Exception as e:
                print(f"[Memory] Redis write error: {e}. Writing to local store.")
        
        self.local_store[session_id] = serializable_state

    def update(self, session_id: str, updates: Dict[str, Any], ttl: int = 3600) -> Dict[str, Any]:
        """Updates specific fields inside a session state."""
        current = self.get(session_id)
        current.update(updates)
        self.set(session_id, current, ttl)
        return current

    def delete(self, session_id: str) -> None:
        """Evicts session state."""
        if self.redis_client:
            try:
                self.redis_client.delete(self._get_key(session_id))
                return
            except Exception as e:
                print(f"[Memory] Redis delete error: {e}.")
        
        if session_id in self.local_store:
            del self.local_store[session_id]

# Singleton instance for imports
session_memory = SessionMemory()
