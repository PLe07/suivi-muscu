#!/bin/bash
# Installe l'atelier de Penderie sur le Mac : environ 7 Go, 0 €, rien n'est envoyé ailleurs que dans le dressing privé.
# À lancer dans le Terminal :  bash installer.sh
set -euo pipefail
ICI="$HOME/Assistant/penderie"; SRC="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$ICI/modeles"; cd "$ICI"
[ "$SRC" = "$ICI" ] || cp "$SRC/atelier.py" "$SRC/moteur.py" "$ICI/"
command -v uv >/dev/null || { echo "Il manque uv. Lance : curl -LsSf https://astral.sh/uv/install.sh | sh"; exit 1; }
[ -d .venv ] || uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -q mflux torch transformers safetensors huggingface_hub opencv-python onnxruntime pillow numpy requests cryptography
uv pip install --python .venv/bin/python -q --no-deps fashn-human-parser
.venv/bin/python - <<'PY'
from huggingface_hub import snapshot_download as s
s("mflux-community/flux2-klein-4b-mflux-q4", local_dir="modeles/klein")
s("patrickjohncyh/fashion-clip", local_dir="modeles/fashion-clip", allow_patterns=["*.json", "merges.txt", "vocab.json", "model.safetensors"])
s("fashn-ai/fashn-human-parser")
PY
[ -f modeles/birefnet-lite.onnx ] || curl -fL -o modeles/birefnet-lite.onnx https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx
[ -f modeles/realesr-general-x4v3.pth ] || curl -fL -o modeles/realesr-general-x4v3.pth https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesr-general-x4v3.pth
.venv/bin/python atelier.py --relier
P="$HOME/Library/LaunchAgents/fr.penderie.atelier.plist"; mkdir -p "$(dirname "$P")"
cat > "$P" <<X
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>Label</key><string>fr.penderie.atelier</string>
<key>ProgramArguments</key><array><string>$ICI/.venv/bin/python</string><string>$ICI/atelier.py</string></array>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>60</integer><key>Nice</key><integer>10</integer>
<key>StandardOutPath</key><string>$ICI/atelier.log</string><key>StandardErrorPath</key><string>$ICI/atelier.log</string></dict></plist>
X
launchctl bootout "gui/$(id -u)/fr.penderie.atelier" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$P"
echo "L'atelier tourne. Journal : $ICI/atelier.log"
