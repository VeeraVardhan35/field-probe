import json
import queue
import threading
from typing import Any

_listeners_lock = threading.Lock()
_listeners: list[queue.Queue] = []


def subscribe() -> queue.Queue:
    q: queue.Queue = queue.Queue()
    with _listeners_lock:
        _listeners.append(q)
    return q


def unsubscribe(q: queue.Queue) -> None:
    with _listeners_lock:
        try:
            _listeners.remove(q)
        except ValueError:
            pass


def publish_reading_stored(payload: dict[str, Any]) -> None:
    """Notify SSE subscribers that a reading was stored (in-process only)."""
    line = json.dumps(payload)
    with _listeners_lock:
        for q in _listeners:
            try:
                q.put_nowait(line)
            except Exception:
                pass
