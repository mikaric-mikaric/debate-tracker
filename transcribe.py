"""Turns a recording into text with Whisper, on this computer. Started by server.js.

  python transcribe.py --check            is everything installed?
  python transcribe.py --download         download the speech model now
  python transcribe.py <file> [language]  transcribe; prints one JSON object per line
"""
import json
import os
import sys
import traceback
from pathlib import Path

DATA = Path(os.environ.get("DATA_DIR") or Path(__file__).parent / "data")
MODEL = os.environ.get("TRANSCRIBE_MODEL") or "small"
MAX_MINUTES = float(os.environ.get("TRANSCRIBE_MAX_MINUTES") or 30)

# Keep the model next to the app's other data, not in the home folder. This must be set before the package is loaded.
os.environ.setdefault("HF_HOME", str(DATA / "models"))
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")


def say(**values):
    print(json.dumps(values), flush=True)


class Problem(Exception):
    """A reason that the person who uploads may see."""


def load():
    """Gives the speech model. If that fails, it raises Problem with a message for the person who uploads."""
    folder = DATA / "models"
    folder.mkdir(parents=True, exist_ok=True)
    from faster_whisper import WhisperModel, download_model

    path = MODEL
    if not os.path.isdir(MODEL):
        # Use the saved model without going online; download it only if it is missing or incomplete
        try:
            path = download_model(MODEL, cache_dir=str(folder), local_files_only=True)
        except ValueError as e:
            if "Invalid model size" in str(e):
                raise Problem("The setting TRANSCRIBE_MODEL has an unknown model name. Ask an admin to correct it.") from e
            path = None
        except Exception:
            path = None
        if not path or not (Path(path) / "model.bin").is_file():
            try:
                path = download_model(MODEL, cache_dir=str(folder))
            except Exception as e:
                raise Problem("The speech model could not be downloaded. Try again later, or ask an admin to check the server log.") from e
    try:
        return WhisperModel(path, device="cpu", compute_type="int8")
    except Exception as e:
        raise Problem("The speech model could not be started. The server may have too little free memory. Ask an admin to check the server log.") from e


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
    try:
        model = load()
    except Problem as e:
        traceback.print_exc()  # the full reason, for the server log
        return say(error=str(e))
    # Words the app expects in this speech, such as the motion and names; the model then gets them right more often
    hints = os.environ.get("SPEECH_HINTS") or None
    segments, info = model.transcribe(
        audio, language=language, beam_size=5, vad_filter=True, condition_on_previous_text=False, hotwords=hints
    )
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
