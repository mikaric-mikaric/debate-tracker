"""Turns a recording into text with Whisper, on this computer. Started by server.js.

  python transcribe.py --check            is everything installed?
  python transcribe.py --download         download the speech model now
  python transcribe.py <file> [language]  transcribe; prints one JSON object per line
"""
import json
import os
import sys
from pathlib import Path

DATA = Path(os.environ.get("DATA_DIR") or Path(__file__).parent / "data")
MODEL = os.environ.get("TRANSCRIBE_MODEL") or "small"
MAX_MINUTES = float(os.environ.get("TRANSCRIBE_MAX_MINUTES") or 30)

# Keep the model next to the app's other data, not in the home folder. This must be set before the package is loaded.
os.environ.setdefault("HF_HOME", str(DATA / "models"))
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")


def say(**values):
    print(json.dumps(values), flush=True)


def load():
    folder = DATA / "models"
    folder.mkdir(parents=True, exist_ok=True)
    from faster_whisper import WhisperModel

    # Use the saved model without going online; download it only the first time
    for local in (True, False):
        try:
            return WhisperModel(MODEL, device="cpu", compute_type="int8", download_root=str(folder), local_files_only=local)
        except Exception:
            if not local:
                raise


def main(args):
    if args[:1] == ["--check"]:
        import faster_whisper  # noqa: F401
        return
    if args[:1] == ["--download"]:
        load()
        print(f'The "{MODEL}" model is ready.')
        return

    from faster_whisper.audio import decode_audio

    try:
        audio = decode_audio(args[0], sampling_rate=16000)
    except Exception:
        return say(error="This file could not be read as audio or video.")
    seconds = len(audio) / 16000
    if seconds < 1:
        return say(error="This recording has no sound.")
    if seconds > MAX_MINUTES * 60:
        return say(error=f"This recording is longer than {MAX_MINUTES:g} minutes. Cut it to one speech.")

    language = args[1] if len(args) > 1 else None
    segments, info = load().transcribe(audio, language=language, beam_size=5, vad_filter=True, condition_on_previous_text=False)
    paragraphs, last_end = [], None
    for s in segments:
        text = s.text.strip()
        if text:
            # A new paragraph after a pause, or at the end of a sentence once a paragraph gets long
            long = paragraphs and len(paragraphs[-1]) > 500 and paragraphs[-1][-1] in ".?!"
            if not paragraphs or s.start - last_end > 1.5 or long:
                paragraphs.append(text)
            else:
                paragraphs[-1] += " " + text
            last_end = s.end
        say(progress=round(min(1, s.end / seconds), 3))
    if not paragraphs:
        return say(error="No speech was found in this recording.")
    say(text="\n\n".join(paragraphs), language=info.language, seconds=round(seconds))


if __name__ == "__main__":
    main(sys.argv[1:])
