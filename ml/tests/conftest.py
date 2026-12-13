import sys
from pathlib import Path

# Permite `python -m pytest ml` desde la raíz sin instalar el paquete.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
