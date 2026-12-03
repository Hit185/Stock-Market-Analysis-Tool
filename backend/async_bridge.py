"""Single persistent background asyncio loop bridge for Flask/Dash worker threads."""

from __future__ import annotations

import asyncio
import threading
from collections.abc import Coroutine
from typing import Any, TypeVar

T = TypeVar("T")

_loop_lock = threading.Lock()
_loop: asyncio.AbstractEventLoop | None = None
_thread: threading.Thread | None = None


def _ensure_loop() -> asyncio.AbstractEventLoop:
    global _loop, _thread
    if _loop is not None and _loop.is_running():
        return _loop
    with _loop_lock:
        if _loop is not None and _loop.is_running():
            return _loop
        ready = threading.Event()

        def _runner() -> None:
            global _loop
            new_loop = asyncio.new_event_loop()
            asyncio.set_event_loop(new_loop)
            _loop = new_loop
            ready.set()
            new_loop.run_forever()

        _thread = threading.Thread(target=_runner, name="tradepulse-async-loop", daemon=True)
        _thread.start()
        ready.wait(timeout=5.0)
        assert _loop is not None
        return _loop


def run_coro(coro: Coroutine[Any, Any, T], timeout: float = 20.0) -> T:
    """Execute an async coroutine safely on the persistent event loop from sync code."""
    loop = _ensure_loop()
    future = asyncio.run_coroutine_threadsafe(coro, loop)
    return future.result(timeout=timeout)
