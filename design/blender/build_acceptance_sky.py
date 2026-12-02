"""Regenerate only the acceptance sky, without touching telescope illustrations."""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from observatory_sky import milky_way

milky_way(Path(__file__).resolve().parents[2] / "public/models/sky_galaxy.jpg")
