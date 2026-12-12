"""Score long conversations window by window.

The extension sends every message below the green line as one text, one message per line. viSoBERT was
trained on single messages and reads at most `max_seq_len` tokens, so a long chat hides the scam: the
newest lines are cut off and the rest is diluted by small talk. Scoring small groups of consecutive lines
and keeping the highest score finds the scam wherever it sits.
"""

from collections.abc import Callable
from dataclasses import dataclass
from statistics import median

from app.services.text_classifier import TextResult

WINDOW_LINES = 3  # consecutive messages read together, so a scam split over a few messages stays whole
WINDOW_STRIDE = 2  # windows overlap by one line
MAX_WINDOWS = 20  # CPU budget per request (about 30 ms a piece on a laptop CPU); the newest lines are kept
MAX_SINGLE_LINES = 40
# Taking the highest of many scores also lifts the noise of harmless chats. A piece counts only when it
# looks like a scam on its own; otherwise the typical (median) score of the pieces stands for the chat.
PIECE_SCAM_MIN = 0.5


@dataclass(frozen=True)
class WindowedResult:
    result: TextResult
    excerpt: str | None  # the window that scored highest, None when the text was scored as a whole
    windows: int  # how many pieces were scored


def split_windows(text: str, size: int = WINDOW_LINES, stride: int = WINDOW_STRIDE,
                  max_windows: int = MAX_WINDOWS) -> list[str]:
    """Groups of consecutive non-empty lines. A text of at most `size` lines stays one piece.
    Windows are aligned to the last line, so the newest messages are always read."""
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    if len(lines) <= size:
        return ["\n".join(lines)] if lines else []
    starts = list(range(len(lines) - size, -1, -stride))[:max_windows]
    if starts[-1] != 0 and len(starts) < max_windows:
        starts.append(0)  # the oldest lines when the stride skipped them
    return ["\n".join(lines[s:s + size]) for s in sorted(starts)]


def pieces_of(text: str) -> list[str]:
    """What the model reads: groups of consecutive lines, and each line on its own when there are several.
    Single lines matter: a scam line next to two lines of small talk still scores lower than alone."""
    windows = split_windows(text)
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    if len(lines) <= 1:
        return windows
    singles = [ln for ln in lines[-MAX_SINGLE_LINES:] if ln not in windows]
    return list(dict.fromkeys([*windows, *singles]))


def predict_windows(predict: Callable[[str], TextResult], text: str) -> WindowedResult | None:
    """Highest-scoring piece; category and confidence come from that piece."""
    pieces = pieces_of(text)
    if not pieces:
        return None
    if len(pieces) == 1:
        return WindowedResult(predict(pieces[0]), None, 1)
    scored = [(predict(p), p) for p in pieces]
    best, excerpt = max(scored, key=lambda s: s[0].scam_probability)
    if best.scam_probability >= PIECE_SCAM_MIN:
        return WindowedResult(best, excerpt, len(pieces))
    typical = float(median(s[0].scam_probability for s in scored))
    return WindowedResult(TextResult(typical, "none", 1 - typical), None, len(pieces))
