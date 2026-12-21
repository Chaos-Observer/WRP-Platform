"""Compatibility import for existing lab clients. Runtime belongs to WRP."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'WRP'))
if __name__ == '__main__':
    import runpy
    runpy.run_module('wrp_runtime.cluster_live',run_name='__main__')
else:
    from wrp_runtime.cluster_live import *
