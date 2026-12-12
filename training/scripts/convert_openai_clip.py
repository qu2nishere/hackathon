"""Convert the official OpenAI CLIP ViT-B/16 checkpoint (TorchScript .pt) to a transformers
CLIPVisionModelWithProjection directory. Only the image tower is converted.

Why: lets us fetch CLIP from openaipublic (OpenAI's own CDN) when the Hugging Face Hub is unreachable.
The download URL embeds the file's SHA-256; verify it before converting.

Usage:
  python training/scripts/convert_openai_clip.py training/data/raw/clip_openai/ViT-B-16.pt
"""

from __future__ import annotations

import argparse
from pathlib import Path

import torch
from _paths import DATA
from transformers import CLIPVisionConfig, CLIPVisionModelWithProjection

OUT_DIR = DATA / "raw" / "clip_openai" / "clip-vit-base-patch16"


def convert(sd: dict[str, torch.Tensor]) -> dict[str, torch.Tensor]:
    out: dict[str, torch.Tensor] = {
        "vision_model.embeddings.class_embedding": sd["visual.class_embedding"],
        "vision_model.embeddings.patch_embedding.weight": sd["visual.conv1.weight"],
        "vision_model.embeddings.position_embedding.weight": sd["visual.positional_embedding"],
        "vision_model.pre_layrnorm.weight": sd["visual.ln_pre.weight"],
        "vision_model.pre_layrnorm.bias": sd["visual.ln_pre.bias"],
        "vision_model.post_layernorm.weight": sd["visual.ln_post.weight"],
        "vision_model.post_layernorm.bias": sd["visual.ln_post.bias"],
        "visual_projection.weight": sd["visual.proj"].t().contiguous(),
    }
    n_layers = 1 + max(int(k.split(".")[3]) for k in sd if k.startswith("visual.transformer.resblocks."))
    for i in range(n_layers):
        src, dst = f"visual.transformer.resblocks.{i}.", f"vision_model.encoder.layers.{i}."
        qw, kw, vw = sd[src + "attn.in_proj_weight"].chunk(3, dim=0)
        qb, kb, vb = sd[src + "attn.in_proj_bias"].chunk(3, dim=0)
        out.update({
            dst + "self_attn.q_proj.weight": qw, dst + "self_attn.q_proj.bias": qb,
            dst + "self_attn.k_proj.weight": kw, dst + "self_attn.k_proj.bias": kb,
            dst + "self_attn.v_proj.weight": vw, dst + "self_attn.v_proj.bias": vb,
            dst + "self_attn.out_proj.weight": sd[src + "attn.out_proj.weight"],
            dst + "self_attn.out_proj.bias": sd[src + "attn.out_proj.bias"],
            dst + "layer_norm1.weight": sd[src + "ln_1.weight"], dst + "layer_norm1.bias": sd[src + "ln_1.bias"],
            dst + "layer_norm2.weight": sd[src + "ln_2.weight"], dst + "layer_norm2.bias": sd[src + "ln_2.bias"],
            dst + "mlp.fc1.weight": sd[src + "mlp.c_fc.weight"], dst + "mlp.fc1.bias": sd[src + "mlp.c_fc.bias"],
            dst + "mlp.fc2.weight": sd[src + "mlp.c_proj.weight"], dst + "mlp.fc2.bias": sd[src + "mlp.c_proj.bias"],
        })
    return {k: v.float().contiguous() for k, v in out.items()}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("checkpoint", type=Path)
    ap.add_argument("--out", type=Path, default=OUT_DIR)
    args = ap.parse_args()

    sd = torch.jit.load(str(args.checkpoint), map_location="cpu").state_dict()
    width = sd["visual.conv1.weight"].shape[0]
    patch = sd["visual.conv1.weight"].shape[-1]
    grid = int((sd["visual.positional_embedding"].shape[0] - 1) ** 0.5)
    cfg = CLIPVisionConfig(
        hidden_size=width, intermediate_size=4 * width, num_attention_heads=width // 64,
        num_hidden_layers=1 + max(int(k.split(".")[3]) for k in sd if k.startswith("visual.transformer.resblocks.")),
        patch_size=patch, image_size=patch * grid, projection_dim=sd["visual.proj"].shape[1],
        hidden_act="quick_gelu", layer_norm_eps=1e-5,
    )
    model = CLIPVisionModelWithProjection(cfg)
    missing, unexpected = model.load_state_dict(convert(sd), strict=False)
    missing = [k for k in missing if not k.endswith("position_ids")]
    if missing or unexpected:
        raise SystemExit(f"weight mismatch: missing={missing} unexpected={unexpected}")
    model.save_pretrained(args.out)
    print(f"saved {cfg.num_hidden_layers}-layer ViT-B/{patch} (proj {cfg.projection_dim}) to {args.out}")

    # Sanity check against the original TorchScript visual tower (its traced graph pins CUDA)
    if not torch.cuda.is_available():
        print("no CUDA: skipping comparison with the original TorchScript model")
        return
    jit = torch.jit.load(str(args.checkpoint), map_location="cuda").eval()
    x = torch.randn(2, 3, cfg.image_size, cfg.image_size, device="cuda")
    with torch.no_grad():
        ref = jit.visual(x.half()).float()
        got = model.cuda().eval()(pixel_values=x).image_embeds
    print("cosine vs original:", torch.nn.functional.cosine_similarity(ref, got).tolist())
    print("max abs diff vs original:", float((ref - got).abs().max()))


if __name__ == "__main__":
    main()
