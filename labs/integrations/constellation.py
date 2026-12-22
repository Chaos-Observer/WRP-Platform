"""Compatibility import for existing lab clients. Runtime belongs to WRP."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'WRP'))
from wrp_runtime.constellation import *
