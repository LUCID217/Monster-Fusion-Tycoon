"""The ComfyUI address for every art runner: env COMFY_URL, else `comfy_url` in
configs/mft_style_v2.json, else http://127.0.0.1:8189 (brief 018). Never hard-code the port."""
import json, os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DEFAULT = 'http://127.0.0.1:8189'


def comfy_url():
    env = os.environ.get('COMFY_URL')
    if env:
        return env.rstrip('/')
    try:
        cfg = json.load(open(os.path.join(ROOT, 'configs', 'mft_style_v2.json'), encoding='utf8'))
        return cfg.get('comfy_url', DEFAULT).rstrip('/')
    except (OSError, ValueError):
        return DEFAULT
