"""Keep the text model on the newest version of HF_MODEL_REPO @ HF_MODEL_REVISION while the server runs.

Every HF_AUTO_UPDATE_MINUTES: compare the commit on the Hub with the commit of the files in MODEL_DIR.
When they differ, download the changed files, load the new model and swap it into Resources. The old
model keeps serving until the new one has loaded; if the new one fails to load, the old one stays.
The first check runs right after startup, so a server that starts with an empty MODEL_DIR serves
rules-only until the model arrives. Spec: document/model-sync.md."""

import asyncio
import logging
from pathlib import Path

from app.services.resources import Resources
from app.services.text_classifier import TextClassifier, download_model, local_commit, remote_commit

log = logging.getLogger("scamshield.model")


class ModelUpdater:
    def __init__(self, res: Resources):
        self.res = res
        s = res.settings
        self.repo, self.revision, self.token = s.hf_model_repo, s.hf_model_revision, s.hf_token
        self.model_dir = Path(s.model_dir)
        self.interval_s = max(1, s.hf_auto_update_minutes) * 60
        # Loading after a download must never trigger another download.
        self.load_settings = s.model_copy(update={"hf_download_on_start": False})
        self._lock = asyncio.Lock()

    async def check_once(self) -> bool:
        """Return True when a new model was loaded."""
        async with self._lock:
            try:
                remote = await asyncio.to_thread(remote_commit, self.repo, self.revision, self.token)
            except Exception as e:  # network, 429, unknown tag: try again next round
                log.warning("model_update_check_failed error=%s", type(e).__name__)
                return False
            local = local_commit(self.model_dir)
            if remote == local and self.res.classifier.ready:
                return False
            log.info("model_update_found remote=%s local=%s", remote[:7], (local or "none")[:7])
            try:
                # Pin the exact commit so a push during the download cannot mix two versions.
                await asyncio.to_thread(download_model, self.repo, self.model_dir, remote, self.token,
                                        self.load_settings.onnx_precision == "fp32")
            except Exception as e:
                log.warning("model_update_download_failed error=%s", type(e).__name__)
                return False
            new = await asyncio.to_thread(TextClassifier.load, self.load_settings)
            if not new.ready:
                log.warning("model_update_load_failed commit=%s, keeping %s", remote[:7],
                            self.res.classifier.version)
                return False
            old = self.res.classifier.version
            self.res.classifier = new  # one attribute swap; running requests keep the model they started with
            log.info("model_updated %s -> %s commit=%s", old, new.version, remote[:7])
            return True

    async def run(self) -> None:
        log.info("model_auto_update repo=%s revision=%s every=%ss", self.repo, self.revision or "main",
                 self.interval_s)
        while True:
            await self.check_once()
            await asyncio.sleep(self.interval_s)
