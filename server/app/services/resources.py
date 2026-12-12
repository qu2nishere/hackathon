from dataclasses import dataclass

from app.config import Settings
from app.services.ai_image import AiImageDetector
from app.services.ocr import OcrEngine
from app.services.text_classifier import TextClassifier
from app.services.url_checker import UrlChecker


@dataclass
class Resources:
    settings: Settings
    classifier: TextClassifier
    url_checker: UrlChecker
    ocr: OcrEngine
    ai_image: AiImageDetector | None = None

    @classmethod
    def load(cls, settings: Settings) -> "Resources":
        ai_image = AiImageDetector(settings)
        ai_image.preload()  # no-op when the model file is not there yet
        return cls(
            settings=settings,
            classifier=TextClassifier.load(settings),
            url_checker=UrlChecker(settings),
            ocr=OcrEngine(settings),
            ai_image=ai_image,
        )

    async def aclose(self) -> None:
        await self.url_checker.aclose()
