from dataclasses import dataclass

from app.config import Settings
from app.services.ocr import OcrEngine
from app.services.text_classifier import TextClassifier
from app.services.url_checker import UrlChecker


@dataclass
class Resources:
    settings: Settings
    classifier: TextClassifier
    url_checker: UrlChecker
    ocr: OcrEngine

    @classmethod
    def load(cls, settings: Settings) -> "Resources":
        return cls(
            settings=settings,
            classifier=TextClassifier.load(settings),
            url_checker=UrlChecker(settings),
            ocr=OcrEngine(settings),
        )

    async def aclose(self) -> None:
        await self.url_checker.aclose()
