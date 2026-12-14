"""Odsłuch nagrań lokalnym Whisperem (bez wysyłania). Wymaga faster-whisper i modelu w pamięci podręcznej."""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from faster_whisper import WhisperModel


def decode(path: Path) -> np.ndarray:
    """ffmpeg zamiast PyAV: wbudowany dekoder faster-whisper zależy od konkretnej wersji PyAV."""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-f", "s16le", "-ac", "1", "-ar", "16000", "-"],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768


folder, out = Path(sys.argv[1]), Path(sys.argv[2])
model = WhisperModel("large-v3-turbo", device="cpu", compute_type="int8", local_files_only=True)
heard = {}
for wav in sorted(folder.glob("*.wav")):
    segments, _ = model.transcribe(decode(wav), language="ja", beam_size=5)
    heard[wav.stem] = "".join(s.text for s in segments).strip()
out.write_text(json.dumps(heard, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
