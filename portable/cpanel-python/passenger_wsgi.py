"""
cPanel Passenger WSGI entrypoint for ayudaecuador.online lightweight Python bridge.

Exact cPanel "Setup Python App" mapping:
  - Python version:            3.11+ (recommended)
  - Application root:          ayuda_python_bridge
  - Application URL:           https://py.ayudaecuador.online  (or /py)
  - Application startup file:  passenger_wsgi.py
  - Application Entry point:   application
"""

import os
import sys

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from app import application  # noqa: E402,F401
