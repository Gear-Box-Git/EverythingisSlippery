"""The list of sounds. Each one is a function that makes variant number v."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

import numpy as np

SOUNDS: dict[str, "Sound"] = {}


@dataclass
class Sound:
    make: Callable[[int, np.random.Generator], np.ndarray]
    variants: int
    lufs: float
    group: str
    loop: bool


def sound(id: str, variants: int = 1, lufs: float = -18, group: str = "effects", loop: bool = False):
    def add(make):
        SOUNDS[id] = Sound(make, variants, lufs, group, loop)
        return make

    return add
