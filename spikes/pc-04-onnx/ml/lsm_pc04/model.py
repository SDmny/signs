"""GRU bidireccional pequeña: lee 64 cuadros de 381 rasgos y da una probabilidad por clase."""

from __future__ import annotations

import numpy as np
import torch
from torch import nn

from .features import FEATURES, FRAMES


class PhraseGRU(nn.Module):
    """Estandariza (media y desviación guardadas dentro del modelo), proyecta, GRU de ida y vuelta y promedio."""

    def __init__(self, n_classes: int, mean: np.ndarray, std: np.ndarray, hidden: int = 64, proj: int = 96):
        super().__init__()
        self.register_buffer("mean", torch.tensor(mean, dtype=torch.float32))
        self.register_buffer("std", torch.tensor(std, dtype=torch.float32))
        self.proj = nn.Linear(FEATURES, proj)
        self.drop = nn.Dropout(0.2)
        self.gru = nn.GRU(proj, hidden, batch_first=True, bidirectional=True)
        self.head = nn.Linear(2 * hidden, n_classes)

    def logits(self, x: torch.Tensor) -> torch.Tensor:
        h = torch.relu(self.proj((x - self.mean) / self.std))
        o, _ = self.gru(self.drop(h))
        return self.head(o.mean(dim=1))

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return torch.softmax(self.logits(x), dim=-1)


def export_onnx(model: PhraseGRU, path: str) -> None:
    """ONNX opset 17 con entrada fija [1, 64, 381] llamada `x` y salida `probs`."""
    model.eval()
    dummy = torch.zeros(1, FRAMES, FEATURES)
    torch.onnx.export(
        model,
        (dummy,),
        path,
        input_names=["x"],
        output_names=["probs"],
        opset_version=17,
        dynamo=False,
    )


def param_count(model: nn.Module) -> int:
    return sum(p.numel() for p in model.parameters())
