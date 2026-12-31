"""Listen to one audio file and print the top Discogs400 style scores.

Local evaluation only. The models are CC BY-NC-SA and are not part of the shipped app.
One absolute path per stdin line. One JSON object per stdout line.
"""

import json
import os
import sys
from pathlib import Path

import numpy as np

import essentia

essentia.log.infoActive = False
essentia.log.warningActive = False

from essentia.standard import MonoLoader, TensorflowPredict2D, TensorflowPredictEffnetDiscogs

MODEL_DIR = Path(os.environ.get("ESSENTIA_MODEL_DIR", "")).expanduser()
META = MODEL_DIR / "genre_discogs400-discogs-effnet-1.json"
EMBEDDING = MODEL_DIR / "discogs-effnet-bs64-1.pb"
HEAD = MODEL_DIR / "genre_discogs400-discogs-effnet-1.pb"

if not META.is_file() or not EMBEDDING.is_file() or not HEAD.is_file():
    print(json.dumps({"error": "unavailable"}), flush=True)
    raise SystemExit(0)

LABELS = json.loads(META.read_text())["classes"]
embedding_model = TensorflowPredictEffnetDiscogs(graphFilename=str(EMBEDDING), output="PartitionedCall:1")
genre_model = TensorflowPredict2D(
    graphFilename=str(HEAD),
    input="serving_default_model_Placeholder",
    output="PartitionedCall:0",
)


def focus(audio):
    """The middle 45 seconds. A full track makes the listener too slow to answer."""
    window = 45 * 16000
    if len(audio) <= window:
        return audio
    start = (len(audio) - window) // 2
    return audio[start:start + window]


def classify(path: str) -> dict:
    audio = MonoLoader(filename=path, sampleRate=16000, resampleQuality=4)()
    if audio is None or len(audio) < 16000:
        return {"labels": []}
    audio = focus(audio)
    embeddings = embedding_model(audio)
    if embeddings is None or len(embeddings) == 0:
        return {"labels": []}
    predictions = np.asarray(genre_model(embeddings), dtype=np.float32)
    scores = predictions.mean(axis=0) if predictions.ndim == 2 else predictions
    top = np.argsort(scores)[::-1][:8]
    return {
        "labels": [{"label": LABELS[int(index)], "score": round(float(scores[index]), 4)} for index in top],
    }


def main() -> None:
    for line in sys.stdin:
        path = line.strip()
        if not path:
            continue
        try:
            payload = classify(path)
        except Exception:
            payload = {"error": "failed"}
        print(json.dumps(payload), flush=True)


if __name__ == "__main__":
    main()
